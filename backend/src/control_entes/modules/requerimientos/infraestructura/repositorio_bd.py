"""Repositorio de ``requerimientos`` sobre PostgreSQL, SIEMPRE con la identidad del usuario (``core/transacciones.py``).

Consultas (lista blanca de ``core/sql_permitido.py``; valores solo por parámetros):

* lista: las columnas del contrato desde ``public.v_requerimientos`` (vista ``security_invoker``, ``22:71-86``) con el
  orden de la 3.0 (``fecha_limite``, ``id``; ``frontend/src/datos/supabase/index.ts:1019-1025``). La 3.0 pide ``*``
  (además ``created_by``, ``created_at``, ``dias_restantes`` y ``semaforo``, que ninguna pantalla usa: el semáforo se
  recalcula en el navegador, ``dominio/requerimientos.ts:46``); aquí salen solo los campos del contrato y de una vez
  (DISENO_BACKEND §8, «Paginación»);
* crear: ``insert`` en ``public.requerimientos`` (``index.ts:1033-1036``) con ``returning id``; la política
  ``req_ins`` (``01:358-361``) decide (admin, o enlace en su dependencia) y el disparador ``trg_req_cierre_guard``
  (``39:503-526``) exige que nazca abierto;
* datos para el cierre: lectura del requerimiento (``req_read`` recorta: uno de otra dependencia «no existe»),
  ``public.hoy_colombia()`` (``22``) y si el ORFEO ya está en otro requerimiento VISIBLE;
* cerrar: ``public.cerrar_requerimiento($1, $2, $3, $4, $5)`` (``index.ts:1045-1051``);
* escalar: ``public.escalar_requerimiento($1, $2)`` (``index.ts:1060``);
* corregir: los datos actuales del requerimiento (``req_read``; para comparar, como la pantalla) y
  ``public.corregir_requerimiento($1, …, $8)`` (script 62: solo el Super administrador con código, con motivo);
* reabrir: el estado actual (``req_read``) y ``public.reabrir_requerimiento($1, $2)`` (script 63: solo el Super
  administrador con código, con motivo; el PDF no se borra del depósito);
* cerrar con ORFEO (script 70): ``public.revisar_cierre_orfeo($1::jsonb)`` (solo lee, en una transacción de solo
  lectura) y ``public.cerrar_con_orfeo($1::jsonb, $2)`` (solo el Super administrador con código, con motivo, todo o
  nada).

Errores (por FUERA de la transacción, que ya se deshizo; ``errorRequerimiento`` de la 3.0, ``index.ts:96-106``):
radicado u ORFEO repetidos → 409 con el texto de la 3.0; política RLS que rechaza la fila → 403 «Tu rol no tiene
permiso para esta operación»; ``raise exception`` de las funciones → 422 con el texto de la base; ``check`` → 422 con
el texto de la pantalla; llave foránea (ente o dependencia que no existe) → 422 con texto propio.
"""

from __future__ import annotations

import json
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import date
from typing import Final
from uuid import UUID

import asyncpg

from control_entes.core.errores_bd import errores_de_escritura
from control_entes.core.transacciones import TransaccionesDeUsuario
from control_entes.modules.requerimientos.dominio.modelos import (
    MENSAJE_LLAVE,
    MENSAJE_SIN_PERMISO,
    MENSAJES_DE_RESTRICCION,
    Canal,
    Correccion,
    DatosParaCierre,
    DatosParaCorregir,
    NuevoRequerimiento,
    Requerimiento,
    estado_de,
)
from control_entes.shared.errores import DatosRechazados, SinPermiso
from control_entes.shared.fechas import marca_de_fila

