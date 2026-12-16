"""B-36 parte 3 (avances y documentos de ``planes``) sin base: paridad con el TypeScript de la 3.0
(``paridad_planes_avances.json``, generado por ``generar_paridad_planes_avances.mjs``), los casos de uso con dobles
(qué se revisa ANTES de subir, el borrado compensatorio, purgar en orden seguro) y la simulación del depósito
«archivo». La integración con la base y las políticas reales está en ``tests/integracion/test_planes_avances_api.py``.
"""

from __future__ import annotations

import hashlib
import json
import re
from dataclasses import dataclass, field
from datetime import date
from decimal import Decimal
from pathlib import Path
from typing import Any

import pytest

from control_entes.core.almacen import AlmacenEnMemoria, AlmacenSinPermiso, UsuarioAlmacen, ruta_valida
from control_entes.core.sesion import Rol, Sesion
from control_entes.modules.planes.aplicacion import avances_documentos as casos
from control_entes.modules.planes.dominio.avances_documentos import (
    MENSAJE_ACCION_NO_EXISTE,
    MENSAJE_AVANCE_NO_EXISTE,
    MENSAJE_AVANCE_PENDIENTE,
    MENSAJE_DEVOLUCION,
    MENSAJE_DOCUMENTO_NO_EXISTE,
    MENSAJE_HALLAZGO_SIN_VALIDAR,
    MENSAJE_PLAN_EN_FORMULACION,
    MENSAJE_SOLO_EN_PAPELERA,
    ArchivoInventario,
    AvanceRecibido,
    DatosParaReportar,
    Deposito,
    DocumentoGuardado,
    EstadoRevision,
    NuevoDocumento,
    PdfRecibido,
    ResultadoDocumento,
    cantidad_de_texto,
    contenido_no_coincide,
    fecha_colombia,
    huella_sha256,
    inventario_documento,
    inventario_soporte_avance,
    inventario_soporte_requerimiento,
    nombre_seguro,
    revisar_documento,
    ruta_documento,
    ruta_soporte_avance,
    txt,
    validar_avance,
    validar_devolucion,
)
from control_entes.modules.planes.dominio.escrituras import MENSAJE_SIN_PERMISO
from control_entes.modules.planes.dominio.modelos import MENSAJE_PLAN_NO_EXISTE
from control_entes.modules.planes.infraestructura.archivos_almacen import ruta_para_registro
from control_entes.shared.errores import DatosRechazados, NoEncontrado, SinPermiso
from tests.ayudas import RegistroDescargasFalso
from tests.conftest import RAIZ_REPOSITORIO

pytestmark = pytest.mark.anyio
PARIDAD = Path(__file__).with_name("paridad_planes_avances.json")
DATOS: dict[str, Any] = json.loads(PARIDAD.read_text(encoding="utf-8"))
PLAN = "00000000-0000-4000-8000-000000002001"
ACCION = "00000000-0000-4000-8000-000000002201"
PDF = b"%PDF-1.4 ficticio B-36 p3"
# Formato que exige el script 47 para p_path de pm_reportar_avance (47:206-208).
RX_RUTA_47 = "^pm/{plan}/{accion}_[0-9]+[.]pdf$"


@pytest.fixture
def anyio_backend() -> str:
    return "asyncio"


def _huella(texto: str) -> str:
    return hashlib.sha256(texto.replace("\r\n", "\n").encode("utf-8")).hexdigest()


# --- Paridad con el TypeScript de la 3.0 ---------------------------------------------------------------------------


@pytest.mark.parametrize("ruta", sorted(DATOS["fuentes"]))
def test_el_typescript_de_la_3_0_no_cambio_desde_que_se_genero_la_paridad(ruta: str) -> None:
    actual = _huella((RAIZ_REPOSITORIO / ruta).read_text(encoding="utf-8"))
    assert actual == DATOS["fuentes"][ruta], (
        f"{ruta} cambió: vuelva a generar tests/unit/paridad_planes_avances.json (generar_paridad_planes_avances.mjs)"
        " y revise modules/planes/dominio/avances_documentos.py para que el backend siga calculando lo mismo."
    )


@pytest.mark.parametrize("caso", DATOS["textos"], ids=lambda c: repr(c["t"])[:20])
def test_txt_igual_a_la_3_0(caso: dict[str, Any]) -> None:
    assert txt(caso["t"]) == caso["r"]


