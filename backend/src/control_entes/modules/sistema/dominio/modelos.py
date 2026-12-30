"""Tipos y reglas del módulo ``sistema`` (B-37; sin web ni base).

Los tipos siguen ``frontend/src/dominio/configuracion.ts`` (``ConfiguracionGeneral`` :6-18, ``ArchivoRespaldo`` :56-59,
``EventoSistema`` :60-68, ``CargaExcel`` :74-79 y ``VistaPreviaAvisos`` :80-87). Las reglas son COPIA de la 3.0, con
los mismos textos:

* ``validar_dias_rojo``: ``validarDiasRojo`` (``configuracion.ts:25-26``; check de ``01_schema.sql:18``);
* ``validar_copia_avisos``: ``validarCopiaAvisos`` (``configuracion.ts:28-36``);
* ``es_respaldo``: ``esRespaldo`` (``configuracion.ts:54``);
* ``kb_de``: ``kb ? Math.round(kb / 1024) : null`` (``frontend/src/datos/supabase/index.ts:913-914``);
* ``resultado_resumen``, ``vista_previa_de`` y ``respaldo_creado``: lo que la 3.0 toma de la respuesta de cada función
  (``index.ts:899-905``, ``:907-908`` y ``:921-923``).
"""

from __future__ import annotations

import math
import re
from dataclasses import dataclass
from typing import Any, Final, Protocol

# Columnas de public.config que la 3.0 conoce (configuracion.ts:6-18), en ese orden. Las de los scripts 14, 17 y 24
# pueden faltar si el script no se instaló (producción no tiene el 24); la respuesta solo lleva las que existen.
CAMPOS_CONFIGURACION: Final[tuple[str, ...]] = (
    "dias_rojo",
    "correo_disciplinario",
    "resumen_activo",
    "resumen_ultimo",
    "resumen_ultimo_detalle",
    "respaldo_ultimo",
    "respaldo_ultimo_detalle",
    "avisos_activo",
    "avisos_copia_correo",
    "avisos_ultimo",
    "avisos_ultimo_detalle",
    # Script 66: aviso de vencimiento de requerimientos (apagado y sin correo de Control Interno por defecto)
    "avisos_req_activo",
    "avisos_req_copia_ci",
    "avisos_req_ultimo",
    "avisos_req_ultimo_detalle",
    # Script 68: falso = el aviso de requerimientos va SOLO al enlace de Control Interno (Erika, 29-dic-2026)
    "avisos_req_a_dependencias",
    # Script 72: fecha del último resumen de cada 5 días a Control Interno (la escribe la función; Erika, 30-dic-2026)
    "avisos_req_ultimo_resumen",
    # Script 43: firmante por defecto de los planes (el Alcalde; decisión de Erika del 8-dic-2026)
    "firmante_planes_nombre",
    "firmante_planes_cargo",
)
# Sin fila (no debería pasar: 01_schema.sql:21 la crea), la 3.0 usa estos valores (index.ts:883).
CONFIGURACION_POR_DEFECTO: Final[dict[str, object]] = {"dias_rojo": 5, "correo_disciplinario": ""}

# Textos de la 3.0 (configuracion.ts:26 y :34).
MENSAJE_DIAS: Final = "Los días deben estar entre 1 y 30"
MENSAJE_COPIA: Final = "El correo de copia a Control Interno debe ser @cali.gov.co"
# Texto de la 3.0 (configuracion.ts, validarCopiaControlInterno; script 66)
MENSAJE_COPIA_CI: Final = "El correo del enlace de Control Interno debe ser @cali.gov.co"
MENSAJE_SIN_CAMBIOS: Final = "No hay cambios para guardar."
# Textos de la 3.0 (configuracion.ts, validarFirmantePlanes; script 43)
MENSAJE_FIRMANTE_NOMBRE: Final = "El nombre del Alcalde debe tener al menos 5 caracteres"
MENSAJE_FIRMANTE_CARGO: Final = "Indique el cargo de quien firma los planes"
MENSAJE_FIRMANTE_LARGO: Final = "El nombre y el cargo admiten hasta 200 caracteres"
MENSAJE_SIN_PERMISO_CONFIG: Final = "No tiene permiso para editar la configuración."
MENSAJE_FALTA_SCRIPT: Final = "Esa opción todavía no está instalada en la base de datos (falta ejecutar su script)."
MENSAJE_EVENTO_NO_EXISTE: Final = "El evento no existe o no tiene permiso para verlo."
MENSAJE_RESPALDO_NO_EXISTE: Final = "La copia no existe o no tiene permiso para verla."
# El resumen de prueba con errores de correo (index.ts:901-902).
PREFIJO_ERROR_CORREO: Final = "el servidor de correo respondió: "

