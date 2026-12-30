"""Escrituras de ``planes`` (B-36, parte 2) sobre PostgreSQL, SIEMPRE como el usuario (``core/transacciones.py``:
``set local role authenticated`` con sus claims). La base decide: políticas ``pm_planes_ins/upd`` y ``pm_hall_ins/del``
(39:105-113), ``pm_hall_upd`` (28:230-234), ``pm_acc_ins/upd`` (28:244-256) y ``pm_acc_del`` (39:96-100),
``pm_tras_write`` (18:35-37), y los disparadores de los scripts 13, 28 y 40. El backend NUNCA escribe en ``audit_log``:
lo hace ``audit_trigger`` de cada tabla.

Consultas (lista blanca de ``core/sql_permitido.py``; valores solo por parámetros; texto LITERAL, como exige
``tests/unit/test_candados_sql.py``):

* crear: ``insert`` con las columnas de ``dominio.escrituras.CREAR_*`` y ``returning id`` (como ``insert(...).select(
  'id')`` de la 3.0, ``frontend/src/datos/supabase/index.ts:641-646``);
* actualizar: ``update`` de TODAS las columnas de ``ACTUALIZAR_*``, cada una con ``case when '<columna>' =
  any($1::text[]) then $n else <columna actual> end``: solo cambian las que llegaron (``$1`` es la lista de nombres
  recibidos), como ``update(o)`` de PostgREST (:633-639). Las que no llegaron se asignan a sí mismas: los
  disparadores comparan valores (``is distinct from``) y no ven cambio. OJO: ``trg_pm_planes_suscribir_guard`` es
  ``before update of estado`` (40:429) y se dispara en cada actualización del plan; su regla solo actúa si el estado
  ENTRA a ``en_ejecucion`` (40:404), así que no cambia nada. En cambio ``trg_pm_calificacion_guard`` (``before update
  of cal_cumplimiento, cal_efectividad``, 20:72) mira el valor nuevo (20:63): por eso, si la actualización de una
  acción no trae calificación, se usa ``_SQL_ACTUALIZAR_ACCION_SIN_CALIFICACION``, que no nombra esas columnas (como
  la 3.0; corrección del validador de B-36 p2);
* versión (ediciones a la vez, PR #254): el ``update`` de plan, hallazgo y acción lleva al final ``and ($n::timestamptz
  is null or updated_at = $n)``, como el filtro ``updated_at = version`` de la 3.0 (``guardar`` en
  ``datos/supabase/index.ts``): con ``null`` se guarda como siempre; con la versión, solo si nadie cambió la fila
  después de abrir el formulario. Si no tocó nada, se lee ``updated_at`` (misma transacción): distinto = 409;
* borrar: ``delete ... returning id``; el plan, con la RPC ``pm_eliminar_plan`` (19:151-166; la 3.0, index.ts:649-652);
  con motivo (script 60), la RPC ``pm_eliminar_con_motivo`` para plan, hallazgo y acción;
* si ``update``/``delete`` no tocó ninguna fila, en la MISMA transacción se mira si el usuario la ve (``exists``): si la
  ve, la política de escritura se lo negó (403); si no, no existe para él (404). La 3.0 en ese caso no avisa nada
  (PostgREST responde éxito con 0 filas): ver «diferencias» en ``docs/backend/B36_PLANES.md`` §2.

Errores (por FUERA de la transacción, que ya se deshizo): restricciones con texto de ``errorPlanes``
(``dominio.escrituras.MENSAJES_DE_RESTRICCION``), única → 409, ``check`` → 422; ``raise exception`` de los
disparadores y funciones → 422 con el texto de la base; política RLS que rechaza la fila nueva → 403 «Tu rol no tiene
permiso para esta operación» (``errorRequerimiento``, index.ts:102-103); llave foránea → 422 con texto propio; número
fuera del rango de la columna → 422.
"""

from __future__ import annotations

from collections.abc import Iterator
from contextlib import contextmanager
from datetime import datetime
from typing import Final
from uuid import UUID

import asyncpg