def _pdf(archivo: dict[str, Any] | None) -> PdfRecibido | None:
    """El archivo de la paridad como lo recibe el backend: bytes con la cabecera y el tamaño, y el tipo."""
    if archivo is None:
        return None
    cabecera = archivo["cabecera"].encode("latin-1")
    relleno = max(archivo["tamano"] - len(cabecera), 0)
    return PdfRecibido(cabecera + b"\x00" * relleno, archivo["tipo"])


@pytest.mark.parametrize("caso", DATOS["avances"], ids=lambda c: f"{c['fecha_corte']}|{c['error']}"[:40])
def test_validar_avance_igual_a_la_3_0(caso: dict[str, Any]) -> None:
    avance = AvanceRecibido(
        fecha_corte=caso["fecha_corte"],
        cantidad=cantidad_de_texto(caso["cantidad_texto"]),
        descripcion=caso["descripcion"],
        radicado_orfeo=caso["radicado_orfeo"],
    )
    assert validar_avance(avance, _pdf(caso["archivo"]), DATOS["hoy"]) == caso["error"]


@pytest.mark.parametrize("caso", DATOS["devoluciones"], ids=lambda c: f"{c['estado']}|{c['obs']!r}")
def test_validar_devolucion_igual_a_la_3_0(caso: dict[str, Any]) -> None:
    assert validar_devolucion(caso["estado"], caso["obs"]) == caso["error"]


@pytest.mark.parametrize("caso", DATOS["seguros"], ids=lambda c: repr(c["n"])[:20])
def test_nombre_seguro_igual_a_la_3_0(caso: dict[str, Any]) -> None:
    assert nombre_seguro(caso["n"]) == caso["r"]


@pytest.mark.parametrize("caso", DATOS["rutas"], ids=lambda c: repr(c["nombre"])[:20])
def test_ruta_documento_igual_a_la_3_0_y_aceptada_por_el_almacen(caso: dict[str, Any]) -> None:
    ruta = ruta_documento(caso["plan"], caso["hoy"], caso["marca"], caso["nombre"])
    assert ruta == caso["ruta"]
    assert ruta_valida(ruta)


@pytest.mark.parametrize("caso", DATOS["revisiones"], ids=lambda c: f"{c['nombre']}|{c['tamano']}")
def test_revisar_documento_igual_a_la_3_0(caso: dict[str, Any]) -> None:
    mime, error = revisar_documento(caso["nombre"], caso["tamano"])
    assert ({"error": error} if error else {"mime": mime}) == caso["r"]


@pytest.mark.parametrize("caso", DATOS["contenidos"], ids=lambda c: f"{c['nombre']}|{c['hex']}")
def test_contenido_no_coincide_igual_a_la_3_0(caso: dict[str, Any]) -> None:
    assert contenido_no_coincide(caso["nombre"], bytes.fromhex(caso["hex"])) == caso["r"]


@pytest.mark.parametrize("caso", DATOS["instantes"], ids=lambda c: str(c["t"]))
def test_fecha_colombia_igual_a_la_3_0(caso: dict[str, Any]) -> None:
    assert fecha_colombia(caso["t"]) == caso["r"]


@pytest.mark.parametrize("caso", DATOS["huellas"], ids=lambda c: c["hex"][:12])
def test_huella_igual_a_la_3_0(caso: dict[str, Any]) -> None:
    assert huella_sha256(bytes.fromhex(caso["hex"])) == caso["r"]


def test_ruta_del_soporte_del_avance_como_la_3_0_y_con_el_formato_del_47() -> None:
    # supabase/index.ts:662: `pm/${a.plan_id}/${a.id}_${Date.now()}.pdf`
    fuente = (RAIZ_REPOSITORIO / "frontend/src/datos/supabase/index.ts").read_text(encoding="utf-8")
    assert "path = `pm/${a.plan_id}/${a.id}_${Date.now()}.pdf`;" in fuente
    ruta = ruta_soporte_avance(PLAN, ACCION, 1765000000123)
    assert ruta == f"pm/{PLAN}/{ACCION}_1765000000123.pdf"
    assert re.match(RX_RUTA_47.format(plan=PLAN, accion=ACCION), ruta)
    assert ruta_valida(ruta)