_SQL_LISTA: Final = (
    "select v.id, v.radicado, v.vigencia, v.ente_id, v.dependencia_id, v.asunto, v.fecha_radicacion, v.fecha_limite,"
    " v.estado, v.orfeo_salida, v.fecha_cierre, v.soporte_path, v.soporte_hash, v.escalado_at, v.ente, v.ente_sigla,"
    " v.dependencia from public.v_requerimientos v where v.vigencia = $1 order by v.fecha_limite, v.id"
)
_SQL_CREAR: Final = (
    "insert into public.requerimientos (radicado, vigencia, ente_id, dependencia_id, asunto, fecha_radicacion,"
    " fecha_limite) values ($1, $2, $3, $4, $5, $6, $7) returning id"
)
_SQL_PARA_CIERRE: Final = (
    "select r.radicado, r.vigencia, r.estado, r.fecha_radicacion, public.hoy_colombia() as hoy,"
    " exists (select 1 from public.requerimientos x where x.orfeo_salida = $2 and x.id <> r.id) as orfeo_repetido"
    " from public.requerimientos r where r.id = $1"
)
_SQL_CERRAR: Final = "select c.id from public.cerrar_requerimiento($1, $2, $3, $4, $5) c"
_SQL_ESCALAR: Final = "select public.escalar_requerimiento($1, $2)"
_SQL_PARA_CORREGIR: Final = (
    "select r.radicado, r.vigencia, r.ente_id, r.dependencia_id, r.asunto, r.fecha_radicacion, r.fecha_limite"
    " from public.requerimientos r where r.id = $1"
)
_SQL_CORREGIR: Final = "select public.corregir_requerimiento($1, $2, $3, $4, $5, $6, $7, $8)"
_SQL_ESTADO: Final = "select r.estado from public.requerimientos r where r.id = $1"
_SQL_REABRIR: Final = "select public.reabrir_requerimiento($1, $2)"
# Script 70: el resultado jsonb se pide como texto (asyncpg no tiene conversor de jsonb), como cargar_historico
_SQL_REVISAR_ORFEO: Final = "select public.revisar_cierre_orfeo($1::jsonb)::text as resultado"
_SQL_CERRAR_ORFEO: Final = "select public.cerrar_con_orfeo($1::jsonb, $2)::text as resultado"
# Script 71: «Conectar con ORFEO». La última solicitud se lee con la política de la tabla (admin y control interno);
# to_jsonb (en la lista blanca de core/sql_permitido.py) da los mismos textos de fecha que PostgREST.
_SQL_SOLICITAR_ORFEO: Final = "select public.solicitar_revision_orfeo()::text as resultado"
_SQL_ULTIMA_SOLICITUD_ORFEO: Final = (
    "select to_jsonb(s)::text as resultado from public.orfeo_solicitudes s order by s.id desc limit 1"
)


def _fecha(valor: object) -> str | None:
    if valor is None:
        return None
    return valor.isoformat() if isinstance(valor, date) else str(valor)


def _marca(valor: object) -> str | None:
    """``escalado_at`` (timestamptz), con el texto que entrega PostgREST."""
    return None if valor is None else marca_de_fila(valor)


def _texto(valor: object) -> str | None:
    return None if valor is None else str(valor)


@contextmanager
def errores_de_requerimientos() -> Iterator[None]:
    """``errores_de_escritura`` con los textos de la 3.0, más la política RLS y las llaves foráneas."""
    try:
        with errores_de_escritura(MENSAJES_DE_RESTRICCION):
            yield
    except asyncpg.InsufficientPrivilegeError as exc:
        if "row-level security" in (exc.message or ""):
            raise SinPermiso(MENSAJE_SIN_PERMISO) from exc
        raise  # otro permiso negado: lo responde core/bd.py (403 genérico)
    except asyncpg.ForeignKeyViolationError as exc:
        raise DatosRechazados(MENSAJE_LLAVE) from exc