from control_entes.core.contexto_bd import ConexionUsuario
from control_entes.core.errores_bd import MENSAJE_RESTRICCION, errores_de_escritura
from control_entes.core.transacciones import TransaccionesDeUsuario
from control_entes.modules.planes.dominio.escrituras import (
    COLUMNAS_AL_ACTUALIZAR,
    COLUMNAS_AL_CREAR,
    MENSAJE_ACCION_AJENA,
    MENSAJE_LLAVE,
    MENSAJE_SIN_PERMISO,
    MENSAJES_DE_RESTRICCION,
    OPCIONALES_AL_CREAR,
    TIPOS_CON_VERSION,
    Cambio,
    Resultado,
    Tipo,
    TipoBorrable,
    TipoConMotivo,
    columnas_al_actualizar,
)
from control_entes.shared.errores import DatosRechazados, SinPermiso

_SQL_CREAR_PLAN: Final = (
    "insert into public.pm_planes (formato, contraloria, ejercicio, tipo_ejercicio, fecha_suscripcion, "
    "vigencia_pvcft, periodo_auditado, modalidad, nit, numero_informe, fecha_informe, radicado_orfeo, estado, "
    "resolucion, fecha_radicacion_informe, direccion_tecnica, requerimiento_id, entidad, representante_legal, "
    "ordenador_gasto, observaciones, cierre_motivo) values ($1::text, $2::text, $3::text, $4::text, $5::date, "
    "$6::text, $7::text, $8::text, $9::text, $10::text, $11::date, $12::text, $13::text, $14::text, $15::date, "
    "$16::text, $17::uuid, $18::text, $19::text, $20::text, $21::text, $22::text) returning id"
)
_SQL_ACTUALIZAR_PLAN: Final = (
    "update public.pm_planes p set formato = case when 'formato' = any($1::text[]) then $2::text else p.formato "
    "end, contraloria = case when 'contraloria' = any($1::text[]) then $3::text else p.contraloria end, ejercicio"
    " = case when 'ejercicio' = any($1::text[]) then $4::text else p.ejercicio end, tipo_ejercicio = case when "
    "'tipo_ejercicio' = any($1::text[]) then $5::text else p.tipo_ejercicio end, fecha_suscripcion = case when "
    "'fecha_suscripcion' = any($1::text[]) then $6::date else p.fecha_suscripcion end, vigencia_pvcft = case when"
    " 'vigencia_pvcft' = any($1::text[]) then $7::text else p.vigencia_pvcft end, periodo_auditado = case when "
    "'periodo_auditado' = any($1::text[]) then $8::text else p.periodo_auditado end, modalidad = case when "
    "'modalidad' = any($1::text[]) then $9::text else p.modalidad end, nit = case when 'nit' = any($1::text[]) "
    "then $10::text else p.nit end, numero_informe = case when 'numero_informe' = any($1::text[]) then $11::text "
    "else p.numero_informe end, fecha_informe = case when 'fecha_informe' = any($1::text[]) then $12::date else "
    "p.fecha_informe end, radicado_orfeo = case when 'radicado_orfeo' = any($1::text[]) then $13::text else "
    "p.radicado_orfeo end, estado = case when 'estado' = any($1::text[]) then $14::text else p.estado end, "
    "resolucion = case when 'resolucion' = any($1::text[]) then $15::text else p.resolucion end, "
    "fecha_radicacion_informe = case when 'fecha_radicacion_informe' = any($1::text[]) then $16::date else "
    "p.fecha_radicacion_informe end, direccion_tecnica = case when 'direccion_tecnica' = any($1::text[]) then "
    "$17::text else p.direccion_tecnica end, requerimiento_id = case when 'requerimiento_id' = any($1::text[]) "
    "then $18::uuid else p.requerimiento_id end, entidad = case when 'entidad' = any($1::text[]) then $19::text "
    "else p.entidad end, representante_legal = case when 'representante_legal' = any($1::text[]) then $20::text "
    "else p.representante_legal end, ordenador_gasto = case when 'ordenador_gasto' = any($1::text[]) then "
    "$21::text else p.ordenador_gasto end, observaciones = case when 'observaciones' = any($1::text[]) then "
    "$22::text else p.observaciones end, puntaje_cgsc = case when 'puntaje_cgsc' = any($1::text[]) then "
    "$23::numeric else p.puntaje_cgsc end, eval_cgsc_fecha = case when 'eval_cgsc_fecha' = any($1::text[]) then "
    "$24::date else p.eval_cgsc_fecha end, suscrito_nombre = case when 'suscrito_nombre' = any($1::text[]) then "
    "$25::text else p.suscrito_nombre end, suscrito_cargo = case when 'suscrito_cargo' = any($1::text[]) then "
    "$26::text else p.suscrito_cargo end, cierre_motivo = case when 'cierre_motivo' = any($1::text[]) then "
    "$27::text else p.cierre_motivo end where p.id = $28 and ($29::timestamptz is null or p.updated_at = "
    "$29::timestamptz) returning p.id"
)
_SQL_VISIBLE_PLAN: Final = "select exists (select 1 from public.pm_planes p where p.id = $1) as visible"
# Ediciones a la vez: la versión actual de la fila, si el usuario la ve (la RLS de lectura decide, como en la 3.0)
_SQL_VERSION_PLAN: Final = "select p.updated_at from public.pm_planes p where p.id = $1"
_SQL_CREAR_HALLAZGO: Final = (
    "insert into public.pm_hallazgos (plan_id, numero, descripcion, causa, efecto, connotaciones, cuantia, "
    "macroproceso, dependencia_id, orden) values ($1::uuid, $2::text, $3::text, $4::text, $5::text, $6::text[], "
    "$7::numeric, $8::text, $9::bigint, $10::integer) returning id"
)
_SQL_ACTUALIZAR_HALLAZGO: Final = (
    "update public.pm_hallazgos h set plan_id = case when 'plan_id' = any($1::text[]) then $2::uuid else "
    "h.plan_id end, numero = case when 'numero' = any($1::text[]) then $3::text else h.numero end, descripcion = "
    "case when 'descripcion' = any($1::text[]) then $4::text else h.descripcion end, causa = case when 'causa' = "
    "any($1::text[]) then $5::text else h.causa end, efecto = case when 'efecto' = any($1::text[]) then $6::text "
    "else h.efecto end, connotaciones = case when 'connotaciones' = any($1::text[]) then $7::text[] else "
    "h.connotaciones end, cuantia = case when 'cuantia' = any($1::text[]) then $8::numeric else h.cuantia end, "
    "macroproceso = case when 'macroproceso' = any($1::text[]) then $9::text else h.macroproceso end, dependencia_id = "
    "case when 'dependencia_id' = any($1::text[]) then $10::bigint else h.dependencia_id end, eval_cgsc ="
    " case when 'eval_cgsc' = any($1::text[]) then $11::text else h.eval_cgsc end, eval_cgsc_obs = case when "
    "'eval_cgsc_obs' = any($1::text[]) then $12::text else h.eval_cgsc_obs end, eval_cgsc_fecha = case when "
    "'eval_cgsc_fecha' = any($1::text[]) then $13::date else h.eval_cgsc_fecha end, causa_metodo = case when "
    "'causa_metodo' = any($1::text[]) then $14::text else h.causa_metodo end, causa_raiz = case when 'causa_raiz'"
    " = any($1::text[]) then $15::text else h.causa_raiz end, causa_detalle = case when 'causa_detalle' = "
    "any($1::text[]) then $16::jsonb else h.causa_detalle end where h.id = $17 and ($18::timestamptz is null or "
    "h.updated_at = $18::timestamptz) returning h.id"
)
_SQL_BORRAR_HALLAZGO: Final = "delete from public.pm_hallazgos h where h.id = $1 returning h.id"
_SQL_VISIBLE_HALLAZGO: Final = "select exists (select 1 from public.pm_hallazgos h where h.id = $1) as visible"
_SQL_VERSION_HALLAZGO: Final = "select h.updated_at from public.pm_hallazgos h where h.id = $1"
_SQL_CREAR_ACCION: Final = (
    "insert into public.pm_acciones (plan_id, hallazgo_id, accion, proposito, actividad, meta, unidad_medida, "
    "cantidad, fecha_inicio, fecha_fin, dependencia_id, responsable, fuente_verificacion, lugar_verificacion, "
    "orden) values ($1::uuid, $2::uuid, $3::text, $4::text, $5::text, $6::text, $7::text, $8::numeric, $9::date, "
    "$10::date, $11::bigint, $12::text, $13::text, $14::text, $15::integer) returning id"
)
_SQL_ACTUALIZAR_ACCION: Final = (
    "update public.pm_acciones a set plan_id = case when 'plan_id' = any($1::text[]) then $2::uuid else a.plan_id"
    " end, hallazgo_id = case when 'hallazgo_id' = any($1::text[]) then $3::uuid else a.hallazgo_id end, accion ="
    " case when 'accion' = any($1::text[]) then $4::text else a.accion end, proposito = case when 'proposito' = "
    "any($1::text[]) then $5::text else a.proposito end, actividad = case when 'actividad' = any($1::text[]) then"
    " $6::text else a.actividad end, meta = case when 'meta' = any($1::text[]) then $7::text else a.meta end, "
    "unidad_medida = case when 'unidad_medida' = any($1::text[]) then $8::text else a.unidad_medida end, cantidad"
    " = case when 'cantidad' = any($1::text[]) then $9::numeric else a.cantidad end, fecha_inicio = case when "
    "'fecha_inicio' = any($1::text[]) then $10::date else a.fecha_inicio end, fecha_fin = case when 'fecha_fin' ="
    " any($1::text[]) then $11::date else a.fecha_fin end, dependencia_id = case when 'dependencia_id' = "
    "any($1::text[]) then $12::bigint else a.dependencia_id end, responsable = case when 'responsable' = "
    "any($1::text[]) then $13::text else a.responsable end, fuente_verificacion = case when 'fuente_verificacion'"
    " = any($1::text[]) then $14::text else a.fuente_verificacion end, lugar_verificacion = case when "
    "'lugar_verificacion' = any($1::text[]) then $15::text else a.lugar_verificacion end, cal_cumplimiento = case"
    " when 'cal_cumplimiento' = any($1::text[]) then $16::smallint else a.cal_cumplimiento end, cal_efectividad ="
    " case when 'cal_efectividad' = any($1::text[]) then $17::smallint else a.cal_efectividad end, obs_ci = case "
    "when 'obs_ci' = any($1::text[]) then $18::text else a.obs_ci end, obs_ci_estado = case when 'obs_ci_estado' "
    "= any($1::text[]) then $19::text else a.obs_ci_estado end, obs_ci_at = case when 'obs_ci_at' = "
    "any($1::text[]) then $20::timestamptz else a.obs_ci_at end, daci_verificacion = case when "
    "'daci_verificacion' = any($1::text[]) then $21::text else a.daci_verificacion end, daci_fecha = case when "
    "'daci_fecha' = any($1::text[]) then $22::date else a.daci_fecha end, daci_observacion = case when "
    "'daci_observacion' = any($1::text[]) then $23::text else a.daci_observacion end, daci_por = case when "
    "'daci_por' = any($1::text[]) then $24::text else a.daci_por end where a.id = $25 and ($26::timestamptz is "
    "null or a.updated_at = $26::timestamptz) returning a.id"
)
_SQL_BORRAR_ACCION: Final = "delete from public.pm_acciones a where a.id = $1 returning a.id"
_SQL_ACTUALIZAR_ACCION_SIN_CALIFICACION: Final = (
    "update public.pm_acciones a set plan_id = case when 'plan_id' = any($1::text[]) then $2::uuid else a.plan_id "
    "end, hallazgo_id = case when 'hallazgo_id' = any($1::text[]) then $3::uuid else a.hallazgo_id end, accion = "
    "case when 'accion' = any($1::text[]) then $4::text else a.accion end, proposito = case when 'proposito' = "
    "any($1::text[]) then $5::text else a.proposito end, actividad = case when 'actividad' = any($1::text[]) then "
    "$6::text else a.actividad end, meta = case when 'meta' = any($1::text[]) then $7::text else a.meta end, "
    "unidad_medida = case when 'unidad_medida' = any($1::text[]) then $8::text else a.unidad_medida end, cantidad "
    "= case when 'cantidad' = any($1::text[]) then $9::numeric else a.cantidad end, fecha_inicio = case when "
    "'fecha_inicio' = any($1::text[]) then $10::date else a.fecha_inicio end, fecha_fin = case when 'fecha_fin' = "
    "any($1::text[]) then $11::date else a.fecha_fin end, dependencia_id = case when 'dependencia_id' = "
    "any($1::text[]) then $12::bigint else a.dependencia_id end, responsable = case when 'responsable' = "
    "any($1::text[]) then $13::text else a.responsable end, fuente_verificacion = case when 'fuente_verificacion' "
    "= any($1::text[]) then $14::text else a.fuente_verificacion end, lugar_verificacion = case when "
    "'lugar_verificacion' = any($1::text[]) then $15::text else a.lugar_verificacion end, obs_ci = case when "
    "'obs_ci' = any($1::text[]) then $16::text else a.obs_ci end, obs_ci_estado = case when 'obs_ci_estado' = "
    "any($1::text[]) then $17::text else a.obs_ci_estado end, obs_ci_at = case when 'obs_ci_at' = any($1::text[]) "
    "then $18::timestamptz else a.obs_ci_at end, daci_verificacion = case when 'daci_verificacion' = "
    "any($1::text[]) then $19::text else a.daci_verificacion end, daci_fecha = case when 'daci_fecha' = "
    "any($1::text[]) then $20::date else a.daci_fecha end, daci_observacion = case when 'daci_observacion' = "
    "any($1::text[]) then $21::text else a.daci_observacion end, daci_por = case when 'daci_por' = "
    "any($1::text[]) then $22::text else a.daci_por end where a.id = $23 and ($24::timestamptz is null or "
    "a.updated_at = $24::timestamptz) returning a.id"
)
_SQL_VISIBLE_ACCION: Final = "select exists (select 1 from public.pm_acciones a where a.id = $1) as visible"
_SQL_VERSION_ACCION: Final = "select a.updated_at from public.pm_acciones a where a.id = $1"
_SQL_CREAR_TRASLADO: Final = (
    "insert into public.pm_traslados (plan_id, hallazgo_id, tipo, estado, destino, radicado, fecha, "
    "observaciones) values ($1::uuid, $2::uuid, $3::text, $4::text, $5::text, $6::text, $7::date, $8::text) "
    "returning id"
)
_SQL_ACTUALIZAR_TRASLADO: Final = (
    "update public.pm_traslados t set plan_id = case when 'plan_id' = any($1::text[]) then $2::uuid else "
    "t.plan_id end, hallazgo_id = case when 'hallazgo_id' = any($1::text[]) then $3::uuid else t.hallazgo_id end,"
    " tipo = case when 'tipo' = any($1::text[]) then $4::text else t.tipo end, estado = case when 'estado' = "
    "any($1::text[]) then $5::text else t.estado end, destino = case when 'destino' = any($1::text[]) then "
    "$6::text else t.destino end, radicado = case when 'radicado' = any($1::text[]) then $7::text else t.radicado"
    " end, fecha = case when 'fecha' = any($1::text[]) then $8::date else t.fecha end, observaciones = case when "
    "'observaciones' = any($1::text[]) then $9::text else t.observaciones end where t.id = $10 returning t.id"
)
_SQL_BORRAR_TRASLADO: Final = "delete from public.pm_traslados t where t.id = $1 returning t.id"
_SQL_VISIBLE_TRASLADO: Final = "select exists (select 1 from public.pm_traslados t where t.id = $1) as visible"
_SQL_ELIMINAR_PLAN: Final = "select public.pm_eliminar_plan($1)"
# Script 60: eliminar con motivo (plan, hallazgo o acción); la función valida el motivo (10 a 1000 caracteres)
_SQL_ELIMINAR_CON_MOTIVO: Final = "select public.pm_eliminar_con_motivo($1::text, $2::uuid, $3::text)"
_NO_SE_ELIMINO: Final = "No se eliminó:"