def test_textos_del_inventario_como_la_3_0() -> None:
    fuente = (RAIZ_REPOSITORIO / "frontend/src/datos/supabase/index.ts").read_text(encoding="utf-8")
    for texto in (
        "'Respuesta ' + r.radicado + '.pdf'",
        "origen: 'Respuesta de requerimiento'",
        "'Avance ' + v.id + '.pdf'",
        "origen: 'Soporte de avance'",
        "'Archivo documental (en la papelera)' : 'Archivo documental'",
    ):
        assert texto in fuente
    assert inventario_soporte_requerimiento("2026EE1", None, None) is None
    assert inventario_soporte_requerimiento("2026EE1", "", "x") is None
    assert inventario_soporte_requerimiento("2026EE1", "2026/a_1.pdf", None) == ArchivoInventario(
        "soportes", "2026/a_1.pdf", "Respuesta 2026EE1.pdf", "", "Respuesta de requerimiento"
    )
    assert inventario_soporte_avance("v1", "pm/p/a_1.pdf", "h") == ArchivoInventario(
        "soportes", "pm/p/a_1.pdf", "Avance v1.pdf", "h", "Soporte de avance"
    )
    assert inventario_documento("p/2026/x-a.pdf", "a.pdf", "h", True).origen == "Archivo documental (en la papelera)"
    assert inventario_documento("p/2026/x-a.pdf", "a.pdf", "h", False).origen == "Archivo documental"


@pytest.mark.parametrize(
    ("texto", "esperado"),
    [
        ("12.5", Decimal("12.5")),
        ("0", Decimal(0)),
        ("-1", Decimal(-1)),
        ("1e+21", Decimal("1e21")),
        (".5", Decimal(".5")),
    ],
)
def test_cantidad_de_texto_acepta_los_numeros_de_javascript(texto: str, esperado: Decimal) -> None:
    assert cantidad_de_texto(texto) == esperado


@pytest.mark.parametrize("texto", ["", "NaN", "Infinity", "abc", "1,5", "1.2.3", "١٢"])
def test_cantidad_de_texto_rechaza_lo_que_no_es_un_numero(texto: str) -> None:
    assert cantidad_de_texto(texto) is None


def test_la_ruta_del_archivo_documental_no_va_al_registro_con_el_nombre() -> None:
    assert ruta_para_registro("archivo", f"{PLAN}/2026/abc-Oficio_de_Persona.pdf") == f"{PLAN}/2026/…"
    assert ruta_para_registro("soportes", f"pm/{PLAN}/{ACCION}_1.pdf") == f"pm/{PLAN}/{ACCION}_1.pdf"


# --- Casos de uso con dobles ---------------------------------------------------------------------------------------


@dataclass
class RepoFalso:
    datos: DatosParaReportar | None = None
    rechazo: Exception | None = None
    reportados: list[tuple[str, str | None, str | None]] = field(default_factory=list)
    revisables: set[str] = field(default_factory=set)
    revisados: list[tuple[str, str, str]] = field(default_factory=list)
    planes: set[str] = field(default_factory=set)
    documentos: list[NuevoDocumento] = field(default_factory=list)
    guardados: dict[str, DocumentoGuardado] = field(default_factory=dict)
    resultado: ResultadoDocumento = "hecho"
    ruta_purgada: str | None = None

    async def datos_para_reportar(self, accion_id: str) -> DatosParaReportar | None:
        return self.datos

    async def reportar(
        self, accion_id: str, avance: AvanceRecibido, fecha: date, path: str | None, huella: str | None
    ) -> str:
        if self.rechazo:
            raise self.rechazo
        self.reportados.append((accion_id, path, huella))
        return "avance-nuevo"

    async def revisar(self, avance_id: str, estado: EstadoRevision, observacion: str) -> bool:
        if avance_id not in self.revisables:
            return False
        self.revisados.append((avance_id, estado, observacion))
        return True

    async def plan_visible(self, plan_id: str) -> bool:
        return plan_id in self.planes

    async def crear_documento(self, nuevo: NuevoDocumento) -> str:
        if self.rechazo:
            raise self.rechazo
        self.documentos.append(nuevo)
        return "doc-nuevo"

    async def documento(self, documento_id: str) -> DocumentoGuardado | None:
        return self.guardados.get(documento_id)

    async def mover_documento(self, documento_id: str, a_papelera: bool) -> ResultadoDocumento:
        return self.resultado

    async def purgar_documento(self, documento_id: str) -> tuple[ResultadoDocumento, str | None]:
        return self.resultado, self.ruta_purgada

    async def inventario(self) -> list[ArchivoInventario]:
        return []


