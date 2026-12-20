"""Repositorio de ``planes`` (B-36, parte 1: lectura) sobre PostgreSQL, SIEMPRE con la identidad del usuario
(``core/transacciones.py``): ``set local role authenticated`` con sus claims, y la RLS de la base decide las filas.

Políticas de lectura que recortan (leídas el 7-dic-2026; los scripts 39, 40 y 44 solo cambian escrituras):

* ``pm_planes_read`` (``28_planes_quien_hace_que.sql:196-203``): supervisión ve todo; secretario y enlace, los planes
  que crearon o donde su dependencia tiene un hallazgo o una acción;
* ``pm_hall_read`` (``28:218-224``): supervisión todo; la dependencia, los hallazgos suyos o con acciones suyas;
* ``pm_acc_read`` y ``pm_av_read`` (``13_planes_mejoramiento.sql:208-211`` y ``:218-221``): la dependencia, solo lo
  suyo;
* ``pm_tras_read`` (``18:32-33``), ``pm_pror_read`` y ``pm_inf_read`` (``20:103-104`` y ``:240-241``): solo
  supervisión (admin, alcalde, control interno); la dependencia recibe listas vacías, como en la 3.0;
* ``archivo_doc_leer`` (``20:193-194``) para supervisión y ``archivo_doc_leer_dep`` (``29:124-125``): la dependencia
  ve solo los documentos que ella subió.

``current_rol()`` (``36_rol_nulo_niega.sql``) es nulo para una cuenta inactiva: no ve nada (además la ruta ya la
rechazó con 403).

Consultas (lista blanca de ``core/sql_permitido.py``; valores solo por parámetros): cada tabla con TODAS sus columnas
(como ``select *`` de la 3.0, ver ``dominio/modelos.py``) y el orden de ``todo(tabla, orden)`` seguido de ``id``
(``frontend/src/datos/supabase/index.ts:566-606``). La 3.0 lee por páginas de 1000; aquí cada tabla se lee de una vez
dentro de UNA transacción de solo lectura (todas las tablas ven el mismo momento de la base; DISENO_BACKEND §8,
«Paginación»). Para un plan, las mismas consultas con ``plan_id = $1`` (y ``id = $1`` para el plan).
"""

from __future__ import annotations

from collections.abc import Sequence
from typing import Final
from uuid import UUID

import asyncpg

from control_entes.core.contexto_bd import ConexionUsuario
from control_entes.core.transacciones import TransaccionesDeUsuario
from control_entes.modules.planes.dominio.modelos import (
    ACCIONES,
    AVANCES,
    DOCUMENTOS,
    HALLAZGOS,
    INFORMES,
    PLANES,
    PRORROGAS,
    TRASLADOS,
    DatosPlanes,
    Fila,
    PlanDetalle,
    Relacionados,
    Tabla,
    fila_json,
)

