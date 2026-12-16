"""Avances y documentos de ``planes`` (B-36, parte 3) sobre PostgreSQL, SIEMPRE como el usuario
(``core/transacciones.py``). La base decide: ``pm_reportar_avance`` (versión del 47, ``47_soporte_path_propio.sql:
161-221``: solo secretario y enlace de la dependencia de la acción; el PDF, propio, sin uso y con el formato),
``pm_revisar_avance`` (versión del 40, ``40_suscribir_y_autovalidacion.sql:285-321``: admin o control interno; nadie
valida lo que él mismo reportó), las políticas de ``archivo_documentos`` (``archivo_doc_leer``, ``_subir``,
``_papelera`` y ``_purgar``, ``20:192-205``; ``archivo_doc_subir_dep`` y ``_leer_dep``, ``29:119-125``) y el disparador
``archivo_doc_guard`` (``20:209-220``). El backend NUNCA escribe en ``audit_log``.

Consultas (lista blanca de ``core/sql_permitido.py``; valores solo por parámetros; texto literal):

* datos para reportar (solo lectura): la acción (``pm_acc_read``, 13:208-211: la dependencia ve solo las suyas; si no
  la ve, «no existe»), el estado del plan, el de la formulación del hallazgo, si ya hay un avance «reportado» y
  ``hoy_colombia()``. Sirven para repetir, ANTES de subir el PDF, las revisiones de la base que más se dan (47:184-195);
* reportar: ``public.pm_reportar_avance($1..$7)`` como la 3.0 (``supabase/index.ts:669-677``; ``p_validar`` queda en
  su valor por defecto, ``false``);
* revisar: ``exists`` (``pm_av_read``) y luego ``public.pm_revisar_avance($1, $2, $3)`` (``index.ts:684-691``), en la
  misma transacción;
* documentos: ``insert`` en ``archivo_documentos`` como ``index.ts:735-749`` (``subido_email`` = el correo del perfil
  propio, que ``profiles_read`` deja leer, ``05:35-36``; la 3.0 toma el de la sesión de Auth); ``update`` de
  ``eliminado_at`` (``index.ts:762-768``; la hora la pone la base con ``now()``, no el navegador) y ``delete``
  (``index.ts:769-773``);
* inventario: las tres lecturas de ``index.ts:787-848`` en UNA transacción de solo lectura (la RLS recorta cada tabla).
"""

from __future__ import annotations

from datetime import date
from typing import Final
from uuid import UUID

from control_entes.core.transacciones import TransaccionesDeUsuario
from control_entes.modules.planes.dominio.avances_documentos import (
    ArchivoInventario,
    AvanceRecibido,
    DatosParaReportar,
    DatosPlanFirmado,
    DocumentoGuardado,
    EstadoRevision,
    NuevoDocumento,
    ResultadoDocumento,
    inventario_documento,
    inventario_soporte_avance,
    inventario_soporte_requerimiento,
)
from control_entes.modules.planes.infraestructura.escrituras_bd import errores_de_planes

