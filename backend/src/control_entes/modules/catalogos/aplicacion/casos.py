"""Casos de uso de ``catalogos`` (B-30). Qué filas ve y qué puede escribir cada rol lo decide la base (políticas de
``supabase/01_schema.sql:338-345``); la ruta ya filtró el rol antes (defensa en profundidad)."""

from __future__ import annotations

from control_entes.modules.catalogos.dominio.modelos import (
    CARPETA_PLANTILLAS,
    MENSAJE_DEPENDENCIA_NO_EXISTE,
    MENSAJE_ENTE_NO_EXISTE,
    MENSAJE_NO_ES_DOCX,
    MENSAJE_PLANTILLA_GRANDE,
    TAMANO_MAXIMO_PLANTILLA,
    AlmacenPlantillas,
    Configuracion,
    DatosDependencia,
    DatosEnte,
    Dependencia,
    Ente,
    RepositorioCatalogos,
    dias_rojo,
    ids_con_plantilla,
    parece_docx,
    ruta_plantilla,
)
from control_entes.shared.errores import DatosRechazados, NoEncontrado


async def entes(repositorio: RepositorioCatalogos) -> list[Ente]:
    """Todos los entes ordenados por nombre (``index.ts:300-303``); política ``entes_read`` (``01:340``)."""
    return await repositorio.entes()


async def dependencias(repositorio: RepositorioCatalogos) -> list[Dependencia]:
    """Todas las dependencias ordenadas por nombre (``index.ts:317-321``); política ``deps_read`` (``01:343``)."""
    return await repositorio.dependencias()


async def configuracion(repositorio: RepositorioCatalogos) -> Configuracion:
    """Solo lo que pide el contrato (``diasRojo``, ``correoDisciplinario``), con ``dias_rojo || 5`` y correo vacío si
    falta la fila (``index.ts:378-386``). Las demás columnas de ``config`` no salen por aquí."""
    leida = await repositorio.configuracion()
    if leida is None:
        return Configuracion(dias_rojo=dias_rojo(None), correo_disciplinario="")
    return Configuracion(dias_rojo=dias_rojo(leida.dias_rojo), correo_disciplinario=leida.correo_disciplinario)


async def crear_ente(repositorio: RepositorioCatalogos, datos: DatosEnte) -> int:
    return await repositorio.crear_ente(datos)


async def actualizar_ente(repositorio: RepositorioCatalogos, ente_id: int, datos: DatosEnte) -> None:
    if not await repositorio.actualizar_ente(ente_id, datos):
        raise NoEncontrado(MENSAJE_ENTE_NO_EXISTE)


async def crear_dependencia(repositorio: RepositorioCatalogos, datos: DatosDependencia) -> int:
    return await repositorio.crear_dependencia(datos)


async def actualizar_dependencia(
    repositorio: RepositorioCatalogos, dependencia_id: int, datos: DatosDependencia
) -> None:
    if not await repositorio.actualizar_dependencia(dependencia_id, datos):
        raise NoEncontrado(MENSAJE_DEPENDENCIA_NO_EXISTE)


async def plantilla(almacen: AlmacenPlantillas, dependencia_id: int) -> bytes | None:
    """La plantilla de la dependencia o ``None`` si no tiene (``index.ts:352-356``)."""
    return await almacen.descargar(ruta_plantilla(dependencia_id))


async def subir_plantilla(almacen: AlmacenPlantillas, dependencia_id: int, contenido: bytes) -> None:
    """Sube o reemplaza la plantilla. Antes repite las dos revisiones de la pantalla (``PantallaCatalogo.tsx:44-46``):
    que parezca un .docx y que no pase de 5 MB; el almacén vuelve a revisar el tamaño y el tipo del depósito."""
    if len(contenido) > TAMANO_MAXIMO_PLANTILLA:
        raise DatosRechazados(MENSAJE_PLANTILLA_GRANDE)
    if not parece_docx(contenido):
        raise DatosRechazados(MENSAJE_NO_ES_DOCX)
    await almacen.subir(ruta_plantilla(dependencia_id), contenido)


async def dependencias_con_plantilla(almacen: AlmacenPlantillas) -> list[int]:
    """Ids con plantilla, leídos de la carpeta ``oficio`` del depósito (``index.ts:369-377``)."""
    return ids_con_plantilla(await almacen.listar(CARPETA_PLANTILLAS))