# fullmatch: en Python «$» acepta un salto de línea final y en JavaScript no. El «.» de JavaScript no acepta los
# saltos de línea (LF y CR) ni U+2028 y U+2029.
_CORREO_CALI: Final = re.compile(r"[a-z0-9._%+-]+@cali\.gov\.co")
_ES_RESPALDO: Final = re.compile(r"respaldo_[^\n\r\u2028\u2029]*\.json\.gz")
# Nombre que el backend acepta para pedir el enlace: el de la función (respaldo_AAAA-MM-DD_HHMM.json.gz,
# respaldo/index.ts:142) con caracteres seguros para la dirección; un subconjunto de esRespaldo.
_NOMBRE_RESPALDO: Final = re.compile(r"respaldo_[A-Za-z0-9._-]{0,100}\.json\.gz")

# Depósito y tiempos (index.ts:906-925): las 20 copias más recientes y un enlace de 2 minutos.
DEPOSITO_RESPALDOS: Final = "respaldos"
LIMITE_RESPALDOS: Final = 20
SEGUNDOS_ENLACE_RESPALDO: Final = 120
# Salud del sistema: 20 eventos (index.ts:934); últimas cargas: 5 (index.ts:949).
LIMITE_EVENTOS: Final = 20
LIMITE_CARGAS: Final = 5

# Funciones del servidor que usa este módulo (supabase/functions/) y el cuerpo que les manda la 3.0.
FUNCION_RESUMEN: Final = "resumen-semanal"
CUERPO_RESUMEN: Final[dict[str, object]] = {"prueba": True}  # index.ts:899
FUNCION_AVISOS: Final = "avisos-planes"
CUERPO_AVISOS: Final[dict[str, object]] = {"vista_previa": True}  # index.ts:907
FUNCION_AVISOS_REQ: Final = "avisos-requerimientos"  # script 66
CUERPO_AVISOS_REQ: Final[dict[str, object]] = {"vista_previa": True}
FUNCION_RESPALDO: Final = "respaldo"
CUERPO_RESPALDO: Final[dict[str, object]] = {}  # index.ts:921


def validar_dias_rojo(dias: int) -> str | None:
    return None if 1 <= dias <= 30 else MENSAJE_DIAS


def validar_copia_avisos(copia: str) -> tuple[str, str | None]:
    """(copia limpia, error). Vacía o un correo @cali.gov.co en minúsculas."""
    c = copia.strip().lower()
    return c, (MENSAJE_COPIA if c and not _CORREO_CALI.fullmatch(c) else None)


def validar_copia_control_interno(copia: str) -> tuple[str, str | None]:
    """``validarCopiaControlInterno`` (script 66): vacía o un correo @cali.gov.co en minúsculas."""
    c = copia.strip().lower()
    return c, (MENSAJE_COPIA_CI if c and not _CORREO_CALI.fullmatch(c) else None)


def es_respaldo(nombre: str) -> bool:
    return bool(_ES_RESPALDO.fullmatch(nombre))


def nombre_respaldo_valido(nombre: str) -> bool:
    return bool(_NOMBRE_RESPALDO.fullmatch(nombre))


def kb_de(tamano: int | None) -> int | None:
    """``kb ? Math.round(kb / 1024) : null``: 0 o sin tamaño → ``None``; redondeo hacia arriba en .5 (Math.round)."""
    if not tamano:
        return None
    return math.floor(tamano / 1024 + 0.5)


