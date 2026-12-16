"""Casos de uso de AVANCES y DOCUMENTOS de ``planes`` (B-36, parte 3). La ruta ya filtró el rol (defensa en
profundidad); la BASE decide (``pm_reportar_avance`` del 47, ``pm_revisar_avance`` del 40, políticas de
``archivo_documentos`` y de los depósitos). Sin llamadas de red dentro de una transacción (DISENO_BACKEND §6).

**Reportar un avance** (como ``frontend/src/datos/supabase/index.ts:658-683``):

1. lectura corta COMO EL USUARIO: la acción (si no la ve, 404 «La acción no existe»), su plan, el estado del plan y
   de la formulación del hallazgo, si hay un avance pendiente y ``hoy_colombia()``;
2. las revisiones de la pantalla (``validarAvance``, con el «hoy» de la base) y las tres de la base que más se dan
   (plan en formulación, hallazgo sin validar, avance pendiente; 47:184-195), ANTES de subir nada: así un dato mal
   escrito no deja un PDF suelto en «soportes», que no tiene política de borrado;
3. si hay PDF, se sube a «soportes» SIN reemplazar en ``pm/<plan>/<acción>_<hora>.pdf`` con el token del usuario
   (dueño = su cuenta, lo que exige el 47) y su huella SHA-256 se calcula aquí;
4. ``pm_reportar_avance`` decide (rol, dependencia, fechas y el PDF del 47);
5. si la BASE lo rechaza (error de negocio), se intenta borrar el PDF como la 3.0; hoy no se puede (sin política de
   borrado en «soportes»): queda anotado en el registro técnico. Si el error es otro (conexión cortada al confirmar)
   NO se borra: no se sabe si el avance quedó.

**Subir un documento** (como ``index.ts:722-756``): ``revisarDocumento`` y ``contenidoNoCoincide`` primero; si viene
``plan_id``, el plan debe verse (lo mismo que exigen ``archivo_doc_subir_dep`` y ``archivo_subir_dep`` a la
dependencia, 29:119-129; al admin y a control interno no les cambia nada porque ven todos los planes); luego Storage
«archivo» sin reemplazar con la ruta de ``rutaDocumento`` y el ``insert``. Si la base rechaza el ``insert``, se intenta
borrar el archivo (solo el admin puede: ``archivo_borrar``, 20:169-170; si no, queda anotado).

**Purgar** (como ``index.ts:769-773`` pero en orden seguro): primero se borra la fila (solo admin y solo en la papelera,
``archivo_doc_purgar``); SOLO si se borró, se borra el archivo. Si el depósito falla, se responde 503: la 3.0 repite la
purga por Supabase directo, donde la ficha ya no está y solo termina de borrar el archivo.
"""

from __future__ import annotations

from collections.abc import Callable
from datetime import date

from control_entes.modules.planes.dominio.avances_documentos import (
    DEPOSITO_ARCHIVO,
    DEPOSITO_SOPORTES,
    MENSAJE_ACCION_NO_EXISTE,
    MENSAJE_ARCHIVO_NO_EXISTE,
    MENSAJE_AVANCE_NO_EXISTE,
    MENSAJE_AVANCE_PENDIENTE,
    MENSAJE_DOCUMENTO_NO_EXISTE,
    MENSAJE_HALLAZGO_SIN_VALIDAR,
    MENSAJE_PLAN_EN_FORMULACION,
    MENSAJE_RUTA_INVALIDA,
    MENSAJE_SOLO_EN_PAPELERA,
    TIPO_PDF,
    AlmacenPlanes,
    ArchivoInventario,
    AvanceRecibido,
    Deposito,
    DocumentoGuardado,
    EstadoRevision,
    NuevoDocumento,
    PdfRecibido,
    RepositorioAvancesDocumentos,
    ResultadoDocumento,
    TipoDocumento,
    UsoArchivo,
    contenido_no_coincide,
    fecha_colombia,
    huella_sha256,
    revisar_documento,
    ruta_documento,
    ruta_soporte_avance,
    txt,
    validar_avance,
    validar_devolucion,
)
from control_entes.modules.planes.dominio.escrituras import MENSAJE_SIN_PERMISO
from control_entes.modules.planes.dominio.modelos import MENSAJE_PLAN_NO_EXISTE
from control_entes.shared.descargas import RegistroDescargas
from control_entes.shared.errores import DatosRechazados, ErrorDeNegocio, NoEncontrado, SinPermiso


