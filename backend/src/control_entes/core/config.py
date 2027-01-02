"""Configuración por variables de entorno, validada al arrancar (paso B-03).

Mismas reglas que ``frontend/src/config/entorno.ts:28-53``: una clave secreta (``sb_secret_…`` o ``service_role``) se
rechaza siempre, porque el backend nunca debe recibir la llave de servicio al principio (DISENO_BACKEND §4.3).
Además se revisa el contenido de los JWT (un ``service_role`` no contiene ese texto a simple vista: viene en la
carga útil codificada).

Los mensajes de error nombran la variable, nunca su valor.
"""

from __future__ import annotations

import base64
import binascii
import json
import re
from collections.abc import Mapping
from contextlib import suppress
from dataclasses import asdict, dataclass, field
from datetime import datetime, timedelta, timezone
from importlib import metadata
from pathlib import Path
from typing import Final, Literal

from control_entes.core.destino_bd import (
    REF_PROYECTO_PRODUCCION,
    REF_PROYECTO_PRUEBA,
    CadenaInvalida,
    leer_destino,
    proyecto_de_url,
)

Entorno = Literal["desarrollo", "prueba", "produccion"]
ENTORNOS: Final[tuple[Entorno, ...]] = ("desarrollo", "prueba", "produccion")
NIVELES_REGISTRO: Final[tuple[str, ...]] = ("DEBUG", "INFO", "WARNING", "ERROR", "CRITICAL")

