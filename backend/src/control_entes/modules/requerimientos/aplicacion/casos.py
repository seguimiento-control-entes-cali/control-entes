"""Casos de uso de ``requerimientos`` (B-35). Qué filas ve y qué puede escribir cada rol lo decide la base (políticas
``req_*`` de ``supabase/01_schema.sql:354-363`` y las funciones ``cerrar_requerimiento`` y ``escalar_requerimiento``);
la ruta ya filtró el rol antes (defensa en profundidad).

**Cierre en dos pasos** (como ``frontend/src/datos/supabase/index.ts:1038-1057``), sin llamadas de red dentro de una
transacción (DISENO_BACKEND §6):

1. una transacción corta de SOLO LECTURA, como el usuario: el requerimiento (si no lo ve, 404), si ya está cerrado, la
   fecha de radicación, ``hoy_colombia()`` y si el ORFEO ya está en otro requerimiento visible. Con eso se repiten las
   revisiones de la pantalla (``validarCarga``) ANTES de subir nada, para no dejar PDF sueltos por un dato mal escrito;
2. se sube el PDF al depósito «soportes» con el token del usuario (sin reemplazar), en la ruta ``rutaSoporte``;
3. una transacción de escritura: ``cerrar_requerimiento`` con la ruta y la huella SHA-256 calculada aquí;
4. si la BASE rechaza el cierre (error de negocio), se intenta borrar el PDF recién subido, como la 3.0. Si el error es
   otro (por ejemplo, la conexión se cortó durante la confirmación) NO se borra: no se sabe si el cierre quedó, y
   borrar el PDF de un cierre confirmado dejaría el registro sin soporte. Se responde el error tal cual.

Hallazgo (7-dic-2026): ningún script crea una política de BORRADO para «soportes» (``core/almacen.py``,
``DEPOSITOS_SIMULADOS``), así que el paso 4 hoy no puede borrar nada, ni en la 3.0 ni aquí: el PDF queda suelto en el
depósito y el backend lo anota en el registro técnico (``soporte_sin_borrar``). Qué devuelve Storage en ese caso: por
verificar en B-43.
"""

from __future__ import annotations

from collections.abc import Callable
from datetime import date

from control_entes.modules.requerimientos.dominio.modelos import (
    DEPOSITO_SOPORTES,
    MENSAJE_ARCHIVO_NO_EXISTE,
    MENSAJE_FECHA_INVALIDA,
    MENSAJE_NO_EXISTE,
    MENSAJE_YA_CERRADO,
    AlmacenSoportes,
    Canal,
    Correccion,
    DatosParaCorregir,
    NuevoRequerimiento,
    RepositorioRequerimientos,
    Requerimiento,
    SoporteRecibido,
    huella_sha256,
    ruta_soporte,
    validar_cierre,
    validar_correccion,
    validar_motivo_cierre_orfeo,
    validar_motivo_reapertura,
    validar_nuevo,
    validar_reapertura,
)
from control_entes.shared.descargas import RegistroDescargas
from control_entes.shared.errores import DatosRechazados, ErrorDeNegocio, NoEncontrado


async def lista(repositorio: RepositorioRequerimientos, vigencia: int) -> list[Requerimiento]:
    """Los de una vigencia, por fecha límite e id (``index.ts:1015-1031``); ``req_read`` recorta las filas."""
    return await repositorio.lista(vigencia)


async def crear(repositorio: RepositorioRequerimientos, nuevo: NuevoRequerimiento) -> str:
    """Registra uno nuevo con las revisiones de ``validarNuevo`` y lo que hace la pantalla antes de guardar: radicado
    sin espacios y en mayúsculas, asunto sin espacios a los lados (``PantallaRequerimientos.tsx:245-257``)."""
    limpio = NuevoRequerimiento(
        radicado=nuevo.radicado.strip().upper(),
        vigencia=nuevo.vigencia,
        ente_id=nuevo.ente_id,
        dependencia_id=nuevo.dependencia_id,
        asunto=nuevo.asunto.strip(),
        fecha_radicacion=nuevo.fecha_radicacion,
        fecha_limite=nuevo.fecha_limite,
    )
    error = validar_nuevo(limpio)
    if error:
        raise DatosRechazados(error)
    return await repositorio.crear(limpio)


async def cerrar(
    repositorio: RepositorioRequerimientos,
    almacen: AlmacenSoportes,
    requerimiento_id: str,
    orfeo: str,
    fecha: str,
    soporte: SoporteRecibido | None,
    reloj_ms: Callable[[], int],
) -> str:
    """Cierra con su ORFEO, la fecha de envío y el PDF (ver el docstring del módulo). Devuelve la huella."""
    datos = await repositorio.datos_para_cierre(requerimiento_id, orfeo)
    if datos is None:
        raise NoEncontrado(MENSAJE_NO_EXISTE)
    if datos.estado == "cerrado":
        raise DatosRechazados(MENSAJE_YA_CERRADO)
    error = validar_cierre(orfeo, fecha, soporte, datos.fecha_radicacion, datos.hoy, datos.orfeo_repetido)
    if error or soporte is None:
        raise DatosRechazados(error or MENSAJE_FECHA_INVALIDA)
    try:
        dia = date.fromisoformat(fecha)
    except ValueError as exc:
        raise DatosRechazados(MENSAJE_FECHA_INVALIDA) from exc

    huella = huella_sha256(soporte.contenido)
    ruta = ruta_soporte(datos.radicado, datos.vigencia, reloj_ms())
    await almacen.subir(ruta, soporte.contenido)
    try:
        await repositorio.cerrar(requerimiento_id, orfeo, dia, ruta, huella)
    except ErrorDeNegocio:
        await almacen.descartar(ruta)  # «si el cierre no queda, el PDF subido se borra» (index.ts:1052-1054)
        raise
    return huella