_SQL_PLANES: Final = (
    "select p.cierre_at, p.cierre_motivo, p.cierre_por, p.cierre_por_email, "
    "p.contraloria, p.created_at, p.created_by, p.direccion_tecnica, p.ejercicio, p.ente_id, p.entidad, "
    "p.estado, p.eval_cgsc_fecha, p.fecha_informe, p.fecha_radicacion_informe, p.fecha_suscripcion, p.formato, "
    "p.id, p.modalidad, p.nit, p.numero_informe, p.observaciones, p.ordenador_gasto, p.periodo_auditado, "
    "p.plan_firmado_doc_id, p.plan_origen_id, p.puntaje_cgsc, p.radicado_orfeo, p.representante_legal, "
    "p.requerimiento_id, "
    "p.resolucion, p.suscripcion_registrada_at, p.suscripcion_registrada_uid, p.suscrito_cargo, "
    "p.suscrito_nombre, p.tipo_ejercicio, p.updated_at, p.vigencia_pvcft from public.pm_planes p order by "
    "p.fecha_suscripcion, p.id"
)
_SQL_PLANES_DE_PLAN: Final = (
    "select p.cierre_at, p.cierre_motivo, p.cierre_por, p.cierre_por_email, "
    "p.contraloria, p.created_at, p.created_by, p.direccion_tecnica, p.ejercicio, p.ente_id, p.entidad, "
    "p.estado, p.eval_cgsc_fecha, p.fecha_informe, p.fecha_radicacion_informe, p.fecha_suscripcion, p.formato, "
    "p.id, p.modalidad, p.nit, p.numero_informe, p.observaciones, p.ordenador_gasto, p.periodo_auditado, "
    "p.plan_firmado_doc_id, p.plan_origen_id, p.puntaje_cgsc, p.radicado_orfeo, p.representante_legal, "
    "p.requerimiento_id, "
    "p.resolucion, p.suscripcion_registrada_at, p.suscripcion_registrada_uid, p.suscrito_cargo, "
    "p.suscrito_nombre, p.tipo_ejercicio, p.updated_at, p.vigencia_pvcft from public.pm_planes p where p.id = $1 "
    "order by p.fecha_suscripcion, p.id"
)
_SQL_HALLAZGOS: Final = (
    "select h.causa, h.causa_detalle, h.causa_documento, h.causa_metodo, h.causa_raiz, h.connotaciones, "
    "h.created_at, h.cuantia, h.dependencia_id, h.dependencia_texto, h.descripcion, h.efecto, h.eval_cgsc, "
    "h.eval_cgsc_fecha, h.eval_cgsc_obs, h.formulacion_enviado_at, h.formulacion_enviado_por, "
    "h.formulacion_enviado_uid, h.formulacion_estado, h.formulacion_obs, h.formulacion_revisado_at, "
    "h.formulacion_revisado_por, h.id, h.macroproceso, h.numero, h.orden, h.plan_id, h.sia_cargado_at, "
    "h.updated_at from public.pm_hallazgos h order by h.orden, h.id"
)
_SQL_HALLAZGOS_DE_PLAN: Final = (
    "select h.causa, h.causa_detalle, h.causa_documento, h.causa_metodo, h.causa_raiz, h.connotaciones, "
    "h.created_at, h.cuantia, h.dependencia_id, h.dependencia_texto, h.descripcion, h.efecto, h.eval_cgsc, "
    "h.eval_cgsc_fecha, h.eval_cgsc_obs, h.formulacion_enviado_at, h.formulacion_enviado_por, "
    "h.formulacion_enviado_uid, h.formulacion_estado, h.formulacion_obs, h.formulacion_revisado_at, "
    "h.formulacion_revisado_por, h.id, h.macroproceso, h.numero, h.orden, h.plan_id, h.sia_cargado_at, "
    "h.updated_at from public.pm_hallazgos h where h.plan_id = $1 order by h.orden, h.id"
)
_SQL_ACCIONES: Final = (
    "select a.accion, a.actividad, a.avance, a.cal_cumplimiento, a.cal_efectividad, a.cantidad, a.created_at, "
    "a.daci_fecha, a.daci_observacion, a.daci_por, a.daci_verificacion, a.dependencia_id, a.fecha_corte, "
    "a.fecha_fin, a.fecha_fin_original, a.fecha_inicio, a.fuente_verificacion, a.hallazgo_id, a.id, "
    "a.lugar_verificacion, a.meta, a.obs_ci, a.obs_ci_at, a.obs_ci_estado, a.orden, a.plan_id, a.proposito, "
    "a.responsable, a.unidad_medida, a.updated_at from public.pm_acciones a order by a.orden, a.id"
)
_SQL_ACCIONES_DE_PLAN: Final = (
    "select a.accion, a.actividad, a.avance, a.cal_cumplimiento, a.cal_efectividad, a.cantidad, a.created_at, "
    "a.daci_fecha, a.daci_observacion, a.daci_por, a.daci_verificacion, a.dependencia_id, a.fecha_corte, "
    "a.fecha_fin, a.fecha_fin_original, a.fecha_inicio, a.fuente_verificacion, a.hallazgo_id, a.id, "
    "a.lugar_verificacion, a.meta, a.obs_ci, a.obs_ci_at, a.obs_ci_estado, a.orden, a.plan_id, a.proposito, "
    "a.responsable, a.unidad_medida, a.updated_at from public.pm_acciones a where a.plan_id = $1 order by "
    "a.orden, a.id"
)
_SQL_AVANCES: Final = (
    "select v.accion_id, v.cantidad, v.created_at, v.dependencia_id, v.descripcion, v.estado, v.fecha_corte, "
    "v.id, v.observacion, v.plan_id, v.radicado_orfeo, v.reportado_email, v.reportado_por, v.revisado_at, "
    "v.revisado_email, v.revisado_por, v.soporte_hash, v.soporte_path from public.pm_avances v order by "
    "v.created_at, v.id"
)
_SQL_AVANCES_DE_PLAN: Final = (
    "select v.accion_id, v.cantidad, v.created_at, v.dependencia_id, v.descripcion, v.estado, v.fecha_corte, "
    "v.id, v.observacion, v.plan_id, v.radicado_orfeo, v.reportado_email, v.reportado_por, v.revisado_at, "
    "v.revisado_email, v.revisado_por, v.soporte_hash, v.soporte_path from public.pm_avances v where v.plan_id "
    "= $1 order by v.created_at, v.id"
)
_SQL_TRASLADOS: Final = (
    "select t.created_at, t.created_by, t.destino, t.estado, t.fecha, t.hallazgo_id, t.id, t.observaciones, "
    "t.plan_id, t.radicado, t.tipo, t.updated_at from public.pm_traslados t order by t.created_at, t.id"
)
_SQL_TRASLADOS_DE_PLAN: Final = (
    "select t.created_at, t.created_by, t.destino, t.estado, t.fecha, t.hallazgo_id, t.id, t.observaciones, "
    "t.plan_id, t.radicado, t.tipo, t.updated_at from public.pm_traslados t where t.plan_id = $1 order by "
    "t.created_at, t.id"
)
_SQL_PRORROGAS: Final = (
    "select r.accion_id, r.corte, r.created_at, r.created_by, r.estado, r.fecha_nueva, r.fecha_respuesta, "
    "r.fecha_solicitud, r.fecha_vencimiento_anterior, r.id, r.observaciones, r.plan_id, r.radicado_respuesta, "
    "r.radicado_solicitud, r.tipo, r.updated_at from public.pm_prorrogas r order by r.created_at, r.id"
)
_SQL_PRORROGAS_DE_PLAN: Final = (
    "select r.accion_id, r.corte, r.created_at, r.created_by, r.estado, r.fecha_nueva, r.fecha_respuesta, "
    "r.fecha_solicitud, r.fecha_vencimiento_anterior, r.id, r.observaciones, r.plan_id, r.radicado_respuesta, "
    "r.radicado_solicitud, r.tipo, r.updated_at from public.pm_prorrogas r where r.plan_id = $1 order by "
    "r.created_at, r.id"
)
_SQL_INFORMES: Final = (
    "select i.corte, i.created_at, i.created_by, i.documento_id, i.fecha_envio, i.id, i.observaciones, "
    "i.plan_id, i.radicado_orfeo from public.pm_informes_avance i order by i.created_at, i.id"
)
_SQL_INFORMES_DE_PLAN: Final = (
    "select i.corte, i.created_at, i.created_by, i.documento_id, i.fecha_envio, i.id, i.observaciones, "
    "i.plan_id, i.radicado_orfeo from public.pm_informes_avance i where i.plan_id = $1 order by i.created_at, "
    "i.id"
)
_SQL_DOCUMENTOS: Final = (
    "select d.created_at, d.eliminado_at, d.eliminado_por, d.id, d.mime, d.nombre, d.observaciones, d.path, "
    "d.plan_id, d.radicado_orfeo, d.requerimiento_id, d.sha256, d.subido_email, d.subido_por, d.tamano, d.tipo "
    "from public.archivo_documentos d order by d.created_at, d.id"
)
_SQL_DOCUMENTOS_DE_PLAN: Final = (
    "select d.created_at, d.eliminado_at, d.eliminado_por, d.id, d.mime, d.nombre, d.observaciones, d.path, "
    "d.plan_id, d.radicado_orfeo, d.requerimiento_id, d.sha256, d.subido_email, d.subido_por, d.tamano, d.tipo "
    "from public.archivo_documentos d where d.plan_id = $1 order by d.created_at, d.id"
)