async def reportar(
    repositorio: RepositorioAvancesDocumentos,
    almacen: AlmacenPlanes,
    accion_id: str,
    avance: AvanceRecibido,
    pdf: PdfRecibido | None,
    reloj_ms: Callable[[], int],
) -> tuple[str, str | None]:
    """Reporta el avance (ver el docstring del módulo). Devuelve el id del avance y la huella del PDF (o ``None``)."""
    datos = await repositorio.datos_para_reportar(accion_id)
    if datos is None:
        raise NoEncontrado(MENSAJE_ACCION_NO_EXISTE)
    error = validar_avance(avance, pdf, datos.hoy)
    if error:
        raise DatosRechazados(error)
    if datos.plan_estado == "formulacion":
        raise DatosRechazados(MENSAJE_PLAN_EN_FORMULACION)
    if (datos.formulacion_estado or "validado") != "validado":
        raise DatosRechazados(MENSAJE_HALLAZGO_SIN_VALIDAR)
    if datos.pendiente:
        raise DatosRechazados(MENSAJE_AVANCE_PENDIENTE)

    fecha = date.fromisoformat(avance.fecha_corte)  # validar_avance ya comprobó que es AAAA-MM-DD válida
    ruta: str | None = None
    huella: str | None = None
    if pdf is not None:
        huella = huella_sha256(pdf.contenido)
        ruta = ruta_soporte_avance(datos.plan_id, accion_id, reloj_ms())
        await almacen.subir(DEPOSITO_SOPORTES, ruta, pdf.contenido, TIPO_PDF)
    try:
        nuevo = await repositorio.reportar(accion_id, avance, fecha, ruta, huella)
    except ErrorDeNegocio:
        if ruta is not None:
            await almacen.descartar(DEPOSITO_SOPORTES, ruta)  # index.ts:678-681
        raise
    return nuevo, huella


async def revisar(
    repositorio: RepositorioAvancesDocumentos, avance_id: str, estado: EstadoRevision, observacion: str
) -> None:
    """Valida o devuelve un avance (``pm_revisar_avance``); la observación con ``txt``, como la pantalla
    (``Formularios.tsx:859``)."""
    limpia = txt(observacion)
    error = validar_devolucion(estado, limpia)
    if error:
        raise DatosRechazados(error)
    if not await repositorio.revisar(avance_id, estado, limpia):
        raise NoEncontrado(MENSAJE_AVANCE_NO_EXISTE)


async def subir_documento(
    repositorio: RepositorioAvancesDocumentos,
    almacen: AlmacenPlanes,
    contenido: bytes,
    nombre: str,
    tipo: TipoDocumento,
    plan_id: str | None,
    requerimiento_id: str | None,
    radicado_orfeo: str,
    observaciones: str,
    reloj_ms: Callable[[], int],
    ruta_aceptable: Callable[[str], bool],
) -> str:
    """Guarda el archivo en «archivo» y lo registra con su huella (``subirDocumento``). Devuelve el id."""
    nombre = nombre or "documento"  # meta.nombre || archivo.name || 'documento' (index.ts:723)
    mime, error = revisar_documento(nombre, len(contenido))
    if error or mime is None:
        raise DatosRechazados(error or "")
    malo = contenido_no_coincide(nombre, contenido[:4096])
    if malo:
        raise DatosRechazados(malo)
    if plan_id is not None and not await repositorio.plan_visible(plan_id):
        raise NoEncontrado(MENSAJE_PLAN_NO_EXISTE)
    ahora = reloj_ms()
    ruta = ruta_documento(plan_id, fecha_colombia(ahora), ahora, nombre)
    if not ruta_aceptable(ruta):
        raise DatosRechazados(MENSAJE_RUTA_INVALIDA)
    nuevo = NuevoDocumento(
        plan_id=plan_id,
        requerimiento_id=requerimiento_id,
        tipo=tipo,
        nombre=nombre,
        path=ruta,
        mime=mime,
        tamano=len(contenido),
        sha256=huella_sha256(contenido),
        radicado_orfeo=radicado_orfeo,
        observaciones=observaciones,
    )
    await almacen.subir(DEPOSITO_ARCHIVO, ruta, contenido, mime)
    try:
        return await repositorio.crear_documento(nuevo)
    except ErrorDeNegocio:
        await almacen.descartar(DEPOSITO_ARCHIVO, ruta)  # index.ts:751-754
        raise