@dataclass(frozen=True, slots=True)
class CambiosConfiguracion:
    """Lo que se quiere guardar (``guardar(c: Partial<ConfiguracionGeneral>)``, contratos :286-287). ``None`` = no se
    envió. Solo los campos que la 3.0 edita (``PantallaConfiguracion.tsx:46``, ``:101`` y ``:174``)."""

    dias_rojo: int | None = None
    correo_disciplinario: str | None = None
    resumen_activo: bool | None = None
    avisos_activo: bool | None = None
    avisos_copia_correo: str | None = None
    firmante_planes_nombre: str | None = None
    firmante_planes_cargo: str | None = None
    # Script 66 (al final: los que construyen por posición no cambian)
    avisos_req_activo: bool | None = None
    avisos_req_copia_ci: str | None = None
    # Script 68 (al final, por la misma razón)
    avisos_req_a_dependencias: bool | None = None

    def vacio(self) -> bool:
        return all(
            v is None
            for v in (
                self.dias_rojo,
                self.correo_disciplinario,
                self.resumen_activo,
                self.avisos_activo,
                self.avisos_copia_correo,
                self.firmante_planes_nombre,
                self.firmante_planes_cargo,
                self.avisos_req_activo,
                self.avisos_req_copia_ci,
                self.avisos_req_a_dependencias,
            )
        )


def limpiar_cambios(c: CambiosConfiguracion) -> tuple[CambiosConfiguracion, str | None]:
    """Las revisiones de la pantalla (saveCfg y guardarAvisos de la 2.x), repetidas en el servidor."""
    if c.vacio():
        return c, MENSAJE_SIN_CAMBIOS
    if c.dias_rojo is not None and (error := validar_dias_rojo(c.dias_rojo)):
        return c, error
    copia = c.avisos_copia_correo
    if copia is not None:
        copia, error = validar_copia_avisos(copia)
        if error:
            return c, error
    copia_ci = c.avisos_req_copia_ci
    if copia_ci is not None:
        copia_ci, error = validar_copia_control_interno(copia_ci)
        if error:
            return c, error
    correo = c.correo_disciplinario.strip() if c.correo_disciplinario is not None else None
    nombre = c.firmante_planes_nombre.strip() if c.firmante_planes_nombre is not None else None
    cargo = c.firmante_planes_cargo.strip() if c.firmante_planes_cargo is not None else None
    if error := validar_firmante_planes(nombre, cargo):
        return c, error
    return (
        CambiosConfiguracion(
            c.dias_rojo,
            correo,
            c.resumen_activo,
            c.avisos_activo,
            copia,
            nombre,
            cargo,
            c.avisos_req_activo,
            copia_ci,
            c.avisos_req_a_dependencias,
        ),
        None,
    )


def validar_firmante_planes(nombre: str | None, cargo: str | None) -> str | None:
    """``validarFirmantePlanes`` de la 3.0 (script 43): el nombre es vacío (sin configurar) o de 5 a 200 caracteres; el
    cargo, de 3 a 200. ``None`` = no se envió. Recibe los textos ya sin espacios al principio y al final."""
    if nombre and len(nombre) < 5:  # mismo límite que la base (43) y la 3.0
        return MENSAJE_FIRMANTE_NOMBRE
    if cargo is not None and len(cargo) < 3:
        return MENSAJE_FIRMANTE_CARGO
    if len(nombre or "") > 200 or len(cargo or "") > 200:
        return MENSAJE_FIRMANTE_LARGO
    return None


@dataclass(frozen=True, slots=True)
class EventoSistema:
    id: int
    created_at: str
    origen: str
    nivel: str
    mensaje: str
    detalle: Any
    usuario: str | None


@dataclass(frozen=True, slots=True)
class CargaExcel:
    created_at: str
    vigencias: list[int] | None
    registros: int
    usuario: str


@dataclass(frozen=True, slots=True)
class ArchivoRespaldo:
    nombre: str
    kb: int | None


@dataclass(frozen=True, slots=True)
class ObjetoRespaldo:
    """Lo que lista el almacén: nombre y tamaño en bytes (``None`` si Storage no lo da)."""

    nombre: str
    tamano: int | None


@dataclass(frozen=True, slots=True)
class DependenciaAviso:
    dependencia: str
    previo: int
    atraso: int
    correo: str


