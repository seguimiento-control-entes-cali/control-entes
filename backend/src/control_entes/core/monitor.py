"""Monitor automático con apagado por grupo (B-53; diseño y operación en docs/backend/B53_MONITOR_Y_APAGADO.md).

Vigila las peticiones de los grupos encendidos en ``CE_GRUPOS_API`` y, si uno supera su límite, apaga SOLO ese grupo:
``GET /api/v1/interruptor`` deja de anunciarlo y sus rutas responden 503 ANTES de ejecutar nada, así la 3.0 repite la
operación en Supabase sin riesgo de hacerla dos veces (``frontend/src/datos/api/combinar.ts``).

* El CONTEO vive en la memoria de cada proceso (ventana deslizante); el APAGADO, en un archivo que leen todos los
  procesos cada segundo (``core/monitor_estado.py``). Ninguna petición toca el disco.
* Nunca enciende por su cuenta: lo decide una persona, con ``control_entes.herramientas.monitor`` o, si no hay consola
  (Render), con la orden fechada ``CE_MONITOR_ENCENDIDO_EL``, que se aplica una vez y solo al arrancar.
* Una falla del propio monitor no tumba la petición: se registra y la petición sigue su camino.
* Los 4xx no cuentan, ni como falla ni en el total (si contaran, una ráfaga de 401 escondería la lentitud). Un 502 no
  cuenta como falla: lo da la función de Supabase, no el backend.
* Cadena de auditoría: ``verificar_cadena_auditoria()`` exige un usuario con rol (``supabase/01_schema.sql:257-259``) y
  el backend no inventa identidades: se comprueba, después de responder, con la sesión de una petición que acaba de
  autorizarse. No se guarda la sesión de nadie para usarla más tarde.

Solo existe con ``CE_MONITOR_MODO=encendido``; sin eso, ``main.crear_app`` no instala nada de este archivo.
"""

from __future__ import annotations

import asyncio
import logging
import time
from collections.abc import Awaitable, Callable, Iterable, Mapping
from concurrent.futures import ThreadPoolExecutor
from contextlib import suppress
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from typing import Any, Final, Literal

from starlette.requests import Request
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from control_entes.core import monitor_estado
from control_entes.core.config import ConfigMonitor, GrupoApi
from control_entes.core.errores import Codigo, respuesta_problema
from control_entes.core.monitor_estado import EstadoGrupo, EstadoIlegible
from control_entes.core.registro import ESTADO_PLANTILLA, registrar
from control_entes.core.sesion import Sesion

PREFIJO_API: Final = "/api/v1/"
# Los mismos grupos de frontend/src/datos/api/interruptor.ts (GRUPOS); los compara
# frontend/pruebas/monitor-apagado.test.ts
GRUPO_DE_MODULO: Final[Mapping[str, GrupoApi]] = {
    "catalogos": "lectura",
    "auditoria": "lectura",
    "directorio": "lectura",
    "historico": "lectura",
    "actividad": "lectura",
    "cruces": "lectura",
    "requerimientos": "requerimientos",
    "planes": "planes",
    "sistema": "sistema_cuentas",
    "cuentas": "sistema_cuentas",
}
# Lo que espera la 3.0 antes de rendirse (frontend/src/datos/api/cliente.ts). Pasado ese tiempo el usuario ya vio una
# falla: cuenta como error aunque el backend termine respondiendo 200, o aunque no termine nunca.
TIEMPO_LECTURA_S: Final = 15.0
TIEMPO_ESCRITURA_S: Final = 120.0
MENSAJE_GRUPO_APAGADO: Final = "Este módulo volvió a la conexión directa; la operación no se ejecutó aquí."
# La función de Supabase contestó que falló (core/funciones_supabase.py): directo a Supabase fallaría igual
FUNCION_FALLO: Final = 502
# POST que no cambian datos (los de AD-34 solo traen la búsqueda o la ruta en el cuerpo): no obligan a verificar la
# cadena. Los dos de archivos anotan la descarga en la auditoría (script 53), igual que los GET que descargan
_NO_ESCRIBEN: Final = frozenset(
    {
        "/api/v1/auditoria/verificar",
        "/api/v1/planes/informes/buscar",
        "/api/v1/planes/archivos/contenido",
        "/api/v1/requerimientos/soportes/enlace",
    }
)
_METODOS_DE_LECTURA: Final = frozenset({"GET", "HEAD", "OPTIONS"})