# La guarda de la base (13:130) no ve un hallazgo ajeno y responde como si el plan no cuadrara: se dice con claridad
_ACCION_DE_OTRO_HALLAZGO: Final = "La acción no corresponde al plan de su hallazgo"


@contextmanager
def errores_de_planes() -> Iterator[None]:
    """``errores_de_escritura`` con los textos de ``errorPlanes``, más la política RLS, las llaves foráneas y los
    números fuera de rango."""
    try:
        with errores_de_escritura(MENSAJES_DE_RESTRICCION):
            yield
    except DatosRechazados as exc:
        if str(exc) == _ACCION_DE_OTRO_HALLAZGO:
            raise DatosRechazados(MENSAJE_ACCION_AJENA) from exc
        raise
    except asyncpg.InsufficientPrivilegeError as exc:
        if "row-level security" in (exc.message or ""):
            raise SinPermiso(MENSAJE_SIN_PERMISO) from exc
        raise  # otro permiso negado: lo responde core/bd.py (403 genérico)
    except asyncpg.ForeignKeyViolationError as exc:
        raise DatosRechazados(MENSAJE_LLAVE) from exc
    except asyncpg.NumericValueOutOfRangeError as exc:
        raise DatosRechazados(MENSAJE_RESTRICCION) from exc