@dataclass(frozen=True, slots=True)
class VistaPreviaAvisos:
    hoy: str
    dia_habil: bool
    activo: bool
    copia: str
    sin_dependencia: int
    dependencias: list[DependenciaAviso]


@dataclass(frozen=True, slots=True)
class DependenciaAvisoRequerimientos:
    dependencia: str
    previo: int
    vencido: int
    correo: str


@dataclass(frozen=True, slots=True)
class VistaPreviaAvisosRequerimientos:
    """``VistaPreviaAvisosRequerimientos`` (frontend/src/dominio/configuracion.ts; script 66)."""

    hoy: str
    dia_habil: bool
    activo: bool
    copia_ci: str
    copia_ci_requerimientos: int
    administradores: list[str]
    sin_dependencia: int
    dependencias: list[DependenciaAvisoRequerimientos]
    # Script 68: si hoy se envía también a las dependencias (false = solo al enlace de Control Interno) y si la columna
    # existe en la base. None = la función desplegada es anterior al 68 y no lo dice.
    a_dependencias: bool | None = None
    columna_68: bool | None = None
    # Scripts 69 y 72 (resumen cada 5 días a Control Interno, Erika 30-dic-2026): lo que llevaría el resumen (vencidos y
    # ya respondidos), si hoy toca, cuándo es el próximo, cuál fue el último y si la columna del 72 existe. None = la
    # función desplegada no lo dice.
    copia_ci_vencidos: int | None = None
    copia_ci_respondidos: int | None = None
    dia_resumen: bool | None = None
    proximo_resumen: str | None = None
    ultimo_resumen: str | None = None
    columna_72: bool | None = None


@dataclass(frozen=True, slots=True)
class ResultadoResumen:
    """``enviados`` o, si el servidor de correo rechazó el envío, el texto que muestra la 3.0 (index.ts:901-902)."""

    enviados: int
    error_correo: str | None


@dataclass(frozen=True, slots=True)
class RespaldoCreado:
    registros: int
    kb: int


def _numero(valor: object) -> int:
    """``Number(x ?? 0)`` para los números que responden las funciones; lo que no es número cuenta como 0."""
    if isinstance(valor, bool) or not isinstance(valor, int | float) or not math.isfinite(valor):
        return 0
    return int(valor)


def resultado_resumen(datos: dict[str, Any]) -> ResultadoResumen:
    """``probarResumen`` (index.ts:898-904): ``errores[0]`` con el prefijo, o ``enviados``."""
    errores = datos.get("errores")
    if isinstance(errores, list) and errores:
        return ResultadoResumen(0, (PREFIJO_ERROR_CORREO + str(errores[0]))[:500])
    return ResultadoResumen(_numero(datos.get("enviados", 0)), None)


def respaldo_creado(datos: dict[str, Any]) -> RespaldoCreado:
    """``crearRespaldo`` (index.ts:920-923)."""
    return RespaldoCreado(_numero(datos.get("registros", 0)), _numero(datos.get("kb", 0)))


def _entero(valor: object) -> int | None:
    return valor if isinstance(valor, int) and not isinstance(valor, bool) else None


def vista_previa_de(datos: dict[str, Any]) -> VistaPreviaAvisos | None:
    """Los campos de ``VistaPreviaAvisos`` (configuracion.ts:80-87) de la respuesta de ``avisos-planes``
    (``avisos-planes/index.ts:98-106``). ``None`` si la respuesta no tiene esa forma (la 3.0 la usaría sin revisar)."""
    hoy, dia_habil, activo, copia = datos.get("hoy"), datos.get("dia_habil"), datos.get("activo"), datos.get("copia")
    sin_dependencia = _entero(datos.get("sin_dependencia"))
    lista = datos.get("dependencias")
    if not (
        isinstance(hoy, str)
        and isinstance(dia_habil, bool)
        and isinstance(activo, bool)
        and isinstance(copia, str)
        and sin_dependencia is not None
        and isinstance(lista, list)
    ):
        return None
    dependencias: list[DependenciaAviso] = []
    for d in lista:
        if not isinstance(d, dict):
            return None
        nombre, correo = d.get("dependencia"), d.get("correo")
        previo, atraso = _entero(d.get("previo")), _entero(d.get("atraso"))
        if not (isinstance(nombre, str) and isinstance(correo, str) and previo is not None and atraso is not None):
            return None
        dependencias.append(DependenciaAviso(nombre, previo, atraso, correo))
    return VistaPreviaAvisos(hoy, dia_habil, activo, copia, sin_dependencia, dependencias)


