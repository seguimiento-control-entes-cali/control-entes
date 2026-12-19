"""Parte «render» de la prueba de carga (docs/backend/PRUEBA_CARGA_B44.md §12): sesiones REALES de control-entes-prueba.

A diferencia de las partes ``local`` y ``real`` (que firman sus propios tokens con una llave efímera,
``tests/carga/sesiones.py``), el servidor de Render verifica la firma ES256 con las llaves PÚBLICAS de Supabase Auth de
control-entes-prueba (``CE_AUTH_MODO=jwks``). Por eso aquí se inicia sesión de verdad, UNA vez por cuenta FICTICIA
(``@ficticio.test``), con la clave PUBLICABLE de prueba, y esos tokens se reparten entre los usuarios virtuales.

Reglas (las prueba ``tests/unit/test_carga_render.py``):

* Las cuentas son las del robot E2E (``tests/e2e/app-real/comun.mjs``: mismos correos y nombres de secreto) y, si se
  quiere repartir mejor la carga, las de ``CE_CARGA_RENDER_CUENTAS`` (JSON). Todas deben ser ``@ficticio.test``.
* El Super administrador necesita ``aal2``: se completa el segundo paso con el código TOTP (RFC 6238) de
  ``CE_E2E_TOTP_ADMIN``. Si no está, se mide sin él.
* Cada token se OCULTA en el registro de GitHub (``::add-mask::``) apenas llega y nunca se imprime. El emisor (``iss``)
  del token debe ser control-entes-prueba: un token de otro proyecto detiene la corrida.
* Al terminar se cierra SOLO la sesión de esta corrida (``/auth/v1/logout?scope=local``), no las del robot E2E.
* El cliente que habla con Render rechaza cualquier método que no sea GET (solo lecturas).
"""

from __future__ import annotations

import base64
import contextlib
import hashlib
import hmac
import json
import math
import os
import struct
import sys
import time
from collections.abc import Mapping, Sequence
from dataclasses import dataclass, field
from typing import Any, Final

import httpx2

from control_entes.core.config import ConfigLimites
from tests.carga.guardas import CargaNoPermitida
from tests.prueba_real.guardas import REF_PRODUCCION, REF_PRUEBA

SUPABASE_PRUEBA: Final = f"https://{REF_PRUEBA}.supabase.co"
EMISOR_PRUEBA: Final = f"{SUPABASE_PRUEBA}/auth/v1"
VAR_CLAVE_PUBLICABLE: Final = "CE_PRUEBA_CLAVE_PUBLICABLE"
VAR_CUENTAS_EXTRA: Final = "CE_CARGA_RENDER_CUENTAS"
DOMINIO_FICTICIO: Final = "@ficticio.test"
# Margen entre lo que dura la prueba y lo que dura el token (el token NO se renueva durante la corrida).
MARGEN_TOKEN_S: Final = 300
# Tope por persona del backend (AD-36) si el servidor no lo cambió: ``CE_LIMITE_USUARIO_MINUTO`` (por verificar en el
# panel de Render; hoy no figura entre sus variables). Con pocas cuentas compartidas, varios usuarios virtuales gastan
# la MISMA reserva: si se pasa, el servidor responde 429 y la corrida mide el tope, no el servidor.
TOPE_USUARIO_MINUTO: Final = ConfigLimites().usuario_minuto
METODOS_PERMITIDOS: Final = frozenset({"GET"})


@dataclass(frozen=True, slots=True)
class Credencial:
    nombre: str  # «secretario», «enlace»… o «extra-3»: nunca el correo completo en el registro
    correo: str
    clave: str = field(repr=False)
    totp: str = field(default="", repr=False)


@dataclass(slots=True)
class SesionReal:
    nombre: str
    token: str = field(repr=False)
    expira_en_s: int


# Mismas cuentas y secretos que el robot E2E (tests/e2e/app-real/comun.mjs, CUENTAS). «objetivo» NO: el robot la
# desactiva y la vuelve a activar.
CUENTAS_E2E: Final[tuple[tuple[str, str, str, str], ...]] = (
    ("secretario", "e2e.secretario@ficticio.test", "CE_E2E_CLAVE_SECRETARIO", ""),
    ("enlace", "e2e.enlace@ficticio.test", "CE_E2E_CLAVE_ENLACE", ""),
    ("control_interno", "e2e.ci@ficticio.test", "CE_E2E_CLAVE_CI", ""),
    ("alcalde", "e2e.alcalde@ficticio.test", "CE_E2E_CLAVE_ALCALDE", ""),
    ("admin", "e2e.admin@ficticio.test", "CE_E2E_CLAVE_ADMIN", "CE_E2E_TOTP_ADMIN"),
)


