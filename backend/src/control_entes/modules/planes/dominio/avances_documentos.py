"""Tipos y reglas de AVANCES y DOCUMENTOS de ``planes`` (B-36, parte 3 de 4; sin web ni base).

Contrato de la 3.0 (``frontend/src/datos/contratos/index.ts:320-353``): ``reportar``, ``revisar``, ``subirDocumento``,
``contenidoDocumento``, ``moverDocumento``, ``purgarDocumento``, ``inventarioArchivos`` y ``descargarArchivo``;
implementación con supabase-js en ``frontend/src/datos/supabase/index.ts:658-691`` (``reportar`` y ``revisar``)
y ``:722-852``.

Las reglas puras son COPIA de la 3.0, con los mismos textos y en el mismo orden:

* ``txt``: ``txt`` de ``frontend/src/dominio/planes.ts:227-232`` (con el ``\\s`` de JavaScript, no el de Python);
* ``validar_avance``: ``validarAvance`` (``planes.ts:681-700``); la fecha solo en ``AAAA-MM-DD`` (ver la función);
* ``validar_devolucion``: ``validarDevolucion`` (``planes.ts:701-704``);
* ``ruta_soporte_avance``: la ruta que arma ``reportar`` (``supabase/index.ts:662``), la que exige el script 47
  (``47_soporte_path_propio.sql:201-203``: ``^pm/<plan>/<acción>_[0-9]+[.]pdf$``);
* ``nombre_seguro``, ``revisar_documento``, ``contenido_no_coincide`` y ``ruta_documento``: ``planes-memoria.ts:31-36``,
  ``:38-44``, ``:50-68`` y ``:70-75``;
* ``fecha_colombia``: ``fechaColombia`` (``frontend/src/dominio/fechas.ts:44-46``);
* ``huella_sha256``: ``huellaArchivo`` (``planes-memoria.ts``, SHA-256 en hexadecimal).

La paridad con el TypeScript se comprueba con ``tests/unit/paridad_planes_avances.json`` (lo genera
``tests/unit/generar_paridad_planes_avances.mjs`` ejecutando el código de la 3.0).
"""

from __future__ import annotations

import hashlib
import re
import unicodedata
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal, InvalidOperation
from typing import Final, Literal, Protocol

# --- Depósitos y límites ----------------------------------------------------------------------------------------------
# «soportes»: 01_schema.sql:389-391 (privado, 10485760 bytes, solo PDF). «archivo»: 20_norma_cgsc_y_memoria.sql:154-161
# (privado, 52428800 bytes, PDF, Excel, Word y CSV).
DEPOSITO_SOPORTES: Final = "soportes"
DEPOSITO_ARCHIVO: Final = "archivo"
TIPO_PDF: Final = "application/pdf"
TAMANO_MAXIMO_SOPORTE: Final = 10 * 1024 * 1024  # planes.ts:695
TAMANO_MAXIMO_DOCUMENTO: Final = 50 * 1024 * 1024  # MAX_DOCUMENTO, planes-memoria.ts:22
MIME_DOCUMENTO: Final[dict[str, str]] = {  # planes-memoria.ts:15-21
    "pdf": "application/pdf",
    "xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "xls": "application/vnd.ms-excel",
    "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "csv": "text/csv",
}
# Tipos de documento: check de archivo_documentos.tipo (20:176) = TIPOS_DOCUMENTO (planes-memoria.ts:6-14).
TipoDocumento = Literal[
    "informe_final", "plan_excel", "formato_exportado", "informe_avance", "oficio", "soporte", "otro"
]
EstadoRevision = Literal["validado", "devuelto"]  # pm_revisar_avance (40:294) y el contrato (contratos:332)
Deposito = Literal["soportes", "archivo"]  # ArchivoInventario.deposito (frontend/src/dominio/respaldo-archivos.ts:7)

