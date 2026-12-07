"""Tipos y reglas del módulo ``catalogos`` (sin web ni base).

Los nombres de los campos siguen ``Ente``, ``Dependencia`` y ``Configuracion`` de la 3.0
(``frontend/src/datos/contratos/index.ts:104-128``); las columnas, ``supabase/01_schema.sql:16-41`` y
``supabase/30_proyectar_respuesta.sql:15-17``.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Final, Protocol

# La 3.0 usa `data?.dias_rojo || 5` (frontend/src/datos/supabase/index.ts:385); la columna vale 1..30 (01:18).
DIAS_ROJO_POR_DEFECTO: Final = 5

# Depósito y ruta de las plantillas de oficio (supabase/30_proyectar_respuesta.sql:9 y :19-21;
# frontend/src/dominio/oficio-respuesta.ts:368).
DEPOSITO_PLANTILLAS: Final = "plantillas"
CARPETA_PLANTILLAS: Final = "oficio"
TIPO_DOCX: Final = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
# Límite del depósito (30:20) y el mismo que revisa la pantalla
# (frontend/src/features/catalogos/PantallaCatalogo.tsx:46).
TAMANO_MAXIMO_PLANTILLA: Final = 5 * 1024 * 1024
_NOMBRE_PLANTILLA: Final = re.compile(r"^dep-(\d+)\.docx$")  # frontend/src/datos/supabase/index.ts:373

# Textos para el usuario.
MENSAJE_NO_ES_DOCX: Final = (
    "Elija un documento de Word (.docx) con el membrete de la dependencia."  # PantallaCatalogo:45
)
MENSAJE_PLANTILLA_GRANDE: Final = "La plantilla supera 5 MB."  # PantallaCatalogo.tsx:46
MENSAJE_ENTE_NO_EXISTE: Final = "No existe un ente de control con ese id."
MENSAJE_DEPENDENCIA_NO_EXISTE: Final = "No existe una dependencia con ese id."
MENSAJES_DE_RESTRICCION: Final[dict[str, str]] = {
    # Nombres por defecto de PostgreSQL para `nombre text not null unique` (01_schema.sql:25 y :34); se comprueban
    # contra la base en tests/integracion/test_catalogos_api.py.
    "entes_nombre_key": "Ya existe un ente de control con ese nombre.",
    "dependencias_nombre_key": "Ya existe una dependencia con ese nombre.",
}


@dataclass(frozen=True, slots=True)
class Ente:
    id: int
    nombre: str
    sigla: str
    tipo: str
    activo: bool
    titular_nombre: str
    titular_cargo: str


@dataclass(frozen=True, slots=True)
class DatosEnte:
    """Lo que se guarda de un ente (``Omit<Ente, 'id'>``); los campos del script 30 llegan vacíos si no se envían,
    como hace la 3.0 (``e.titularNombre ?? ''``, ``index.ts:396-399``)."""

    nombre: str
    sigla: str
    tipo: str
    activo: bool
    titular_nombre: str = ""
    titular_cargo: str = ""


@dataclass(frozen=True, slots=True)
class Dependencia:
    id: int
    nombre: str
    secretario_nombre: str
    correo: str
    telefono: str
    activo: bool
    cargo_remitente: str


@dataclass(frozen=True, slots=True)
class DatosDependencia:
    """Lo que se guarda de una dependencia (``cargo_remitente`` vacío si no se envía: ``index.ts:415``)."""

    nombre: str
    secretario_nombre: str
    correo: str
    telefono: str
    activo: bool
    cargo_remitente: str = ""


@dataclass(frozen=True, slots=True)
class Configuracion:
    dias_rojo: int
    correo_disciplinario: str


def dias_rojo(valor: int | None) -> int:
    """``dias_rojo || 5`` de la 3.0: sin fila o con 0, el valor por defecto."""
    return valor or DIAS_ROJO_POR_DEFECTO


def ruta_plantilla(dependencia_id: int) -> str:
    """``oficio/dep-<id>.docx`` (``frontend/src/dominio/oficio-respuesta.ts:368``)."""
    return f"{CARPETA_PLANTILLAS}/dep-{dependencia_id}.docx"


def ids_con_plantilla(nombres: list[str]) -> list[int]:
    """Ids de las dependencias a partir de los nombres de la carpeta ``oficio`` (``index.ts:369-377``): solo los que
    tienen la forma ``dep-<número>.docx``, en el orden recibido."""
    ids: list[int] = []
    for nombre in nombres:
        encontrado = _NOMBRE_PLANTILLA.match(nombre)
        if encontrado:
            ids.append(int(encontrado.group(1)))
    return ids


def parece_docx(contenido: bytes) -> bool:
    """La misma revisión de la pantalla (``pareceDocx``, ``frontend/src/dominio/oficio-respuesta.ts:371-375``): más de
    4 bytes, empieza por «PK» (un ZIP) y contiene el texto ``word/document.xml``."""
    return len(contenido) > 4 and contenido[:2] == b"PK" and b"word/document.xml" in contenido


class RepositorioCatalogos(Protocol):
    """Lo que el caso de uso necesita de la base; la implementación actúa SIEMPRE como el usuario de la sesión."""

    async def entes(self) -> list[Ente]: ...

    async def dependencias(self) -> list[Dependencia]: ...

    async def configuracion(self) -> Configuracion | None: ...

    async def crear_ente(self, datos: DatosEnte) -> int: ...

    async def actualizar_ente(self, ente_id: int, datos: DatosEnte) -> bool:
        """``False`` si no existe (o la base no lo deja ver)."""
        ...

    async def crear_dependencia(self, datos: DatosDependencia) -> int: ...

    async def actualizar_dependencia(self, dependencia_id: int, datos: DatosDependencia) -> bool: ...


class AlmacenPlantillas(Protocol):
    """El depósito «plantillas», en nombre del usuario de la petición."""

    async def descargar(self, ruta: str) -> bytes | None: ...

    async def subir(self, ruta: str, contenido: bytes) -> None:
        """Sube o REEMPLAZA (``upsert: true`` de la 3.0, ``index.ts:362``)."""
        ...

    async def listar(self, carpeta: str) -> list[str]: ...
