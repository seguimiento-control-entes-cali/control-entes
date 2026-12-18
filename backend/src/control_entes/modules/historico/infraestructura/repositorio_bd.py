"""Repositorio de ``historico`` sobre PostgreSQL, SIEMPRE con la identidad del usuario (``core/transacciones.py``).

Consultas (lista blanca de ``core/sql_permitido.py``; valores solo por parámetros):

* lectura: las columnas y el orden de la 3.0 (``frontend/src/datos/supabase/index.ts:533-541``, por ``id``) y los
  requerimientos cerrados que vienen del histórico (``index.ts:545-549``). Las dos consultas van en UNA transacción
  de solo lectura; la 3.0 lee por páginas de 1000 y aquí se lee de una vez (el contrato es la lista completa,
  DISENO_BACKEND §8, «Paginación»);
* carga: ``public.cargar_historico($1::jsonb)`` (``supabase/16_carga_excel.sql:34-126``) en una transacción de
  ESCRITURA abierta por ``contexto_de_usuario``: el usuario queda fijado (``auth.uid()`` no es nulo), así que el control
  ``16:49`` siempre se aplica; el borrado (``16:63``), la reinserción, la siembra y el registro en ``historico_cargas``
  se confirman juntos o no se confirma nada. El resultado ``jsonb`` se pide como texto (asyncpg no tiene conversor de
  JSON configurado) y se lee aquí.

Candado entre copias (AD-35, DISENO_BACKEND §24): la transacción de la carga toma primero, como el usuario, el candado
de aviso ``CandadoDeAviso.CARGA_HISTORICO`` (``core/contexto_bd.py``). Si otra copia del backend (u otro proceso de
``--workers``) está cargando, responde 409 en seguida, sin borrar ni insertar nada; el límite de frecuencia de la ruta
(429) sigue valiendo dentro de cada copia. Antes, dos cargas simultáneas de la misma vigencia en dos copias dejaban
las DOS tandas (O1 de §17). La 3.0 llama a la función desde el navegador sin pasar por aquí: con el script 58 la
función toma el mismo candado al empezar (la misma sesión lo vuelve a obtener, así que esta ruta no cambia).

Errores de la carga (por FUERA de la transacción, que ya se deshizo): ``raise exception`` de la función → 422 con su
texto (p. ej. «Solo el Super administrador puede cargar el Excel de control», ``16:50``); ``check`` de las columnas
(``03_historico.sql:20-24``) → 422 con texto propio; un dato que PostgreSQL no puede convertir (``DataError``: fecha
imposible, número fuera de rango) → 422 genérico.
"""

from __future__ import annotations

import json
from datetime import date
from typing import Final

import asyncpg

from control_entes.core.errores_bd import MENSAJE_RESTRICCION, errores_de_escritura
from control_entes.core.transacciones import CandadoDeAviso, CandadoOcupado, TransaccionesDeUsuario
from control_entes.modules.historico.dominio.modelos import (
    MENSAJES_DE_RESTRICCION,
    Carga,
    CierreApp,
    FilaConCierreJson,
    FilaHistoricoBd,
    PiezaJson,
    ResultadoCarga,
    TramoJson,
    carga_como_json,
    resultado_desde_json,
)
from control_entes.shared.errores import Conflicto, DatosRechazados