_SQL_PARA_REPORTAR: Final = (
    "select a.plan_id, p.estado, h.formulacion_estado, public.hoy_colombia() as hoy, exists (select 1 from "
    "public.pm_avances v where v.accion_id = a.id and v.estado = 'reportado') as pendiente from public.pm_acciones a"
    " left join public.pm_planes p on p.id = a.plan_id left join public.pm_hallazgos h on h.id = a.hallazgo_id "
    "where a.id = $1"
)
_SQL_REPORTAR: Final = (
    "select public.pm_reportar_avance($1::uuid, $2::date, $3::numeric, $4::text, $5::text, $6::text, $7::text)"
)
# Script 51: la dependencia carga el plan firmado (51:225-285); la base decide quién, cuándo y qué PDF
_SQL_CARGAR_PLAN_FIRMADO: Final = (
    "select public.pm_cargar_plan_firmado($1::uuid, $2::text, $3::text, $4::bigint, $5::text)"
)
_SQL_PARA_PLAN_FIRMADO: Final = (
    "select p.estado, p.formato, exists (select 1 from public.pm_hallazgos h where h.plan_id = p.id and "
    "h.formulacion_estado <> 'validado') as sin_validar from public.pm_planes p where p.id = $1"
)
_SQL_AVANCE_VISIBLE: Final = "select exists (select 1 from public.pm_avances v where v.id = $1) as visible"
_SQL_REVISAR: Final = "select public.pm_revisar_avance($1::uuid, $2::text, $3::text)"
_SQL_PLAN_VISIBLE: Final = "select exists (select 1 from public.pm_planes p where p.id = $1) as visible"
_SQL_CREAR_DOCUMENTO: Final = (
    "insert into public.archivo_documentos (plan_id, requerimiento_id, tipo, nombre, path, mime, tamano, sha256, "
    "radicado_orfeo, observaciones, subido_email) values ($1::uuid, $2::uuid, $3::text, $4::text, $5::text, "
    "$6::text, $7::bigint, $8::text, $9::text, $10::text, coalesce((select f.email from public.profiles f where "
    "f.id = auth.uid()), '')) returning id"
)
_SQL_DOCUMENTO: Final = "select d.path, d.mime, d.nombre, d.sha256 from public.archivo_documentos d where d.id = $1"
_SQL_MOVER_DOCUMENTO: Final = (
    "update public.archivo_documentos d set eliminado_at = case when $2::boolean then now() else null end "
    "where d.id = $1 returning d.id"
)
_SQL_DOCUMENTO_EN_PAPELERA: Final = (
    "select d.eliminado_at is not null as en_papelera from public.archivo_documentos d where d.id = $1"
)
_SQL_PURGAR_DOCUMENTO: Final = "delete from public.archivo_documentos d where d.id = $1 returning d.path"
_SQL_INVENTARIO_REQUERIMIENTOS: Final = (
    "select r.radicado, r.soporte_path, r.soporte_hash from public.requerimientos r order by r.id"
)
_SQL_INVENTARIO_AVANCES: Final = "select v.id, v.soporte_path, v.soporte_hash from public.pm_avances v order by v.id"
_SQL_INVENTARIO_DOCUMENTOS: Final = (
    "select d.path, d.nombre, d.sha256, d.eliminado_at from public.archivo_documentos d order by d.id"
)


def _texto(valor: object) -> str | None:
    return None if valor is None else str(valor)