async def escalar(repositorio: RepositorioRequerimientos, requerimiento_id: str, canal: Canal) -> None:
    """``escalar_requerimiento`` (``44_prorrogas_y_escalar.sql:134-150``): la base revisa rol y dependencia."""
    await repositorio.escalar(requerimiento_id, canal)


async def enlace_soporte(registro: RegistroDescargas, almacen: AlmacenSoportes, ruta: str) -> str:
    """Enlace temporal (5 minutos) del PDF; las políticas de «soportes» deciden si la cuenta lo puede ver. Primero queda
    registrada la descarga (script 53), como ``urlSoporte`` de la 3.0: sin registro no hay enlace."""
    if not await registro.registrar(DEPOSITO_SOPORTES, ruta):
        raise NoEncontrado(MENSAJE_ARCHIVO_NO_EXISTE)
    return await almacen.enlace(ruta)


async def corregir(repositorio: RepositorioRequerimientos, requerimiento_id: str, correccion: Correccion) -> None:
    """Corrige un requerimiento mal registrado (script 62; solo el Super administrador, con motivo). Limpia como la
    pantalla (radicado sin espacios y en mayúsculas, asunto y motivo sin espacios a los lados), repite las revisiones de
    ``validarCorreccion`` y llama a la base, que decide lo demás (rol con código, radicado repetido, dependencia
    activa, fecha no futura). Compara con los datos actuales leídos como el usuario (uno que la cuenta no ve «no
    existe», 404); el ejemplo del radicado usa la vigencia del requerimiento, como la pantalla."""
    antes: DatosParaCorregir | None = await repositorio.para_corregir(requerimiento_id)
    if antes is None:
        raise NoEncontrado(MENSAJE_NO_EXISTE)
    limpia = Correccion(
        radicado=correccion.radicado.strip().upper(),
        ente_id=correccion.ente_id,
        dependencia_id=correccion.dependencia_id,
        asunto=correccion.asunto.strip(),
        fecha_radicacion=correccion.fecha_radicacion,
        fecha_limite=correccion.fecha_limite,
        motivo=correccion.motivo.strip(),
    )
    error = validar_correccion(limpia, antes)
    if error:
        raise DatosRechazados(error)
    await repositorio.corregir(requerimiento_id, limpia)


async def reabrir(repositorio: RepositorioRequerimientos, requerimiento_id: str, motivo: str) -> None:
    """Reabre un requerimiento cerrado por error (script 63; solo el Super administrador, con motivo). En el orden de la
    base y de ``validarReapertura``: primero el motivo (sin leer nada), luego si la cuenta lo ve (si no, «no existe»,
    404) y si está cerrado. Quién puede (admin con su código) lo decide la base. El PDF no se toca en el depósito."""
    limpio = motivo.strip()
    error = validar_motivo_reapertura(limpio)
    if error:
        raise DatosRechazados(error)
    estado = await repositorio.estado_actual(requerimiento_id)
    if estado is None:
        raise NoEncontrado(MENSAJE_NO_EXISTE)
    error = validar_reapertura(limpio, estado)
    if error:
        raise DatosRechazados(error)
    await repositorio.reabrir(requerimiento_id, limpio)


async def revisar_cierre_orfeo(
    repositorio: RepositorioRequerimientos, lineas: list[dict[str, str]]
) -> dict[str, object]:
    """Vista previa de «Cerrar con ORFEO» (script 70): la base dice, línea por línea, si se puede cerrar o por qué no.
    No cambia nada. Quién puede (admin con su código) lo decide la base; la ruta ya filtró el rol."""
    return await repositorio.revisar_cierre_orfeo(lineas)


async def cerrar_con_orfeo(
    repositorio: RepositorioRequerimientos, lineas: list[dict[str, str]], motivo: str
) -> dict[str, object]:
    """Cierra uno o varios abiertos con el radicado ORFEO de respuesta, sin PDF (script 70; solo el Super
    administrador, con motivo, todo o nada). El motivo se revisa antes de escribir, como la pantalla; lo demás (cada
    línea, el rol y el código) lo vuelve a revisar la base dentro de la misma transacción."""
    limpio = motivo.strip()
    error = validar_motivo_cierre_orfeo(limpio)
    if error:
        raise DatosRechazados(error)
    return await repositorio.cerrar_con_orfeo(lineas, limpio)


async def solicitar_revision_orfeo(repositorio: RepositorioRequerimientos) -> dict[str, object]:
    """«Conectar con ORFEO» (script 71): deja una solicitud en cola, o devuelve la que ya está en cola o en curso. Quién
    puede (admin con su código y Control Interno) lo vuelve a decidir la base; la ruta ya filtró el rol."""
    return await repositorio.solicitar_revision_orfeo()


async def ultima_solicitud_orfeo(repositorio: RepositorioRequerimientos) -> dict[str, object] | None:
    """Estado de la última solicitud de revisión de ORFEO (script 71), tal como lo guarda la base."""
    return await repositorio.ultima_solicitud_orfeo()
