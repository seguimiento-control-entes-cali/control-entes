"""Punto de entrada: ``crear_app`` arma la aplicación FastAPI (paso B-02).

Arranque (ver ``backend/README.md`` y ``docs/backend/INSTALACION_SERVIDOR.md``)::

    uvicorn --factory control_entes.main:app_desde_entorno --host 0.0.0.0 --port 8000

El verificador de tokens por defecto NIEGA todo (``core/sesion.py``); las pruebas inyectan los simulados. B-23: con
``CE_AUTH_MODO=jwks`` (o ``jwks_con_respaldo``) el arranque crea el verificador real de ``core/supabase_auth.py``; por
defecto (``apagado``) sigue negando todo.

B-24: con ``CE_BD_URL`` (rol ``ce_app``) el arranque abre el pool (``core/bd.py``) y los perfiles se leen de la base
(``core/perfiles_bd.py``). Sin ``CE_BD_URL`` el backend arranca, los perfiles por defecto no conocen a nadie (403) y las
rutas que necesitan la base responden 503. Si la base no acepta la conexión o el rol no es ``ce_app``, NO arranca.
"""

from __future__ import annotations

import os
import sys
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Literal

import asyncpg
from fastapi import APIRouter, Depends, FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from control_entes.core.almacen import AlmacenArchivos, AlmacenNoConectado, registrar_manejadores_almacen
from control_entes.core.almacen_supabase import AlmacenSupabase
from control_entes.core.auth_config import VAR_AUTH_MODO, ConfigAuth
from control_entes.core.bd import PruebaDeLaBaseCompartida, crear_pool, registrar_manejadores_bd
from control_entes.core.cabeceras_seguridad import MiddlewareCabecerasSeguridad
from control_entes.core.config import (
    Config,
    ErrorConfiguracion,
    GrupoApi,
    ModoGrupo,
    commit_desplegado,
    version_de_la_app,
)
from control_entes.core.contexto_bd import configurar_verificacion_por_sentencia
from control_entes.core.contrato_openapi import instalar_contrato
from control_entes.core.errores import registrar_manejadores
from control_entes.core.funciones import FuncionesNoConectadas, FuncionesServidor
from control_entes.core.funciones_supabase import FuncionesSupabase
from control_entes.core.limite_frecuencia import RegistroDeLimitadores
from control_entes.core.limite_peticiones import MiddlewareLimitePeticiones
from control_entes.core.monitor import MiddlewareMonitor, Monitor
from control_entes.core.perfiles_bd import PerfilesBd
from control_entes.core.permisos import acceso_publico, guardia_negar_por_defecto, rutas_sin_politica
from control_entes.core.registro import CABECERA_ID, MiddlewareRegistro, configurar_registro, registrador
from control_entes.core.sesion import (
    PerfilesVacios,
    ProveedorPerfiles,
    Sesion,
    VerificadorRechazaTodo,
    VerificadorToken,
)
from control_entes.core.tope_cuerpo import MiddlewareTopeCuerpo, TablaDeTopes
from control_entes.core.transacciones import TransaccionesDeUsuario
from control_entes.modules.actividad.api.rutas import router as router_actividad
from control_entes.modules.auditoria.api.rutas import router as router_auditoria
from control_entes.modules.auditoria.infraestructura.repositorio_bd import RepositorioAuditoriaBd
from control_entes.modules.catalogos.api.rutas import router as router_catalogos
from control_entes.modules.cruces.api.rutas import router as router_cruces
from control_entes.modules.cuentas.api.rutas import router as router_cuentas
from control_entes.modules.directorio.api.rutas import router as router_directorio
from control_entes.modules.historico.api.rutas import router as router_historico
from control_entes.modules.identidad.api.rutas import router as router_identidad
from control_entes.modules.planes.api.rutas import router as router_planes
from control_entes.modules.planes.api.rutas_avances_documentos import router as router_planes_avances
from control_entes.modules.requerimientos.api.rutas import router as router_requerimientos
from control_entes.modules.sistema.api.rutas import router as router_sistema


