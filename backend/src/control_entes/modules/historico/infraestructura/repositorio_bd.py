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

from control_entes.core.contexto_bd import ConexionUsuario
from control_entes.core.errores_bd import MENSAJE_RESTRICCION, errores_de_escritura
from control_entes.core.transacciones import CandadoDeAviso, CandadoOcupado, TransaccionesDeUsuario
from control_entes.modules.historico.dominio.modelos import (
    MARCA_DE_CIERRE,
    MENSAJES_DE_RESTRICCION,
    Carga,
    CierreApp,
    DatosApp,
    FilaHistoricoBd,
    ListaJson,
    Parte,
    RequerimientoManual,
    ResultadoCarga,
    carga_como_json,
    huella_de_cierres,
    radicado_comparable,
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
# Lectura armada en la base (rendimiento ×100, docs/backend/RENDIMIENTO_X100.md): las MISMAS filas que _SQL_HISTORICO
# (hist_read, orden por id), pero en UN solo texto JSON hecho por PostgreSQL (``desde_base_de_datos``: i = posición,
# ente vacío o nulo = «—», niv nulo = vacío, resp y opo como números, fechas AAAA-MM-DD). En lugar de cada fila ABIERTA
# («Sin respuesta (vencida)» o «Pendiente en término») va la marca $1 y la fila sale aparte (con su llave) para que
# Python le aplique el cierre de la app (por ``hist_key`` o por radicado) y su estado a la fecha de hoy
# (``completar_historico``; antes del 27-dic-2026 solo se marcaban las que tenían un cierre por ``hist_key``).
# ``total`` = cuántas filas (lo registrado en la app va a continuación). Sin JOIN ni ventana sobre filas anchas: la
# posición sale de ``row_number()`` sobre el índice de la llave primaria y los agregados usan el mismo orden
# (PostgreSQL ordena una sola vez). Las cadenas se escriben con ``to_jsonb(...)::text`` (comillas y escapes de JSON);
# las fechas y los números no necesitan escapes. ``concat`` arma la fila de una vez (medido con 365 100 filas: 2,0 s
# contra 3,3 s con ``||`` encadenado, que copia la fila en cada paso).
_SQL_HISTORICO_JSON: Final = (
    "select string_agg(case when cierra then $1 else fila end, ',' order by hid) as texto,"
    " array_agg(fila order by hid) filter (where cierra) as con_cierre,"
    " array_agg(llave order by hid) filter (where cierra) as llaves,"
    " to_char(max(fecha_recibo), 'YYYY-MM-DD') as max_recibo,"
    " to_char(max(fecha_respuesta) filter (where not cierra), 'YYYY-MM-DD') as max_respuesta,"
    " count(*) as total"
    " from (select hid, fecha_recibo, fecha_respuesta, llave,"
    " oportunidad in ('Sin respuesta (vencida)', 'Pendiente en término') as cierra,"
    " concat('{\"i\":', pos, ',\"v\":', vigencia,"
    " ',\"rad\":', coalesce(to_jsonb(radicacion_ente)::text, 'null'),"
    " ',\"ente\":', to_jsonb(coalesce(nullif(ente, ''), '—'))::text,"
    " ',\"orfE\":', coalesce(to_jsonb(orfeo_entrada)::text, 'null'),"
    " ',\"rec\":', coalesce('\"' || to_char(fecha_recibo, 'YYYY-MM-DD') || '\"', 'null'),"
    " ',\"org\":', to_jsonb(organismo)::text,"
    " ',\"niv\":', to_jsonb(coalesce(tipo_organismo, ''))::text,"
    " ',\"asu\":', coalesce(to_jsonb(asunto)::text, 'null'),"
    " ',\"term\":', coalesce(termino_dias_habiles::text, 'null'),"
    " ',\"fmax\":', coalesce('\"' || to_char(fecha_maxima, 'YYYY-MM-DD') || '\"', 'null'),"
    " ',\"orfR\":', coalesce(to_jsonb(orfeo_respuesta)::text, 'null'),"
    " ',\"fresp\":', coalesce('\"' || to_char(fecha_respuesta, 'YYYY-MM-DD') || '\"', 'null'),"
    " ',\"resp\":', case respondio when 'Sí' then '1' when 'No' then '0' else '2' end,"
    " ',\"opo\":', case oportunidad when 'Tardía' then '1' when 'Sin respuesta (vencida)' then '2'"
    " when 'Pendiente en término' then '3' when 'Respondida (sin fecha para medir)' then '4'"
    " when 'No requiere respuesta' then '5' else '0' end,"
    " ',\"ret\":', coalesce(retraso_dias_habiles::text, 'null'),"
    " ',\"tiem\":', coalesce(dias_habiles_responder::text, 'null'),"
    ' \',"cerradaApp":false,"regApp":false}\') as fila'
    " from (select h.id as hid, row_number() over (order by h.id) - 1 as pos, h.vigencia, h.radicacion_ente, h.ente,"
    " h.orfeo_entrada, h.fecha_recibo, h.organismo, h.tipo_organismo, h.asunto, h.termino_dias_habiles,"
    " h.fecha_maxima, h.orfeo_respuesta, h.fecha_respuesta, h.respondio, h.oportunidad, h.retraso_dias_habiles,"
    " h.dias_habiles_responder,"
    " h.vigencia::text || '|' || coalesce(h.orfeo_entrada, '') || '|' || coalesce(h.radicacion_ente, '') || '|'"
    " || h.organismo as llave"
    " from public.historico_requerimientos h) b) f"
)
# Huella de las filas que ve el usuario (lectura condicional, RENDIMIENTO_X100.md §6): qué filas son (``id``) y qué
# versión de cada una (``xmin``, la transacción que la escribió: PostgreSQL la cambia en TODA escritura, aunque venga
# del SQL Editor). Con la misma huella, _SQL_HISTORICO_JSON daría el mismo texto; calcularla no arma ninguna fila.
_SQL_HUELLA: Final = (
    "select md5(coalesce(string_agg(concat(id, ':', xmin::text), ',' order by id), '')) as huella"
    " from public.historico_requerimientos"
)
# Una PARTE de la lista (``dominio/modelos.py``, «Lectura por partes»; docs/backend/RENDIMIENTO_X100.md §5). La fila se
# arma IGUAL que en _SQL_HISTORICO_JSON (lo vigila tests/unit/test_historico_partes.py: el texto desde «select
# string_agg» hasta «from (select h.id as hid» es idéntico). Lo que cambia es de dónde salen las filas: la subconsulta
# ``n`` numera TODAS las filas visibles por ``id`` (misma RLS, misma posición ``i`` que la lista completa) leyendo solo
# ``id`` y ``vigencia``; se queda con las de posición >= $2 y, si $3 no es nulo, de esa vigencia; toma las primeras $4
# por ``id`` y solo ESAS se leen enteras (``join`` por la llave primaria) y se arman en JSON. Así el costo de armar el
# texto (casi todo el tiempo de la lista completa, §2) es proporcional a la parte, no al histórico.
_SQL_HISTORICO_JSON_PARTE: Final = (
    "select string_agg(case when cierra then $1 else fila end, ',' order by hid) as texto,"
    " array_agg(fila order by hid) filter (where cierra) as con_cierre,"
    " array_agg(llave order by hid) filter (where cierra) as llaves,"
    " to_char(max(fecha_recibo), 'YYYY-MM-DD') as max_recibo,"
    " to_char(max(fecha_respuesta) filter (where not cierra), 'YYYY-MM-DD') as max_respuesta,"
    " count(*) as total"
    " from (select hid, fecha_recibo, fecha_respuesta, llave,"
    " oportunidad in ('Sin respuesta (vencida)', 'Pendiente en término') as cierra,"
    " concat('{\"i\":', pos, ',\"v\":', vigencia,"
    " ',\"rad\":', coalesce(to_jsonb(radicacion_ente)::text, 'null'),"
    " ',\"ente\":', to_jsonb(coalesce(nullif(ente, ''), '—'))::text,"
    " ',\"orfE\":', coalesce(to_jsonb(orfeo_entrada)::text, 'null'),"
    " ',\"rec\":', coalesce('\"' || to_char(fecha_recibo, 'YYYY-MM-DD') || '\"', 'null'),"
    " ',\"org\":', to_jsonb(organismo)::text,"
    " ',\"niv\":', to_jsonb(coalesce(tipo_organismo, ''))::text,"
    " ',\"asu\":', coalesce(to_jsonb(asunto)::text, 'null'),"
    " ',\"term\":', coalesce(termino_dias_habiles::text, 'null'),"
    " ',\"fmax\":', coalesce('\"' || to_char(fecha_maxima, 'YYYY-MM-DD') || '\"', 'null'),"
    " ',\"orfR\":', coalesce(to_jsonb(orfeo_respuesta)::text, 'null'),"
    " ',\"fresp\":', coalesce('\"' || to_char(fecha_respuesta, 'YYYY-MM-DD') || '\"', 'null'),"
    " ',\"resp\":', case respondio when 'Sí' then '1' when 'No' then '0' else '2' end,"
    " ',\"opo\":', case oportunidad when 'Tardía' then '1' when 'Sin respuesta (vencida)' then '2'"
    " when 'Pendiente en término' then '3' when 'Respondida (sin fecha para medir)' then '4'"
    " when 'No requiere respuesta' then '5' else '0' end,"
    " ',\"ret\":', coalesce(retraso_dias_habiles::text, 'null'),"
    " ',\"tiem\":', coalesce(dias_habiles_responder::text, 'null'),"
    ' \',"cerradaApp":false,"regApp":false}\') as fila'
    " from (select h.id as hid, pos, h.vigencia, h.radicacion_ente, h.ente,"
    " h.orfeo_entrada, h.fecha_recibo, h.organismo, h.tipo_organismo, h.asunto, h.termino_dias_habiles,"
    " h.fecha_maxima, h.orfeo_respuesta, h.fecha_respuesta, h.respondio, h.oportunidad, h.retraso_dias_habiles,"
    " h.dias_habiles_responder,"
    " h.vigencia::text || '|' || coalesce(h.orfeo_entrada, '') || '|' || coalesce(h.radicacion_ente, '') || '|'"
    " || h.organismo as llave"
    " from (select nid, pos from (select x.id as nid, x.vigencia as nvig,"
    " row_number() over (order by x.id) - 1 as pos from public.historico_requerimientos x) w"
    " where pos >= $2 and ($3::int is null or nvig = $3) order by nid limit $4) n"
    " join public.historico_requerimientos h on h.id = nid) b) f"
)
# Lo que la app agrega (estados a hoy y lo registrado a mano, decisión de Erika del 27-dic-2026; completarHistorico
# de la 3.0): la fecha de hoy en Colombia (22_fecha_colombia.sql), los requerimientos sin ``hist_key`` que la cuenta ve
# (``req_read``) con el nombre de su ente y su dependencia, en el orden de la 3.0 (``radicado``, único entre ellos:
# 12_operativo_desde_historico.sql:27-28; el id es aleatorio y cambia de una base a otra), y, solo para la lectura
# armada en la base, los radicados del Excel que coinciden con alguno de ellos ($1 = sus radicados sin espacios y en
# mayúsculas; aquí se vuelve a comparar con ``radicado_comparable``) y la primera fila de cada organismo (su nivel).
_SQL_HOY: Final = "select public.hoy_colombia()::text as hoy"
_SQL_MANUALES: Final = (
    "select r.radicado, r.vigencia, e.nombre as ente, d.nombre as dependencia, r.asunto, r.fecha_radicacion,"
    " r.fecha_limite, r.estado, r.fecha_cierre, r.orfeo_salida from public.requerimientos r"
    " left join public.entes e on e.id = r.ente_id left join public.dependencias d on d.id = r.dependencia_id"
    " where r.hist_key is null order by r.radicado"
)
_SQL_EN_EXCEL: Final = (
    "select h.orfeo_entrada, h.radicacion_ente from public.historico_requerimientos h"
    " where upper(regexp_replace(coalesce(h.orfeo_entrada, ''), '[[:space:]]+', '', 'g')) = any($1::text[])"
    " or upper(regexp_replace(coalesce(h.radicacion_ente, ''), '[[:space:]]+', '', 'g')) = any($1::text[])"
)
_SQL_ORGANISMOS: Final = (
    "select distinct on (h.organismo) h.organismo, h.tipo_organismo, h.id from public.historico_requerimientos h"
    " order by h.organismo, h.id"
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


def _cierres(filas: list[asyncpg.Record]) -> list[CierreApp]:
    return [
        CierreApp(
            hist_key=str(c["hist_key"]),
            orfeo_salida=_texto(c["orfeo_salida"]) or "",  # `?? ''` de la 3.0 (index.ts:556)
            fecha_cierre=_fecha(c["fecha_cierre"]) or "",  # `?? ''` (index.ts:557)
        )
        for c in filas
    ]


async def _datos_app(bd: ConexionUsuario, para_la_base: bool) -> DatosApp:
    """Lo que la app agrega a la lectura (``DatosApp``), en la misma transacción que las filas."""
    hoy = str(await bd.fetchval(_SQL_HOY))[:10]
    manuales = [
        RequerimientoManual(
            radicado=str(m["radicado"]),
            vigencia=int(m["vigencia"]),
            ente=_texto(m["ente"]),
            dependencia=_texto(m["dependencia"]),
            asunto=str(m["asunto"]),
            fecha_radicacion=_fecha(m["fecha_radicacion"]) or "",
            fecha_limite=_fecha(m["fecha_limite"]) or "",
            estado="cerrado" if m["estado"] == "cerrado" else "abierto",
            fecha_cierre=_fecha(m["fecha_cierre"]),
            orfeo_salida=_texto(m["orfeo_salida"]),
        )
        for m in await bd.fetch(_SQL_MANUALES)
    ]
    if not para_la_base or not manuales:
        return DatosApp(manuales=manuales, hoy=hoy)
    buscados = sorted({radicado_comparable(m.radicado) for m in manuales})
    en_excel = {
        k
        for f in await bd.fetch(_SQL_EN_EXCEL, buscados)
        for k in (radicado_comparable(_texto(f["orfeo_entrada"])), radicado_comparable(_texto(f["radicacion_ente"])))
        if k in buscados
    }
    organismos = tuple(
        (str(o["organismo"]), _texto(o["tipo_organismo"]) or "", int(o["id"])) for o in await bd.fetch(_SQL_ORGANISMOS)
    )
    return DatosApp(manuales=manuales, hoy=hoy, en_excel=frozenset(en_excel), organismos=organismos)


class RepositorioHistoricoBd:
    """Una transacción corta por operación, como el usuario de la petición."""

    def __init__(self, transacciones: TransaccionesDeUsuario) -> None:
        self._transacciones = transacciones

    async def leer(self) -> tuple[list[FilaHistoricoBd], list[CierreApp], DatosApp]:
        async with self._transacciones.abrir(solo_lectura=True) as bd:
            filas = await bd.fetch(_SQL_HISTORICO)
            cierres = await bd.fetch(_SQL_CIERRES)
            app = await _datos_app(bd, para_la_base=False)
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
            _cierres(cierres),
            app,
        )

    async def leer_json(self, conocida: str | None) -> tuple[ListaJson | None, list[CierreApp], DatosApp, str]:
        """La misma lectura que ``leer``, armada en la base (``_SQL_HISTORICO_JSON``), con su etiqueta, en UNA
        transacción de solo lectura. La lista es ``None`` si la etiqueta actual es ``conocida``. La huella se lee ANTES
        que las filas: si alguien las cambiara en medio, la etiqueta sería la vieja y la siguiente lectura trae todo."""
        async with self._transacciones.abrir(solo_lectura=True) as bd:
            filas_cierres = await bd.fetch(_SQL_CIERRES)
            cierres = _cierres(filas_cierres)
            app = await _datos_app(bd, para_la_base=True)
            etiqueta = f"{await bd.fetchval(_SQL_HUELLA)}-{huella_de_cierres(cierres, _SQL_HISTORICO_JSON, app)}"
            if etiqueta == conocida:
                return None, cierres, app, etiqueta
            fila = await bd.fetchrow(_SQL_HISTORICO_JSON, MARCA_DE_CIERRE)
        lista, _ = self._lista(fila, filas_cierres)
        return lista, cierres, app, etiqueta

    async def leer_json_parte(self, parte: Parte) -> tuple[ListaJson, list[CierreApp], DatosApp]:
        """Como ``leer_json``, pero solo las filas de la parte (``_SQL_HISTORICO_JSON_PARTE``), en UNA transacción de
        solo lectura con los cierres."""
        async with self._transacciones.abrir(solo_lectura=True) as bd:
            cierres = await bd.fetch(_SQL_CIERRES)
            app = await _datos_app(bd, para_la_base=False)
            fila = await bd.fetchrow(
                _SQL_HISTORICO_JSON_PARTE, MARCA_DE_CIERRE, parte.desde, parte.vigencia, parte.limite
            )
        lista, de_la_app = self._lista(fila, cierres)
        return lista, de_la_app, app

    @staticmethod
    def _lista(fila: asyncpg.Record | None, cierres: list[asyncpg.Record]) -> tuple[ListaJson, list[CierreApp]]:
        lista = ListaJson(texto=None, con_cierre=[], llaves=[], max_recibo=None, max_respuesta=None)
        if fila is not None:
            lista = ListaJson(
                texto=_texto(fila["texto"]),
                con_cierre=[str(x) for x in fila["con_cierre"] or []],
                llaves=[str(x) for x in fila["llaves"] or []],
                max_recibo=_texto(fila["max_recibo"]),
                max_respuesta=_texto(fila["max_respuesta"]),
                total=int(fila["total"] or 0),
            )
        return lista, _cierres(cierres)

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