async def contenido_documento(
    repositorio: RepositorioAvancesDocumentos, registro: RegistroDescargas, almacen: AlmacenPlanes, documento_id: str
) -> tuple[DocumentoGuardado, bytes]:
    """El documento (si la RLS lo deja ver) y su contenido en «archivo» (si la política del depósito lo deja leer).
    Antes de pedirlo queda registrada la descarga (script 53), como ``contenidoDocumento`` de la 3.0."""
    documento = await repositorio.documento(documento_id)
    if documento is None:
        raise NoEncontrado(MENSAJE_DOCUMENTO_NO_EXISTE)
    if not await registro.registrar(DEPOSITO_ARCHIVO, documento.path):
        raise NoEncontrado(MENSAJE_ARCHIVO_NO_EXISTE)
    contenido = await almacen.descargar(DEPOSITO_ARCHIVO, documento.path)
    if contenido is None:
        raise NoEncontrado(MENSAJE_ARCHIVO_NO_EXISTE)
    return documento, contenido


def _segun(resultado: ResultadoDocumento) -> None:
    if resultado == "no_visible":
        raise NoEncontrado(MENSAJE_DOCUMENTO_NO_EXISTE)
    if resultado == "sin_permiso":
        raise SinPermiso(MENSAJE_SIN_PERMISO)
    if resultado == "fuera_de_papelera":
        raise DatosRechazados(MENSAJE_SOLO_EN_PAPELERA)


async def mover_documento(repositorio: RepositorioAvancesDocumentos, documento_id: str, a_papelera: bool) -> None:
    """A la papelera o de vuelta (``moverDocumento``; ``archivo_doc_papelera``, 20:199-201)."""
    _segun(await repositorio.mover_documento(documento_id, a_papelera))


async def purgar_documento(
    repositorio: RepositorioAvancesDocumentos, almacen: AlmacenPlanes, documento_id: str
) -> None:
    """Borra la fila y, SOLO si se borró, el archivo; 503 si el depósito falla (ver el docstring del módulo)."""
    resultado, ruta = await repositorio.purgar_documento(documento_id)
    _segun(resultado)
    if ruta is not None:
        await almacen.borrar_purgado(DEPOSITO_ARCHIVO, ruta)


async def inventario(repositorio: RepositorioAvancesDocumentos) -> list[ArchivoInventario]:
    """Soportes de respuestas y de avances y el archivo documental que el usuario puede ver (``inventarioArchivos``)."""
    return await repositorio.inventario()


async def descargar_archivo(
    registro: RegistroDescargas, almacen: AlmacenPlanes, deposito: Deposito, ruta: str, uso: UsoArchivo
) -> bytes:
    """Contenido de un archivo del inventario (``descargarArchivo``); si no está o no se deja leer, 404. Con ``uso``
    «verificacion» solo se comprueba la huella y no se registra como descarga (contratos de la 3.0, :352-356)."""
    if uso == "descarga" and not await registro.registrar(deposito, ruta):
        raise NoEncontrado(MENSAJE_ARCHIVO_NO_EXISTE)
    contenido = await almacen.descargar(deposito, ruta)
    if contenido is None:
        raise NoEncontrado(MENSAJE_ARCHIVO_NO_EXISTE)
    return contenido
