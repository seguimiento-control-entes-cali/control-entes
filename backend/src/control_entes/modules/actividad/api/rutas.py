"""Rutas de ``actividad`` (B-33; DISENO_BACKEND §11, «actividad y cruces»).

Ruta → contrato de la 3.0 (``frontend/src/datos/contratos/index.ts``) → roles (fuente):

* ``GET /perfiles`` → ``perfiles()`` (:203) → admin, alcalde, control interno (``profiles_read``,
  ``05_actividad_informes.sql:35-36``; la pantalla «Actividad y cambios» es solo de supervisión,
  ``frontend/src/dominio/menu.ts:75``);
* ``GET /accesos`` → ``ultimosAccesos()`` (:205) → supervisión (``acc_read``, ``05:29``);
* ``GET /notificaciones`` → ``notificaciones()`` (:207) → cualquier rol; filas por ``notif_read``
  (``04_directorio_notificaciones.sql:43-45``);
* ``GET /informes`` → ``informes()`` (:209) → cualquier rol; filas por ``inf_read`` (``05:31``);
* ``POST /notificaciones`` → ``registrarNotificacion(n)`` (:211) → supervisión (``notif_ins``, ``04:46``);
* ``POST /informes`` → ``registrarInforme(e)`` (:213-219) → cualquier rol (``inf_ins``, ``05:30``).

Diferencias a propósito con la 3.0 (dichas en DISENO_BACKEND §17): ``profiles_read`` y ``acc_read`` dejan que cada
cuenta vea su propia fila, pero estas dos lecturas solo las pide la pantalla de supervisión: el backend responde 403 a
las dependencias (su perfil propio está en ``GET /identidad/yo``). Donde la 3.0 convierte un error de lectura en una
lista vacía (``index.ts:445``, ``:465``), el backend responde el error (503 sin base, 403 sin permiso). Los dos
registros responden 204.

B-38 (decisión C0 de Erika, 5-dic-2026): el celular (``tel``) de la bitácora sale completo a admin, alcalde y control
interno, y a secretario y enlace solo con los últimos 4 dígitos (``shared/enmascarado.celular_para_rol``). Registrar
notificaciones es solo de supervisión. POR VERIFICAR: si ``mensaje`` (texto libre) puede traer un celular escrito.
"""

from __future__ import annotations

from typing import Annotated, Final

from fastapi import APIRouter, Request, Response
from pydantic import BaseModel, ConfigDict, Field

from control_entes.core.permisos import ContextoAcceso, acceso_cualquier_rol, acceso_roles, sesion_de
from control_entes.core.sesion import Rol
from control_entes.core.transacciones import transacciones_de
from control_entes.modules.actividad.aplicacion import casos
from control_entes.modules.actividad.dominio.modelos import InformeNuevo, NotificacionNueva
from control_entes.modules.actividad.infraestructura.repositorio_bd import RepositorioActividadBd
from control_entes.shared.enmascarado import celular_texto_para_rol

router = APIRouter(prefix="/api/v1/actividad", tags=["actividad"])

LARGO_MAXIMO: Final = 500  # defensa contra cuerpos enormes (la base no limita el largo de estas columnas)
LARGO_MENSAJE: Final = 20_000  # el texto completo del mensaje enviado
Texto = Annotated[str, Field(max_length=LARGO_MAXIMO)]
Mensaje = Annotated[str, Field(max_length=LARGO_MENSAJE)]
Entero = Annotated[int, Field(strict=True, ge=-2_147_483_648, le=2_147_483_647)]  # int de PostgreSQL

SUPERVISION: Final = (Rol.ADMIN, Rol.ALCALDE, Rol.CONTROL_INTERNO)


class PerfilActividadRespuesta(BaseModel):
    """``PerfilActividad`` de la 3.0 (``frontend/src/dominio/actividad.ts:62-68``)."""

    id: str
    email: str | None
    rol: str
    dependencia_id: int | None
    activo: bool


class NotificacionRespuesta(BaseModel):
    """``Notificacion`` de la 3.0 (``actividad.ts:145-157``); la 3.0 llena todos los campos al leer
    (``index.ts:446-456``)."""

    ts: str
    org: str
    usuario: str | None
    n: int
    nombre: str
    tpl: str
    tel: str
    correo: str
    canal: str
    mensaje: str


class NotificacionEntrada(BaseModel):
    """``Omit<Notificacion, 'ts' | 'usuario'>`` (``contratos/index.ts:211``)."""

    model_config = ConfigDict(extra="forbid")

    org: Texto
    n: Entero
    nombre: Texto | None = None
    tpl: Texto | None = None
    tel: Texto | None = None
    correo: Texto | None = None
    canal: Texto | None = None
    mensaje: Mensaje | None = None