PREFIJO: Final = "CE_"
VAR_ENTORNO: Final = "CE_ENTORNO"
VAR_ORIGENES: Final = "CE_ORIGENES_PERMITIDOS"
VAR_SUPABASE_URL: Final = "CE_SUPABASE_URL"
VAR_CLAVE_PUBLICABLE: Final = "CE_SUPABASE_CLAVE_PUBLICABLE"
VAR_NIVEL_REGISTRO: Final = "CE_NIVEL_REGISTRO"
# Solo desarrollo y prueba: comprueba el usuario de la base después de CADA consulta (core/contexto_bd.py). Cuesta una
# consulta más por sentencia; en producción debe estar apagada y la configuración se niega a arrancar si se enciende.
VAR_VERIFICAR_IDENTIDAD: Final = "CE_BD_VERIFICAR_IDENTIDAD_POR_SENTENCIA"
# B-24: cadena de conexión del rol ce_app (postgresql://ce_app:<clave>@<servidor>:<puerto>/<base>). Lleva una
# CONTRASEÑA: se guarda en el entorno del servidor, nunca en el repositorio, y jamás se imprime (ni en errores ni en el
# registro). Sin ella el backend arranca, pero toda ruta que necesite la base responde 503.
VAR_BD_URL: Final = "CE_BD_URL"
# B-34: almacén de archivos. «apagado» (por defecto) = 503 a todo lo que use archivos; «supabase» = la API de Storage
# del proyecto con el token de cada usuario (core/almacen_supabase.py). Necesita CE_SUPABASE_URL y la clave publicable.
VAR_ALMACEN_MODO: Final = "CE_ALMACEN_MODO"
ModoAlmacen = Literal["apagado", "supabase"]
MODOS_ALMACEN: Final[tuple[ModoAlmacen, ...]] = ("apagado", "supabase")
# B-37: funciones del servidor (Edge Functions gestion-cuentas, respaldo, resumen-semanal y avisos-planes). «apagado»
# (por defecto) = 503 a las rutas que las usan; «supabase» = se reenvía la petición a la función del proyecto con el
# token del usuario y la clave publicable (core/funciones_supabase.py). Necesita CE_SUPABASE_URL y la clave publicable.
VAR_FUNCIONES_MODO: Final = "CE_FUNCIONES_MODO"
ModoFunciones = Literal["apagado", "supabase"]
MODOS_FUNCIONES: Final[tuple[ModoFunciones, ...]] = ("apagado", "supabase")
# O2 (DISENO_BACKEND §22): tope de bytes del cuerpo de las rutas que no declaran uno propio (core/tope_cuerpo.py). El
# mayor cuerpo JSON «normal» que admiten los esquemas (solo ASCII) es el de PUT /api/v1/planes/{plan_id}, 603 308
# bytes: 2 MiB lo cubre aun si todo el texto lleva tildes (2 bytes por carácter en UTF-8). Las rutas que necesitan más
# (importación de planes, carga del histórico, archivos) declaran su propio tope y esta variable no las cambia.
VAR_TOPE_CUERPO: Final = "CE_TOPE_CUERPO_BYTES"
TOPE_CUERPO_POR_DEFECTO: Final = 2 * 1024 * 1024
TOPE_CUERPO_MINIMO: Final = 64 * 1024
TOPE_CUERPO_MAXIMO: Final = 64 * 1024 * 1024
# AD-38 (DISENO_BACKEND §24): tamaño del grupo de conexiones (pool) a la base, por copia del backend. Por defecto
# 1 y 10, los mismos valores que tenía fijos ``core/bd.crear_pool``. El límite real de conexiones del pooler de
# Supabase en el plan gratuito está por verificar (P-06): con varias copias, la suma de los máximos no debe pasar de ese
# límite. Se miden en la prueba de carga (B-44).
VAR_BD_POOL_MIN: Final = "CE_BD_POOL_MIN"
VAR_BD_POOL_MAX: Final = "CE_BD_POOL_MAX"
BD_POOL_MIN_POR_DEFECTO: Final = 1
BD_POOL_MAX_POR_DEFECTO: Final = 10
BD_POOL_MIN_RANGO: Final = (0, 50)
BD_POOL_MAX_RANGO: Final = (1, 100)
# B-50 (P-22, DISENO_BACKEND §25): interruptor por módulo de la 3.0. Lista de «grupo:modo» separados por comas, p. ej.
# «lectura:solo_lectura,requerimientos:completo». Vacía o ausente (por defecto) = TODO APAGADO: la 3.0 sigue directo a
# Supabase. La 3.0 la lee en tiempo de ejecución con GET /api/v1/interruptor. Solo la cambia quien administra el
# servidor del backend (no un administrador de la app); apagar = quitar el grupo y reiniciar, o detener el backend.
VAR_GRUPOS_API: Final = "CE_GRUPOS_API"
GrupoApi = Literal["lectura", "requerimientos", "planes", "sistema_cuentas"]
GRUPOS_API: Final[tuple[GrupoApi, ...]] = ("lectura", "requerimientos", "planes", "sistema_cuentas")
# completo = lecturas y escrituras del grupo por el backend (opción A de P-24); solo_lectura = solo las lecturas (B)
ModoGrupo = Literal["completo", "solo_lectura"]
MODOS_GRUPO: Final[tuple[ModoGrupo, ...]] = ("completo", "solo_lectura")
# B-53 (docs/backend/B53_MONITOR_Y_APAGADO.md): monitor con apagado por grupo. Ausente o «apagado» (por defecto) = no se
# instala nada. Los umbrales son PROPUESTOS: los aprueba Erika (P-23).
VAR_MONITOR_MODO: Final = "CE_MONITOR_MODO"
MODOS_MONITOR: Final[tuple[str, ...]] = ("apagado", "encendido")
# Directorio que comparten los procesos del servidor; si se conserva entre reinicios, el estado también
VAR_MONITOR_DIRECTORIO: Final = "CE_MONITOR_DIRECTORIO"
# H-4: encender desde el panel del servidor, sin consola. «AAAA-MM-DD HH:MM», hora de Colombia: cuándo decidió una
# persona encender los grupos de CE_GRUPOS_API. Vale unos minutos (core/monitor.py): no reenciende tras un reinicio.
VAR_MONITOR_ENCENDIDO_EL: Final = "CE_MONITOR_ENCENDIDO_EL"
HORA_COLOMBIA: Final = timezone(timedelta(hours=-5))
_FECHA_HORA = re.compile(r"^\d{4}-\d{2}-\d{2} +\d{1,2}:\d{2}$", re.ASCII)
# AD-36 (DISENO_BACKEND §26): tope general de peticiones, por proceso (core/limite_peticiones.py).
# Intermediarios PROPIOS que agregan X-Forwarded-For delante del backend. 0 (por defecto) = no se le cree a nadie.
VAR_PROXIES: Final = "CE_PROXIES_CONFIABLES"
_VERDADEROS: Final = ("1", "true", "si", "sí")
_FALSOS: Final = ("", "0", "false", "no")

