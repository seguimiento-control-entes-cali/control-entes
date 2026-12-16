"""Tope GENERAL de peticiones por persona, y por dirección IP si no hay sesión (AD-36; DISENO_BACKEND §26).

Frena a quien pida cientos de veces por minuto (un programa, un error en un ciclo) antes de que ponga lento el servidor
para los demás. No es para el uso normal: los valores se calcularon para que ninguna pantalla de la 3.0 los alcance.

* **Cómo cuenta.** Cada quien tiene una reserva (``rafaga``) que se gasta con cada petición y se recarga sola
  (``por_minuto``). Se guarda UN número por persona: cuándo volvería a estar llena su reserva (algoritmo GCRA).
* **Quién es quién.** Por el usuario del token YA VERIFICADO: un token inventado no gasta la reserva de otra persona, y
  en una oficina con una sola dirección de internet nadie paga por el vecino. Sin sesión válida cuenta la dirección IP.
* **Si la autenticación se cae** y no se sabe quién es, agotada la dirección se responde el 503 de siempre y no un 429:
  con el 503 la 3.0 vuelve a Supabase; un 429 se le mostraría como error a toda la oficina.
* **Dónde va.** Por dentro del CORS (la 3.0 puede leer el 429) y del monitor (un grupo apagado responde su 503 de
  siempre), y por fuera de la lectura del cuerpo: un 429 se da SIN leer lo que enviaron y SIN ejecutar nada.
* **Qué no cuenta.** Solo mira ``/api/v1/``, así que ``/salud`` y ``/salud/lista`` quedan fuera. El interruptor tampoco:
  responde de memoria (frenarlo no ahorra nada) y sin él la 3.0 de toda la oficina volvería a Supabase.
* **Memoria.** Como máximo ``MAXIMO_CLAVES`` personas y otras tantas direcciones, en tablas separadas; al llenarse sale
  quien lleva más tiempo sin pedir.
* **Varios procesos.** Cada uno cuenta lo suyo: con 2, el tope real está entre una y dos veces el configurado.
"""

from __future__ import annotations

import math
import time
from collections import OrderedDict
from collections.abc import Callable, Mapping
from ipaddress import IPv6Address, ip_address
from typing import Final

from starlette.requests import Request
from starlette.types import ASGIApp, Receive, Scope, Send

from control_entes.core.config import ConfigLimites
from control_entes.core.errores import Codigo, respuesta_problema
from control_entes.core.permisos import MENSAJE_SIN_AUTENTICACION, sesion_de_la_peticion, token_de_cabecera
from control_entes.core.registro import ESTADO_PLANTILLA
from control_entes.core.sesion import AutenticacionNoDisponible, TokenInvalido
from control_entes.core.tope_cuerpo import TablaDeTopes, ruta_de

PREFIJO_LIMITADO: Final = "/api/v1/"
SIN_LIMITE: Final = frozenset({"/api/v1/interruptor"})
MAXIMO_CLAVES: Final = 10_000

# Lo que gasta de la reserva una petición pesada (las demás gastan 1): leer y guardar miles de filas o un archivo.
PESO_CARGA: Final = 20
PESO_ARCHIVO: Final = 5
PESOS: Final[Mapping[tuple[str, str], int]] = {
    ("POST", "/api/v1/planes/importaciones"): PESO_CARGA,
    ("POST", "/api/v1/historico/cargas"): PESO_CARGA,
    ("POST", "/api/v1/planes/documentos"): PESO_ARCHIVO,
    ("POST", "/api/v1/planes/acciones/{accion_id}/avances"): PESO_ARCHIVO,
    ("POST", "/api/v1/planes/{plan_id}/plan-firmado"): PESO_ARCHIVO,
    ("POST", "/api/v1/requerimientos/{requerimiento_id}/cierre"): PESO_ARCHIVO,
    ("PUT", "/api/v1/catalogos/dependencias/{dependencia_id}/plantilla"): PESO_ARCHIVO,
}


class Reservas:
    """Una reserva de ``rafaga`` peticiones por clave, que se recarga a razón de ``por_minuto``."""

    def __init__(
        self,
        por_minuto: int,
        rafaga: int,
        *,
        max_claves: int = MAXIMO_CLAVES,
        reloj: Callable[[], float] = time.monotonic,
    ) -> None:
        self._por_peticion = 60 / por_minuto
        self._capacidad = self._por_peticion * rafaga
        self._max_claves = max_claves
        self._reloj = reloj
        self._llena_en: OrderedDict[str, float] = (
            OrderedDict()
        )  # clave -> cuándo vuelve a estar llena; la última, al final

    def __len__(self) -> int:
        return len(self._llena_en)

    def gastar(self, clave: str, peso: int = 1) -> float:
        """0 si alcanza (y se descuenta); si no, cuántos segundos faltan para que alcance (y no se descuenta nada)."""
        ahora = self._reloj()
        llena_en = max(self._llena_en.get(clave, ahora), ahora) + self._por_peticion * peso
        falta = llena_en - ahora - self._capacidad
        if falta > 1e-9:
            return falta
        self._llena_en[clave] = llena_en
        self._llena_en.move_to_end(clave)
        while self._llena_en:
            mas_vieja = next(iter(self._llena_en))
            if len(self._llena_en) <= self._max_claves and self._llena_en[mas_vieja] > ahora:
                break
            del self._llena_en[mas_vieja]
        return 0.0


