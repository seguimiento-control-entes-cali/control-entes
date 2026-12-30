"""Tipos y reglas del módulo ``requerimientos`` (B-35; sin web ni base).

Los campos siguen ``Requerimiento`` de la 3.0 (``frontend/src/dominio/requerimientos.ts:8-26``, fila de
``public.v_requerimientos``) y el contrato ``RepositorioRequerimientos`` (``frontend/src/datos/contratos/index.ts:
235-262``). Las reglas puras son COPIA de la 3.0, con los mismos textos y en el mismo orden:

* ``ruta_soporte``: ``rutaSoporte`` (``requerimientos.ts:207-215``, ``closeReq`` de la 2.x);
* ``validar_nuevo``: ``validarNuevo`` (``requerimientos.ts:150-164``) sin la revisión de «radicado ya existe en esta
  vigencia», que aquí hace la base (índice único ``requerimientos_radicado_app_unq``, ``12_operativo_desde_historico
  .sql:27-28``) para todas las vigencias;
* ``validar_cierre``: ``validarCarga`` (``requerimientos.ts:178-201``). «ORFEO repetido» se mira en la base, entre los
  requerimientos que la cuenta puede ver (la 3.0 mira la lista de la vigencia cargada, ``orfeoRepetido``, :203-205).

La paridad con el TypeScript se comprueba con ``tests/unit/paridad_requerimientos.json`` (lo genera
``tests/unit/generar_paridad_requerimientos.mjs`` desde el código de la 3.0).
"""

from __future__ import annotations

import hashlib
import re
import unicodedata
from dataclasses import dataclass
from datetime import date
from typing import Final, Literal, Protocol

# Depósito privado de los PDF (01_schema.sql:389-391) y su límite, el mismo de la pantalla (requerimientos.ts:200).
DEPOSITO_SOPORTES: Final = "soportes"
TIPO_PDF: Final = "application/pdf"
TAMANO_MAXIMO_SOPORTE: Final = 10 * 1024 * 1024
# Enlace temporal del PDF: 5 minutos, como createSignedUrl(path, 300) (frontend/src/datos/supabase/index.ts:1064).
SEGUNDOS_ENLACE: Final = 300
# Canales del escalamiento (check de alertas_log.canal, 01_schema.sql:143; contrato index.ts:258).
Canal = Literal["registro", "whatsapp", "correo", "disciplinario"]
CANALES: Final[tuple[Canal, ...]] = ("registro", "whatsapp", "correo", "disciplinario")
# Estados del requerimiento (check de requerimientos.estado, 01_schema.sql:98; dominio/requerimientos.ts:17).
Estado = Literal["abierto", "cerrado"]


def estado_de(valor: object) -> Estado:
    """Convierte el texto de la base en ``Estado``; otro valor es un error del esquema, no del usuario."""
    if valor == "abierto":
        return "abierto"
    if valor == "cerrado":
        return "cerrado"
    raise ValueError(f"estado desconocido: {valor!r}")


# Formatos aceptados del radicado de entrada (decisión de Erika del 20-dic-2026), iguales a FORMATOS_RADICADO de
# frontend/src/dominio/requerimientos.ts: (patrón, ejemplo con la vigencia). La base los exige además en la restricción
# requerimientos_radicado_fmt (supabase/12_operativo_desde_historico.sql:24-25), que hoy acepta solo el primero.
FORMATOS_RADICADO: Final = (
    (re.compile(r"^[0-9]{4}[A-Z]{2}[0-9]{4,10}$"), "{v}EE004812"),
    (re.compile(r"^E-[0-9]{4}-[0-9]{6}$"), "E-{v}-123456"),
    (re.compile(r"^[0-9]{16}$"), "16 dígitos seguidos"),
)


def radicado_valido(radicado: str) -> bool:
    """``radicadoValido`` de la 3.0: el radicado (ya sin espacios y en mayúsculas) tiene un formato aceptado."""
    return any(rx.match(radicado) for rx, _ in FORMATOS_RADICADO)


def ejemplos_radicado(vigencia: int) -> str:
    """``ejemplosRadicado`` de la 3.0: «2026EE004812, E-2026-123456 o 16 dígitos seguidos»."""
    e = [ejemplo.format(v=vigencia) for _, ejemplo in FORMATOS_RADICADO]
    return e[0] if len(e) < 2 else ", ".join(e[:-1]) + " o " + e[-1]