# --- Textos de la 3.0 ----------------------------------------------------------------------------------------------
# validarAvance (planes.ts:686-698)
MENSAJE_FECHA_CORTE: Final = "Indica la fecha de corte"
MENSAJE_FECHA_FUTURA: Final = "La fecha de corte no puede ser futura"
MENSAJE_CANTIDAD: Final = "El avance debe ser un número mayor o igual a cero"
MENSAJE_DESCRIPCION: Final = "Describe el avance (mínimo 10 caracteres)"
MENSAJE_ORFEO: Final = "El radicado ORFEO debe tener entre 10 y 20 dígitos"
MENSAJE_SIN_SOPORTE: Final = "Adjunta el PDF del soporte o indica el radicado ORFEO"
MENSAJE_NO_PDF: Final = "El soporte debe ser un archivo PDF"
MENSAJE_PDF_GRANDE: Final = "El PDF supera 10 MB"
MENSAJE_PDF_INVALIDO: Final = "El archivo no parece ser un PDF válido"
# validarDevolucion (planes.ts:701-704)
MENSAJE_DEVOLUCION: Final = "Indica a la dependencia por qué se devuelve el avance"
# revisarDocumento (planes-memoria.ts:41-42)
MENSAJE_TIPO_DOCUMENTO: Final = "Tipo de archivo no permitido: use PDF, Excel, Word o CSV"
MENSAJE_DOCUMENTO_GRANDE: Final = "El archivo supera 50 MB"
# Textos de la base (pm_reportar_avance, 47:172-195; pm_revisar_avance, 40:296), para las revisiones que el backend
# hace ANTES de subir el PDF (así no deja archivos sueltos; la base las vuelve a hacer).
MENSAJE_ACCION_NO_EXISTE: Final = "La acción no existe"
MENSAJE_PLAN_EN_FORMULACION: Final = "El plan aún no está suscrito: los avances se reportan cuando esté en ejecución"
MENSAJE_HALLAZGO_SIN_VALIDAR: Final = (
    "Podrá reportar avances cuando Control Interno valide la formulación de este hallazgo"
)
MENSAJE_AVANCE_PENDIENTE: Final = "Esta acción ya tiene un avance pendiente de validar"
MENSAJE_AVANCE_NO_EXISTE: Final = "El avance no existe"
# Textos propios del backend
MENSAJE_DOCUMENTO_NO_EXISTE: Final = "El documento no existe"
MENSAJE_SOLO_EN_PAPELERA: Final = "Solo se borra definitivamente un documento que está en la papelera"
MENSAJE_PURGA_INCOMPLETA: Final = "El documento se quitó de la lista, pero no se pudo borrar su archivo."
MENSAJE_RUTA_INVALIDA: Final = "La ruta del archivo no es válida"
MENSAJE_ARCHIVO_NO_EXISTE: Final = "El archivo no existe o no tiene permiso para verlo"

# --- Texto como JavaScript ------------------------------------------------------------------------------------------
# \s de JavaScript (ECMA-262, WhiteSpace y LineTerminator); el \s de Python no es igual (p. ej. U+FEFF).
_ESPACIOS_JS: Final = "\t\n\v\f\r    -     　﻿"
_RX_ESPACIOS_JS: Final = re.compile(f"[{_ESPACIOS_JS}]+")
_RX_ESPACIO_TAB: Final = re.compile(r"[ \t]+")
_RX_SALTO: Final = re.compile(f"[{_ESPACIOS_JS}]*\n[{_ESPACIOS_JS}]*")
_RX_BORDES: Final = re.compile(f"^[{_ESPACIOS_JS}]+|[{_ESPACIOS_JS}]+$")
_RX_ORFEO: Final = re.compile(r"[0-9]{10,20}")  # /^\d{10,20}$/ de JavaScript: \d es solo ASCII
_RX_FECHA_ISO: Final = re.compile(r"([0-9]{4})-([0-9]{2})-([0-9]{2})")
_RX_NUMERO: Final = re.compile(r"-?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:[eE][-+]?[0-9]+)?")
_DIACRITICOS: Final = re.compile("[̀-ͯ]")
_NO_SEGURO: Final = re.compile(r"[^A-Za-z0-9._-]+")


def txt(valor: object) -> str:
    """``txt`` de la 3.0: espacios normalizados conservando los saltos de línea."""
    s = "" if valor is None else str(valor)
    s = s.replace(" ", " ")
    s = _RX_ESPACIO_TAB.sub(" ", s)
    s = _RX_SALTO.sub("\n", s)
    return _RX_BORDES.sub("", s)