def vista_previa_requerimientos_de(datos: dict[str, Any]) -> VistaPreviaAvisosRequerimientos | None:
    """Los campos de ``VistaPreviaAvisosRequerimientos`` de la respuesta de ``avisos-requerimientos``
    (``supabase/functions/avisos-requerimientos/index.ts``, vista previa). ``None`` si no tiene esa forma."""
    hoy, dia_habil, activo, copia_ci = (
        datos.get("hoy"),
        datos.get("dia_habil"),
        datos.get("activo"),
        datos.get("copia_ci"),
    )
    n_copia, sin_dependencia = _entero(datos.get("copia_ci_requerimientos")), _entero(datos.get("sin_dependencia"))
    admins, lista = datos.get("administradores"), datos.get("dependencias")
    if not (
        isinstance(hoy, str)
        and isinstance(dia_habil, bool)
        and isinstance(activo, bool)
        and isinstance(copia_ci, str)
        and n_copia is not None
        and sin_dependencia is not None
        and isinstance(admins, list)
        and all(isinstance(a, str) for a in admins)
        and isinstance(lista, list)
    ):
        return None
    dependencias: list[DependenciaAvisoRequerimientos] = []
    for d in lista:
        if not isinstance(d, dict):
            return None
        nombre, correo = d.get("dependencia"), d.get("correo")
        previo, vencido = _entero(d.get("previo")), _entero(d.get("vencido"))
        if not (isinstance(nombre, str) and isinstance(correo, str) and previo is not None and vencido is not None):
            return None
        dependencias.append(DependenciaAvisoRequerimientos(nombre, previo, vencido, correo))
    a_dependencias, columna_68 = datos.get("a_dependencias"), datos.get("columna_68")
    dia_resumen, columna_72 = datos.get("dia_resumen"), datos.get("columna_72")
    proximo, ultimo = datos.get("proximo_resumen"), datos.get("ultimo_resumen")
    return VistaPreviaAvisosRequerimientos(
        hoy,
        dia_habil,
        activo,
        copia_ci,
        n_copia,
        list(admins),
        sin_dependencia,
        dependencias,
        a_dependencias if isinstance(a_dependencias, bool) else None,
        columna_68 if isinstance(columna_68, bool) else None,
        _entero(datos.get("copia_ci_vencidos")),
        _entero(datos.get("copia_ci_respondidos")),
        dia_resumen if isinstance(dia_resumen, bool) else None,
        proximo if isinstance(proximo, str) else None,
        ultimo if isinstance(ultimo, str) else None,
        columna_72 if isinstance(columna_72, bool) else None,
    )


# --- Puertos (los implementa la infraestructura) -----------------------------------------------------------------


class RepositorioSistema(Protocol):
    async def configuracion(self) -> dict[str, object]: ...

    async def guardar_configuracion(self, cambios: CambiosConfiguracion) -> None: ...

    async def registrar_error(self, mensaje: str, detalle: dict[str, Any]) -> None: ...

    async def eventos(self) -> list[EventoSistema]: ...

    async def marcar_revisado(self, evento_id: int) -> None: ...

    async def ultimas_cargas(self) -> list[CargaExcel] | None: ...


class FuncionesSistema(Protocol):
    """Las funciones del servidor, ya traducidas (la infraestructura reenvía con el token del usuario)."""

    async def probar_resumen(self) -> ResultadoResumen: ...

    async def vista_previa_avisos(self) -> VistaPreviaAvisos: ...

    async def vista_previa_avisos_requerimientos(self) -> VistaPreviaAvisosRequerimientos: ...

    async def crear_respaldo(self) -> RespaldoCreado: ...


class RespaldosGuardados(Protocol):
    async def listar(self, limite: int) -> list[ObjetoRespaldo]: ...

    async def enlace(self, nombre: str) -> str: ...