RX_ORFEO: Final = re.compile(r"^[0-9]{10,20}$")  # requerimientos.ts:189 (= cerrar_requerimiento, 22:108)
# La fecha del cierre llega como texto y ``date.fromisoformat`` también acepta «20250101» y «2025-W01-1»: no se ordenan
# como texto igual que AAAA-MM-DD y esquivarían las comparaciones de ``validar_cierre`` (con el PDF ya subido).
RX_FECHA_ISO: Final = re.compile(r"[0-9]{4}-[0-9]{2}-[0-9]{2}")
_DIACRITICOS: Final = re.compile("[̀-ͯ]")
_NO_SEGURO: Final = re.compile(r"[^A-Za-z0-9._-]+")

# Textos de la 3.0 (requerimientos.ts:157-162 y :189-200).
MENSAJE_ASUNTO: Final = "Escribe el asunto del requerimiento"
MENSAJE_FECHAS: Final = "Completa las fechas"
MENSAJE_LIMITE: Final = "La fecha límite no puede ser anterior a la radicación"
MENSAJE_ORFEO_FORMATO: Final = "El radicado ORFEO debe tener entre 10 y 20 dígitos"
MENSAJE_ORFEO_REPETIDO: Final = "Este radicado ORFEO ya está asociado a otro requerimiento"
MENSAJE_SIN_FECHA: Final = "Indica la fecha de envío"
MENSAJE_FECHA_FUTURA: Final = "La fecha de envío no puede ser futura"
MENSAJE_FECHA_ANTERIOR: Final = "La fecha de envío no puede ser anterior a la radicación"
MENSAJE_SIN_PDF: Final = "Adjunta el soporte en PDF"
MENSAJE_NO_PDF: Final = "El soporte debe ser un archivo PDF"
MENSAJE_PDF_GRANDE: Final = "El PDF supera los 10 MB"
MENSAJE_PDF_INVALIDO: Final = "El archivo no parece ser un PDF válido"
# Textos de la base (cerrar_requerimiento, 22:103-107, igual en 39 y 47) y de errorRequerimiento de la 3.0
# (index.ts:96-106).
MENSAJE_NO_EXISTE: Final = "El requerimiento no existe"
MENSAJE_YA_CERRADO: Final = "El requerimiento ya está cerrado"
MENSAJE_SIN_PERMISO: Final = "Tu rol no tiene permiso para esta operación"
MENSAJE_RADICADO_REPETIDO: Final = "Ese radicado ya existe en el sistema"
MENSAJE_ORFEO_REGISTRADO: Final = "Ese radicado ORFEO ya fue registrado en otro requerimiento"
# Textos propios del backend (la 3.0 mostraría el texto de PostgreSQL en inglés).
MENSAJE_FECHA_INVALIDA: Final = "La fecha de envío no es una fecha válida (AAAA-MM-DD)"
MENSAJE_LLAVE: Final = "El ente o la dependencia no existe"
MENSAJE_RUTA_INVALIDA: Final = "La ruta del soporte no es válida"
MENSAJE_ARCHIVO_NO_EXISTE: Final = "El archivo no existe o no tiene permiso para verlo."

MENSAJES_DE_RESTRICCION: Final[dict[str, str]] = {
    # Índice único de los radicados creados en la app (12:27-28) y el de antes del 12 (01:108); ORFEO único (01:109).
    "requerimientos_radicado_app_unq": MENSAJE_RADICADO_REPETIDO,
    "requerimientos_radicado_unq": MENSAJE_RADICADO_REPETIDO,
    "requerimientos_orfeo_unq": MENSAJE_ORFEO_REGISTRADO,
    # check de las columnas (01:95 sin nombre: PostgreSQL lo llama requerimientos_asunto_check; 01:111; 12:22-23).
    "requerimientos_asunto_check": MENSAJE_ASUNTO,
    "requerimientos_limite_ok": MENSAJE_LIMITE,
}


@dataclass(frozen=True, slots=True)
class Requerimiento:
    """Fila de ``v_requerimientos`` con los campos del contrato (fechas en ``AAAA-MM-DD``; ``escalado_at`` ISO 8601)."""

    id: str
    radicado: str
    vigencia: int
    ente_id: int
    dependencia_id: int
    asunto: str
    fecha_radicacion: str
    fecha_limite: str
    estado: Estado
    orfeo_salida: str | None
    fecha_cierre: str | None
    soporte_path: str | None
    soporte_hash: str | None
    escalado_at: str | None
    ente: str | None
    ente_sigla: str | None
    dependencia: str | None