@dataclass
class AlmacenFalso:
    subidos: dict[tuple[str, str], bytes] = field(default_factory=dict)
    descartados: list[tuple[str, str]] = field(default_factory=list)
    purgados: list[tuple[str, str]] = field(default_factory=list)

    async def subir(self, deposito: Deposito, ruta: str, contenido: bytes, tipo: str) -> None:
        self.subidos[(deposito, ruta)] = contenido

    async def descartar(self, deposito: Deposito, ruta: str) -> bool:
        self.descartados.append((deposito, ruta))
        return False

    async def borrar_purgado(self, deposito: Deposito, ruta: str) -> None:
        self.purgados.append((deposito, ruta))

    async def descargar(self, deposito: Deposito, ruta: str) -> bytes | None:
        return self.subidos.get((deposito, ruta))


def _datos(**cambios: Any) -> DatosParaReportar:
    base: dict[str, Any] = {
        "plan_id": PLAN,
        "plan_estado": "en_ejecucion",
        "formulacion_estado": "validado",
        "pendiente": False,
        "hoy": "2026-12-07",
    }
    base.update(cambios)
    return DatosParaReportar(**base)


def _avance(**cambios: Any) -> AvanceRecibido:
    base: dict[str, Any] = {
        "fecha_corte": "2026-11-30",
        "cantidad": Decimal(50),
        "descripcion": "Avance ficticio de la prueba",
        "radicado_orfeo": "",
    }
    base.update(cambios)
    return AvanceRecibido(**base)


def _reloj() -> int:
    return 1765000000123


async def test_reportar_con_pdf_sube_a_la_ruta_del_47_y_manda_la_huella() -> None:
    repo, almacen = RepoFalso(datos=_datos()), AlmacenFalso()
    nuevo, huella = await casos.reportar(repo, almacen, ACCION, _avance(), PdfRecibido(PDF, "application/pdf"), _reloj)
    ruta = f"pm/{PLAN}/{ACCION}_1765000000123.pdf"
    assert (nuevo, huella) == ("avance-nuevo", hashlib.sha256(PDF).hexdigest())
    assert almacen.subidos == {("soportes", ruta): PDF}
    assert repo.reportados == [(ACCION, ruta, huella)]


async def test_reportar_solo_con_orfeo_no_sube_nada() -> None:
    repo, almacen = RepoFalso(datos=_datos()), AlmacenFalso()
    _, huella = await casos.reportar(repo, almacen, ACCION, _avance(radicado_orfeo="20261100012345"), None, _reloj)
    assert huella is None
    assert almacen.subidos == {}
    assert repo.reportados == [(ACCION, None, None)]


@pytest.mark.parametrize(
    ("datos", "avance", "error", "mensaje"),
    [
        (None, _avance(), NoEncontrado, MENSAJE_ACCION_NO_EXISTE),
        (_datos(), _avance(fecha_corte="2026-12-08"), DatosRechazados, "La fecha de corte no puede ser futura"),
        (_datos(plan_estado="formulacion"), _avance(), DatosRechazados, MENSAJE_PLAN_EN_FORMULACION),
        (_datos(formulacion_estado="enviado"), _avance(), DatosRechazados, MENSAJE_HALLAZGO_SIN_VALIDAR),
        (_datos(pendiente=True), _avance(), DatosRechazados, MENSAJE_AVANCE_PENDIENTE),
    ],
)
async def test_reportar_revisa_antes_de_subir_el_pdf(
    datos: DatosParaReportar | None, avance: AvanceRecibido, error: type[Exception], mensaje: str
) -> None:
    repo, almacen = RepoFalso(datos=datos), AlmacenFalso()
    with pytest.raises(error, match=re.escape(mensaje)):
        await casos.reportar(repo, almacen, ACCION, avance, PdfRecibido(PDF, "application/pdf"), _reloj)
    assert almacen.subidos == {}
    assert repo.reportados == []