# El candado de SQL exige que la consulta sea un texto literal o una constante de módulo: por eso cada tipo se elige
# con un ``if`` y no con un diccionario de consultas.
async def _insertar(bd: ConexionUsuario, tipo: Tipo, parametros: list[object]) -> object:
    if tipo == "plan":
        return await bd.fetchval(_SQL_CREAR_PLAN, *parametros)
    if tipo == "hall":
        return await bd.fetchval(_SQL_CREAR_HALLAZGO, *parametros)
    if tipo == "acc":
        return await bd.fetchval(_SQL_CREAR_ACCION, *parametros)
    return await bd.fetchval(_SQL_CREAR_TRASLADO, *parametros)


async def _actualizar(
    bd: ConexionUsuario, tipo: Tipo, parametros: list[object], *, sin_calificacion: bool = False
) -> object:
    if tipo == "plan":
        return await bd.fetchval(_SQL_ACTUALIZAR_PLAN, *parametros)
    if tipo == "hall":
        return await bd.fetchval(_SQL_ACTUALIZAR_HALLAZGO, *parametros)
    if tipo == "acc" and sin_calificacion:
        return await bd.fetchval(_SQL_ACTUALIZAR_ACCION_SIN_CALIFICACION, *parametros)
    if tipo == "acc":
        return await bd.fetchval(_SQL_ACTUALIZAR_ACCION, *parametros)
    return await bd.fetchval(_SQL_ACTUALIZAR_TRASLADO, *parametros)


