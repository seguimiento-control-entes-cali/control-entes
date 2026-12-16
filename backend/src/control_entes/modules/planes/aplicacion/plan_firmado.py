"""Script 51: la dependencia carga el PLAN FIRMADO (PM_01 con la firma del ordenador del gasto y la del Alcalde).

Como la 3.0 (``frontend/src/datos/supabase/index.ts``, ``cargarPlanFirmado``):

1. las revisiones de la pantalla (``frontend/src/dominio/plan-firmado.ts``: ``errorPdfFirmado``) y una lectura corta
   COMO EL USUARIO (si no ve el plan, 404 «El plan no existe», como las demás rutas del plan) con las tres reglas de la
   base que más se dan (plan en formulación, ordenador del gasto del PM_01 y hallazgos validados), ANTES de subir nada:
   el PDF de un rechazo quedaría suelto en el depósito, porque la dependencia no lo puede borrar (``archivo_borrar``);
2. el PDF se sube al depósito «archivo» SIN reemplazar en ``<plan>/plan_firmado_<ms>.pdf`` con el token del usuario
   (dueño = su cuenta, lo que exige ``pm_cargar_plan_firmado``) y su huella SHA-256 se calcula aquí;
3. ``pm_cargar_plan_firmado`` decide (quién: la dependencia del plan o el Super administrador; cuándo: plan en
   formulación con todos los hallazgos validados; el nombre del ordenador del gasto en un PM_01; la ruta, el dueño y que
   el PDF no lo use otro documento; ``supabase/51_suscripcion_dos_firmas.sql``);
4. si la BASE lo rechaza (error de negocio), se intenta borrar el PDF (como la 3.0); si no se puede, queda anotado.
"""

from __future__ import annotations

from collections.abc import Callable
from typing import Final, Protocol

from control_entes.modules.planes.dominio.avances_documentos import (
    DEPOSITO_ARCHIVO,
    MENSAJE_PDF_GRANDE,
    MENSAJE_PDF_INVALIDO,
    TAMANO_MAXIMO_SOPORTE,
    TIPO_PDF,
    AlmacenPlanes,
    DatosPlanFirmado,
    PdfRecibido,
    huella_sha256,
)
from control_entes.modules.planes.dominio.modelos import MENSAJE_PLAN_NO_EXISTE
from control_entes.shared.errores import DatosRechazados, ErrorDeNegocio, NoEncontrado

# Textos de la 3.0 (frontend/src/dominio/plan-firmado.ts: errorPdfFirmado)
MENSAJE_SIN_PDF_FIRMADO: Final = "Adjunte el PDF del plan firmado"
MENSAJE_FIRMADO_NO_PDF: Final = "El plan firmado debe ser un archivo PDF"
LARGO_MAXIMO_ORDENADOR: Final = 200
# Textos de la base (51:255-268), los mismos de revisarPlanFirmado de la 3.0
MENSAJE_PLAN_YA_SUSCRITO: Final = (
    "El plan ya no está en formulación: el plan firmado se carga antes de registrar la suscripción"
)
MENSAJE_SIN_ORDENADOR: Final = "Indique el nombre del ordenador del gasto que firmó el plan (segunda firma del PM_01)"
MENSAJE_ORDENADOR_LARGO: Final = "El nombre del ordenador del gasto admite hasta 200 caracteres"
MENSAJE_HALLAZGOS_SIN_VALIDAR: Final = (
    "El plan se imprime y se firma cuando Control Interno haya validado todos los hallazgos"
)


def ruta_plan_firmado(plan_id: str, marca_ms: int) -> str:
    """``rutaPlanFirmado`` de la 3.0: la misma forma que exige la base (``^<plan>/plan_firmado_[0-9]+[.]pdf$``)."""
    return f"{plan_id}/plan_firmado_{marca_ms}.pdf"


def validar_pdf_firmado(pdf: PdfRecibido | None) -> str | None:
    """``errorPdfFirmado`` de la 3.0 (sin nombre de archivo: tipo vacío se acepta; otro tipo distinto de PDF, no)."""
    if pdf is None or not pdf.contenido:
        return MENSAJE_SIN_PDF_FIRMADO
    if pdf.tipo and pdf.tipo != TIPO_PDF:
        return MENSAJE_FIRMADO_NO_PDF
    if len(pdf.contenido) > TAMANO_MAXIMO_SOPORTE:
        return MENSAJE_PDF_GRANDE
    if pdf.contenido[:5] != b"%PDF-":
        return MENSAJE_PDF_INVALIDO
    return None


def rechazo_seguro(datos: DatosPlanFirmado, ordenador: str) -> str | None:
    """Lo que es seguro que la base rechazaría (``revisarPlanFirmado`` de la 3.0, en el mismo orden)."""
    if datos.estado != "formulacion":
        return MENSAJE_PLAN_YA_SUSCRITO
    if datos.formato == "PM_01_CGSC" and len(ordenador) < 5:
        return MENSAJE_SIN_ORDENADOR
    if len(ordenador) > LARGO_MAXIMO_ORDENADOR:
        return MENSAJE_ORDENADOR_LARGO
    return MENSAJE_HALLAZGOS_SIN_VALIDAR if datos.sin_validar else None


class RepositorioPlanFirmado(Protocol):
    async def cargar_plan_firmado(self, plan_id: str, ruta: str, huella: str, tamano: int, ordenador_gasto: str) -> str:
        """``pm_cargar_plan_firmado``; devuelve el id del documento creado."""
        ...

    async def datos_plan_firmado(self, plan_id: str) -> DatosPlanFirmado | None:
        """Estado, formato y hallazgos del plan; ``None`` si el usuario no lo ve (``pm_planes_read``)."""
        ...


async def cargar_plan_firmado(
    repositorio: RepositorioPlanFirmado,
    almacen: AlmacenPlanes,
    plan_id: str,
    pdf: PdfRecibido | None,
    ordenador_gasto: str,
    reloj_ms: Callable[[], int],
) -> str:
    """Carga el plan firmado (ver el docstring del módulo). Devuelve el id del documento."""
    error = validar_pdf_firmado(pdf)
    if error or pdf is None:
        raise DatosRechazados(error or MENSAJE_SIN_PDF_FIRMADO)
    datos = await repositorio.datos_plan_firmado(plan_id)
    if datos is None:
        raise NoEncontrado(MENSAJE_PLAN_NO_EXISTE)
    ordenador = ordenador_gasto.strip()
    rechazo = rechazo_seguro(datos, ordenador)
    if rechazo:
        raise DatosRechazados(rechazo)
    huella = huella_sha256(pdf.contenido)
    ruta = ruta_plan_firmado(plan_id, reloj_ms())
    await almacen.subir(DEPOSITO_ARCHIVO, ruta, pdf.contenido, TIPO_PDF)
    try:
        return await repositorio.cargar_plan_firmado(plan_id, ruta, huella, len(pdf.contenido), ordenador)
    except ErrorDeNegocio:
        await almacen.descartar(DEPOSITO_ARCHIVO, ruta)
        raise