# Mismos patrones que frontend/src/config/entorno.ts:43-47.
_URL_SUPABASE = re.compile(r"^https://[a-z0-9]{20}\.supabase\.co$")
# Supabase encendida en el mismo equipo (robot E2E, docs/backend/E2E_SUPABASE_LOCAL.md): nunca en producción.
_URL_SUPABASE_LOCAL = re.compile(r"^http://(localhost|127\.0\.0\.1):[0-9]{2,5}$")
_CLAVE_PUBLICABLE = re.compile(r"^sb_publishable_[A-Za-z0-9_-]{10,}$")
_JWT = re.compile(r"^eyJ[\w-]+\.([\w-]+)\.[\w-]+$")
_ORIGEN_HTTPS = re.compile(r"^https://[a-z0-9.-]+(:\d{1,5})?$")
_ORIGEN_LOCAL = re.compile(r"^http://(localhost|127\.0\.0\.1)(:\d{1,5})?$")
_BD_URL = re.compile(r"^postgres(ql)?://[^\s]+$")


class ErrorConfiguracion(Exception):
    """La configuración es inválida; ``problemas`` lista todos los motivos (sin valores)."""

    def __init__(self, problemas: list[str]) -> None:
        self.problemas = problemas
        super().__init__("Configuración inválida: " + "; ".join(problemas))


def version_de_la_app() -> str:
    """Versión instalada del paquete (sale de ``pyproject.toml``)."""
    try:
        return metadata.version("control-entes-backend")
    except metadata.PackageNotFoundError:  # pragma: no cover - solo si se ejecuta sin instalar
        return "desconocida"


# AD-62: commit desplegado. Render pone RENDER_GIT_COMMIT en tiempo de construcción y de ejecución
# (https://render.com/docs/environment-variables, «Default environment variables»); otro servidor (p. ej. el de DATIC)
# puede poner CE_GIT_COMMIT al instalar. Solo se acepta un SHA hexadecimal (7 a 40 caracteres): nunca se refleja otro
# contenido de una variable en una ruta pública. El repositorio es público, así que el SHA no revela nada nuevo.
VARS_COMMIT: Final[tuple[str, ...]] = ("RENDER_GIT_COMMIT", "CE_GIT_COMMIT")
_SHA_COMMIT = re.compile(r"^[0-9a-f]{7,40}$")


def commit_desplegado(env: Mapping[str, str]) -> str:
    """SHA del commit desplegado (en minúsculas) o ``"desconocido"`` si ninguna variable trae un SHA válido."""
    for nombre in VARS_COMMIT:
        valor = env.get(nombre, "").strip().lower()
        if _SHA_COMMIT.fullmatch(valor):
            return valor
    return "desconocido"


@dataclass(frozen=True, slots=True)
class ConfigMonitor:
    """Umbrales del monitor, por proceso y por grupo (PROPUESTOS, P-23; razones en B53_MONITOR_Y_APAGADO.md)."""

    directorio: Path
    ventana_s: int = 300
    errores: int = 5
    lenta_lectura_ms: int = 2_000
    lenta_escritura_ms: int = 10_000
    lentas_porcentaje: int = 20
    muestra_minima: int = 20
    cadena_s: int = 60
    encendido_el: datetime | None = None  # H-4; con zona horaria
    orden_mal_escrita: bool = False  # la fecha no se entendió: se arranca con todo apagado y queda en el registro