async def _borrar(bd: ConexionUsuario, tipo: TipoBorrable, registro: UUID) -> object:
    if tipo == "hall":
        return await bd.fetchval(_SQL_BORRAR_HALLAZGO, registro)
    if tipo == "acc":
        return await bd.fetchval(_SQL_BORRAR_ACCION, registro)
    return await bd.fetchval(_SQL_BORRAR_TRASLADO, registro)


async def _visible(bd: ConexionUsuario, tipo: Tipo, registro: UUID) -> bool:
    if tipo == "plan":
        return bool(await bd.fetchval(_SQL_VISIBLE_PLAN, registro))
    if tipo == "hall":
        return bool(await bd.fetchval(_SQL_VISIBLE_HALLAZGO, registro))
    if tipo == "acc":
        return bool(await bd.fetchval(_SQL_VISIBLE_ACCION, registro))
    return bool(await bd.fetchval(_SQL_VISIBLE_TRASLADO, registro))


async def _sin_filas(bd: ConexionUsuario, tipo: Tipo, registro: UUID) -> Resultado:
    """Ninguna fila cambió: ¿el usuario la ve? (misma transacción, misma identidad)."""
    return "sin_permiso" if await _visible(bd, tipo, registro) else "no_visible"


async def _version_actual(bd: ConexionUsuario, tipo: Tipo, registro: UUID) -> object:
    if tipo == "plan":
        return await bd.fetchval(_SQL_VERSION_PLAN, registro)
    if tipo == "hall":
        return await bd.fetchval(_SQL_VERSION_HALLAZGO, registro)
    return await bd.fetchval(_SQL_VERSION_ACCION, registro)