@dataclass(frozen=True, slots=True)
class NuevoRequerimiento:
    """Lo que manda ``crear`` (``contratos/index.ts:239-247``)."""

    radicado: str
    vigencia: int
    ente_id: int
    dependencia_id: int
    asunto: str
    fecha_radicacion: date | None
    fecha_limite: date | None


@dataclass(frozen=True, slots=True)
class DatosParaCierre:
    """Lo que el backend lee de la base, como el usuario, antes de subir el PDF."""

    radicado: str
    vigencia: int
    estado: str
    fecha_radicacion: str  # AAAA-MM-DD
    hoy: str  # public.hoy_colombia() (22_fecha_colombia.sql), AAAA-MM-DD
    orfeo_repetido: bool


@dataclass(frozen=True, slots=True)
class SoporteRecibido:
    """El PDF que llegó en la petición (``tipo`` = la cabecera ``Content-Type`` sin parámetros)."""

    contenido: bytes
    tipo: str


@dataclass(frozen=True, slots=True)
class Correccion:
    """Lo que manda ``corregir`` (contrato de la 3.0, ``frontend/src/datos/contratos/index.ts``; script 62): los siete
    datos corregibles con su valor NUEVO (todos, aunque no cambien) y el motivo."""

    radicado: str
    ente_id: int
    dependencia_id: int
    asunto: str
    fecha_radicacion: date | None
    fecha_limite: date | None
    motivo: str


# Límites del motivo de una corrección: los mismos de la base (``corregir_requerimiento``, script 62) y de la 3.0
# (``validarCorreccion``, frontend/src/dominio/requerimientos.ts).
MOTIVO_MINIMO: Final = 10
MOTIVO_MAXIMO: Final = 1000
MENSAJE_MOTIVO: Final = "Escriba el motivo de la corrección (mínimo 10 caracteres)."
MENSAJE_MOTIVO_LARGO: Final = "El motivo de la corrección admite hasta 1000 caracteres."


MENSAJE_DEL_EXCEL: Final = "Este requerimiento viene del Excel de control: corríjalo en el Excel y vuelva a cargarlo."
MENSAJE_SIN_CAMBIOS: Final = "No hay cambios para guardar."


@dataclass(frozen=True, slots=True)
class DatosParaCorregir:
    """Los datos ACTUALES del requerimiento que el backend lee de la base, como el usuario (``req_read``)."""

    radicado: str
    vigencia: int
    ente_id: int
    dependencia_id: int
    asunto: str
    fecha_radicacion: date | None
    fecha_limite: date | None


def validar_correccion(c: Correccion, antes: DatosParaCorregir) -> str | None:
    """``validarCorreccion`` de la 3.0 (mismo orden y textos): que sea uno registrado en la app (radicado actual con
    formato; uno fuera de formato viene del Excel, script 61), las revisiones de ``validar_nuevo`` con la vigencia del
    requerimiento, que haya algún cambio y el motivo. Que el radicado no se repita, la dependencia activa, la fecha no
    futura y el requerimiento del Excel con radicado de formato válido los revisa la base (script 62), con su texto."""
    if not radicado_valido(antes.radicado):
        return MENSAJE_DEL_EXCEL
    error = validar_nuevo(
        NuevoRequerimiento(
            radicado=c.radicado,
            vigencia=antes.vigencia,
            ente_id=c.ente_id,
            dependencia_id=c.dependencia_id,
            asunto=c.asunto,
            fecha_radicacion=c.fecha_radicacion,
            fecha_limite=c.fecha_limite,
        )
    )
    if error:
        return error
    igual = (
        c.radicado.strip().upper() == antes.radicado
        and c.ente_id == antes.ente_id
        and c.dependencia_id == antes.dependencia_id
        and c.asunto.strip() == antes.asunto
        and c.fecha_radicacion == antes.fecha_radicacion
        and c.fecha_limite == antes.fecha_limite
    )
    if igual:
        return MENSAJE_SIN_CAMBIOS
    motivo = c.motivo.strip()
    if len(motivo) < MOTIVO_MINIMO:
        return MENSAJE_MOTIVO
    if len(motivo) > MOTIVO_MAXIMO:
        return MENSAJE_MOTIVO_LARGO
    return None


# Reabrir un requerimiento cerrado por error (script 63; decisión de Erika del 27-dic-2026): mismos límites del motivo
# que la base (``reabrir_requerimiento``) y la 3.0 (``validarReapertura``, frontend/src/dominio/requerimientos.ts).
MENSAJE_MOTIVO_REAPERTURA: Final = "Escriba el motivo de la reapertura (mínimo 10 caracteres)."
MENSAJE_MOTIVO_REAPERTURA_LARGO: Final = "El motivo de la reapertura admite hasta 1000 caracteres."
MENSAJE_NO_CERRADO: Final = "Este requerimiento no está cerrado: no hay nada que reabrir."