class Salud(BaseModel):
    """Respuesta de ``GET /salud``. ``commit``: SHA desplegado (AD-62) o ``"desconocido"``; repositorio público."""

    estado: Literal["ok"]
    version: str
    commit: str


router_salud = APIRouter(tags=["salud"])


@router_salud.get(
    "/salud",
    response_model=Salud,
    summary="El proceso está vivo",
    dependencies=[acceso_publico()],
)
async def salud() -> Salud:
    """Responde si el proceso está vivo («vivo») y qué commit corre (AD-62: el flujo diario ``render-al-dia.yml`` lo
    compara con ``main``). No consulta la base: eso lo hace ``/salud/lista``."""
    return Salud(estado="ok", version=version_de_la_app(), commit=commit_desplegado(os.environ))


class SaludLista(BaseModel):
    """Respuesta de ``GET /salud/lista`` (AD-31). Solo estados: ni versión, ni dirección, ni mensajes de error."""

    estado: Literal["lista", "no_lista"]
    base: Literal["ok", "falla", "no_configurada"]


@router_salud.get(
    "/salud/lista",
    response_model=SaludLista,
    summary="El backend está listo para atender (la base responde)",
    responses={
        503: {
            "model": SaludLista,
            "description": "La base está configurada pero no responde; o, en producción, no hay CE_BD_URL",
        }
    },
    dependencies=[acceso_publico()],
)
async def salud_lista(request: Request) -> SaludLista | JSONResponse:
    """«Listo» (AD-31): la base responde ``select 1`` con la conexión del backend en menos de 2 s → 200.

    * Base configurada (``CE_BD_URL`` o pool inyectado) que no responde, o pool todavía sin abrir → 503 con
      ``base = "falla"`` (el proxy o el monitor sacan esta copia del reparto).
    * Sin ``CE_BD_URL``, en desarrollo o prueba → 200 con ``base = "no_configurada"``: es una forma de arranque admitida
      (las rutas que usan la base responden 503, ``main.py`` arriba).
    * Sin ``CE_BD_URL`` en ``CE_ENTORNO=produccion`` → 503 ``{"estado":"no_lista","base":"no_configurada"}``
      (decisión del coordinador, DISENO_BACKEND §24): los balanceadores miran el CÓDIGO, no el cuerpo, y una copia de
      producción sin base no puede atender. Sin ``Retry-After``: es un error de configuración, no se arregla solo.

    Las peticiones simultáneas comparten UNA prueba y su resultado vale 1 s (``core/bd.PruebaDeLaBaseCompartida``): la
    ruta pública no puede ocupar el pool de conexiones.
    """
    config: Config = request.app.state.config
    pool: asyncpg.Pool[asyncpg.Record] | None = request.app.state.pool
    if pool is None and not config.bd_url:
        if config.entorno == "produccion":
            return JSONResponse(SaludLista(estado="no_lista", base="no_configurada").model_dump(), status_code=503)
        return SaludLista(estado="lista", base="no_configurada")
    prueba: PruebaDeLaBaseCompartida = request.app.state.prueba_de_la_base
    if pool is not None and await prueba.responde(pool):
        return SaludLista(estado="lista", base="ok")
    cuerpo = SaludLista(estado="no_lista", base="falla").model_dump()
    return JSONResponse(cuerpo, status_code=503, headers={"Retry-After": "5"})


class EstadoInterruptor(BaseModel):
    """Respuesta de ``GET /api/v1/interruptor`` (B-50, P-22; DISENO_BACKEND §25): qué grupos de la 3.0 van por el
    backend y en qué modo. Vacío = todo apagado. No lleva datos personales ni de configuración."""

    grupos: dict[GrupoApi, ModoGrupo]


router_interruptor = APIRouter(tags=["interruptor"])


