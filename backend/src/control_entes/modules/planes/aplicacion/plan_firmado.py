"""Script 51: la dependencia carga el PLAN FIRMADO (PM_01 con la firma del ordenador del gasto y la del Alcalde).

Como la 3.0 (``frontend/src/datos/supabase/index.ts``, ``cargarPlanFirmado``):

1. las revisiones de la pantalla (``frontend/src/dominio/plan-firmado.ts``: ``errorPdfFirmado``; el ordenador del gasto
   lo revisa la base, que distingue PM_01 de F14) y una lectura corta COMO EL USUARIO (si no ve el plan, 404 «El plan
   no existe», como las demás rutas del plan), ANTES de subir nada;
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
    PdfRecibido,
    huella_sha256,
)
from control_entes.modules.planes.dominio.modelos import MENSAJE_PLAN_NO_EXISTE
from control_entes.shared.errores import DatosRechazados, ErrorDeNegocio, NoEncontrado

# Textos de la 3.0 (frontend/src/dominio/plan-firmado.ts: errorPdfFirmado)
MENSAJE_SIN_PDF_FIRMADO: Final = "Adjunte el PDF del plan firmado"
MENSAJE_FIRMADO_NO_PDF: Final = "El plan firmado debe ser un archivo PDF"
LARGO_MAXIMO_ORDENADOR: Final = 200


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


class RepositorioPlanFirmado(Protocol):
    async def cargar_plan_firmado(self, plan_id: str, ruta: str, huella: str, tamano: int, ordenador_gasto: str) -> str:
        """``pm_cargar_plan_firmado``; devuelve el id del documento creado."""
        ...

    async def plan_visible(self, plan_id: str) -> bool:
        """¿El usuario ve el plan? (``pm_planes_read``)."""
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
    if not await repositorio.plan_visible(plan_id):
        raise NoEncontrado(MENSAJE_PLAN_NO_EXISTE)
    ordenador = ordenador_gasto.strip()
    huella = huella_sha256(pdf.contenido)
    ruta = ruta_plan_firmado(plan_id, reloj_ms())
    await almacen.subir(DEPOSITO_ARCHIVO, ruta, pdf.contenido, TIPO_PDF)
    try:
        return await repositorio.cargar_plan_firmado(plan_id, ruta, huella, len(pdf.contenido), ordenador)
    except ErrorDeNegocio:
        await almacen.descartar(DEPOSITO_ARCHIVO, ruta)
        raise