INTERVALO_REVISION_S: Final = 1.0
ESPERA_DISCO_S: Final = 3.0
ESPERA_CADENA_S: Final = 30.0
# La verificación recorre toda la auditoría: como mucho ocupa 1/20 del tiempo de una conexión, aunque la tabla crezca
DESCANSO_POR_DURACION: Final = 20.0
_CASILLAS: Final = 30
# H-4: la orden fechada vale para el despliegue que ella misma provoca. Un reinicio posterior, en un servidor que borra
# su disco, ya no enciende nada: alguien tiene que escribir una fecha nueva.
VIGENCIA_ORDEN: Final = timedelta(minutes=20)
TOLERANCIA_RELOJ: Final = timedelta(minutes=5)


def _ahora() -> datetime:
    return datetime.now(UTC)


MotivoApagado = Literal["errores", "lentitud", "cadena_auditoria"]
VerificarCadena = Callable[[Sesion], Awaitable[bool]]


def _ruta(scope: Scope) -> str:
    return str(scope.get("path", "")).removeprefix(str(scope.get("root_path", "")))


def grupo_de_ruta(scope: Scope) -> tuple[GrupoApi, str] | None:
    """(grupo, módulo) de la dirección, o ``None`` si no es de un grupo (salud, interruptor, identidad…)."""
    ruta = _ruta(scope)
    if not ruta.startswith(PREFIJO_API):
        return None
    modulo = ruta[len(PREFIJO_API) :].split("/", 1)[0]
    grupo = GRUPO_DE_MODULO.get(modulo)
    return (grupo, modulo) if grupo else None