def sin_espacios(valor: str) -> str:
    """``.replace(/\\s+/g, '')`` de JavaScript (el radicado ORFEO del avance, ``Formularios.tsx:703``)."""
    return _RX_ESPACIOS_JS.sub("", valor)


def largo_js(texto: str) -> int:
    """``length`` de JavaScript (unidades UTF-16): un emoji cuenta 2, como en la pantalla."""
    return len(texto.encode("utf-16-le")) // 2


def cantidad_de_texto(texto: str) -> Decimal | None:
    """El número que llega en la dirección, o ``None`` si no es un número finito (el ``NaN`` de la 3.0)."""
    if not _RX_NUMERO.fullmatch(texto):
        return None
    try:
        valor = Decimal(texto)
    except InvalidOperation:
        return None
    return valor if valor.is_finite() else None


def fecha_iso_valida(texto: str) -> bool:
    """``fechaPlan`` de la 3.0 (``planes.ts:622-646``) restringida a ``AAAA-MM-DD`` (lo que manda el campo de fecha de
    la pantalla): año entre 1990 y 2100 y día que exista (``isoValida``, :612-617). Las otras formas que acepta
    ``fechaPlan`` (``30/06/2026``, «30 de junio de 2026») aquí se rechazan: diferencia anotada en B36_PLANES §4."""
    m = _RX_FECHA_ISO.fullmatch(texto)
    if not m:
        return False
    anio, mes, dia = (int(g) for g in m.groups())
    if anio < 1990 or anio > 2100:
        return False
    try:
        date(anio, mes, dia)
    except ValueError:
        return False
    return True


@dataclass(frozen=True, slots=True)
class AvanceRecibido:
    """Lo que manda ``reportar`` (``contratos:322-330``), ya con ``txt`` aplicado como en la pantalla."""

    fecha_corte: str
    cantidad: Decimal | None  # None = no es un número (NaN)
    descripcion: str
    radicado_orfeo: str


@dataclass(frozen=True, slots=True)
class PdfRecibido:
    """El PDF que llegó como cuerpo (``tipo`` = la cabecera ``Content-Type`` sin parámetros, o "")."""

    contenido: bytes
    tipo: str


def validar_avance(o: AvanceRecibido, pdf: PdfRecibido | None, hoy: str) -> str | None:
    """``validarAvance`` de la 3.0, mismo orden y textos. El archivo no tiene nombre aquí: la regla del tipo es la de la
    3.0 con un nombre que no termina en ``.pdf`` (tipo vacío se acepta; otro tipo distinto de PDF, no)."""
    if not fecha_iso_valida(o.fecha_corte):
        return MENSAJE_FECHA_CORTE
    if o.fecha_corte > hoy:
        return MENSAJE_FECHA_FUTURA
    if o.cantidad is None or o.cantidad < 0:
        return MENSAJE_CANTIDAD
    if largo_js(o.descripcion) < 10:
        return MENSAJE_DESCRIPCION
    if o.radicado_orfeo and not _RX_ORFEO.fullmatch(o.radicado_orfeo):
        return MENSAJE_ORFEO
    if pdf is None and not o.radicado_orfeo:
        return MENSAJE_SIN_SOPORTE
    if pdf is not None:
        if pdf.tipo and pdf.tipo != TIPO_PDF:
            return MENSAJE_NO_PDF
        if len(pdf.contenido) > TAMANO_MAXIMO_SOPORTE:
            return MENSAJE_PDF_GRANDE
        if pdf.contenido[:5] != b"%PDF-":
            return MENSAJE_PDF_INVALIDO
    return None


def validar_devolucion(estado: str, observacion: str) -> str | None:
    """``validarDevolucion`` de la 3.0."""
    return MENSAJE_DEVOLUCION if estado == "devuelto" and largo_js(txt(observacion)) < 5 else None


def ruta_soporte_avance(plan_id: str, accion_id: str, ahora_ms: int) -> str:
    """``pm/<plan>/<acción>_<hora en milisegundos>.pdf`` (``supabase/index.ts:662``; formato del 47)."""
    return f"pm/{plan_id}/{accion_id}_{ahora_ms}.pdf"