@router_interruptor.get(
    "/api/v1/interruptor",
    response_model=EstadoInterruptor,
    summary="Grupos de la 3.0 que van por el backend (interruptor por módulo, B-50)",
    dependencies=[acceso_publico()],
)
async def interruptor(request: Request) -> EstadoInterruptor:
    """Lo lee la 3.0 al abrir y cada minuto, sin sesión y sin caché (``Cache-Control: no-store`` del intermedio de
    cabeceras). Lo fija ``CE_GRUPOS_API`` en el servidor: ningún usuario de la app puede encenderlo. Si esta ruta no
    responde, la 3.0 deja todo apagado y sigue directo a Supabase. Con el monitor (B-53) solo aparecen los grupos que
    además siguen encendidos: los que apagó el monitor o una persona no están."""
    config: Config = request.app.state.config
    monitor: Monitor | None = request.app.state.monitor
    return EstadoInterruptor(grupos={g: m for g, m in config.grupos_api if monitor is None or monitor.activo(g)})


@asynccontextmanager
async def _ciclo_de_vida(app: FastAPI) -> AsyncIterator[None]:
    """Al arrancar abre el pool si hay ``CE_BD_URL`` y nadie inyectó uno; al apagar lo cierra y para el verificador."""
    config: Config = app.state.config
    abierto_aqui: asyncpg.Pool[asyncpg.Record] | None = None
    if config.bd_url and app.state.pool is None:
        # falla (y no arranca) si el rol no es ce_app o es privilegiado. Tamaño: CE_BD_POOL_MIN/MAX (AD-38)
        abierto_aqui = await crear_pool(config.bd_url, min_size=config.bd_pool_min, max_size=config.bd_pool_max)
        app.state.pool = abierto_aqui
    monitor: Monitor | None = app.state.monitor
    try:
        if monitor is not None:
            await monitor.iniciar()
        yield
    finally:
        if monitor is not None:
            await monitor.detener()
        cerrar = getattr(app.state.verificador, "cerrar", None)
        if cerrar is not None:
            await cerrar()
        if abierto_aqui is not None:
            app.state.pool = None
            await abierto_aqui.close()


def _almacen_de_config(config: Config) -> AlmacenArchivos:
    """``CE_ALMACEN_MODO=supabase`` → Storage real con el token del usuario; si no, 503 a todo (sin inventar nada)."""
    if config.almacen_modo == "supabase":
        if not config.supabase_url or not config.clave_publicable:
            # Config.desde_entorno ya lo rechaza; una Config armada a mano no pasa por ahí.
            raise RuntimeError("CE_ALMACEN_MODO=supabase necesita CE_SUPABASE_URL y CE_SUPABASE_CLAVE_PUBLICABLE")
        return AlmacenSupabase.desde_proyecto(config.supabase_url, config.clave_publicable)
    return AlmacenNoConectado()


def _funciones_de_config(config: Config) -> FuncionesServidor:
    """B-37: ``CE_FUNCIONES_MODO=supabase`` → Edge Functions con el token del usuario; si no, 503 a todo."""
    if config.funciones_modo == "supabase":
        if not config.supabase_url or not config.clave_publicable:
            raise RuntimeError("CE_FUNCIONES_MODO=supabase necesita CE_SUPABASE_URL y CE_SUPABASE_CLAVE_PUBLICABLE")
        return FuncionesSupabase.desde_proyecto(config.supabase_url, config.clave_publicable)
    return FuncionesNoConectadas()


def _crear_monitor(app: FastAPI, config: Config) -> Monitor | None:
    """B-53: ``None`` (nada instalado) salvo con ``CE_MONITOR_MODO=encendido``. Va aquí porque ``core`` no conoce los
    módulos: la verificación es la misma consulta de ``POST /api/v1/auditoria/verificar``."""
    if config.monitor is None:
        return None

    async def cadena_integra(sesion: Sesion) -> bool:
        pool: asyncpg.Pool[asyncpg.Record] | None = app.state.pool
        if pool is None:
            raise RuntimeError("Sin base no se puede verificar la cadena")
        resultado = await RepositorioAuditoriaBd(TransaccionesDeUsuario(pool, sesion)).verificar_cadena()
        if resultado is None:
            raise RuntimeError("La verificación de la cadena no devolvió resultado")
        return resultado.ok

    return Monitor(config.monitor, [g for g, _ in config.grupos_api], cadena_integra)