# Campo de ConfigMonitor → (variable, mínimo, máximo)
VARIABLES_DEL_MONITOR: Final[Mapping[str, tuple[str, int, int]]] = {
    "ventana_s": ("CE_MONITOR_VENTANA_S", 30, 3_600),
    "errores": ("CE_MONITOR_ERRORES", 1, 1_000),
    "lenta_lectura_ms": ("CE_MONITOR_LENTA_LECTURA_MS", 100, 15_000),
    "lenta_escritura_ms": ("CE_MONITOR_LENTA_ESCRITURA_MS", 100, 120_000),
    "lentas_porcentaje": ("CE_MONITOR_LENTAS_PORCENTAJE", 1, 100),
    "muestra_minima": ("CE_MONITOR_MUESTRA_MINIMA", 1, 10_000),
    "cadena_s": ("CE_MONITOR_CADENA_S", 5, 3_600),
}


@dataclass(frozen=True, slots=True)
class ConfigLimites:
    """Tope general de peticiones (cómo se calculó: DISENO_BACKEND §26.3)."""

    usuario_minuto: int = 600
    usuario_rafaga: int = 300
    ip_minuto: int = 600
    ip_rafaga: int = 1_500
    proxies: int = 0


# Campo de ConfigLimites → (variable, mínimo, máximo). Los mínimos no dejan un tope que estorbe el uso normal.
VARIABLES_DE_LIMITES: Final[Mapping[str, tuple[str, int, int]]] = {
    "usuario_minuto": ("CE_LIMITE_USUARIO_MINUTO", 120, 1_000_000),
    "usuario_rafaga": ("CE_LIMITE_USUARIO_RAFAGA", 100, 1_000_000),
    "ip_minuto": ("CE_LIMITE_IP_MINUTO", 120, 1_000_000),
    "ip_rafaga": ("CE_LIMITE_IP_RAFAGA", 100, 1_000_000),
    "proxies": (VAR_PROXIES, 0, 5),
}