class RepositorioRequerimientosBd:
    """Una transacción corta por operación, como el usuario de la petición."""

    def __init__(self, transacciones: TransaccionesDeUsuario) -> None:
        self._transacciones = transacciones

    async def lista(self, vigencia: int) -> list[Requerimiento]:
        async with self._transacciones.abrir(solo_lectura=True) as bd:
            filas = await bd.fetch(_SQL_LISTA, vigencia)
        return [
            Requerimiento(
                id=str(f["id"]),
                radicado=str(f["radicado"]),
                vigencia=int(f["vigencia"]),
                ente_id=int(f["ente_id"]),
                dependencia_id=int(f["dependencia_id"]),
                asunto=str(f["asunto"]),
                fecha_radicacion=str(_fecha(f["fecha_radicacion"])),
                fecha_limite=str(_fecha(f["fecha_limite"])),
                estado=estado_de(f["estado"]),
                orfeo_salida=_texto(f["orfeo_salida"]),
                fecha_cierre=_fecha(f["fecha_cierre"]),
                soporte_path=_texto(f["soporte_path"]),
                soporte_hash=_texto(f["soporte_hash"]),
                escalado_at=_marca(f["escalado_at"]),
                ente=_texto(f["ente"]),
                ente_sigla=_texto(f["ente_sigla"]),
                dependencia=_texto(f["dependencia"]),
            )
            for f in filas
        ]

    async def crear(self, nuevo: NuevoRequerimiento) -> str:
        with errores_de_requerimientos():
            async with self._transacciones.abrir() as bd:
                nuevo_id = await bd.fetchval(
                    _SQL_CREAR,
                    nuevo.radicado,
                    nuevo.vigencia,
                    nuevo.ente_id,
                    nuevo.dependencia_id,
                    nuevo.asunto,
                    nuevo.fecha_radicacion,
                    nuevo.fecha_limite,
                )
        return str(nuevo_id)

    async def datos_para_cierre(self, requerimiento_id: str, orfeo: str) -> DatosParaCierre | None:
        async with self._transacciones.abrir(solo_lectura=True) as bd:
            fila = await bd.fetchrow(_SQL_PARA_CIERRE, UUID(requerimiento_id), orfeo)
        if fila is None:
            return None
        return DatosParaCierre(
            radicado=str(fila["radicado"]),
            vigencia=int(fila["vigencia"]),
            estado=str(fila["estado"]),
            fecha_radicacion=str(_fecha(fila["fecha_radicacion"])),
            hoy=str(_fecha(fila["hoy"])),
            orfeo_repetido=bool(fila["orfeo_repetido"]),
        )

    async def cerrar(self, requerimiento_id: str, orfeo: str, fecha: date, ruta: str, huella: str) -> None:
        with errores_de_requerimientos():
            async with self._transacciones.abrir() as bd:
                await bd.fetchval(_SQL_CERRAR, UUID(requerimiento_id), orfeo, fecha, ruta, huella)

    async def escalar(self, requerimiento_id: str, canal: Canal) -> None:
        with errores_de_requerimientos():
            async with self._transacciones.abrir() as bd:
                await bd.execute(_SQL_ESCALAR, UUID(requerimiento_id), canal)

    async def para_corregir(self, requerimiento_id: str) -> DatosParaCorregir | None:
        async with self._transacciones.abrir(solo_lectura=True) as bd:
            fila = await bd.fetchrow(_SQL_PARA_CORREGIR, UUID(requerimiento_id))
        if fila is None:
            return None
        return DatosParaCorregir(
            radicado=str(fila["radicado"]),
            vigencia=int(fila["vigencia"]),
            ente_id=int(fila["ente_id"]),
            dependencia_id=int(fila["dependencia_id"]),
            asunto=str(fila["asunto"]),
            fecha_radicacion=fila["fecha_radicacion"],
            fecha_limite=fila["fecha_limite"],
        )

    async def corregir(self, requerimiento_id: str, correccion: Correccion) -> None:
        with errores_de_requerimientos():
            async with self._transacciones.abrir() as bd:
                await bd.execute(
                    _SQL_CORREGIR,
                    UUID(requerimiento_id),
                    correccion.radicado,
                    correccion.ente_id,
                    correccion.dependencia_id,
                    correccion.asunto,
                    correccion.fecha_radicacion,
                    correccion.fecha_limite,
                    correccion.motivo,
                )

    async def estado_actual(self, requerimiento_id: str) -> str | None:
        async with self._transacciones.abrir(solo_lectura=True) as bd:
            fila = await bd.fetchrow(_SQL_ESTADO, UUID(requerimiento_id))
        return None if fila is None else str(fila["estado"])

    async def reabrir(self, requerimiento_id: str, motivo: str) -> None:
        with errores_de_requerimientos():
            async with self._transacciones.abrir() as bd:
                await bd.execute(_SQL_REABRIR, UUID(requerimiento_id), motivo)

    async def revisar_cierre_orfeo(self, lineas: list[dict[str, str]]) -> dict[str, object]:
        with errores_de_requerimientos():
            async with self._transacciones.abrir(solo_lectura=True) as bd:
                texto = await bd.fetchval(_SQL_REVISAR_ORFEO, json.dumps(lineas, ensure_ascii=False))
        return _objeto(texto)

    async def cerrar_con_orfeo(self, lineas: list[dict[str, str]], motivo: str) -> dict[str, object]:
        with errores_de_requerimientos():
            async with self._transacciones.abrir() as bd:
                texto = await bd.fetchval(_SQL_CERRAR_ORFEO, json.dumps(lineas, ensure_ascii=False), motivo)
        return _objeto(texto)

    async def solicitar_revision_orfeo(self) -> dict[str, object]:
        with errores_de_requerimientos():
            async with self._transacciones.abrir() as bd:
                texto = await bd.fetchval(_SQL_SOLICITAR_ORFEO)
        return _objeto(texto)

    async def ultima_solicitud_orfeo(self) -> dict[str, object] | None:
        async with self._transacciones.abrir(solo_lectura=True) as bd:
            texto = await bd.fetchval(_SQL_ULTIMA_SOLICITUD_ORFEO)
        return None if texto is None else _objeto(texto)


def _objeto(texto: object) -> dict[str, object]:
    datos = json.loads(str(texto)) if texto is not None else {}
    return datos if isinstance(datos, dict) else {}