def validar_motivo_reapertura(motivo: str) -> str | None:
    """La primera revisión de ``validarReapertura`` de la 3.0 (mismo texto): el motivo, sin contar los espacios de los
    lados, de 10 a 1000 caracteres. Va ANTES de leer el requerimiento, en el orden de la base (script 63)."""
    m = motivo.strip()
    if len(m) < MOTIVO_MINIMO:
        return MENSAJE_MOTIVO_REAPERTURA
    if len(m) > MOTIVO_MAXIMO:
        return MENSAJE_MOTIVO_REAPERTURA_LARGO
    return None


def validar_reapertura(motivo: str, estado: str) -> str | None:
    """``validarReapertura`` de la 3.0 (mismo orden y textos): el motivo y que el requerimiento esté cerrado."""
    return validar_motivo_reapertura(motivo) or (None if estado == "cerrado" else MENSAJE_NO_CERRADO)


# Cerrar con el radicado ORFEO de respuesta, sin PDF (script 70; decisión de Erika del 29-dic-2026): mismos límites del
# motivo que la base (``cerrar_con_orfeo``) y la 3.0 (``validarMotivoCierreOrfeo``,
# frontend/src/dominio/cierre-orfeo.ts).
# Qué se puede cerrar y por qué no lo decide la base (``revisar_cierre_orfeo``): aquí solo se revisa el motivo antes de
# escribir, como la pantalla.
MENSAJE_MOTIVO_CIERRE_ORFEO: Final = "Escriba el motivo del cierre con ORFEO (mínimo 10 caracteres)."
MENSAJE_MOTIVO_CIERRE_ORFEO_LARGO: Final = "El motivo del cierre con ORFEO admite hasta 1000 caracteres."
MAXIMO_LINEAS_ORFEO: Final = 200


def validar_motivo_cierre_orfeo(motivo: str) -> str | None:
    """``validarMotivoCierreOrfeo`` de la 3.0 (mismo texto): el motivo, sin contar los espacios de los lados, de 10 a
    1000 caracteres."""
    m = motivo.strip()
    if len(m) < MOTIVO_MINIMO:
        return MENSAJE_MOTIVO_CIERRE_ORFEO
    if len(m) > MOTIVO_MAXIMO:
        return MENSAJE_MOTIVO_CIERRE_ORFEO_LARGO
    return None


class RepositorioRequerimientos(Protocol):
    async def lista(self, vigencia: int) -> list[Requerimiento]: ...

    async def crear(self, nuevo: NuevoRequerimiento) -> str: ...

    async def datos_para_cierre(self, requerimiento_id: str, orfeo: str) -> DatosParaCierre | None: ...

    async def cerrar(self, requerimiento_id: str, orfeo: str, fecha: date, ruta: str, huella: str) -> None:
        """``cerrar_requerimiento`` (scripts 22, 36, 39 y, si está instalado, 47). Si la base lo rechaza, lanza un
        error de negocio (``shared/errores.py``)."""
        ...

    async def escalar(self, requerimiento_id: str, canal: Canal) -> None: ...

    async def para_corregir(self, requerimiento_id: str) -> DatosParaCorregir | None:
        """Los datos actuales del requerimiento si la cuenta lo ve (``req_read``); ``None`` si no."""
        ...

    async def corregir(self, requerimiento_id: str, correccion: Correccion) -> None:
        """``corregir_requerimiento`` (script 62). Si la base lo rechaza, lanza un error de negocio."""
        ...

    async def estado_actual(self, requerimiento_id: str) -> str | None:
        """El estado del requerimiento si la cuenta lo ve (``req_read``); ``None`` si no."""
        ...

    async def reabrir(self, requerimiento_id: str, motivo: str) -> None:
        """``reabrir_requerimiento`` (script 63). Si la base lo rechaza, lanza un error de negocio."""
        ...

    async def revisar_cierre_orfeo(self, lineas: list[dict[str, str]]) -> dict[str, object]:
        """``revisar_cierre_orfeo`` (script 70, solo lee): el resultado de la base tal cual."""
        ...

    async def cerrar_con_orfeo(self, lineas: list[dict[str, str]], motivo: str) -> dict[str, object]:
        """``cerrar_con_orfeo`` (script 70, todo o nada). Si la base lo rechaza, lanza un error de negocio."""
        ...

    async def solicitar_revision_orfeo(self) -> dict[str, object]:
        """``solicitar_revision_orfeo`` (script 71): la solicitud en cola (nueva o la que ya había)."""
        ...

    async def ultima_solicitud_orfeo(self) -> dict[str, object] | None:
        """La última fila de ``orfeo_solicitudes`` que la política deja ver (script 71), o ``None``."""
        ...