@dataclass(frozen=True, slots=True)
class Config:
    """Configuración ya validada del backend."""

    entorno: Entorno
    origenes_permitidos: tuple[str, ...]
    supabase_url: str = ""
    clave_publicable: str = ""
    nivel_registro: str = "INFO"
    bd_verificar_identidad_por_sentencia: bool = False
    bd_url: str = field(default="", repr=False)  # lleva la contraseña de ce_app: nunca se muestra
    almacen_modo: ModoAlmacen = "apagado"
    funciones_modo: ModoFunciones = "apagado"
    tope_cuerpo_bytes: int = TOPE_CUERPO_POR_DEFECTO
    bd_pool_min: int = BD_POOL_MIN_POR_DEFECTO
    bd_pool_max: int = BD_POOL_MAX_POR_DEFECTO
    grupos_api: tuple[tuple[GrupoApi, ModoGrupo], ...] = ()
    monitor: ConfigMonitor | None = None  # B-53; None = apagado
    limites: ConfigLimites = ConfigLimites()  # AD-36

    @property
    def documentacion_visible(self) -> bool:
        """``/docs`` y ``/openapi.json`` solo se ofrecen en desarrollo (negar por defecto)."""
        return self.entorno == "desarrollo"

    @classmethod
    def desde_entorno(cls, env: Mapping[str, str]) -> Config:
        """Lee y valida las variables ``CE_*``; junta todos los problemas en un solo error."""
        problemas: list[str] = []
        problemas.extend(_problemas_de_claves_secretas(env))

        entorno_txt = env.get(VAR_ENTORNO, "").strip()
        entorno: Entorno = "desarrollo"
        if not entorno_txt:
            problemas.append(f"Falta la variable {VAR_ENTORNO} (valores: {', '.join(ENTORNOS)})")
        else:
            valido = next((e for e in ENTORNOS if e == entorno_txt), None)
            if valido is None:
                problemas.append(f"{VAR_ENTORNO} debe ser uno de: {', '.join(ENTORNOS)}")
            else:
                entorno = valido

        origenes: tuple[str, ...] = ()
        if VAR_ORIGENES not in env:
            problemas.append(
                f"Falta la variable {VAR_ORIGENES} (direcciones de la app separadas por comas, sin comodines)"
            )
        else:
            origenes, errores = _validar_origenes(env[VAR_ORIGENES], entorno)
            problemas.extend(errores)

        supabase_url = env.get(VAR_SUPABASE_URL, "").strip().rstrip("/")
        local = entorno_txt in ("desarrollo", "prueba") and _URL_SUPABASE_LOCAL.match(supabase_url)
        if supabase_url and not _URL_SUPABASE.match(supabase_url) and not local:
            problemas.append(
                f"{VAR_SUPABASE_URL} debe ser https://<proyecto>.supabase.co "
                "(http://localhost solo fuera de producción)"
            )

        clave = env.get(VAR_CLAVE_PUBLICABLE, "").strip()
        if clave and not _CLAVE_PUBLICABLE.match(clave) and not _JWT.match(clave):
            problemas.append(f"{VAR_CLAVE_PUBLICABLE} debe ser la clave publicable del proyecto (sb_publishable_…)")

        nivel = env.get(VAR_NIVEL_REGISTRO, "INFO").strip().upper() or "INFO"
        if nivel not in NIVELES_REGISTRO:
            problemas.append(f"{VAR_NIVEL_REGISTRO} debe ser uno de: {', '.join(NIVELES_REGISTRO)}")

        verificar_txt = env.get(VAR_VERIFICAR_IDENTIDAD, "").strip().lower()
        verificar = verificar_txt in _VERDADEROS
        if verificar_txt not in _VERDADEROS + _FALSOS:
            problemas.append(f"{VAR_VERIFICAR_IDENTIDAD} debe ser 1 o 0 (solo desarrollo y prueba)")
        elif verificar and entorno == "produccion":
            problemas.append(f"{VAR_VERIFICAR_IDENTIDAD} no se permite en producción (solo desarrollo y prueba)")

        bd_url = env.get(VAR_BD_URL, "").strip()
        if bd_url and not _BD_URL.match(bd_url):
            problemas.append(f"{VAR_BD_URL} debe ser una dirección postgresql://usuario:clave@servidor:puerto/base")
        elif bd_url:
            problemas.extend(_problemas_del_cifrado(bd_url))
        problemas.extend(_problemas_de_proyectos(entorno_txt, supabase_url, bd_url))

        almacen_txt = env.get(VAR_ALMACEN_MODO, "").strip() or "apagado"
        almacen = next((m for m in MODOS_ALMACEN if m == almacen_txt), None)
        if almacen is None:
            problemas.append(f"{VAR_ALMACEN_MODO} debe ser uno de: {', '.join(MODOS_ALMACEN)}")
            almacen = "apagado"
        elif almacen == "supabase" and (not supabase_url or not clave):
            problemas.append(f"Con {VAR_ALMACEN_MODO}=supabase hacen falta {VAR_SUPABASE_URL} y {VAR_CLAVE_PUBLICABLE}")

        funciones_txt = env.get(VAR_FUNCIONES_MODO, "").strip() or "apagado"
        funciones = next((m for m in MODOS_FUNCIONES if m == funciones_txt), None)
        if funciones is None:
            problemas.append(f"{VAR_FUNCIONES_MODO} debe ser uno de: {', '.join(MODOS_FUNCIONES)}")
            funciones = "apagado"
        elif funciones == "supabase" and (not supabase_url or not clave):
            problemas.append(
                f"Con {VAR_FUNCIONES_MODO}=supabase hacen falta {VAR_SUPABASE_URL} y {VAR_CLAVE_PUBLICABLE}"
            )

        tope_txt = env.get(VAR_TOPE_CUERPO, "").strip()
        tope_cuerpo = TOPE_CUERPO_POR_DEFECTO
        if tope_txt:
            if tope_txt.isascii() and tope_txt.isdigit() and TOPE_CUERPO_MINIMO <= int(tope_txt) <= TOPE_CUERPO_MAXIMO:
                tope_cuerpo = int(tope_txt)
            else:
                problemas.append(
                    f"{VAR_TOPE_CUERPO} debe ser un número de bytes entre {TOPE_CUERPO_MINIMO} y {TOPE_CUERPO_MAXIMO}"
                )

        pool_min, error_min = _entero_en_rango(env, VAR_BD_POOL_MIN, BD_POOL_MIN_POR_DEFECTO, BD_POOL_MIN_RANGO)
        pool_max, error_max = _entero_en_rango(env, VAR_BD_POOL_MAX, BD_POOL_MAX_POR_DEFECTO, BD_POOL_MAX_RANGO)
        problemas.extend(e for e in (error_min, error_max) if e)
        if not error_min and not error_max and pool_min > pool_max:
            problemas.append(f"{VAR_BD_POOL_MIN} no puede ser mayor que {VAR_BD_POOL_MAX}")

        grupos_api, errores_grupos = _validar_grupos(env.get(VAR_GRUPOS_API, ""))
        problemas.extend(errores_grupos)
        problemas.extend(_problemas_del_grupo_sistema_cuentas(entorno, grupos_api, almacen, funciones))

        monitor, errores_monitor = _leer_monitor(env)
        problemas.extend(errores_monitor)

        limites, errores_limites = _leer_limites(env)
        problemas.extend(errores_limites)

        if problemas:
            raise ErrorConfiguracion(problemas)
        return cls(
            entorno=entorno,
            origenes_permitidos=origenes,
            supabase_url=supabase_url,
            clave_publicable=clave,
            nivel_registro=nivel,
            bd_verificar_identidad_por_sentencia=verificar,
            bd_url=bd_url,
            almacen_modo=almacen,
            funciones_modo=funciones,
            tope_cuerpo_bytes=tope_cuerpo,
            bd_pool_min=pool_min,
            bd_pool_max=pool_max,
            grupos_api=grupos_api,
            monitor=monitor,
            limites=limites,
        )