def crear_app(
    config: Config,
    verificador: VerificadorToken | None = None,
    perfiles: ProveedorPerfiles | None = None,
    pool: asyncpg.Pool[asyncpg.Record] | None = None,
    almacen: AlmacenArchivos | None = None,
    funciones: FuncionesServidor | None = None,
) -> FastAPI:
    """Crea la aplicación. ``verificador``, ``perfiles``, ``pool`` y ``almacen`` solo los inyectan las pruebas.

    Almacén de archivos (B-30 y B-34): el inyectado (las pruebas usan ``core/almacen.AlmacenEnMemoria``); si no, con
    ``CE_ALMACEN_MODO=supabase`` el adaptador real de Storage (``core/almacen_supabase.AlmacenSupabase``, con el token
    de cada usuario) y, por defecto, ``AlmacenNoConectado`` (503).

    Funciones del servidor (B-37): las inyectadas; si no, con ``CE_FUNCIONES_MODO=supabase`` las Edge Functions con el
    token de cada usuario (``core/funciones_supabase.FuncionesSupabase``) y, por defecto, ``FuncionesNoConectadas``
    (503).

    Perfiles: los inyectados; si no, ``PerfilesBd`` cuando hay base (``pool`` o ``CE_BD_URL``); si no,
    ``PerfilesVacios`` (nadie tiene perfil: 403).
    """
    configurar_registro(config.nivel_registro)
    if config.bd_verificar_identidad_por_sentencia and config.entorno == "produccion":
        # Defensa en profundidad: Config.desde_entorno ya lo rechaza, pero una Config armada a mano no pasa por ahí.
        raise RuntimeError("La verificación de identidad por sentencia no se permite en producción")
    # CE_BD_VERIFICAR_IDENTIDAD_POR_SENTENCIA: desde aquí toda transacción de usuario la usa por defecto
    # (core/contexto_bd.py)
    configurar_verificacion_por_sentencia(config.bd_verificar_identidad_por_sentencia)
    visible = config.documentacion_visible
    app = FastAPI(
        title="Control de Entes · backend",
        summary="API del backend de Control de Entes (Alcaldía Distrital de Santiago de Cali).",
        version=version_de_la_app(),
        docs_url="/docs" if visible else None,
        redoc_url=None,
        openapi_url="/openapi.json" if visible else None,
        dependencies=[Depends(guardia_negar_por_defecto)],
        lifespan=_ciclo_de_vida,
    )
    app.state.config = config
    app.state.verificador = verificador or VerificadorRechazaTodo()
    app.state.pool = pool
    app.state.almacen = almacen or _almacen_de_config(config)
    app.state.funciones = funciones or _funciones_de_config(config)
    app.state.limitadores = RegistroDeLimitadores()  # límites de frecuencia de esta copia (P-10)
    # /salud/lista: una sola prueba de la base a la vez, compartida (validación del PR #139, H-V1)
    app.state.prueba_de_la_base = PruebaDeLaBaseCompartida()
    hay_base = pool is not None or bool(config.bd_url)
    app.state.perfiles = perfiles or (PerfilesBd(lambda: app.state.pool) if hay_base else PerfilesVacios())

    registrar_manejadores(app)
    registrar_manejadores_bd(app)
    registrar_manejadores_almacen(app)
    # El último que se agrega es el más externo: el registro envuelve a todo (también al CORS y a los errores).
    # O2 (DISENO_BACKEND §22): el tope de bytes del cuerpo va por DENTRO de los dos (su 413 lleva id y cabeceras CORS).
    # La tabla se llena al final, cuando ya están todas las rutas.
    topes = TablaDeTopes(config.tope_cuerpo_bytes)
    app.state.topes_cuerpo = topes
    app.add_middleware(MiddlewareTopeCuerpo, tabla=topes)
    # AD-36: tope general de peticiones, antes de leer el cuerpo; por dentro del monitor (un grupo apagado sigue en 503)
    app.add_middleware(MiddlewareLimitePeticiones, limites=config.limites, rutas=topes)
    # B-53: por dentro del CORS, para que el navegador pueda leer el 503 de un grupo apagado
    app.state.monitor = _crear_monitor(app, config)
    if app.state.monitor is not None:
        app.add_middleware(MiddlewareMonitor, monitor=app.state.monitor)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=list(config.origenes_permitidos),
        allow_credentials=False,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
        # If-None-Match y ETag: lectura condicional del histórico (docs/backend/RENDIMIENTO_X100.md §6)
        allow_headers=["Authorization", "Content-Type", "If-None-Match", CABECERA_ID],
        expose_headers=[CABECERA_ID, "ETag"],
    )
    app.add_middleware(MiddlewareRegistro)
    # AD-37 (DISENO_BACKEND §23): las cabeceras de seguridad, el MÁS externo: cubren también el 500 del registro.
    app.add_middleware(MiddlewareCabecerasSeguridad)

    app.include_router(router_salud)
    app.include_router(router_interruptor)
    app.include_router(router_identidad)
    app.include_router(router_auditoria)
    app.include_router(router_catalogos)
    app.include_router(router_directorio)
    app.include_router(router_actividad)
    app.include_router(router_cruces)
    app.include_router(router_historico)
    app.include_router(router_requerimientos)
    app.include_router(router_sistema)
    app.include_router(router_cuentas)
    app.include_router(router_planes)
    app.include_router(router_planes_avances)

    topes.cargar(app)
    instalar_contrato(app)  # AD-32: errores (RFC 9457) y Bearer en el contrato publicado; no cambia respuestas
    sin_regla = rutas_sin_politica(app)
    if sin_regla:  # falla al arrancar, antes de atender a nadie
        raise RuntimeError("Rutas sin regla de acceso declarada: " + ", ".join(sin_regla))
    # B-50: el registro técnico deja qué grupos encendió la configuración del servidor (quién y cuándo: el despliegue)
    registrador.info(
        "Interruptor de la 3.0 (CE_GRUPOS_API): %s",
        ", ".join(f"{g}={m}" for g, m in config.grupos_api) or "todo apagado",
    )
    if config.monitor is not None:
        registrador.info("Monitor con apagado por grupo (CE_MONITOR_MODO): encendido")
    return app