def _es_ficticio(correo: str) -> bool:
    c = correo.strip().lower()
    return c.endswith(DOMINIO_FICTICIO) and c.count("@") == 1 and len(c) > len(DOMINIO_FICTICIO)


def clave_publicable(env: Mapping[str, str]) -> str:
    clave = env.get(VAR_CLAVE_PUBLICABLE, "").strip()
    if not clave.startswith("sb_publishable_") or len(clave) < 25:
        raise CargaNoPermitida(
            f"Falta {VAR_CLAVE_PUBLICABLE}: la clave PUBLICABLE de control-entes-prueba (nunca la secreta)."
        )
    return clave


def credenciales_de(env: Mapping[str, str]) -> list[Credencial]:
    """Cuentas con contraseña disponible: las del robot E2E (si su secreto existe) y las extra de
    ``CE_CARGA_RENDER_CUENTAS`` (JSON: ``[{"correo": "...@ficticio.test", "clave": "..."}]``). Ninguna cuenta que no
    sea ficticia."""
    creds: list[Credencial] = []
    for nombre, correo, var_clave, var_totp in CUENTAS_E2E:
        clave = env.get(var_clave, "")
        if clave:
            creds.append(Credencial(nombre, correo, clave, env.get(var_totp, "").strip() if var_totp else ""))
    crudo = env.get(VAR_CUENTAS_EXTRA, "").strip()
    if crudo:
        try:
            extra = json.loads(crudo)
        except json.JSONDecodeError:  # el mensaje de json mostraría parte del texto (claves): no se encadena
            raise CargaNoPermitida(f"{VAR_CUENTAS_EXTRA} no es un JSON válido.") from None
        if not isinstance(extra, list):
            raise CargaNoPermitida(f"{VAR_CUENTAS_EXTRA} debe ser una lista de objetos {{correo, clave}}.")
        for i, item in enumerate(extra, start=1):
            if not isinstance(item, dict) or not isinstance(item.get("correo"), str) or not item.get("clave"):
                raise CargaNoPermitida(f"{VAR_CUENTAS_EXTRA}: el elemento {i} no tiene correo y clave.")
            # GitHub oculta el JSON completo, no cada clave por separado: se ocultan una por una.
            ocultar_en_registro(str(item["clave"]))
            creds.append(Credencial(f"extra-{i}", item["correo"].strip(), str(item["clave"])))
    vistos: set[str] = set()
    for c in creds:
        if not _es_ficticio(c.correo):
            raise CargaNoPermitida(f"La cuenta «{c.nombre}» no es ficticia ({DOMINIO_FICTICIO}): la prueba se detiene.")
        if c.correo.lower() in vistos:
            raise CargaNoPermitida(f"La cuenta «{c.nombre}» está repetida.")
        vistos.add(c.correo.lower())
    return creds


# --- TOTP (RFC 6238, SHA-1, 30 s, 6 dígitos): el mismo de tests/e2e/app-real/comun.mjs -------------------------------


def _base32(secreto: str) -> bytes:
    limpio = secreto.upper().replace(" ", "").replace("-", "").rstrip("=")
    if not limpio or any(c not in "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567" for c in limpio):
        raise ValueError("El secreto TOTP no es base32 válido.")
    return base64.b32decode(limpio + "=" * (-len(limpio) % 8))