def _entero_en_rango(
    env: Mapping[str, str], variable: str, por_defecto: int, rango: tuple[int, int]
) -> tuple[int, str | None]:
    """Entero de una variable (vacía = ``por_defecto``) dentro de ``rango``; si no, el problema (sin el valor)."""
    texto = env.get(variable, "").strip()
    if not texto:
        return por_defecto, None
    minimo, maximo = rango
    if texto.isascii() and texto.isdigit() and minimo <= int(texto) <= maximo:
        return int(texto), None
    return por_defecto, f"{variable} debe ser un número entero entre {minimo} y {maximo}"


def _leer_monitor(env: Mapping[str, str]) -> tuple[ConfigMonitor | None, list[str]]:
    problemas: list[str] = []
    modo = env.get(VAR_MONITOR_MODO, "").strip() or "apagado"
    if modo not in MODOS_MONITOR:
        problemas.append(f"{VAR_MONITOR_MODO} debe ser uno de: {', '.join(MODOS_MONITOR)}")
    directorio = Path(env.get(VAR_MONITOR_DIRECTORIO, "").strip())
    if modo == "encendido" and not directorio.is_absolute():
        problemas.append(f"Con {VAR_MONITOR_MODO}=encendido hace falta {VAR_MONITOR_DIRECTORIO} (una ruta absoluta)")
    orden_txt = env.get(VAR_MONITOR_ENCENDIDO_EL, "").strip()
    encendido_el = _leer_encendido_el(orden_txt)
    por_defecto = asdict(ConfigMonitor(directorio=directorio))
    valores: dict[str, int] = {}
    for campo, (variable, minimo, maximo) in VARIABLES_DEL_MONITOR.items():
        valor, problema = _entero_en_rango(env, variable, por_defecto[campo], (minimo, maximo))
        valores[campo] = valor
        if problema:
            problemas.append(problema)
    if problemas or modo != "encendido":
        return None, problemas
    mal_escrita = bool(orden_txt) and encendido_el is None
    return ConfigMonitor(directorio=directorio, encendido_el=encendido_el, orden_mal_escrita=mal_escrita, **valores), []