def _salir_con_problemas(problemas: list[str]) -> SystemExit:
    sys.stderr.write("No se pudo iniciar el backend. Corrija la configuración:\n")
    for problema in problemas:
        sys.stderr.write(f"  - {problema}\n")
    return SystemExit(2)


def _verificador_real(auth: ConfigAuth) -> VerificadorToken | None:
    """``None`` con ``CE_AUTH_MODO=apagado`` (se niega todo). Con otro modo exige PyJWT y cryptography o no arranca."""
    if auth.modo == "apagado":
        return None
    try:
        from control_entes.core.supabase_auth import DependenciaFaltante, crear_verificador
    except ImportError as exc:  # pyjwt[crypto] es dependencia de ejecución (pyproject.toml); esto cubre una imagen rota
        raise _salir_con_problemas(
            [f"{VAR_AUTH_MODO}={auth.modo} necesita la biblioteca PyJWT con el extra crypto (pyjwt[crypto])"]
        ) from exc
    try:
        return crear_verificador(auth)
    except DependenciaFaltante as exc:
        raise _salir_con_problemas([str(exc)]) from exc


def app_desde_entorno() -> FastAPI:
    """Fábrica para uvicorn: lee ``CE_*`` del entorno; si la configuración es inválida, explica y sale con código 2."""
    try:
        config = Config.desde_entorno(os.environ)
        auth = ConfigAuth.desde_entorno(os.environ, config)
    except ErrorConfiguracion as exc:
        raise _salir_con_problemas(exc.problemas) from exc
    return crear_app(config, verificador=_verificador_real(auth))