def huella_sha256(contenido: bytes) -> str:
    """``huellaArchivo`` de la 3.0: SHA-256 en hexadecimal."""
    return hashlib.sha256(contenido).hexdigest()


def fecha_colombia(instante_ms: int) -> str:
    """``fechaColombia`` de la 3.0: la fecha de Colombia (UTC-5) de un instante en milisegundos, ``AAAA-MM-DD``."""
    return (datetime(1970, 1, 1, tzinfo=UTC) + timedelta(milliseconds=instante_ms - 5 * 3600 * 1000)).strftime(
        "%Y-%m-%d"
    )


def _extension(nombre: str) -> str:
    return nombre.split(".")[-1].lower()


def nombre_seguro(nombre: object) -> str:
    """``nombreSeguro`` de la 3.0: sin tildes ni símbolos, los últimos 120 caracteres, o «documento»."""
    s = _NO_SEGURO.sub("_", _DIACRITICOS.sub("", unicodedata.normalize("NFD", txt(nombre))))
    return s[-120:] or "documento"


def revisar_documento(nombre: str, tamano: int) -> tuple[str | None, str | None]:
    """``revisarDocumento`` de la 3.0: ``(mime, None)`` o ``(None, error)``."""
    mime = MIME_DOCUMENTO.get(_extension(nombre))
    if not mime:
        return None, MENSAJE_TIPO_DOCUMENTO
    if tamano > TAMANO_MAXIMO_DOCUMENTO:
        return None, MENSAJE_DOCUMENTO_GRANDE
    return mime, None


def contenido_no_coincide(nombre: str, primeros: bytes) -> str | None:
    """``contenidoNoCoincide`` de la 3.0 (con los primeros 4096 bytes)."""
    ext = _extension(nombre)
    if ext == "pdf":
        ok = primeros[:5] == b"%PDF-"
    elif ext in ("xlsx", "docx"):
        ok = primeros[:2] == b"PK"
    elif ext == "xls":
        ok = primeros[:4] == b"\xd0\xcf\x11\xe0"
    elif ext == "csv":
        ok = b"\x00" not in primeros[:4096]
    else:
        ok = True
    if ok:
        return None
    return (
        "El contenido del archivo no corresponde a un "
        + ext.upper()
        + " válido. Ábralo en su computador para comprobarlo y vuelva a intentarlo."
    )


def _base36(n: int) -> str:
    """``Number.prototype.toString(36)`` para enteros no negativos."""
    digitos = "0123456789abcdefghijklmnopqrstuvwxyz"
    if n == 0:
        return "0"
    salida = []
    while n:
        n, r = divmod(n, 36)
        salida.append(digitos[r])
    return "".join(reversed(salida))


def ruta_documento(plan_id: str | None, hoy: str, marca_ms: int, nombre: str) -> str:
    """``rutaDocumento`` de la 3.0: ``<plan o general>/<año>/<marca en base 36>-<nombre seguro>``."""
    return f"{plan_id or 'general'}/{hoy[:4]}/{_base36(marca_ms)}-{nombre_seguro(nombre)}"


# --- Inventario de archivos (supabase/index.ts:787-847) ------------------------------------------------------------


@dataclass(frozen=True, slots=True)
class ArchivoInventario:
    """``ArchivoInventario`` de la 3.0 (``frontend/src/dominio/respaldo-archivos.ts:6-12``)."""

    deposito: Deposito
    path: str
    nombre: str
    sha256: str
    origen: str


def inventario_soporte_requerimiento(radicado: str, path: str | None, huella: str | None) -> ArchivoInventario | None:
    """Fila de ``requerimientos`` (``index.ts:809-817``); sin PDF, nada."""
    if not path:
        return None
    return ArchivoInventario("soportes", path, f"Respuesta {radicado}.pdf", huella or "", "Respuesta de requerimiento")


def inventario_soporte_avance(avance_id: str, path: str | None, huella: str | None) -> ArchivoInventario | None:
    """Fila de ``pm_avances`` (``index.ts:824-832``); sin PDF, nada."""
    if not path:
        return None
    return ArchivoInventario("soportes", path, f"Avance {avance_id}.pdf", huella or "", "Soporte de avance")