class AlmacenSoportes(Protocol):
    async def subir(self, ruta: str, contenido: bytes) -> None:
        """Sube SIN reemplazar (``upsert: false``, ``index.ts:1044``)."""
        ...

    async def descartar(self, ruta: str) -> bool:
        """Intenta borrar un PDF que no quedó registrado (``index.ts:1052-1054``); ``True`` si se borró. Nunca falla:
        si no se pudo, lo deja anotado en el registro técnico."""
        ...

    async def enlace(self, ruta: str) -> str: ...


def ruta_soporte(radicado: str, vigencia: int, ahora_ms: int) -> str:
    """``rutaSoporte`` de la 3.0: el radicado sin tildes ni símbolos (hasta 60 caracteres), un guion bajo y la hora en
    milisegundos: ``<vigencia>/<radicado>_<hora>.pdf``. Es el formato que exige el script 47 (``^<vigencia>/
    [A-Za-z0-9._-]*_[0-9]+[.]pdf$``)."""
    seguro = _NO_SEGURO.sub("_", _DIACRITICOS.sub("", unicodedata.normalize("NFD", str(radicado))))[:60]
    return f"{vigencia}/{seguro}_{ahora_ms}.pdf"


def huella_sha256(contenido: bytes) -> str:
    """``huellaArchivo`` de la 3.0 (``frontend/src/dominio/huella-archivo.ts``): SHA-256 en hexadecimal."""
    return hashlib.sha256(contenido).hexdigest()


def fecha_corta(iso: str) -> str:
    """``formatoCorto`` de la 3.0 (``frontend/src/dominio/fechas.ts:49-51``): ``AAAA-MM-DD`` → ``DD/MM/AAAA``."""
    return "/".join(reversed(str(iso)[:10].split("-"))) if iso else "—"


def validar_nuevo(n: NuevoRequerimiento) -> str | None:
    """``validarNuevo`` de la 3.0 en el mismo orden y con los mismos textos (sin la de «ya existe»: la hace la base).
    El ejemplo del radicado usa la vigencia del cuerpo (la 3.0, la vigencia elegida en la pantalla)."""
    if not radicado_valido(n.radicado.strip().upper()):
        return f"Radicado inválido. Formatos aceptados: {ejemplos_radicado(n.vigencia)}"
    if len(n.asunto.strip()) < 4:
        return MENSAJE_ASUNTO
    if n.fecha_radicacion is None or n.fecha_limite is None:
        return MENSAJE_FECHAS
    if n.fecha_limite < n.fecha_radicacion:
        return MENSAJE_LIMITE
    return None


def validar_cierre(
    orfeo: str, fecha: str, soporte: SoporteRecibido | None, fecha_radicacion: str, hoy: str, orfeo_repetido: bool
) -> str | None:
    """``validarCarga`` de la 3.0 en el mismo orden y con los mismos textos. Las fechas se comparan como texto
    ``AAAA-MM-DD``, igual que la 3.0. El tipo: la 3.0 acepta ``application/pdf`` o un nombre ``.pdf``; aquí no hay
    nombre de archivo y se exige el tipo."""
    if not RX_ORFEO.match(orfeo):
        return MENSAJE_ORFEO_FORMATO
    if orfeo_repetido:
        return MENSAJE_ORFEO_REPETIDO
    if not fecha:
        return MENSAJE_SIN_FECHA
    if not RX_FECHA_ISO.fullmatch(fecha):
        return MENSAJE_FECHA_INVALIDA
    if fecha > hoy:
        return MENSAJE_FECHA_FUTURA
    if fecha < fecha_radicacion:
        return f"{MENSAJE_FECHA_ANTERIOR} ({fecha_corta(fecha_radicacion)})"
    if soporte is None or not soporte.contenido:
        return MENSAJE_SIN_PDF
    if soporte.tipo != TIPO_PDF:
        return MENSAJE_NO_PDF
    if len(soporte.contenido) > TAMANO_MAXIMO_SOPORTE:
        return MENSAJE_PDF_GRANDE
    if soporte.contenido[:5] != b"%PDF-":
        return MENSAJE_PDF_INVALIDO
    return None
