"""Casos de uso de ``historico`` (B-32). Qué filas ve cada rol lo decide la base (``hist_read``,
``03_historico.sql:44-48``; ``req_read``, ``01_schema.sql:354``); quién carga, también (``cargar_historico``,
``16_carga_excel.sql:49``). La ruta ya filtró el rol antes (defensa en profundidad)."""

from __future__ import annotations

from control_entes.modules.historico.dominio.modelos import (
    Carga,
    LecturaCondicional,
    Parte,
    Radicados,
    RepositorioHistorico,
    ResultadoCarga,
    completar_historico,
    radicados_con_cierres,
    radicados_en_json,
    recortar,
)


async def radicados(repositorio: RepositorioHistorico) -> Radicados:
    """Todos los radicados visibles del histórico, con los cierres de la app aplicados, lo registrado a mano en la app
    (unido por radicado, sin doble conteo) y los abiertos a la fecha de hoy; el corte del Excel y la fecha de hoy
    (``radicados()`` de ``frontend/src/datos/supabase/index.ts``, ``completarHistorico``)."""
    filas, cierres, app = await repositorio.leer()
    return completar_historico(radicados_con_cierres(filas, cierres), app)


async def radicados_json(repositorio: RepositorioHistorico, conocida: str | None = None) -> LecturaCondicional:
    """Lo mismo que ``radicados`` ya serializado (``{filas, corte}`` en UTF-8), armado en la base: para listas grandes
    (rendimiento ×100, docs/backend/RENDIMIENTO_X100.md). Solo vale cuando no hay asunto que ocultar. Va con su etiqueta
    (ETag): si ``conocida`` es la de la lista actual, la base no arma las filas y no hay cuerpo (§6)."""
    lista, cierres, app, etiqueta = await repositorio.leer_json(conocida)
    return LecturaCondicional(etiqueta, None if lista is None else radicados_en_json(lista, cierres, app))


async def radicados_parte(repositorio: RepositorioHistorico, parte: Parte) -> Radicados:
    """Una parte de ``radicados`` (por vigencia y/o página; ``dominio/modelos.py``, «Lectura por partes»): la lista
    completa recortada, para el camino fila por fila (cuando hay asunto que ocultar). Las partes traen solo las filas
    del Excel (con los cierres de la app y a hoy): lo registrado a mano va en la lista completa."""
    return recortar(await radicados(repositorio), parte)


async def radicados_json_parte(repositorio: RepositorioHistorico, parte: Parte) -> bytes:
    """Lo mismo que ``radicados_parte`` ya serializado, armado en la base solo para las filas de la parte (rendimiento
    ×100, docs/backend/RENDIMIENTO_X100.md §5). Solo vale cuando no hay asunto que ocultar."""
    lista, cierres, app = await repositorio.leer_json_parte(parte)
    return radicados_en_json(lista, cierres, app, con_manuales=False)


async def cargar(repositorio: RepositorioHistorico, carga: Carga) -> ResultadoCarga:
    """Reemplaza las vigencias con lo leído del Excel (``cargar_historico``; ``index.ts:518-528``). Las validaciones
    (vigencia indicada, registros, filas de otra vigencia, rol) son de la base y su mensaje llega tal cual."""
    return await repositorio.cargar(carga)