async def test_reportar_sin_hallazgo_cuenta_como_validado_como_la_base() -> None:
    # 47:187: coalesce((select formulacion_estado ...), 'validado')
    repo = RepoFalso(datos=_datos(formulacion_estado=None))
    await casos.reportar(repo, AlmacenFalso(), ACCION, _avance(radicado_orfeo="20261100012345"), None, _reloj)
    assert len(repo.reportados) == 1


async def test_si_la_base_rechaza_el_avance_se_intenta_borrar_el_pdf() -> None:
    repo, almacen = (
        RepoFalso(datos=_datos(), rechazo=DatosRechazados("El PDF del soporte no es válido")),
        AlmacenFalso(),
    )
    with pytest.raises(DatosRechazados):
        await casos.reportar(repo, almacen, ACCION, _avance(), PdfRecibido(PDF, "application/pdf"), _reloj)
    assert almacen.descartados == [("soportes", f"pm/{PLAN}/{ACCION}_1765000000123.pdf")]


async def test_si_falla_otra_cosa_no_se_borra_el_pdf() -> None:
    repo, almacen = RepoFalso(datos=_datos(), rechazo=ConnectionError("cortada")), AlmacenFalso()
    with pytest.raises(ConnectionError):
        await casos.reportar(repo, almacen, ACCION, _avance(), PdfRecibido(PDF, "application/pdf"), _reloj)
    assert almacen.descartados == []


async def test_revisar_aplica_txt_y_la_regla_de_la_devolucion() -> None:
    repo = RepoFalso(revisables={"v1"})
    with pytest.raises(DatosRechazados, match=MENSAJE_DEVOLUCION):
        await casos.revisar(repo, "v1", "devuelto", "   abc  ")
    await casos.revisar(repo, "v1", "devuelto", "  Falta   el soporte ")
    assert repo.revisados == [("v1", "devuelto", "Falta el soporte")]
    with pytest.raises(NoEncontrado, match=MENSAJE_AVANCE_NO_EXISTE):
        await casos.revisar(repo, "otro", "validado", "")


async def test_subir_documento_revisa_antes_y_registra_con_ruta_y_huella() -> None:
    repo, almacen = RepoFalso(planes={PLAN}), AlmacenFalso()
    nuevo = await casos.subir_documento(
        repo, almacen, PDF, "Informe final.pdf", "informe_final", PLAN, None, "", "", _reloj, ruta_valida
    )
    assert nuevo == "doc-nuevo"
    (doc,) = repo.documentos
    assert doc.path == ruta_documento(PLAN, fecha_colombia(_reloj()), _reloj(), "Informe final.pdf")
    assert (doc.mime, doc.tamano, doc.sha256) == ("application/pdf", len(PDF), hashlib.sha256(PDF).hexdigest())
    assert almacen.subidos == {("archivo", doc.path): PDF}


@pytest.mark.parametrize(
    ("nombre", "contenido", "plan", "error", "mensaje"),
    [
        ("virus.exe", PDF, None, DatosRechazados, "Tipo de archivo no permitido"),
        ("", PDF, None, DatosRechazados, "Tipo de archivo no permitido"),
        ("texto.pdf", b"hola", None, DatosRechazados, "no corresponde a un PDF"),
        ("a.pdf", PDF, "00000000-0000-4000-8000-00000000ffff", NoEncontrado, MENSAJE_PLAN_NO_EXISTE),
    ],
)
async def test_subir_documento_no_sube_nada_si_algo_falla_antes(
    nombre: str, contenido: bytes, plan: str | None, error: type[Exception], mensaje: str
) -> None:
    repo, almacen = RepoFalso(planes={PLAN}), AlmacenFalso()
    with pytest.raises(error, match=mensaje):
        await casos.subir_documento(repo, almacen, contenido, nombre, "otro", plan, None, "", "", _reloj, ruta_valida)
    assert almacen.subidos == {}
    assert repo.documentos == []


async def test_subir_documento_rechazado_por_la_base_intenta_borrar_el_archivo() -> None:
    repo, almacen = RepoFalso(rechazo=DatosRechazados("x")), AlmacenFalso()
    with pytest.raises(DatosRechazados):
        await casos.subir_documento(repo, almacen, PDF, "a.pdf", "otro", None, None, "", "", _reloj, ruta_valida)
    assert len(almacen.descartados) == 1
    assert almacen.descartados[0][0] == "archivo"