def _leer_encendido_el(texto: str) -> datetime | None:
    """``None`` si está vacía o no se entiende. Una fecha mal escrita NO impide arrancar: el servidor anterior seguiría
    atendiendo con los grupos viejos, justo cuando alguien pudo estar apagando uno. Ante la duda, apagado."""
    with suppress(ValueError):  # p. ej. el 31 de noviembre
        if _FECHA_HORA.match(texto):
            return datetime.strptime(texto, "%Y-%m-%d %H:%M").replace(tzinfo=HORA_COLOMBIA)
    return None


def _problemas_del_cifrado(bd_url: str) -> list[str]:
    """H-7: fuera de este equipo la conexión va cifrada. Si la cadena no dice nada, lo exige ``core/bd.crear_pool``."""
    try:
        desactivado = leer_destino(bd_url).cifrado_desactivado
    except CadenaInvalida:
        return [f"{VAR_BD_URL} no se puede interpretar; revise que esté completa"]
    if desactivado:
        return [
            f"{VAR_BD_URL} permite una conexión sin cifrar: use sslmode=require (solo se admite en el mismo equipo)"
        ]
    return []


def _problemas_de_proyectos(entorno: str, supabase_url: str, bd_url: str) -> list[str]:
    """H-3: las sesiones, la base y el entorno deben ser del mismo lado. Un cruce deja a todos sin perfil (403) y la 3.0
    no vuelve a Supabase. Una base que no es de Supabase, o un proyecto nuevo, no se rechaza por su nombre."""
    problemas: list[str] = []
    de_la_base: frozenset[str] = frozenset()
    if bd_url:
        with suppress(CadenaInvalida):  # ya lo dijo el cifrado
            destino = leer_destino(bd_url)
            de_la_base = destino.proyectos
            if destino.de_supabase and not de_la_base:
                problemas.append(
                    f"{VAR_BD_URL} es de Supabase pero no dice de qué proyecto (usuario ce_app.<proyecto>)"
                )
    proyecto = proyecto_de_url(supabase_url) if _URL_SUPABASE.match(supabase_url) else ""
    if len(de_la_base) > 1:
        problemas.append(f"{VAR_BD_URL} nombra dos proyectos de Supabase distintos")
    elif proyecto and de_la_base and de_la_base != {proyecto}:
        problemas.append(f"{VAR_SUPABASE_URL} y {VAR_BD_URL} son de proyectos de Supabase distintos")
    elif de_la_base and _URL_SUPABASE_LOCAL.match(supabase_url):
        problemas.append(f"{VAR_SUPABASE_URL} es local y {VAR_BD_URL} es de un proyecto de Supabase")
    usados = de_la_base | {proyecto}
    if REF_PROYECTO_PRODUCCION in usados and entorno in ("desarrollo", "prueba"):
        problemas.append(f"El proyecto de producción exige {VAR_ENTORNO}=produccion")
    if REF_PROYECTO_PRUEBA in usados and entorno == "produccion":
        problemas.append(f"{VAR_ENTORNO}=produccion no admite el proyecto de prueba (control-entes-prueba)")
    return problemas


def _leer_limites(env: Mapping[str, str]) -> tuple[ConfigLimites, list[str]]:
    problemas: list[str] = []
    por_defecto = asdict(ConfigLimites())
    valores: dict[str, int] = {}
    for campo, (variable, minimo, maximo) in VARIABLES_DE_LIMITES.items():
        valores[campo], problema = _entero_en_rango(env, variable, por_defecto[campo], (minimo, maximo))
        if problema:
            problemas.append(problema)
    return ConfigLimites(**valores), problemas