_SQL_HISTORICO: Final = (
    "select h.vigencia, h.radicacion_ente, h.ente, h.orfeo_entrada, h.fecha_recibo, h.organismo, h.tipo_organismo,"
    " h.asunto, h.termino_dias_habiles, h.fecha_maxima, h.orfeo_respuesta, h.fecha_respuesta, h.respondio,"
    " h.oportunidad, h.retraso_dias_habiles, h.dias_habiles_responder"
    " from public.historico_requerimientos h order by h.id"
)
_SQL_CIERRES: Final = (
    "select r.hist_key, r.orfeo_salida, r.fecha_cierre from public.requerimientos r"
    " where r.hist_key is not null and r.estado = 'cerrado' order by r.id"
)
# Lectura armada en la base (rendimiento ×100, docs/backend/RENDIMIENTO_X100.md): la MISMA lectura que _SQL_HISTORICO y
# _SQL_CIERRES (las mismas filas por hist_read y req_read, el mismo orden por id), pero cada fila sale ya como el JSON
# de RadicadoHistorico (``desde_base_de_datos``: i = posición, ente vacío o nulo = «—», niv nulo = vacío, resp y opo
# como números) y las filas seguidas sin cierre se unen en un solo texto. Las filas con un cierre de la app que aplica
# (llave hist_key igual a la de ``llave_radicado`` y oportunidad «Sin respuesta (vencida)» o «Pendiente en término»,
# como ``aplicar_cierres``) salen sueltas, en su lugar, para que Python les aplique ``aplicar_cierre`` (días hábiles).
# Orden: tramo k = filas sin cierre después del k-ésimo cierre; el cierre k va antes de su tramo.
_SQL_HISTORICO_JSON: Final = (
    "with b as (select h.id as hid, row_number() over (order by h.id) - 1 as pos, h.vigencia, h.radicacion_ente,"
    " h.ente, h.orfeo_entrada, h.fecha_recibo, h.organismo, h.tipo_organismo, h.asunto, h.termino_dias_habiles,"
    " h.fecha_maxima, h.orfeo_respuesta, h.fecha_respuesta, h.respondio, h.oportunidad, h.retraso_dias_habiles,"
    " h.dias_habiles_responder, r.orfeo_salida, r.fecha_cierre,"
    " (r.hist_key is not null and h.oportunidad in ('Sin respuesta (vencida)', 'Pendiente en término')) as cierra"
    " from public.historico_requerimientos h left join public.requerimientos r on r.estado = 'cerrado'"
    " and r.hist_key = h.vigencia::text || '|' || coalesce(h.orfeo_entrada, '') || '|'"
    " || coalesce(h.radicacion_ente, '') || '|' || h.organismo),"
    " f as (select hid, cierra, orfeo_salida, fecha_cierre, fecha_recibo, fecha_respuesta,"
    " sum(case when cierra then 1 else 0 end) over (order by hid) as tramo,"
    " '{\"i\":' || pos || ',\"v\":' || vigencia"
    " || ',\"rad\":' || coalesce(to_jsonb(radicacion_ente)::text, 'null')"
    " || ',\"ente\":' || to_jsonb(coalesce(nullif(ente, ''), '—'))::text"
    " || ',\"orfE\":' || coalesce(to_jsonb(orfeo_entrada)::text, 'null')"
    " || ',\"rec\":' || coalesce(to_jsonb(to_char(fecha_recibo, 'YYYY-MM-DD'))::text, 'null')"
    " || ',\"org\":' || to_jsonb(organismo)::text"
    " || ',\"niv\":' || to_jsonb(coalesce(tipo_organismo, ''))::text"
    " || ',\"asu\":' || coalesce(to_jsonb(asunto)::text, 'null')"
    " || ',\"term\":' || coalesce(termino_dias_habiles::text, 'null')"
    " || ',\"fmax\":' || coalesce(to_jsonb(to_char(fecha_maxima, 'YYYY-MM-DD'))::text, 'null')"
    " || ',\"orfR\":' || coalesce(to_jsonb(orfeo_respuesta)::text, 'null')"
    " || ',\"fresp\":' || coalesce(to_jsonb(to_char(fecha_respuesta, 'YYYY-MM-DD'))::text, 'null')"
    " || ',\"resp\":' || case respondio when 'Sí' then '1' when 'No' then '0' else '2' end"
    " || ',\"opo\":' || case oportunidad when 'Tardía' then '1' when 'Sin respuesta (vencida)' then '2'"
    " when 'Pendiente en término' then '3' when 'Respondida (sin fecha para medir)' then '4'"
    " when 'No requiere respuesta' then '5' else '0' end"
    " || ',\"ret\":' || coalesce(retraso_dias_habiles::text, 'null')"
    " || ',\"tiem\":' || coalesce(dias_habiles_responder::text, 'null')"
    " || ',\"cerradaApp\":false}' as fila from b)"
    " select tramo, false as es_cierre, string_agg(fila, ',' order by hid) as texto,"
    " to_char(max(fecha_recibo), 'YYYY-MM-DD') as max_recibo,"
    " to_char(max(fecha_respuesta), 'YYYY-MM-DD') as max_respuesta,"
    " null::text as orfeo, null::text as cierre from f where not cierra group by tramo"
    " union all select tramo, true, fila, null, null, coalesce(orfeo_salida, ''),"
    " coalesce(to_char(fecha_cierre, 'YYYY-MM-DD'), '') from f where cierra"
    " order by 1, 2 desc"
)
_SQL_CARGAR: Final = "select public.cargar_historico($1::jsonb)::text as resultado"
MENSAJE_CARGA_EN_CURSO: Final = "Hay otra carga del Excel de control en curso; intente de nuevo en unos segundos."