@pytest.mark.parametrize(
    ("resultado", "error", "mensaje"),
    [
        ("no_visible", NoEncontrado, MENSAJE_DOCUMENTO_NO_EXISTE),
        ("sin_permiso", SinPermiso, MENSAJE_SIN_PERMISO),
        ("fuera_de_papelera", DatosRechazados, MENSAJE_SOLO_EN_PAPELERA),
    ],
)
async def test_purgar_que_no_borra_la_fila_no_toca_el_archivo(
    resultado: ResultadoDocumento, error: type[Exception], mensaje: str
) -> None:
    repo, almacen = RepoFalso(resultado=resultado), AlmacenFalso()
    with pytest.raises(error, match=mensaje):
        await casos.purgar_documento(repo, almacen, "d1")
    assert (almacen.purgados, almacen.descartados) == ([], [])


async def test_purgar_borra_el_archivo_solo_despues_de_borrar_la_fila() -> None:
    repo, almacen = RepoFalso(resultado="hecho", ruta_purgada=f"{PLAN}/2026/x-a.pdf"), AlmacenFalso()
    await casos.purgar_documento(repo, almacen, "d1")
    assert almacen.purgados == [("archivo", f"{PLAN}/2026/x-a.pdf")]


async def test_contenido_de_un_documento_que_no_se_ve_es_404() -> None:
    with pytest.raises(NoEncontrado, match=MENSAJE_DOCUMENTO_NO_EXISTE):
        await casos.contenido_documento(RepoFalso(), RegistroDescargasFalso(), AlmacenFalso(), "d1")


async def test_b51_toda_descarga_queda_registrada_antes_de_entregar_el_archivo() -> None:
    """Script 53: documento y archivo del inventario se registran; con ``verificacion`` solo se comprueba la huella."""
    ruta = f"{PLAN}/2026/x-a.pdf"
    almacen = AlmacenFalso(subidos={("archivo", ruta): PDF})
    repo = RepoFalso(guardados={"d1": DocumentoGuardado(ruta, "application/pdf", "a.pdf", "")})
    registro = RegistroDescargasFalso()
    assert (await casos.contenido_documento(repo, registro, almacen, "d1"))[1] == PDF
    assert await casos.descargar_archivo(registro, almacen, "archivo", ruta, "descarga") == PDF
    assert registro.registradas == [("archivo", ruta)] * 2
    assert await casos.descargar_archivo(registro, almacen, "archivo", ruta, "verificacion") == PDF
    assert len(registro.registradas) == 2
    negado = RegistroDescargasFalso(visibles=False)
    with pytest.raises(NoEncontrado):
        await casos.contenido_documento(repo, negado, almacen, "d1")
    with pytest.raises(NoEncontrado):
        await casos.descargar_archivo(negado, almacen, "archivo", ruta, "descarga")


# --- Simulación del depósito «archivo» (core/almacen.py) ----------------------------------------------------------


def _usuario(rol: Rol | None, sub: str = "u1") -> UsuarioAlmacen:
    from datetime import UTC, datetime

    return UsuarioAlmacen(Sesion(sub, "aal2", datetime(2099, 1, 1, tzinfo=UTC)), rol, "token")


async def test_deposito_archivo_simulado_con_las_reglas_del_script_20() -> None:
    almacen = AlmacenEnMemoria()
    await almacen.subir(
        _usuario(Rol.ENLACE, "dep"), "archivo", "p/2026/a-x.pdf", PDF, "application/pdf", reemplazar=False
    )
    assert await almacen.descargar(_usuario(Rol.ENLACE, "dep"), "archivo", "p/2026/a-x.pdf") == PDF  # el dueño
    assert await almacen.descargar(_usuario(Rol.ENLACE, "otro"), "archivo", "p/2026/a-x.pdf") is None
    assert await almacen.descargar(_usuario(Rol.ALCALDE), "archivo", "p/2026/a-x.pdf") == PDF
    with pytest.raises(AlmacenSinPermiso):
        await almacen.subir(
            _usuario(Rol.ALCALDE), "archivo", "p/2026/b-x.pdf", PDF, "application/pdf", reemplazar=False
        )
    assert not await almacen.borrar(_usuario(Rol.CONTROL_INTERNO), "archivo", "p/2026/a-x.pdf")
    assert await almacen.borrar(_usuario(Rol.ADMIN), "archivo", "p/2026/a-x.pdf")
