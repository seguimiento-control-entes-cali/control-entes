"""Casos de uso de la PARTE 4 de ``planes`` (B-36). La ruta ya filtró el rol (defensa en profundidad); la BASE decide
(funciones ``security definer`` y políticas, ver ``dominio/parte4.py``). Aquí solo se traducen los resultados."""

from __future__ import annotations

import json
from collections.abc import Mapping
from datetime import date

from control_entes.modules.planes.dominio.escrituras import (
    MENSAJE_NADA_QUE_GUARDAR,
    MENSAJE_NO_EXISTE,
    MENSAJE_SIN_PERMISO,
)
from control_entes.modules.planes.dominio.modelos import Fila
from control_entes.modules.planes.dominio.parte4 import (
    CambioP4,
    RepositorioParte4,
    TipoParte4,
    revisar_carga,
    valores_para_bd_p4,
)
from control_entes.shared.errores import DatosRechazados, NoEncontrado, SinPermiso


async def crear(repositorio: RepositorioParte4, tipo: TipoParte4, recibidos: Mapping[str, object]) -> str:
    """``guardar('pror' | 'inf', datos)`` sin id (``frontend/src/datos/supabase/index.ts:641-647``)."""
    return await repositorio.crear(CambioP4(tipo, valores_para_bd_p4(tipo, recibidos)))


async def actualizar(
    repositorio: RepositorioParte4, tipo: TipoParte4, registro_id: str, recibidos: Mapping[str, object]
) -> str:
    """``guardar('pror' | 'inf', datos, id)`` (``index.ts:632-639``): solo cambian las columnas recibidas."""
    if not recibidos:
        raise DatosRechazados(MENSAJE_NADA_QUE_GUARDAR)
    resultado = await repositorio.actualizar(CambioP4(tipo, valores_para_bd_p4(tipo, recibidos)), registro_id)
    if resultado == "no_visible":
        raise NoEncontrado(MENSAJE_NO_EXISTE)
    if resultado == "sin_permiso":
        raise SinPermiso(MENSAJE_SIN_PERMISO)
    return registro_id


async def importar(repositorio: RepositorioParte4, carga: Mapping[str, object]) -> str:
    """``importar(carga)`` (``index.ts:870-874``): la carga va a ``pm_importar`` tal como llegó."""
    revisar_carga(carga)
    return await repositorio.importar(json.dumps(carga, ensure_ascii=False))


async def papelera(repositorio: RepositorioParte4) -> list[Fila]:
    return await repositorio.papelera()


async def restaurar(repositorio: RepositorioParte4, audit_id: int) -> str:
    return await repositorio.restaurar(audit_id)


async def resolver_prorroga(
    repositorio: RepositorioParte4, prorroga_id: str, estado: str, radicado: str, fecha: date
) -> None:
    await repositorio.resolver_prorroga(prorroga_id, estado, radicado, fecha)


async def enviar_formulacion(repositorio: RepositorioParte4, hallazgo_id: str) -> None:
    await repositorio.enviar_formulacion(hallazgo_id)


async def revisar_formulacion(repositorio: RepositorioParte4, hallazgo_id: str, estado: str, observacion: str) -> None:
    await repositorio.revisar_formulacion(hallazgo_id, estado, observacion)


async def marcar_sia(repositorio: RepositorioParte4, plan_id: str, fecha: date) -> int:
    return await repositorio.marcar_sia(plan_id, fecha)


async def buscar_informe(repositorio: RepositorioParte4, contraloria: str, numero: str) -> list[Fila]:
    return await repositorio.buscar_informe(contraloria, numero)