def _problemas_del_grupo_sistema_cuentas(
    entorno: Entorno,
    grupos: tuple[tuple[GrupoApi, ModoGrupo], ...],
    almacen: ModoAlmacen,
    funciones: ModoFunciones,
) -> list[str]:
    """Grupo 4 (docs/backend/LISTO_GRUPO_SISTEMA_CUENTAS.md §2.1): en producción, ``sistema_cuentas`` encendido (en
    cualquier modo) exige las funciones del servidor y el almacén conectados. Sin ellos, cada copia, vista previa de
    avisos, lista de copias e invitación respondería 503 y la 3.0 volvería sola a Supabase apagando el módulo: el grupo
    parecería encendido sin estarlo. Así el servidor nuevo no arranca y Render mantiene el anterior (error visible)."""
    if entorno != "produccion" or not any(g == "sistema_cuentas" for g, _ in grupos):
        return []
    problemas: list[str] = []
    if funciones != "supabase":
        problemas.append(f"Con sistema_cuentas en {VAR_GRUPOS_API} hace falta {VAR_FUNCIONES_MODO}=supabase")
    if almacen != "supabase":
        problemas.append(f"Con sistema_cuentas en {VAR_GRUPOS_API} hace falta {VAR_ALMACEN_MODO}=supabase")
    return problemas


def _validar_grupos(texto: str) -> tuple[tuple[tuple[GrupoApi, ModoGrupo], ...], list[str]]:
    """``grupo:modo`` separados por comas; el modo es OBLIGATORIO (encender es una decisión consciente, P-24)."""
    grupos: list[tuple[GrupoApi, ModoGrupo]] = []
    problemas: list[str] = []
    for bruto in texto.split(","):
        parte = bruto.strip()
        if not parte:
            continue
        nombre, _, modo_txt = (x.strip() for x in parte.partition(":"))
        grupo = next((g for g in GRUPOS_API if g == nombre), None)
        modo = next((m for m in MODOS_GRUPO if m == modo_txt), None)
        if grupo is None or modo is None:
            problemas.append(
                f"{VAR_GRUPOS_API} admite grupo:modo con grupo en {', '.join(GRUPOS_API)} y modo en "
                f"{', '.join(MODOS_GRUPO)}"
            )
        elif any(g == grupo for g, _ in grupos):
            problemas.append(f"{VAR_GRUPOS_API} repite un grupo")
        else:
            grupos.append((grupo, modo))
    return tuple(grupos), problemas


def _validar_origenes(texto: str, entorno: Entorno) -> tuple[tuple[str, ...], list[str]]:
    origenes: list[str] = []
    problemas: list[str] = []
    for bruto in texto.split(","):
        origen = bruto.strip().rstrip("/")
        if not origen:
            continue
        if "*" in origen:
            problemas.append(f"{VAR_ORIGENES} no admite comodines (*)")
        elif _ORIGEN_HTTPS.match(origen) or (_ORIGEN_LOCAL.match(origen) and entorno != "produccion"):
            origenes.append(origen)
        else:
            problemas.append(
                f"{VAR_ORIGENES} trae una dirección no válida (https://…; http://localhost solo fuera de producción)"
            )
    return tuple(origenes), problemas


def _es_clave_secreta(valor: str) -> bool:
    """True si el valor es una clave de servicio: ``sb_secret_…``, el texto ``service_role`` o un JWT con ese rol."""
    v = valor.strip()
    if v.startswith("sb_secret_") or "service_role" in v.lower():
        return True
    coincide = _JWT.match(v)
    if coincide is None:
        return False
    carga = coincide.group(1)
    try:
        datos = json.loads(base64.urlsafe_b64decode(carga + "=" * (-len(carga) % 4)))
    except (binascii.Error, ValueError):
        return False
    return isinstance(datos, dict) and datos.get("role") == "service_role"


def _problemas_de_claves_secretas(env: Mapping[str, str]) -> list[str]:
    return [
        f"{nombre} contiene una clave secreta (service_role / sb_secret_): el backend no la acepta; "
        "use solo la clave publicable (sb_publishable_…)"
        for nombre, valor in sorted(env.items())
        if nombre.startswith(PREFIJO) and _es_clave_secreta(valor)
    ]