class Ventana:
    """Conteo deslizante en ``_CASILLAS`` casillas de tiempo: memoria fija, sin importar cuántas peticiones lleguen."""

    def __init__(self, segundos: float) -> None:
        self._ancho = segundos / _CASILLAS
        self._casillas: dict[int, list[int]] = {}

    def sumar(self, ahora: float, *, error: bool, lenta: bool) -> None:
        actual = int(ahora // self._ancho)
        if actual not in self._casillas:  # aquí y no solo en «totales»: sin fallas nadie lo llama y esto crecería
            self._descartar_viejas(actual)
            self._casillas[actual] = [0, 0, 0]
        casilla = self._casillas[actual]
        casilla[0] += 1
        casilla[1] += error
        casilla[2] += lenta

    def totales(self, ahora: float) -> tuple[int, int, int]:
        """(peticiones, errores, lentas) de la ventana."""
        self._descartar_viejas(int(ahora // self._ancho))
        filas = self._casillas.values()
        return sum(f[0] for f in filas), sum(f[1] for f in filas), sum(f[2] for f in filas)

    def _descartar_viejas(self, actual: int) -> None:
        for llave in [k for k in self._casillas if k <= actual - _CASILLAS]:
            del self._casillas[llave]


@dataclass(slots=True)
class _Grupo:
    ventana: Ventana
    marca: str | None = None  # encendido vigente según el disco; None = apagado
    por_anotar: MotivoApagado | None = None  # apagado ya decidido aquí; falta (o se reintenta) escribirlo
    sin_verificar: bool = False  # hubo escrituras después de la última verificación de la cadena
    falla_al_escribir: str = ""  # la última registrada: un disco lleno no puede llenar también el registro
    visto: str = ""  # último estado registrado: una línea por cambio, no una por segundo

    @property
    def activo(self) -> bool:
        return self.marca is not None and self.por_anotar is None


@dataclass(slots=True, eq=False)
class Medida:
    """Una petición en curso. El tiempo que el servidor espera el cuerpo (la red del usuario) no cuenta."""

    grupo: GrupoApi
    marca: str
    escribe: bool
    inicio: float
    espera_cuerpo: float = 0.0
    esperando_desde: float | None = None
    contada: bool = False

    def duracion(self, ahora: float) -> float:
        esperando = ahora - self.esperando_desde if self.esperando_desde is not None else 0.0
        return ahora - self.inicio - self.espera_cuerpo - esperando


@dataclass(slots=True)
class _Lectura:
    estados: dict[GrupoApi, EstadoGrupo | EstadoIlegible | None] = field(default_factory=dict)
    fallas_al_escribir: dict[GrupoApi, str] = field(default_factory=dict)


class Monitor:
    """Uno por proceso. Todo corre en el bucle de eventos salvo ``_disco``, que va en un hilo propio."""

    def __init__(
        self,
        config: ConfigMonitor,
        grupos: Iterable[GrupoApi],
        verificar_cadena: VerificarCadena,
        reloj: Callable[[], float] = time.monotonic,
        calendario: Callable[[], datetime] = _ahora,
    ) -> None:
        self._calendario = calendario
        self._config = config
        self._verificar_cadena = verificar_cadena
        self._reloj = reloj
        self._grupos: dict[GrupoApi, _Grupo] = {g: _Grupo(Ventana(config.ventana_s)) for g in grupos}
        self._en_curso: set[Medida] = set()
        self._despertar = asyncio.Event()
        self._tarea: asyncio.Task[None] | None = None
        self._verificacion: asyncio.Task[None] | None = None
        self._verificar_desde = 0.0
        # Hilo propio: el compartido lo usa Storage y, ocupado, parecería un disco que no responde
        self._hilo = ThreadPoolExecutor(max_workers=1, thread_name_prefix="monitor")
        self._disco_en_curso: asyncio.Future[_Lectura] | None = None

    # --- Lo que consulta la API ------------------------------------------------------------------------------------

    def vigila(self, grupo: GrupoApi) -> bool:
        return grupo in self._grupos

    def activo(self, grupo: GrupoApi) -> bool:
        g = self._grupos.get(grupo)
        return g is not None and g.activo

    # --- Conteo ----------------------------------------------------------------------------------------------------

    def empezar(self, grupo: GrupoApi, escribe: bool) -> Medida:
        marca = self._grupos[grupo].marca
        medida = Medida(grupo, marca or "", escribe, self._reloj())
        self._en_curso.add(medida)
        return medida

    def terminar(self, medida: Medida, estado: int | None) -> None:
        """``estado``: el de la respuesta, o ``None`` si no hubo (el usuario cerró la pestaña: no es una falla)."""
        self._en_curso.discard(medida)
        g = self._grupos[medida.grupo]
        if estado is None or 400 <= estado < 500 or g.marca != medida.marca:
            return
        if medida.escribe:  # también tras un 5xx: pudo alcanzar a escribir
            g.sin_verificar = True
        if medida.contada:
            return
        duracion = medida.duracion(self._reloj())
        limite_ms = self._config.lenta_escritura_ms if medida.escribe else self._config.lenta_lectura_ms
        error = (estado >= 500 and estado != FUNCION_FALLO) or self._agotada(medida, duracion)
        self._contar(medida, error=error, lenta=duracion * 1000 >= limite_ms)

    @staticmethod
    def _agotada(medida: Medida, duracion: float) -> bool:
        return duracion >= (TIEMPO_ESCRITURA_S if medida.escribe else TIEMPO_LECTURA_S)

    def _contar(self, medida: Medida, *, error: bool, lenta: bool) -> None:
        medida.contada = True
        self._grupos[medida.grupo].ventana.sumar(self._reloj(), error=error, lenta=lenta)
        if error or lenta:
            self._evaluar(medida.grupo)

    def _evaluar(self, grupo: GrupoApi) -> None:
        total, errores, lentas = self._grupos[grupo].ventana.totales(self._reloj())
        c = self._config
        if errores >= c.errores:
            self._apagar(grupo, "errores", total, errores, lentas)
        elif total >= c.muestra_minima and lentas * 100 >= c.lentas_porcentaje * total:
            self._apagar(grupo, "lentitud", total, errores, lentas)

    def _apagar(self, grupo: GrupoApi, motivo: MotivoApagado, total: int, errores: int, lentas: int) -> None:
        g = self._grupos[grupo]
        if not g.activo:
            return
        g.por_anotar = motivo  # desde aquí este proceso ya responde «apagado»; el disco se escribe enseguida
        registrar(
            logging.ERROR,
            "monitor_grupo_apagado",
            grupo=grupo,
            motivo=motivo,
            peticiones=total,
            errores=errores,
            lentas=lentas,
            ventana_s=self._config.ventana_s,
            marca=g.marca,
        )
        self._despertar.set()

    # --- Cadena de auditoría ---------------------------------------------------------------------------------------

    def ofrecer_sesion(self, sesion: Sesion) -> None:
        """Se llama después de responder una petición autorizada: si hay escrituras sin verificar y ya toca, verifica
        con ESA sesión en segundo plano. Una sola a la vez por proceso."""
        ahora = self._reloj()
        if self._verificacion is not None or ahora < self._verificar_desde:
            return
        pendientes = [n for n, g in self._grupos.items() if g.sin_verificar and g.activo]
        if pendientes:
            self._verificacion = asyncio.create_task(self._verificar(sesion, pendientes))

    async def _verificar(self, sesion: Sesion, pendientes: list[GrupoApi]) -> None:
        inicio = self._reloj()
        for n in pendientes:  # antes de leer: lo que se escriba mientras tanto queda para la próxima
            self._grupos[n].sin_verificar = False
        try:
            async with asyncio.timeout(ESPERA_CADENA_S):
                integra = await self._verificar_cadena(sesion)
        except Exception as exc:  # no se pudo comprobar: no es «cadena rota»; se avisa y se reintenta
            for n in pendientes:
                self._grupos[n].sin_verificar = True
            registrar(logging.WARNING, "monitor_cadena_sin_verificar", tipo=type(exc).__name__)
        else:
            if not integra:
                for n in pendientes:
                    self._apagar(n, "cadena_auditoria", *self._grupos[n].ventana.totales(self._reloj()))
        finally:
            fin = self._reloj()
            self._verificar_desde = fin + max(self._config.cadena_s, DESCANSO_POR_DURACION * (fin - inicio))
            self._verificacion = None

    # --- Ciclo: disco y peticiones colgadas ------------------------------------------------------------------------

    async def iniciar(self) -> None:
        """Lee el estado antes de atender a nadie y deja corriendo la revisión periódica."""
        await self._cumplir_la_orden()
        await self.revisar()
        self._tarea = asyncio.create_task(self._repetir())

    async def _cumplir_la_orden(self) -> None:
        orden = self._config.encendido_el
        if self._config.orden_mal_escrita:  # sin copiar lo escrito: pudo pegarse ahí otra cosa
            registrar(logging.ERROR, "monitor_orden_no_vigente", detalle="mal escrita; así: 2026-12-28 07:30")
        if orden is None:
            return
        edad = self._calendario() - orden
        if not -TOLERANCIA_RELOJ <= edad <= VIGENCIA_ORDEN:
            # No es un error: así queda tras cualquier reinicio. Con un disco que se conserva, manda lo ya anotado
            registrar(
                logging.WARNING, "monitor_orden_no_vigente", detalle="vencida" if edad > VIGENCIA_ORDEN else "futura"
            )
            return
        futuro = asyncio.get_running_loop().run_in_executor(self._hilo, self._encender_por_orden, orden)
        await asyncio.wait({futuro}, timeout=ESPERA_DISCO_S)

    def _encender_por_orden(self, orden: datetime) -> None:
        for grupo in self._grupos:
            try:
                monitor_estado.revisar_directorio(self._config.directorio)
                if monitor_estado.encender_por_orden(self._config.directorio, grupo, orden):
                    registrar(logging.INFO, "monitor_orden_cumplida", grupo=grupo)
            except (EstadoIlegible, OSError) as exc:
                registrar(logging.ERROR, "monitor_orden_sin_cumplir", grupo=grupo, tipo=type(exc).__name__)

    async def detener(self) -> None:
        for tarea in (self._tarea, self._verificacion):
            if tarea is not None:
                tarea.cancel()
                with suppress(asyncio.CancelledError):
                    await tarea
        if any(g.por_anotar for g in self._grupos.values()):  # decidido justo antes de cerrar: no se pierde
            # Una lectura en curso pudo empezar antes de decidirlo y no lo lleva. No se espera: la nueva queda detrás,
            # en el mismo hilo, y anota el apagado aunque el disco conteste después de ESPERA_DISCO_S.
            self._disco_en_curso = None
            await self.revisar()
        self._hilo.shutdown(wait=False)

    async def _repetir(self) -> None:
        ultima = ""
        while True:
            with suppress(TimeoutError):
                await asyncio.wait_for(self._despertar.wait(), INTERVALO_REVISION_S)
            self._despertar.clear()
            try:
                await self.revisar()
                ultima = ""
            except Exception as exc:
                if type(exc).__name__ != ultima:
                    ultima = type(exc).__name__
                    registrar(logging.ERROR, "monitor_error", tipo=ultima)

    async def revisar(self) -> None:
        """Un ciclo: cuenta las peticiones colgadas, escribe los apagados por anotar y lee el estado de todos."""
        ahora = self._reloj()
        for medida in [m for m in self._en_curso if not m.contada and self._agotada(m, m.duracion(ahora))]:
            if self._grupos[medida.grupo].marca == medida.marca:
                self._contar(medida, error=True, lenta=True)

        # Referencia propia: otra revisión puede estar esperando esta misma lectura y soltarla primero
        futuro = self._disco_en_curso
        if futuro is None:
            por_anotar = {n: (g.por_anotar, g.marca) for n, g in self._grupos.items() if g.por_anotar and g.marca}
            futuro = asyncio.get_running_loop().run_in_executor(self._hilo, self._disco, por_anotar)
            self._disco_en_curso = futuro
        terminados, _ = await asyncio.wait({futuro}, timeout=ESPERA_DISCO_S)
        if not terminados:  # el disco no contesta: apagado hasta saber; se sigue esperando la misma lectura
            lectura = _Lectura({n: EstadoIlegible("el disco no respondió a tiempo") for n in self._grupos})
        else:
            if self._disco_en_curso is futuro:  # si no, ya hay una lectura más nueva: no olvidarla
                self._disco_en_curso = None
            try:
                lectura = futuro.result()
            except Exception as exc:  # falla imprevista: apagado, nunca seguir con lo último que se leyó
                lectura = _Lectura({n: EstadoIlegible(type(exc).__name__) for n in self._grupos})
        for grupo, leido in lectura.estados.items():
            self._aplicar(grupo, leido)
        for grupo, g in self._grupos.items():
            tipo = lectura.fallas_al_escribir.get(grupo, "")
            if tipo and tipo != g.falla_al_escribir:
                registrar(logging.ERROR, "monitor_no_pudo_anotar_el_apagado", grupo=grupo, tipo=tipo)
            g.falla_al_escribir = tipo

    def _disco(self, por_anotar: Mapping[GrupoApi, tuple[MotivoApagado, str]]) -> _Lectura:
        directorio = self._config.directorio
        salida = _Lectura()
        try:
            monitor_estado.revisar_directorio(directorio)
        except EstadoIlegible as exc:
            salida.estados = dict.fromkeys(self._grupos, exc)
            return salida
        for grupo, (motivo, marca) in por_anotar.items():
            try:
                monitor_estado.apagar(directorio, grupo, motivo, "monitor", marca)
            except OSError as exc:
                salida.fallas_al_escribir[grupo] = type(exc).__name__
        for grupo in self._grupos:
            try:
                salida.estados[grupo] = monitor_estado.leer(directorio, grupo)
            except EstadoIlegible as exc:
                salida.estados[grupo] = exc
        return salida

    def _aplicar(self, grupo: GrupoApi, leido: EstadoGrupo | EstadoIlegible | None) -> None:
        g = self._grupos[grupo]
        if isinstance(leido, EstadoGrupo) and leido.estado == "encendido":
            if leido.marca != g.marca:  # lo encendió una persona: conteos de cero
                g.marca, g.por_anotar, g.sin_verificar = leido.marca, None, False
                g.ventana = Ventana(self._config.ventana_s)
            self._registrar_cambio(g, grupo, logging.INFO, "monitor_grupo_encendido", leido.marca)
            return
        if not isinstance(leido, EstadoIlegible):  # si no se pudo leer, el apagado por anotar se reintenta
            g.por_anotar = None
            g.marca = None
        elif g.por_anotar is None:
            g.marca = None
        if leido is None:
            self._registrar_cambio(g, grupo, logging.WARNING, "monitor_grupo_sin_encender", "")
        elif isinstance(leido, EstadoIlegible):
            self._registrar_cambio(g, grupo, logging.ERROR, "monitor_estado_ilegible", str(leido))
        else:
            self._registrar_cambio(g, grupo, logging.WARNING, "monitor_grupo_fuera", f"{leido.origen}: {leido.motivo}")

    @staticmethod
    def _registrar_cambio(g: _Grupo, grupo: GrupoApi, nivel: int, evento: str, detalle: str) -> None:
        if g.visto != evento + detalle:
            g.visto = evento + detalle
            registrar(nivel, evento, grupo=grupo, detalle=detalle)


class MiddlewareMonitor:
    """Middleware ASGI puro, por dentro del registro y del CORS (el 503 lleva id y lo puede leer el navegador)."""

    def __init__(self, app: ASGIApp, monitor: Monitor) -> None:
        self.app = app
        self.monitor = monitor

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        encontrado = grupo_de_ruta(scope) if scope["type"] == "http" else None
        if encontrado is None or not self.monitor.vigila(encontrado[0]):
            await self.app(scope, receive, send)
            return
        grupo, modulo = encontrado
        if not self.monitor.activo(grupo):
            scope.setdefault("state", {})[ESTADO_PLANTILLA] = f"{PREFIJO_API}{modulo}"
            respuesta = respuesta_problema(
                Request(scope), 503, MENSAJE_GRUPO_APAGADO, Codigo.RED, {"Retry-After": "60"}
            )
            await respuesta(scope, receive, send)
            return

        escribe = scope["method"] not in _METODOS_DE_LECTURA and _ruta(scope) not in _NO_ESCRIBEN
        medida = self.monitor.empezar(grupo, escribe)
        reloj = self.monitor._reloj
        cuerpo_completo = False
        terminada = False

        def terminar(estado: int | None) -> None:
            nonlocal terminada
            if not terminada:
                terminada = True
                self._sin_fallar(self.monitor.terminar, medida, estado)

        async def recibir() -> Message:
            nonlocal cuerpo_completo
            if cuerpo_completo:
                return await receive()
            desde = medida.esperando_desde = reloj()
            try:
                mensaje = await receive()
            finally:
                medida.esperando_desde = None
                medida.espera_cuerpo += reloj() - desde
            cuerpo_completo = not mensaje.get("more_body", False)
            return mensaje

        async def enviar(mensaje: Message) -> None:
            if mensaje["type"] == "http.response.start":
                terminar(int(mensaje["status"]))
            await send(mensaje)

        try:
            await self.app(scope, recibir, enviar)
        except Exception:
            terminar(500)  # lo responde core/registro.py
            raise
        finally:
            terminar(None)
        contexto: Any = scope.get("state", {}).get("contexto")
        if contexto is not None and contexto.rol is not None and contexto.sesion is not None:
            self._sin_fallar(self.monitor.ofrecer_sesion, contexto.sesion)

    @staticmethod
    def _sin_fallar(f: Callable[..., None], *args: object) -> None:
        try:
            f(*args)
        except Exception as exc:
            registrar(logging.ERROR, "monitor_error", tipo=type(exc).__name__)