def _filas(tabla: Tabla, registros: Sequence[asyncpg.Record]) -> list[Fila]:
    return [fila_json(tabla.columnas, r) for r in registros]


async def _relacionados_todos(bd: ConexionUsuario) -> Relacionados:
    return Relacionados(
        hallazgos=_filas(HALLAZGOS, await bd.fetch(_SQL_HALLAZGOS)),
        acciones=_filas(ACCIONES, await bd.fetch(_SQL_ACCIONES)),
        avances=_filas(AVANCES, await bd.fetch(_SQL_AVANCES)),
        traslados=_filas(TRASLADOS, await bd.fetch(_SQL_TRASLADOS)),
        prorrogas=_filas(PRORROGAS, await bd.fetch(_SQL_PRORROGAS)),
        informes=_filas(INFORMES, await bd.fetch(_SQL_INFORMES)),
        documentos=_filas(DOCUMENTOS, await bd.fetch(_SQL_DOCUMENTOS)),
    )


async def _relacionados_de(bd: ConexionUsuario, plan: UUID) -> Relacionados:
    return Relacionados(
        hallazgos=_filas(HALLAZGOS, await bd.fetch(_SQL_HALLAZGOS_DE_PLAN, plan)),
        acciones=_filas(ACCIONES, await bd.fetch(_SQL_ACCIONES_DE_PLAN, plan)),
        avances=_filas(AVANCES, await bd.fetch(_SQL_AVANCES_DE_PLAN, plan)),
        traslados=_filas(TRASLADOS, await bd.fetch(_SQL_TRASLADOS_DE_PLAN, plan)),
        prorrogas=_filas(PRORROGAS, await bd.fetch(_SQL_PRORROGAS_DE_PLAN, plan)),
        informes=_filas(INFORMES, await bd.fetch(_SQL_INFORMES_DE_PLAN, plan)),
        documentos=_filas(DOCUMENTOS, await bd.fetch(_SQL_DOCUMENTOS_DE_PLAN, plan)),
    )


class RepositorioPlanesBd:
    """Una transacción corta DE SOLO LECTURA por operación, como el usuario de la petición."""

    def __init__(self, transacciones: TransaccionesDeUsuario) -> None:
        self._transacciones = transacciones

    async def datos(self) -> DatosPlanes:
        async with self._transacciones.abrir(solo_lectura=True) as bd:
            planes = _filas(PLANES, await bd.fetch(_SQL_PLANES))
            relacionados = await _relacionados_todos(bd)
        return DatosPlanes(planes=planes, relacionados=relacionados)

    async def planes(self) -> list[Fila]:
        async with self._transacciones.abrir(solo_lectura=True) as bd:
            return _filas(PLANES, await bd.fetch(_SQL_PLANES))

    async def detalle(self, plan_id: str) -> PlanDetalle | None:
        plan = UUID(plan_id)
        async with self._transacciones.abrir(solo_lectura=True) as bd:
            fila = await bd.fetchrow(_SQL_PLANES_DE_PLAN, plan)
            if fila is None:
                return None
            relacionados = await _relacionados_de(bd, plan)
        return PlanDetalle(plan=fila_json(PLANES.columnas, fila), relacionados=relacionados)
