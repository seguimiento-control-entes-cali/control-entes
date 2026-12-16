"""Script 51 sin base: la dependencia carga el plan firmado (``aplicacion/plan_firmado.py``). Qué se revisa ANTES de
subir, la ruta y la huella que se mandan a ``pm_cargar_plan_firmado`` y el borrado compensatorio. Las reglas de la base
(quién, cuándo, el ordenador del gasto, el dueño del PDF) se prueban en ``tests/suscripcion-dos-firmas-51.test.mjs``."""

from __future__ import annotations

import hashlib
from dataclasses import dataclass, field

import pytest

from control_entes.modules.planes.aplicacion import plan_firmado as casos
from control_entes.modules.planes.dominio.avances_documentos import DatosPlanFirmado, Deposito, PdfRecibido
from control_entes.shared.errores import DatosRechazados, NoEncontrado

pytestmark = pytest.mark.anyio
PLAN = "00000000-0000-4000-8000-000000005101"
PDF = b"%PDF-1.4 plan firmado ficticio"


@pytest.fixture
def anyio_backend() -> str:
    return "asyncio"


def _reloj() -> int:
    return 1765000000123


LISTO = DatosPlanFirmado("formulacion", "PM_01_CGSC", False)


@dataclass
class RepoFalso:
    rechazo: Exception | None = None
    datos: DatosPlanFirmado | None = LISTO
    llamadas: list[tuple[str, str, str, int, str]] = field(default_factory=list)

    async def cargar_plan_firmado(self, plan_id: str, ruta: str, huella: str, tamano: int, ordenador_gasto: str) -> str:
        self.llamadas.append((plan_id, ruta, huella, tamano, ordenador_gasto))
        if self.rechazo:
            raise self.rechazo
        return "doc-nuevo"

    async def datos_plan_firmado(self, plan_id: str) -> DatosPlanFirmado | None:
        return self.datos


@dataclass
class AlmacenFalso:
    subidos: dict[tuple[str, str], bytes] = field(default_factory=dict)
    descartados: list[tuple[str, str]] = field(default_factory=list)

    async def subir(self, deposito: Deposito, ruta: str, contenido: bytes, tipo: str) -> None:
        self.subidos[(deposito, ruta)] = contenido

    async def borrar_purgado(self, deposito: Deposito, ruta: str) -> None:
        raise AssertionError("cargar el plan firmado no purga")

    async def descartar(self, deposito: Deposito, ruta: str) -> bool:
        self.descartados.append((deposito, ruta))
        return True

    async def descargar(self, deposito: Deposito, ruta: str) -> bytes | None:
        return self.subidos.get((deposito, ruta))


async def test_sube_al_deposito_archivo_con_la_ruta_de_la_base_y_llama_a_la_funcion() -> None:
    repo, almacen = RepoFalso(), AlmacenFalso()
    nuevo = await casos.cargar_plan_firmado(
        repo, almacen, PLAN, PdfRecibido(PDF, "application/pdf"), "  Ordenador Ficticio  ", _reloj
    )
    ruta = f"{PLAN}/plan_firmado_1765000000123.pdf"
    assert nuevo == "doc-nuevo"
    assert almacen.subidos == {("archivo", ruta): PDF}
    assert repo.llamadas == [(PLAN, ruta, hashlib.sha256(PDF).hexdigest(), len(PDF), "Ordenador Ficticio")]


@pytest.mark.parametrize(
    ("pdf", "mensaje"),
    [
        (None, "Adjunte el PDF del plan firmado"),
        (PdfRecibido(b"", "application/pdf"), "Adjunte el PDF del plan firmado"),
        (PdfRecibido(PDF, "application/msword"), "El plan firmado debe ser un archivo PDF"),
        (PdfRecibido(b"PK\x03\x04 no es pdf", "application/pdf"), "El archivo no parece ser un PDF válido"),
        (PdfRecibido(b"%PDF-" + b"0" * (10 * 1024 * 1024), "application/pdf"), "El PDF supera 10 MB"),
    ],
)
async def test_revisa_el_pdf_antes_de_subir_nada(pdf: PdfRecibido | None, mensaje: str) -> None:
    repo, almacen = RepoFalso(), AlmacenFalso()
    with pytest.raises(DatosRechazados, match=mensaje):
        await casos.cargar_plan_firmado(repo, almacen, PLAN, pdf, "Ordenador Ficticio", _reloj)
    assert almacen.subidos == {}
    assert repo.llamadas == []


