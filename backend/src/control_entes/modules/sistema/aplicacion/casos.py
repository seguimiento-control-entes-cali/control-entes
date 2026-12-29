"""Casos de uso de ``sistema`` (B-37). Quién lee y quién escribe lo decide la base (políticas de ``config``,
``eventos_sistema`` e ``historico_cargas``), Storage (``respaldos_leer``) o la propia Edge Function (admin activo con
``aal2``); la ruta ya filtró el rol antes (defensa en profundidad).
"""

from __future__ import annotations

from typing import Any

from control_entes.modules.sistema.dominio.modelos import (
    DEPOSITO_RESPALDOS,
    LIMITE_RESPALDOS,
    MENSAJE_RESPALDO_NO_EXISTE,
    ArchivoRespaldo,
    CambiosConfiguracion,
    CargaExcel,
    EventoSistema,
    FuncionesSistema,
    RepositorioSistema,
    RespaldoCreado,
    RespaldosGuardados,
    ResultadoResumen,
    VistaPreviaAvisos,
    VistaPreviaAvisosRequerimientos,
    es_respaldo,
    kb_de,
    limpiar_cambios,
    nombre_respaldo_valido,
)
from control_entes.shared.descargas import RegistroDescargas
from control_entes.shared.errores import DatosRechazados, NoEncontrado


async def configuracion(repositorio: RepositorioSistema) -> dict[str, object]:
    """``general()`` (index.ts:880-890): la fila tal como está, sin ``id`` y solo con las columnas instaladas."""
    return await repositorio.configuracion()


def revisar_configuracion(cambios: CambiosConfiguracion) -> CambiosConfiguracion:
    """Las revisiones de la pantalla, SIN base: la ruta las hace antes de abrir nada (un dato malo es 422 aunque la
    base no esté disponible). Devuelve los cambios limpios."""
    limpio, error = limpiar_cambios(cambios)
    if error:
        raise DatosRechazados(error)
    return limpio


async def guardar_configuracion(repositorio: RepositorioSistema, cambios: CambiosConfiguracion) -> None:
    """``guardar(c)`` (index.ts:891-894) con las revisiones de la pantalla repetidas aquí (limpiar dos veces da lo
    mismo: quitar espacios y pasar a minúsculas)."""
    await repositorio.guardar_configuracion(revisar_configuracion(cambios))


async def registrar_error(repositorio: RepositorioSistema, mensaje: str, detalle: dict[str, Any]) -> None:
    """``registrarError`` (index.ts:877-879): ``registrar_error_app`` decide (sin sesión no hace nada; 20 por hora)."""
    await repositorio.registrar_error(mensaje, detalle)


async def eventos(repositorio: RepositorioSistema) -> list[EventoSistema]:
    return await repositorio.eventos()


async def marcar_revisado(repositorio: RepositorioSistema, evento_id: int) -> None:
    await repositorio.marcar_revisado(evento_id)


async def ultimas_cargas(repositorio: RepositorioSistema) -> list[CargaExcel] | None:
    return await repositorio.ultimas_cargas()


async def respaldos(guardados: RespaldosGuardados) -> list[ArchivoRespaldo]:
    """``respaldos()`` (index.ts:905-917): las 20 primeras por nombre descendente y, de ellas, solo las copias."""
    objetos = await guardados.listar(LIMITE_RESPALDOS)
    return [ArchivoRespaldo(o.nombre, kb_de(o.tamano)) for o in objetos if es_respaldo(o.nombre)]


async def enlace_respaldo(registro: RegistroDescargas, guardados: RespaldosGuardados, nombre: str) -> str:
    """``urlRespaldo`` (index.ts:924-929): enlace de 2 minutos que descarga con el nombre de la copia. Primero queda
    registrada la descarga (script 53): sin registro no hay enlace."""
    if not nombre_respaldo_valido(nombre) or not await registro.registrar(DEPOSITO_RESPALDOS, nombre):
        raise NoEncontrado(MENSAJE_RESPALDO_NO_EXISTE)
    return await guardados.enlace(nombre)


async def probar_resumen(funciones: FuncionesSistema) -> ResultadoResumen:
    return await funciones.probar_resumen()


async def vista_previa_avisos(funciones: FuncionesSistema) -> VistaPreviaAvisos:
    return await funciones.vista_previa_avisos()


async def vista_previa_avisos_requerimientos(funciones: FuncionesSistema) -> VistaPreviaAvisosRequerimientos:
    return await funciones.vista_previa_avisos_requerimientos()


async def crear_respaldo(funciones: FuncionesSistema) -> RespaldoCreado:
    return await funciones.crear_respaldo()
