"""Casos de uso de las ESCRITURAS de ``planes`` (B-36, parte 2). La ruta ya filtró el rol (defensa en profundidad); la
BASE decide si la escritura procede (políticas y disparadores, ver ``dominio/escrituras.py``). Aquí solo se traduce el
resultado del repositorio a la respuesta: una fila que el usuario no ve es 404 (no se revela que existe) y una que ve
pero no puede cambiar es 403 con el texto de la 3.0."""

from __future__ import annotations

from collections.abc import Mapping
from datetime import datetime

from control_entes.modules.planes.dominio.escrituras import (
    MENSAJE_CONFLICTO,
    MENSAJE_NADA_QUE_GUARDAR,
    MENSAJE_NO_EXISTE,
    MENSAJE_SIN_PERMISO,
    Cambio,
    RepositorioEscrituraPlanes,
    Resultado,
    Tipo,
    TipoBorrable,
    TipoConMotivo,
    valores_para_bd,
    version_para_bd,
)
from control_entes.modules.planes.dominio.modelos import MENSAJE_PLAN_NO_EXISTE
from control_entes.shared.errores import Conflicto, DatosRechazados, NoEncontrado, SinPermiso


def _segun(resultado: Resultado, no_existe: str = MENSAJE_NO_EXISTE) -> None:
    if resultado == "no_visible":
        raise NoEncontrado(no_existe)
    if resultado == "sin_permiso":
        raise SinPermiso(MENSAJE_SIN_PERMISO)
    if resultado == "conflicto":
        raise Conflicto(MENSAJE_CONFLICTO)


async def crear(repositorio: RepositorioEscrituraPlanes, tipo: Tipo, recibidos: Mapping[str, object]) -> str:
    """``guardar(tipo, datos)`` sin id (``frontend/src/datos/supabase/index.ts:641-647``): devuelve el id nuevo."""
    return await repositorio.crear(Cambio(tipo, valores_para_bd(tipo, recibidos)))


async def actualizar(
    repositorio: RepositorioEscrituraPlanes,
    tipo: Tipo,
    registro_id: str,
    recibidos: Mapping[str, object],
    version: datetime | None = None,
) -> str:
    """``guardar(tipo, datos, id, version)`` (``index.ts``, ``guardar``): solo cambian las columnas recibidas. Con
    ``version`` (plan, hallazgo o acción), si otra persona cambió la fila después de abrir el formulario, no se guarda
    y responde 409 con el texto de la 3.0 (``MENSAJE_CONFLICTO``), igual que el camino directo a Supabase."""
    if not recibidos:
        raise DatosRechazados(MENSAJE_NADA_QUE_GUARDAR)
    cambio = Cambio(tipo, valores_para_bd(tipo, recibidos), version_para_bd(tipo, version))
    _segun(await repositorio.actualizar(cambio, registro_id))
    return registro_id


async def eliminar(repositorio: RepositorioEscrituraPlanes, tipo: TipoBorrable, registro_id: str) -> None:
    """``eliminar(tipo, id)`` (``index.ts:649-652``)."""
    _segun(await repositorio.eliminar(tipo, registro_id))


async def eliminar_plan(repositorio: RepositorioEscrituraPlanes, plan_id: str) -> None:
    """``eliminarPlan(id)`` (``index.ts:653-656``, RPC ``pm_eliminar_plan``)."""
    _segun(await repositorio.eliminar_plan(plan_id), MENSAJE_PLAN_NO_EXISTE)


async def eliminar_con_motivo(
    repositorio: RepositorioEscrituraPlanes, tipo: TipoConMotivo, registro_id: str, motivo: str
) -> None:
    """Script 60: ``eliminar(tipo, id, motivo)`` y ``eliminarPlan(id, motivo)`` (RPC ``pm_eliminar_con_motivo``). La
    base exige el motivo (10 a 1000 caracteres) y lo anota en ``pm_motivos`` y en la auditoría."""
    no_existe = MENSAJE_PLAN_NO_EXISTE if tipo == "plan" else MENSAJE_NO_EXISTE
    _segun(await repositorio.eliminar_con_motivo(tipo, registro_id, motivo), no_existe)