def _fecha(valor: object) -> str | None:
    if valor is None:
        return None
    return valor.isoformat() if isinstance(valor, date) else str(valor)


def _texto(valor: object) -> str | None:
    return None if valor is None else str(valor)


def _entero(valor: object) -> int | None:
    return None if valor is None else int(str(valor))


class RepositorioHistoricoBd:
    """Una transacción corta por operación, como el usuario de la petición."""

    def __init__(self, transacciones: TransaccionesDeUsuario) -> None:
        self._transacciones = transacciones

    async def leer(self) -> tuple[list[FilaHistoricoBd], list[CierreApp]]:
        async with self._transacciones.abrir(solo_lectura=True) as bd:
            filas = await bd.fetch(_SQL_HISTORICO)
            cierres = await bd.fetch(_SQL_CIERRES)
        return (
            [
                FilaHistoricoBd(
                    vigencia=int(f["vigencia"]),
                    radicacion_ente=_texto(f["radicacion_ente"]),
                    ente=_texto(f["ente"]),
                    orfeo_entrada=_texto(f["orfeo_entrada"]),
                    fecha_recibo=_fecha(f["fecha_recibo"]),
                    organismo=str(f["organismo"]),
                    tipo_organismo=_texto(f["tipo_organismo"]),
                    asunto=_texto(f["asunto"]),
                    termino_dias_habiles=_entero(f["termino_dias_habiles"]),
                    fecha_maxima=_fecha(f["fecha_maxima"]),
                    orfeo_respuesta=_texto(f["orfeo_respuesta"]),
                    fecha_respuesta=_fecha(f["fecha_respuesta"]),
                    respondio=_texto(f["respondio"]),
                    oportunidad=str(f["oportunidad"]),
                    retraso_dias_habiles=_entero(f["retraso_dias_habiles"]),
                    dias_habiles_responder=_entero(f["dias_habiles_responder"]),
                )
                for f in filas
            ],
            [
                CierreApp(
                    hist_key=str(c["hist_key"]),
                    orfeo_salida=_texto(c["orfeo_salida"]) or "",  # `?? ''` de la 3.0 (index.ts:556)
                    fecha_cierre=_fecha(c["fecha_cierre"]) or "",  # `?? ''` (index.ts:557)
                )
                for c in cierres
            ],
        )

    async def leer_json(self) -> list[PiezaJson]:
        """La misma lectura que ``leer``, armada en la base (una sola consulta; ver ``_SQL_HISTORICO_JSON``)."""
        async with self._transacciones.abrir(solo_lectura=True) as bd:
            filas = await bd.fetch(_SQL_HISTORICO_JSON)
        return [
            FilaConCierreJson(texto=str(f["texto"]), orfeo_salida=str(f["orfeo"]), fecha_cierre=str(f["cierre"]))
            if f["es_cierre"]
            else TramoJson(
                texto=str(f["texto"]), max_recibo=_texto(f["max_recibo"]), max_respuesta=_texto(f["max_respuesta"])
            )
            for f in filas
        ]

    async def cargar(self, carga: Carga) -> ResultadoCarga:
        parametro = json.dumps(carga_como_json(carga), ensure_ascii=False)
        try:
            with errores_de_escritura(MENSAJES_DE_RESTRICCION):
                async with self._transacciones.abrir(candado=CandadoDeAviso.CARGA_HISTORICO) as bd:
                    texto = await bd.fetchval(_SQL_CARGAR, parametro)
        except CandadoOcupado as exc:
            raise Conflicto(MENSAJE_CARGA_EN_CURSO) from exc
        except asyncpg.DataError as exc:  # fecha imposible, número fuera de rango, texto que no es número...
            raise DatosRechazados(MENSAJE_RESTRICCION) from exc
        datos = json.loads(str(texto)) if texto is not None else {}
        return resultado_desde_json(datos if isinstance(datos, dict) else {})