def _direccion(texto: str) -> str | None:
    """La IP en forma única; en IPv6 la red /64, que es lo que recibe una sola casa u oficina."""
    texto = texto.strip()
    if texto.startswith("["):  # [IPv6]:puerto
        texto = texto[1:].partition("]")[0]
    elif texto.count(":") == 1:  # IPv4:puerto
        texto = texto.partition(":")[0]
    try:
        ip = ip_address(texto)
    except ValueError:
        return None
    if isinstance(ip, IPv6Address):
        if ip.ipv4_mapped is not None:
            return str(ip.ipv4_mapped)
        return str(IPv6Address(int(ip) >> 64 << 64)) + "/64"
    return str(ip)


def direccion_del_cliente(scope: Scope, proxies: int) -> str:
    """Quién se conectó. ``X-Forwarded-For`` lo escribe cualquiera: solo se le cree a los ``proxies`` saltos propios.

    Cada intermediario agrega al FINAL de esa cabecera la dirección de quien le habló. Con N intermediarios propios, la
    del cliente es la N-ésima desde el final; lo que haya antes pudo inventarlo él. Con 0 (por defecto) se ignora.
    """
    cliente = scope.get("client")
    conexion = (_direccion(str(cliente[0])) if cliente else None) or "desconocida"
    if proxies <= 0:
        return conexion
    saltos = [
        salto
        for nombre, valor in scope.get("headers", [])
        if nombre == b"x-forwarded-for"
        for salto in valor.decode("latin-1").split(",")
    ]
    if len(saltos) < proxies:  # no pasó por todos los intermediarios: no se le cree
        return conexion
    return _direccion(saltos[-proxies]) or conexion


def mensaje(segundos: int) -> str:
    unidad = "segundo" if segundos == 1 else "segundos"
    return (
        f"Se hicieron demasiadas solicitudes en muy poco tiempo. Esta no se realizó: espere {segundos} {unidad} y "
        "vuelva a intentarlo."
    )


class MiddlewareLimitePeticiones:
    """Middleware ASGI puro: 429 con ``Retry-After`` a quien agotó su reserva."""

    def __init__(
        self,
        app: ASGIApp,
        limites: ConfigLimites,
        rutas: TablaDeTopes,
        reloj: Callable[[], float] = time.monotonic,
    ) -> None:
        self.app = app
        self._proxies = limites.proxies
        self._rutas = rutas
        self.usuarios = Reservas(limites.usuario_minuto, limites.usuario_rafaga, reloj=reloj)
        self.direcciones = Reservas(limites.ip_minuto, limites.ip_rafaga, reloj=reloj)

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        ruta = ruta_de(scope) if scope["type"] == "http" else ""
        if not ruta.startswith(PREFIJO_LIMITADO) or ruta in SIN_LIMITE:
            await self.app(scope, receive, send)
            return
        metodo = str(scope.get("method", ""))
        encontrada = self._rutas.buscar(metodo, ruta)
        plantilla = encontrada.plantilla if encontrada is not None else ""
        peso = PESOS.get((metodo, plantilla), 1)
        espera, autenticacion_caida = await self._gastar(Request(scope), peso)
        if espera <= 0:
            await self.app(scope, receive, send)
            return
        if plantilla:  # el enrutador no llegó a correr: el registro anota la plantilla, nunca la dirección escrita
            scope.setdefault("state", {})[ESTADO_PLANTILLA] = plantilla
        if autenticacion_caida:
            respuesta = respuesta_problema(
                Request(scope), 503, MENSAJE_SIN_AUTENTICACION, Codigo.RED, {"Retry-After": "5"}
            )
        else:
            segundos = math.ceil(espera)
            respuesta = respuesta_problema(
                Request(scope), 429, mensaje(segundos), Codigo.DEMASIADAS_SOLICITUDES, {"Retry-After": str(segundos)}
            )
        await respuesta(scope, receive, send)

    async def _gastar(self, request: Request, peso: int) -> tuple[float, bool]:
        """(segundos que faltan, si no se pudo saber quién es porque la autenticación está caída)."""
        token = token_de_cabecera(request)
        autenticacion_caida = False
        if token is not None:
            try:
                return self.usuarios.gastar((await sesion_de_la_peticion(request, token)).sub, peso), False
            except TokenInvalido:  # el 401 lo da core/permisos.py
                pass
            except AutenticacionNoDisponible:
                autenticacion_caida = True
        espera = self.direcciones.gastar(direccion_del_cliente(request.scope, self._proxies), peso)
        return espera, autenticacion_caida