class InformeRespuesta(BaseModel):
    """``InformeGenerado`` de la 3.0 (``contratos/index.ts:193-200``)."""

    ts: str
    usuario: str
    alcance: str
    vigencias: str
    n: int
    huella: str


class InformeEntrada(BaseModel):
    """Cuerpo de ``registrarInforme`` (``contratos/index.ts:213-219``)."""

    model_config = ConfigDict(extra="forbid")

    alcance: Texto
    vigencias: Texto
    corte: Annotated[str, Field(max_length=10)]
    n: Entero
    huella: Texto


def _repositorio(request: Request, contexto: ContextoAcceso) -> RepositorioActividadBd:
    return RepositorioActividadBd(transacciones_de(request, sesion_de(contexto)))


@router.get(
    "/perfiles",
    response_model=list[PerfilActividadRespuesta],
    summary="Todas las cuentas, ordenadas por correo (supervisión)",
)
async def perfiles(
    request: Request, contexto: Annotated[ContextoAcceso, acceso_roles(*SUPERVISION)]
) -> list[PerfilActividadRespuesta]:
    return [
        PerfilActividadRespuesta(id=p.id, email=p.email, rol=p.rol, dependencia_id=p.dependencia_id, activo=p.activo)
        for p in await casos.perfiles(_repositorio(request, contexto))
    ]


@router.get(
    "/accesos",
    response_model=dict[str, str],
    summary="Último ingreso de cada cuenta: { id de la cuenta: fecha y hora } (supervisión)",
)
async def accesos(request: Request, contexto: Annotated[ContextoAcceso, acceso_roles(*SUPERVISION)]) -> dict[str, str]:
    return await casos.ultimos_accesos(_repositorio(request, contexto))


@router.get(
    "/notificaciones",
    response_model=list[NotificacionRespuesta],
    summary="Las 300 notificaciones más recientes que el usuario puede ver",
)
async def notificaciones(
    request: Request, contexto: Annotated[ContextoAcceso, acceso_cualquier_rol()]
) -> list[NotificacionRespuesta]:
    return [
        NotificacionRespuesta(
            ts=n.ts,
            org=n.org,
            usuario=n.usuario,
            n=n.n,
            nombre=n.nombre,
            tpl=n.tpl,
            tel=celular_texto_para_rol(n.tel, contexto.rol),  # B-38, decisión C0
            correo=n.correo,
            canal=n.canal,
            mensaje=n.mensaje,
        )
        for n in await casos.notificaciones(_repositorio(request, contexto))
    ]


@router.get(
    "/informes",
    response_model=list[InformeRespuesta],
    summary="Los 100 informes ejecutivos más recientes que el usuario puede ver",
)
async def informes(
    request: Request, contexto: Annotated[ContextoAcceso, acceso_cualquier_rol()]
) -> list[InformeRespuesta]:
    return [
        InformeRespuesta(ts=i.ts, usuario=i.usuario, alcance=i.alcance, vigencias=i.vigencias, n=i.n, huella=i.huella)
        for i in await casos.informes(_repositorio(request, contexto))
    ]


@router.post(
    "/notificaciones",
    status_code=204,
    response_class=Response,
    summary="Registra una notificación enviada en la bitácora (supervisión)",
)
async def registrar_notificacion(
    request: Request, cuerpo: NotificacionEntrada, contexto: Annotated[ContextoAcceso, acceso_roles(*SUPERVISION)]
) -> Response:
    await casos.registrar_notificacion(
        _repositorio(request, contexto),
        NotificacionNueva(
            org=cuerpo.org,
            n=cuerpo.n,
            nombre=cuerpo.nombre,
            tpl=cuerpo.tpl,
            tel=cuerpo.tel,
            correo=cuerpo.correo,
            canal=cuerpo.canal,
            mensaje=cuerpo.mensaje,
        ),
    )
    return Response(status_code=204)


@router.post(
    "/informes",
    status_code=204,
    response_class=Response,
    summary="Registra un informe ejecutivo generado, con su huella",
)
async def registrar_informe(
    request: Request, cuerpo: InformeEntrada, contexto: Annotated[ContextoAcceso, acceso_cualquier_rol()]
) -> Response:
    await casos.registrar_informe(
        _repositorio(request, contexto),
        InformeNuevo(
            alcance=cuerpo.alcance, vigencias=cuerpo.vigencias, corte=cuerpo.corte, n=cuerpo.n, huella=cuerpo.huella
        ),
    )
    return Response(status_code=204)