def inventario_documento(path: str, nombre: str, huella: str, en_papelera: bool) -> ArchivoInventario:
    """Fila de ``archivo_documentos`` (``index.ts:839-846``)."""
    origen = "Archivo documental (en la papelera)" if en_papelera else "Archivo documental"
    return ArchivoInventario("archivo", path, nombre, huella, origen)


# --- Lo que el caso de uso pide a la base y al almacén -----------------------------------------------------------


# «descarga»: el archivo sale al equipo de la persona (se registra, script 53); «verificacion»: solo su huella.
UsoArchivo = Literal["descarga", "verificacion"]


@dataclass(frozen=True, slots=True)
class DatosParaReportar:
    """Lo que el backend lee de la base, COMO EL USUARIO, antes de subir el PDF (si no ve la acción, no hay datos)."""

    plan_id: str
    plan_estado: str | None
    formulacion_estado: str | None
    pendiente: bool
    hoy: str  # public.hoy_colombia() (22_fecha_colombia.sql), AAAA-MM-DD


@dataclass(frozen=True, slots=True)
class DatosPlanFirmado:
    """Lo que el backend lee del plan, COMO EL USUARIO, antes de subir el plan firmado."""

    estado: str
    formato: str
    sin_validar: bool  # algún hallazgo que el usuario ve no está validado; los que no ve los revisa la base


@dataclass(frozen=True, slots=True)
class NuevoDocumento:
    """Fila nueva de ``archivo_documentos`` (``index.ts:735-749``)."""

    plan_id: str | None
    requerimiento_id: str | None
    tipo: TipoDocumento
    nombre: str
    path: str
    mime: str
    tamano: int
    sha256: str
    radicado_orfeo: str
    observaciones: str


@dataclass(frozen=True, slots=True)
class DocumentoGuardado:
    path: str
    mime: str
    nombre: str
    sha256: str


# Resultado de mover o purgar: «hecho»; «no_visible» (404); «sin_permiso» (403); «fuera_de_papelera» (purgar, 422).
ResultadoDocumento = Literal["hecho", "no_visible", "sin_permiso", "fuera_de_papelera"]


class RepositorioAvancesDocumentos(Protocol):
    async def datos_para_reportar(self, accion_id: str) -> DatosParaReportar | None: ...

    async def reportar(
        self, accion_id: str, avance: AvanceRecibido, fecha: date, path: str | None, huella: str | None
    ) -> str:
        """``pm_reportar_avance`` (47:161-221). Si la base lo rechaza, un error de negocio."""
        ...

    async def revisar(self, avance_id: str, estado: EstadoRevision, observacion: str) -> bool:
        """``pm_revisar_avance`` (40:285-321). ``False`` si el avance no se ve (no existe para el usuario)."""
        ...

    async def plan_visible(self, plan_id: str) -> bool: ...

    async def crear_documento(self, nuevo: NuevoDocumento) -> str: ...

    async def documento(self, documento_id: str) -> DocumentoGuardado | None: ...

    async def mover_documento(self, documento_id: str, a_papelera: bool) -> ResultadoDocumento: ...

    async def purgar_documento(self, documento_id: str) -> tuple[ResultadoDocumento, str | None]:
        """Borra la fila (solo admin y en la papelera, ``archivo_doc_purgar``, 20:203-205). Devuelve la ruta borrada."""
        ...

    async def inventario(self) -> list[ArchivoInventario]: ...


class AlmacenPlanes(Protocol):
    async def subir(self, deposito: Deposito, ruta: str, contenido: bytes, tipo: str) -> None:
        """Sube SIN reemplazar (``upsert: false``, ``index.ts:665`` y :731)."""
        ...

    async def descartar(self, deposito: Deposito, ruta: str) -> bool:
        """Intenta borrar un archivo que no quedó registrado. Nunca falla: si no pudo, lo anota."""
        ...

    async def borrar_purgado(self, deposito: Deposito, ruta: str) -> None:
        """Borra el archivo de una ficha YA purgada. Si el depósito falla, lo anota y responde 503 (no se calla)."""
        ...

    async def descargar(self, deposito: Deposito, ruta: str) -> bytes | None: ...