async def _sin_filas_con_version(bd: ConexionUsuario, tipo: Tipo, registro: UUID, version: datetime) -> Resultado:
    """Ninguna fila cambió y llegó la versión: igual que la 3.0 (``guardar`` en ``datos/supabase/index.ts``), si el
    usuario ve la fila y su ``updated_at`` ya no es el que se abrió, otra persona la cambió (conflicto); si sigue igual,
    la política de escritura se lo negó (403); si no la ve, 404."""
    actual = await _version_actual(bd, tipo, registro)
    if actual is None:
        return "no_visible"
    return "conflicto" if actual != version else "sin_permiso"


class RepositorioEscrituraPlanesBd:
    """Una transacción corta DE ESCRITURA por operación, como el usuario de la petición."""

    def __init__(self, transacciones: TransaccionesDeUsuario) -> None:
        self._transacciones = transacciones

    async def crear(self, cambio: Cambio) -> str:
        parametros: list[object] = [
            cambio.valores.get(c) if c in OPCIONALES_AL_CREAR else cambio.valores[c]
            for c in COLUMNAS_AL_CREAR[cambio.tipo]
        ]
        with errores_de_planes():
            async with self._transacciones.abrir() as bd:
                nuevo = await _insertar(bd, cambio.tipo, parametros)
        return str(nuevo)

    async def actualizar(self, cambio: Cambio, registro_id: str) -> Resultado:
        columnas = columnas_al_actualizar(cambio.tipo, cambio.valores)
        sin_calificacion = columnas != COLUMNAS_AL_ACTUALIZAR[cambio.tipo]
        recibidas = [c for c in columnas if c in cambio.valores]
        parametros: list[object] = [recibidas, *(cambio.valores.get(c) for c in columnas)]
        registro = UUID(registro_id)
        with errores_de_planes():
            async with self._transacciones.abrir() as bd:
                if cambio.tipo in TIPOS_CON_VERSION:
                    parametros = [*parametros, registro, cambio.version]
                else:
                    parametros = [*parametros, registro]
                hecho = await _actualizar(bd, cambio.tipo, parametros, sin_calificacion=sin_calificacion)
                if hecho is None and cambio.version is not None:
                    return await _sin_filas_con_version(bd, cambio.tipo, registro, cambio.version)
                if hecho is None:
                    return await _sin_filas(bd, cambio.tipo, registro)
        return "hecho"

    async def eliminar(self, tipo: TipoBorrable, registro_id: str) -> Resultado:
        registro = UUID(registro_id)
        with errores_de_planes():
            async with self._transacciones.abrir() as bd:
                hecho = await _borrar(bd, tipo, registro)
                if hecho is None:
                    return await _sin_filas(bd, tipo, registro)
        return "hecho"

    async def eliminar_plan(self, plan_id: str) -> Resultado:
        registro = UUID(plan_id)
        with errores_de_planes():
            async with self._transacciones.abrir() as bd:
                if not await _visible(bd, "plan", registro):
                    return "no_visible"
                await bd.execute(_SQL_ELIMINAR_PLAN, registro)
        return "hecho"

    async def eliminar_con_motivo(self, tipo: TipoConMotivo, registro_id: str, motivo: str) -> Resultado:
        """Script 60: RPC ``pm_eliminar_con_motivo`` (el motivo queda en ``pm_motivos`` y en ``audit_log``). Antes se
        mira si el usuario ve el registro (404 si no); si lo ve y la base no lo deja borrar, 403 como ``eliminar``."""
        registro = UUID(registro_id)
        try:
            with errores_de_planes():
                async with self._transacciones.abrir() as bd:
                    if not await _visible(bd, tipo, registro):
                        return "no_visible"
                    await bd.execute(_SQL_ELIMINAR_CON_MOTIVO, tipo, registro, motivo)
        except DatosRechazados as exc:
            if str(exc).startswith(_NO_SE_ELIMINO):
                return "sin_permiso"
            raise
        return "hecho"