@pytest.mark.parametrize(
    ("datos", "ordenador", "mensaje"),
    [
        (DatosPlanFirmado("en_ejecucion", "PM_01_CGSC", False), "Ordenador Ficticio", "ya no está en formulación"),
        (DatosPlanFirmado("formulacion", "PM_01_CGSC", False), "  Ana  ", "Indique el nombre del ordenador"),
        (DatosPlanFirmado("formulacion", "F14_CGR", False), "x" * 201, "admite hasta 200 caracteres"),
        (DatosPlanFirmado("formulacion", "PM_01_CGSC", True), "Ordenador Ficticio", "haya validado todos"),
    ],
)
async def test_lo_que_la_base_rechazaria_no_deja_un_pdf_suelto(
    datos: DatosPlanFirmado, ordenador: str, mensaje: str
) -> None:
    repo, almacen = RepoFalso(datos=datos), AlmacenFalso()
    with pytest.raises(DatosRechazados, match=mensaje):
        await casos.cargar_plan_firmado(repo, almacen, PLAN, PdfRecibido(PDF, "application/pdf"), ordenador, _reloj)
    assert almacen.subidos == {}
    assert repo.llamadas == []


async def test_el_f14_no_exige_ordenador_del_gasto() -> None:
    repo = RepoFalso(datos=DatosPlanFirmado("formulacion", "F14_CGR", False))
    await casos.cargar_plan_firmado(repo, AlmacenFalso(), PLAN, PdfRecibido(PDF, "application/pdf"), "", _reloj)
    assert len(repo.llamadas) == 1


async def test_tipo_vacio_se_acepta_como_en_la_3_0() -> None:
    repo = RepoFalso()
    await casos.cargar_plan_firmado(repo, AlmacenFalso(), PLAN, PdfRecibido(PDF, ""), "Ordenador Ficticio", _reloj)
    assert len(repo.llamadas) == 1


async def test_si_la_base_lo_rechaza_se_intenta_borrar_el_pdf() -> None:
    rechazo = DatosRechazados("Solo la dependencia del plan carga el plan firmado")
    repo, almacen = RepoFalso(rechazo=rechazo), AlmacenFalso()
    with pytest.raises(DatosRechazados):
        await casos.cargar_plan_firmado(
            repo, almacen, PLAN, PdfRecibido(PDF, "application/pdf"), "Ordenador Ficticio", _reloj
        )
    assert almacen.descartados == [("archivo", f"{PLAN}/plan_firmado_1765000000123.pdf")]


async def test_si_falla_otra_cosa_no_se_borra_el_pdf() -> None:
    repo, almacen = RepoFalso(rechazo=ConnectionError("cortada")), AlmacenFalso()
    with pytest.raises(ConnectionError):
        await casos.cargar_plan_firmado(
            repo, almacen, PLAN, PdfRecibido(PDF, "application/pdf"), "Ordenador Ficticio", _reloj
        )
    assert almacen.descartados == []


async def test_plan_que_no_se_ve_404_sin_subir_nada() -> None:
    repo, almacen = RepoFalso(datos=None), AlmacenFalso()
    with pytest.raises(NoEncontrado, match="El plan no existe"):
        await casos.cargar_plan_firmado(
            repo, almacen, PLAN, PdfRecibido(PDF, "application/pdf"), "Ordenador Ficticio", _reloj
        )
    assert almacen.subidos == {}
    assert repo.llamadas == []