class RepositorioAvancesDocumentosBd:
    """Una transacción corta por operación, como el usuario de la petición."""

    def __init__(self, transacciones: TransaccionesDeUsuario) -> None:
        self._transacciones = transacciones

    async def datos_para_reportar(self, accion_id: str) -> DatosParaReportar | None:
        async with self._transacciones.abrir(solo_lectura=True) as bd:
            fila = await bd.fetchrow(_SQL_PARA_REPORTAR, UUID(accion_id))
        if fila is None:
            return None
        hoy = fila["hoy"]
        return DatosParaReportar(
            plan_id=str(fila["plan_id"]),
            plan_estado=_texto(fila["estado"]),
            formulacion_estado=_texto(fila["formulacion_estado"]),
            pendiente=bool(fila["pendiente"]),
            hoy=hoy.isoformat() if isinstance(hoy, date) else str(hoy),
        )

    async def reportar(
        self, accion_id: str, avance: AvanceRecibido, fecha: date, path: str | None, huella: str | None
    ) -> str:
        with errores_de_planes():
            async with self._transacciones.abrir() as bd:
                nuevo = await bd.fetchval(
                    _SQL_REPORTAR,
                    UUID(accion_id),
                    fecha,
                    avance.cantidad,
                    avance.descripcion,
                    avance.radicado_orfeo,
                    path,
                    huella,
                )
        return str(nuevo)

    async def datos_plan_firmado(self, plan_id: str) -> DatosPlanFirmado | None:
        async with self._transacciones.abrir(solo_lectura=True) as bd:
            fila = await bd.fetchrow(_SQL_PARA_PLAN_FIRMADO, UUID(plan_id))
        if fila is None:
            return None
        return DatosPlanFirmado(
            estado=str(fila["estado"]), formato=str(fila["formato"]), sin_validar=bool(fila["sin_validar"])
        )

    async def cargar_plan_firmado(self, plan_id: str, ruta: str, huella: str, tamano: int, ordenador_gasto: str) -> str:
        with errores_de_planes():
            async with self._transacciones.abrir() as bd:
                nuevo = await bd.fetchval(
                    _SQL_CARGAR_PLAN_FIRMADO, UUID(plan_id), ruta, huella, tamano, ordenador_gasto
                )
        return str(nuevo)

    async def revisar(self, avance_id: str, estado: EstadoRevision, observacion: str) -> bool:
        registro = UUID(avance_id)
        with errores_de_planes():
            async with self._transacciones.abrir() as bd:
                if not await bd.fetchval(_SQL_AVANCE_VISIBLE, registro):
                    return False
                await bd.execute(_SQL_REVISAR, registro, estado, observacion)
        return True

    async def plan_visible(self, plan_id: str) -> bool:
        async with self._transacciones.abrir(solo_lectura=True) as bd:
            return bool(await bd.fetchval(_SQL_PLAN_VISIBLE, UUID(plan_id)))

    async def crear_documento(self, nuevo: NuevoDocumento) -> str:
        with errores_de_planes():
            async with self._transacciones.abrir() as bd:
                creado = await bd.fetchval(
                    _SQL_CREAR_DOCUMENTO,
                    None if nuevo.plan_id is None else UUID(nuevo.plan_id),
                    None if nuevo.requerimiento_id is None else UUID(nuevo.requerimiento_id),
                    nuevo.tipo,
                    nuevo.nombre,
                    nuevo.path,
                    nuevo.mime,
                    nuevo.tamano,
                    nuevo.sha256,
                    nuevo.radicado_orfeo,
                    nuevo.observaciones,
                )
        return str(creado)

    async def documento(self, documento_id: str) -> DocumentoGuardado | None:
        async with self._transacciones.abrir(solo_lectura=True) as bd:
            fila = await bd.fetchrow(_SQL_DOCUMENTO, UUID(documento_id))
        if fila is None:
            return None
        return DocumentoGuardado(str(fila["path"]), str(fila["mime"]), str(fila["nombre"]), str(fila["sha256"]))

    async def mover_documento(self, documento_id: str, a_papelera: bool) -> ResultadoDocumento:
        registro = UUID(documento_id)
        with errores_de_planes():
            async with self._transacciones.abrir() as bd:
                if await bd.fetchval(_SQL_MOVER_DOCUMENTO, registro, a_papelera) is not None:
                    return "hecho"
                visible = await bd.fetchrow(_SQL_DOCUMENTO_EN_PAPELERA, registro)
        return "no_visible" if visible is None else "sin_permiso"

    async def purgar_documento(self, documento_id: str) -> tuple[ResultadoDocumento, str | None]:
        registro = UUID(documento_id)
        with errores_de_planes():
            async with self._transacciones.abrir() as bd:
                path = await bd.fetchval(_SQL_PURGAR_DOCUMENTO, registro)
                if path is not None:
                    return "hecho", str(path)
                fila = await bd.fetchrow(_SQL_DOCUMENTO_EN_PAPELERA, registro)
        if fila is None:
            return "no_visible", None
        return ("sin_permiso" if fila["en_papelera"] else "fuera_de_papelera"), None

    async def inventario(self) -> list[ArchivoInventario]:
        async with self._transacciones.abrir(solo_lectura=True) as bd:
            requerimientos = await bd.fetch(_SQL_INVENTARIO_REQUERIMIENTOS)
            avances = await bd.fetch(_SQL_INVENTARIO_AVANCES)
            documentos = await bd.fetch(_SQL_INVENTARIO_DOCUMENTOS)
        salida: list[ArchivoInventario] = []
        for r in requerimientos:
            item = inventario_soporte_requerimiento(
                str(r["radicado"]), _texto(r["soporte_path"]), _texto(r["soporte_hash"])
            )
            if item:
                salida.append(item)
        for v in avances:
            item = inventario_soporte_avance(str(v["id"]), _texto(v["soporte_path"]), _texto(v["soporte_hash"]))
            if item:
                salida.append(item)
        salida.extend(
            inventario_documento(str(d["path"]), str(d["nombre"]), str(d["sha256"]), d["eliminado_at"] is not None)
            for d in documentos
        )
        return salida