def codigo_totp(secreto: str | bytes, ahora_s: float | None = None, *, digitos: int = 6, paso: int = 30) -> str:
    llave = secreto if isinstance(secreto, bytes) else _base32(secreto)
    contador = int((time.time() if ahora_s is None else ahora_s) // paso)
    h = hmac.new(llave, struct.pack(">Q", contador), hashlib.sha1).digest()
    o = h[-1] & 0x0F
    n = struct.unpack(">I", h[o : o + 4])[0] & 0x7FFFFFFF
    return str(n % 10**digitos).zfill(digitos)


# --- Tokens -----------------------------------------------------------------------------------------------------------


def reclamos_sin_verificar(token: str) -> dict[str, Any]:
    """Lee los reclamos del token SIN verificar la firma (eso lo hace el servidor): solo para revisar el emisor."""
    try:
        carga = token.split(".")[1]
        datos = json.loads(base64.urlsafe_b64decode(carga + "=" * (-len(carga) % 4)))
    except (IndexError, ValueError):
        return {}
    return datos if isinstance(datos, dict) else {}


def revisar_emisor(token: str) -> None:
    emisor = str(reclamos_sin_verificar(token).get("iss", ""))
    if REF_PRODUCCION in emisor.lower():
        raise CargaNoPermitida("El token es del proyecto de PRODUCCIÓN: la prueba de carga se detiene.")
    if emisor != EMISOR_PRUEBA:
        raise CargaNoPermitida("El token no lo emitió control-entes-prueba: la prueba de carga se detiene.")


def ocultar_en_registro(valor: str, env: Mapping[str, str] | None = None) -> None:
    """En GitHub Actions, pide ocultar el valor en todo el registro (``::add-mask::``). Fuera de Actions, nada."""
    if valor and (os.environ if env is None else env).get("GITHUB_ACTIONS") == "true":
        sys.stdout.write(f"::add-mask::{valor}\n")
        sys.stdout.flush()


async def iniciar_sesion(cliente: httpx2.AsyncClient, apikey: str, cred: Credencial) -> SesionReal:
    """Ingreso con contraseña en control-entes-prueba (y segundo paso TOTP si la cuenta lo trae). Los mensajes de error
    nunca llevan la contraseña ni el token: solo el código HTTP. Si algo falla DESPUÉS del ingreso (segundo paso o
    emisor), la sesión ya abierta se cierra antes de detenerse (validación del PR #236: las sesiones de Supabase no
    vencen por tiempo y quedarían vivas en control-entes-prueba)."""
    cab = {"apikey": apikey, "Content-Type": "application/json"}
    r = await cliente.post(
        f"{SUPABASE_PRUEBA}/auth/v1/token?grant_type=password",
        headers=cab,
        json={"email": cred.correo, "password": cred.clave},
    )
    if r.status_code != 200:
        raise CargaNoPermitida(f"La cuenta «{cred.nombre}» no pudo ingresar (HTTP {r.status_code}).")
    datos = r.json()
    token = str(datos.get("access_token", ""))
    ocultar_en_registro(token)
    ocultar_en_registro(str(datos.get("refresh_token", "")))
    try:
        return await _completar_sesion(cliente, cab, cred, datos, token)
    except _FalloTrasIngreso as exc:
        if exc.vivo:
            await cerrar_sesion(cliente, apikey, exc.vivo)
        raise CargaNoPermitida(str(exc)) from None


class _FalloTrasIngreso(CargaNoPermitida):
    """Error después del ingreso. ``vivo`` es el token de la sesión que sigue abierta: va en un atributo, NUNCA en el
    mensaje (``str(exc)`` solo lleva el texto)."""

    def __init__(self, mensaje: str, vivo: str) -> None:
        super().__init__(mensaje)
        self.vivo = vivo


async def _completar_sesion(
    cliente: httpx2.AsyncClient, cab: dict[str, str], cred: Credencial, datos: dict[str, Any], token: str
) -> SesionReal:
    """Segundo paso (si hay TOTP) y revisión del emisor. Un error es ``_FalloTrasIngreso`` con el token que sigue vivo
    (lo usa ``iniciar_sesion`` para cerrarlo; nunca se imprime)."""
    expira = int(datos.get("expires_in") or 0)
    if cred.totp:
        try:
            codigo = codigo_totp(cred.totp)
        except ValueError:
            raise _FalloTrasIngreso(f"La cuenta «{cred.nombre}»: el secreto TOTP no es base32 válido.", token) from None
        factores = [
            f
            for f in (datos.get("user") or {}).get("factors") or []
            if f.get("factor_type") == "totp" and f.get("status") == "verified"
        ]
        if not factores:
            raise _FalloTrasIngreso(f"La cuenta «{cred.nombre}» no tiene la verificación en dos pasos inscrita.", token)
        fid = str(factores[0]["id"])
        cab_sesion = {**cab, "Authorization": f"Bearer {token}"}
        c = await cliente.post(f"{SUPABASE_PRUEBA}/auth/v1/factors/{fid}/challenge", headers=cab_sesion, json={})
        if c.status_code != 200:
            raise _FalloTrasIngreso(f"La cuenta «{cred.nombre}»: el segundo paso falló (HTTP {c.status_code}).", token)
        v = await cliente.post(
            f"{SUPABASE_PRUEBA}/auth/v1/factors/{fid}/verify",
            headers=cab_sesion,
            json={"challenge_id": c.json().get("id"), "code": codigo},
        )
        if v.status_code != 200:
            raise _FalloTrasIngreso(
                f"La cuenta «{cred.nombre}»: el código TOTP no se aceptó (HTTP {v.status_code}).", token
            )
        datos_v = v.json()
        anterior = token
        token = str(datos_v.get("access_token", ""))
        ocultar_en_registro(token)
        ocultar_en_registro(str(datos_v.get("refresh_token", "")))
        expira = int(datos_v.get("expires_in") or expira)
        if anterior and anterior != token:
            await cerrar_sesion(cliente, cab["apikey"], anterior)
    if not token:
        raise _FalloTrasIngreso(f"La cuenta «{cred.nombre}» no recibió token de acceso.", "")
    try:
        revisar_emisor(token)
    except CargaNoPermitida as exc:
        raise _FalloTrasIngreso(str(exc), token) from None
    return SesionReal(cred.nombre, token, expira)


async def cerrar_sesion(cliente: httpx2.AsyncClient, apikey: str, token: str) -> None:
    """Cierra SOLO esta sesión (``scope=local``): no toca las del robot E2E ni las de otra corrida."""
    with contextlib.suppress(httpx2.HTTPError):
        await cliente.post(
            f"{SUPABASE_PRUEBA}/auth/v1/logout?scope=local",
            headers={"apikey": apikey, "Authorization": f"Bearer {token}"},
        )


def segundos_de_la_prueba(rampa: int, duracion: int, calibrar: int, n_rutas_calibracion: int = 30) -> int:
    """Duración estimada de la parte medida: comprobación + calibración en frío (≈ 2 s por petición, holgado) + rampa +
    meseta + 30 s para que terminen las últimas pantallas."""
    return 60 + calibrar * n_rutas_calibracion * 2 + rampa + duracion + 30


def revisar_duracion_del_token(expira_en_s: int, segundos: int) -> None:
    """El token no se renueva durante la corrida: la prueba debe terminar ``MARGEN_TOKEN_S`` antes de que venza."""
    if expira_en_s <= 0:
        raise CargaNoPermitida("Supabase no dijo cuánto dura el token (expires_in): la corrida se detiene.")
    if segundos + MARGEN_TOKEN_S > expira_en_s:
        raise CargaNoPermitida(
            f"La prueba duraría ~{segundos} s y el token vence en {expira_en_s} s (margen {MARGEN_TOKEN_S} s): "
            "acorte la meseta, la rampa o la calibración."
        )


def repartir[T](usuarios: int, cuentas: Sequence[T]) -> list[T]:
    """Usuario virtual n → cuenta ``n mod len(cuentas)``: cada cuenta queda con ⌊u/c⌋ o ⌈u/c⌉ usuarios y los roles se
    mezclan desde la rampa (igual que la parte real, ``ejecutar._usuario``)."""
    if not cuentas:
        raise CargaNoPermitida("No hay cuentas para repartir.")
    if usuarios < 1:
        raise ValueError("usuarios debe ser ≥ 1")
    return [cuentas[n % len(cuentas)] for n in range(usuarios)]


def peticiones_por_minuto_por_cuenta(
    usuarios: int, cuentas: int, pausa_min: float, pausa_max: float, peticiones_por_pantalla: float
) -> float:
    """Estimación de lo que gasta cada cuenta de su reserva por minuto (AD-36): usuarios por cuenta (el peor caso,
    ⌈u/c⌉) × pantallas por minuto (60 / pausa media) × peticiones por pantalla."""
    pausa = (pausa_min + pausa_max) / 2
    por_cuenta = math.ceil(usuarios / max(1, cuentas))
    return por_cuenta * (60 / pausa if pausa > 0 else 60.0) * peticiones_por_pantalla


async def solo_lecturas(request: httpx2.Request) -> None:
    """Gancho del cliente que habla con Render: cualquier método que no sea GET se rechaza ANTES de enviarse."""
    if request.method not in METODOS_PERMITIDOS:
        raise CargaNoPermitida(f"La parte render es de SOLO LECTURA: se bloqueó un {request.method}.")
