"""B-35 · ``modules/requerimientos`` sin base de datos.

* Paridad: ``paridad_requerimientos.json`` lo generó ``generar_paridad_requerimientos.mjs`` ejecutando el TypeScript de
  la 3.0 (``rutaSoporte``, ``validarNuevo``, ``validarCarga``, ``formatoCorto``). Si ese TypeScript cambia, la huella
  guardada deja de coincidir y esta prueba falla hasta volver a generarlo y revisar el backend.
* Casos de uso con dobles (repositorio y almacén en memoria): orden del cierre, cuándo se intenta borrar el PDF.
* Traducción de errores de la base (``infraestructura/repositorio_bd.py``).
* Soportes en el almacén simulado (``core/almacen.AlmacenEnMemoria``) y las rutas que no necesitan base.
"""

from __future__ import annotations

import asyncio
import hashlib
import json
import logging
import re
from dataclasses import dataclass, field
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from typing import Any

import asyncpg
import pytest
from fastapi.testclient import TestClient

from control_entes.core.almacen import AlmacenEnMemoria, ArchivoNoEncontrado, ArchivoYaExiste, UsuarioAlmacen
from control_entes.core.sesion import Rol, Sesion
from control_entes.main import crear_app
from control_entes.modules.requerimientos.api import rutas
from control_entes.modules.requerimientos.aplicacion import casos
from control_entes.modules.requerimientos.dominio.modelos import (
    DEPOSITO_SOPORTES,
    MENSAJE_DEL_EXCEL,
    MENSAJE_FECHA_INVALIDA,
    MENSAJE_LLAVE,
    MENSAJE_NO_EXISTE,
    MENSAJE_ORFEO_REGISTRADO,
    MENSAJE_RADICADO_REPETIDO,
    MENSAJE_SIN_PDF,
    MENSAJE_SIN_PERMISO,
    MENSAJE_YA_CERRADO,
    TAMANO_MAXIMO_SOPORTE,
    TIPO_PDF,
    Canal,
    Correccion,
    DatosParaCierre,
    DatosParaCorregir,
    NuevoRequerimiento,
    Requerimiento,
    SoporteRecibido,
    estado_de,
    fecha_corta,
    huella_sha256,
    ruta_soporte,
    validar_cierre,
    validar_correccion,
    validar_motivo_cierre_orfeo,
    validar_nuevo,
    validar_reapertura,
)
from control_entes.modules.requerimientos.infraestructura.repositorio_bd import errores_de_requerimientos
from control_entes.modules.requerimientos.infraestructura.soportes_almacen import SoportesEnAlmacen
from control_entes.shared.errores import Conflicto, DatosRechazados, NoEncontrado, SinPermiso
from tests.ayudas import PerfilesSimulados, RegistroDescargasFalso, VerificadorSimulado, cabecera, subida, token_de
from tests.conftest import RAIZ_REPOSITORIO, config_de_prueba

PARIDAD = Path(__file__).with_name("paridad_requerimientos.json")
DATOS: dict[str, Any] = json.loads(PARIDAD.read_text(encoding="utf-8"))
API = "/api/v1/requerimientos"
PDF = b"%PDF-1.4 ficticio B-35"
# Formato que exige el script 47 (rama fix/soporte-path-propio-47) para p_path de cerrar_requerimiento.
RX_RUTA_47 = r"^{vig}/[A-Za-z0-9._-]*_[0-9]+[.]pdf$"


def _huella(texto: str) -> str:
    return hashlib.sha256(texto.replace("\r\n", "\n").encode("utf-8")).hexdigest()


# --- Paridad con el TypeScript de la 3.0 ---------------------------------------------------------------------------


@pytest.mark.parametrize("ruta", sorted(DATOS["fuentes"]))
def test_el_typescript_de_la_3_0_no_cambio_desde_que_se_genero_la_paridad(ruta: str) -> None:
    actual = _huella((RAIZ_REPOSITORIO / ruta).read_text(encoding="utf-8"))
    assert actual == DATOS["fuentes"][ruta], (
        f"{ruta} cambió: vuelva a generar tests/unit/paridad_requerimientos.json (generar_paridad_requerimientos.mjs) "
        "y revise modules/requerimientos/dominio/ para que el backend siga calculando lo mismo que la 3.0."
    )


@pytest.mark.parametrize("caso", DATOS["rutas"], ids=lambda c: repr(c["radicado"])[:20])
def test_ruta_del_soporte_igual_a_la_3_0_y_valida_para_el_script_47(caso: dict[str, Any]) -> None:
    ruta = ruta_soporte(caso["radicado"], caso["vigencia"], caso["ahora"])
    assert ruta == caso["ruta"]
    assert re.match(RX_RUTA_47.format(vig=caso["vigencia"]), ruta)


def _dia(texto: str) -> date | None:
    return date.fromisoformat(texto) if texto else None


@pytest.mark.parametrize("caso", DATOS["nuevos"], ids=lambda c: f"{c['radicado']!r}|{c['error']}"[:40])
def test_validar_nuevo_igual_a_la_3_0(caso: dict[str, Any]) -> None:
    nuevo = NuevoRequerimiento(
        radicado=caso["radicado"],
        vigencia=caso["vigencia"],
        ente_id=1,
        dependencia_id=1,
        asunto=caso["asunto"],
        fecha_radicacion=_dia(caso["fechaRadicacion"]),
        fecha_limite=_dia(caso["fechaLimite"]),
    )
    assert validar_nuevo(nuevo) == caso["error"]


def _soporte(archivo: dict[str, Any] | None) -> SoporteRecibido | None:
    if archivo is None:
        return None
    cabecera_pdf = archivo["cabecera"].encode("ascii")
    return SoporteRecibido(cabecera_pdf + b"x" * (archivo["tamano"] - len(cabecera_pdf)), archivo["tipo"])


@pytest.mark.parametrize("caso", DATOS["cargas"], ids=lambda c: str(c["error"])[:40])
def test_validar_cierre_igual_a_validar_carga_de_la_3_0(caso: dict[str, Any]) -> None:
    error = validar_cierre(
        caso["orfeo"],
        caso["fecha"],
        _soporte(caso["archivo"]),
        caso["fecha_radicacion"],
        caso["hoy"],
        caso["orfeo_repetido"],
    )
    assert error == caso["error"]


def _correccion(c: dict[str, Any]) -> Correccion:
    return Correccion(
        radicado=c["radicado"],
        ente_id=c["ente_id"],
        dependencia_id=c["dependencia_id"],
        asunto=c["asunto"],
        fecha_radicacion=_dia(c["fecha_radicacion"]),
        fecha_limite=_dia(c["fecha_limite"]),
        motivo=c["motivo"],
    )


def _antes(a: dict[str, Any]) -> DatosParaCorregir:
    return DatosParaCorregir(
        radicado=a["radicado"],
        vigencia=a["vigencia"],
        ente_id=a["ente_id"],
        dependencia_id=a["dependencia_id"],
        asunto=a["asunto"],
        fecha_radicacion=_dia(a["fecha_radicacion"]),
        fecha_limite=_dia(a["fecha_limite"]),
    )


@pytest.mark.parametrize("caso", DATOS["correcciones"], ids=lambda c: str(c["error"])[:40])
def test_validar_correccion_igual_a_la_3_0(caso: dict[str, Any]) -> None:
    """Script 62: «Corregir requerimiento» revisa lo mismo, en el mismo orden y con los mismos textos que la 3.0."""
    assert validar_correccion(_correccion(caso["correccion"]), _antes(caso["antes"])) == caso["error"]


@pytest.mark.parametrize("caso", DATOS["reaperturas"], ids=lambda c: f"{c['estado']}-{str(c['error'])[:30]}")
def test_validar_reapertura_igual_a_la_3_0(caso: dict[str, Any]) -> None:
    """Script 63: «Reabrir requerimiento» revisa lo mismo, en el mismo orden y con los mismos textos que la 3.0."""
    assert validar_reapertura(caso["motivo"], caso["estado"]) == caso["error"]


@pytest.mark.parametrize("caso", DATOS["motivosOrfeo"], ids=lambda c: str(c["error"])[:30])
def test_validar_motivo_cierre_orfeo_igual_a_la_3_0(caso: dict[str, Any]) -> None:
    """Script 70: el motivo de «Cerrar con ORFEO» se revisa igual y con los mismos textos que la 3.0."""
    assert validar_motivo_cierre_orfeo(caso["motivo"]) == caso["error"]


@pytest.mark.parametrize("caso", DATOS["fechas"], ids=lambda c: c["f"] or "vacia")
def test_fecha_corta_igual_a_la_3_0(caso: dict[str, str]) -> None:
    assert fecha_corta(caso["f"]) == caso["corta"]


@pytest.mark.parametrize("fecha", ["20250101", "2025-W01-1", "2025-1-1", "２０２５-０１-０１", "2025-01-01\n"])
def test_validacion_la_fecha_de_cierre_solo_es_aaaa_mm_dd(fecha: str) -> None:
    """Validación B-34/B-35: «20250101» (anterior a la radicación) pasaba las comparaciones como texto y llegaba a
    subir el PDF; la base lo rechazaba después y no hay política para borrar el PDF subido."""
    assert (
        validar_cierre("20261100012345", fecha, SoporteRecibido(PDF, TIPO_PDF), "2025-03-01", "2026-12-07", False)
        == MENSAJE_FECHA_INVALIDA
    )


@pytest.mark.parametrize("fecha", ["20250101", "2025-W01-1"])
def test_validacion_una_fecha_en_otro_formato_no_sube_el_pdf(fecha: str) -> None:
    repo, soportes = RepoFalso(_abierto(fecha_radicacion="2025-03-01")), SoportesFalsos()
    with pytest.raises(DatosRechazados, match=re.escape(MENSAJE_FECHA_INVALIDA)):
        _cerrar(repo, soportes, fecha=fecha)
    assert soportes.subidos == []


def test_diferencia_documentada_un_pdf_vacio_es_falta_de_soporte() -> None:
    """La 3.0 no deja elegir un archivo vacío como soporte; aquí un cuerpo vacío es «Adjunta el soporte en PDF»."""
    assert validar_cierre(
        "20261100012345", "2026-11-10", SoporteRecibido(b"", TIPO_PDF), "2026-10-01", "2026-12-07", False
    ) == (MENSAJE_SIN_PDF)


def test_huella_es_sha256_hexadecimal() -> None:
    assert huella_sha256(b"abc") == "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"


def test_estado_solo_abierto_o_cerrado() -> None:
    assert (estado_de("abierto"), estado_de("cerrado")) == ("abierto", "cerrado")
    with pytest.raises(ValueError, match="estado desconocido"):
        estado_de("verde")


# --- Casos de uso con dobles -----------------------------------------------------------------------------------------


@dataclass
class RepoFalso:
    para_cierre: DatosParaCierre | None = None
    error_al_cerrar: Exception | None = None
    llamadas: list[tuple[str, tuple[Any, ...]]] = field(default_factory=list)
    para_corregir_: DatosParaCorregir | None = None
    estado_: str | None = None

    async def lista(self, vigencia: int) -> list[Requerimiento]:
        self.llamadas.append(("lista", (vigencia,)))
        return []

    async def crear(self, nuevo: NuevoRequerimiento) -> str:
        self.llamadas.append(("crear", (nuevo,)))
        return "id-nuevo"

    async def datos_para_cierre(self, requerimiento_id: str, orfeo: str) -> DatosParaCierre | None:
        self.llamadas.append(("datos_para_cierre", (requerimiento_id, orfeo)))
        return self.para_cierre

    async def cerrar(self, requerimiento_id: str, orfeo: str, fecha: date, ruta: str, huella: str) -> None:
        self.llamadas.append(("cerrar", (requerimiento_id, orfeo, fecha, ruta, huella)))
        if self.error_al_cerrar is not None:
            raise self.error_al_cerrar

    async def escalar(self, requerimiento_id: str, canal: Canal) -> None:
        self.llamadas.append(("escalar", (requerimiento_id, canal)))

    async def para_corregir(self, requerimiento_id: str) -> DatosParaCorregir | None:
        self.llamadas.append(("para_corregir", (requerimiento_id,)))
        return self.para_corregir_

    async def corregir(self, requerimiento_id: str, correccion: Correccion) -> None:
        self.llamadas.append(("corregir", (requerimiento_id, correccion)))

    async def estado_actual(self, requerimiento_id: str) -> str | None:
        self.llamadas.append(("estado_actual", (requerimiento_id,)))
        return self.estado_

    async def reabrir(self, requerimiento_id: str, motivo: str) -> None:
        self.llamadas.append(("reabrir", (requerimiento_id, motivo)))

    async def revisar_cierre_orfeo(self, lineas: list[dict[str, str]]) -> dict[str, object]:
        self.llamadas.append(("revisar_cierre_orfeo", (lineas,)))
        return {"revisadas": len(lineas), "validas": len(lineas), "lineas": []}

    async def cerrar_con_orfeo(self, lineas: list[dict[str, str]], motivo: str) -> dict[str, object]:
        self.llamadas.append(("cerrar_con_orfeo", (lineas, motivo)))
        return {"cerrados": len(lineas), "requerimientos": []}

    async def solicitar_revision_orfeo(self) -> dict[str, object]:
        self.llamadas.append(("solicitar_revision_orfeo", ()))
        return {"id": 1, "estado": "pendiente", "nueva": True}

    async def ultima_solicitud_orfeo(self) -> dict[str, object] | None:
        self.llamadas.append(("ultima_solicitud_orfeo", ()))
        return None


@dataclass
class SoportesFalsos:
    subidos: list[str] = field(default_factory=list)
    descartados: list[str] = field(default_factory=list)

    async def subir(self, ruta: str, contenido: bytes) -> None:
        self.subidos.append(ruta)

    async def descartar(self, ruta: str) -> bool:
        self.descartados.append(ruta)
        return False

    async def enlace(self, ruta: str) -> str:
        return f"enlace://{ruta}"


def _abierto(**cambios: Any) -> DatosParaCierre:
    base: dict[str, Any] = {
        "radicado": "2026EE004812",
        "vigencia": 2026,
        "estado": "abierto",
        "fecha_radicacion": "2026-10-01",
        "hoy": "2026-12-07",
        "orfeo_repetido": False,
    }
    base.update(cambios)
    return DatosParaCierre(**base)


def _cerrar(repo: RepoFalso, soportes: SoportesFalsos, fecha: str = "2026-11-10", pdf: bytes = PDF) -> str:
    return asyncio.run(
        casos.cerrar(
            repo, soportes, "id-1", "20261100012345", fecha, SoporteRecibido(pdf, TIPO_PDF), lambda: 1765000000000
        )
    )


def test_cierre_correcto_sube_y_registra_con_la_misma_ruta_y_huella() -> None:
    repo, soportes = RepoFalso(_abierto()), SoportesFalsos()
    huella = _cerrar(repo, soportes)
    assert huella == hashlib.sha256(PDF).hexdigest()
    assert soportes.subidos == ["2026/2026EE004812_1765000000000.pdf"]
    assert repo.llamadas[-1] == (
        "cerrar",
        ("id-1", "20261100012345", date(2026, 11, 10), "2026/2026EE004812_1765000000000.pdf", huella),
    )
    assert soportes.descartados == []


def test_cierre_de_uno_que_no_se_ve_es_404_sin_subir_nada() -> None:
    repo, soportes = RepoFalso(None), SoportesFalsos()
    with pytest.raises(NoEncontrado, match=MENSAJE_NO_EXISTE):
        _cerrar(repo, soportes)
    assert soportes.subidos == []


def test_cierre_de_uno_ya_cerrado_es_422_sin_subir_nada() -> None:
    repo, soportes = RepoFalso(_abierto(estado="cerrado")), SoportesFalsos()
    with pytest.raises(DatosRechazados, match=MENSAJE_YA_CERRADO):
        _cerrar(repo, soportes)
    assert soportes.subidos == []


@pytest.mark.parametrize(
    ("fecha", "pdf", "mensaje"),
    [
        ("2026-12-08", PDF, "La fecha de envío no puede ser futura"),
        ("2026-09-30", PDF, r"La fecha de envío no puede ser anterior a la radicación \(01/10/2026\)"),
        ("2026-11-10", b"<html>", "El archivo no parece ser un PDF válido"),
        ("2026-02-30", PDF, re.escape(MENSAJE_FECHA_INVALIDA)),  # pasa la comparación como texto, no es una fecha
    ],
)
def test_cierre_con_datos_malos_no_sube_el_pdf(fecha: str, pdf: bytes, mensaje: str) -> None:
    repo, soportes = (
        RepoFalso(_abierto(fecha_radicacion="2026-01-01" if fecha == "2026-02-30" else "2026-10-01")),
        (SoportesFalsos()),
    )
    with pytest.raises(DatosRechazados, match=mensaje):
        _cerrar(repo, soportes, fecha=fecha, pdf=pdf)
    assert soportes.subidos == []
    assert all(nombre != "cerrar" for nombre, _ in repo.llamadas)


def test_si_la_base_rechaza_el_cierre_se_intenta_borrar_el_pdf() -> None:
    repo, soportes = (
        RepoFalso(_abierto(), DatosRechazados("Este requerimiento pertenece a otra dependencia")),
        (SoportesFalsos()),
    )
    with pytest.raises(DatosRechazados, match="otra dependencia"):
        _cerrar(repo, soportes)
    assert soportes.descartados == soportes.subidos == ["2026/2026EE004812_1765000000000.pdf"]


def test_si_falla_la_red_al_cerrar_no_se_borra_el_pdf() -> None:
    """No se sabe si el cierre quedó confirmado: borrar el PDF dejaría un cierre sin soporte."""
    repo, soportes = RepoFalso(_abierto(), ConnectionResetError("se cortó")), SoportesFalsos()
    with pytest.raises(ConnectionResetError):
        _cerrar(repo, soportes)
    assert soportes.subidos == ["2026/2026EE004812_1765000000000.pdf"]
    assert soportes.descartados == []


def test_crear_limpia_radicado_y_asunto_como_la_pantalla() -> None:
    repo = RepoFalso()
    nuevo = NuevoRequerimiento(
        " 2026ee004812 ", 2026, 1, 2, "  Asunto ficticio  ", date(2026, 10, 1), date(2026, 10, 20)
    )
    assert asyncio.run(casos.crear(repo, nuevo)) == "id-nuevo"
    guardado = repo.llamadas[0][1][0]
    assert (guardado.radicado, guardado.asunto) == ("2026EE004812", "Asunto ficticio")


def test_crear_con_datos_malos_no_llega_a_la_base() -> None:
    repo = RepoFalso()
    nuevo = NuevoRequerimiento("2026EE004812", 2026, 1, 2, "abc", date(2026, 10, 1), date(2026, 10, 20))
    with pytest.raises(DatosRechazados, match="Escribe el asunto"):
        asyncio.run(casos.crear(repo, nuevo))
    assert repo.llamadas == []


def test_escalar_y_enlace_pasan_al_repositorio_y_al_almacen() -> None:
    repo, soportes = RepoFalso(), SoportesFalsos()
    asyncio.run(casos.escalar(repo, "id-1", "correo"))
    assert repo.llamadas == [("escalar", ("id-1", "correo"))]
    registro = RegistroDescargasFalso()
    assert asyncio.run(casos.enlace_soporte(registro, soportes, "2026/X_1.pdf")) == "enlace://2026/X_1.pdf"
    assert registro.registradas == [("soportes", "2026/X_1.pdf")]


_ANTES_62 = DatosParaCorregir("2026EE004812", 2026, 1, 2, "Asunto ficticio", date(2026, 10, 1), date(2026, 10, 20))


def test_reabrir_revisa_el_motivo_antes_de_leer_y_luego_el_estado() -> None:
    """Script 63, en el orden de la base: un motivo corto no lee nada; uno que la cuenta no ve «no existe» (404); uno
    abierto no llega a la base; uno cerrado pasa con el motivo sin espacios a los lados."""
    repo = RepoFalso(estado_="cerrado")
    asyncio.run(casos.reabrir(repo, "id-1", "  Se cerró con el ORFEO de otro  "))
    assert repo.llamadas == [("estado_actual", ("id-1",)), ("reabrir", ("id-1", "Se cerró con el ORFEO de otro"))]

    repo = RepoFalso(estado_="cerrado")
    with pytest.raises(DatosRechazados, match="motivo de la reapertura"):
        asyncio.run(casos.reabrir(repo, "id-1", "  corto  "))
    assert repo.llamadas == []

    repo = RepoFalso()
    with pytest.raises(NoEncontrado, match=MENSAJE_NO_EXISTE):
        asyncio.run(casos.reabrir(repo, "id-2", "Motivo suficiente"))
    assert [n for n, _ in repo.llamadas] == ["estado_actual"]

    repo = RepoFalso(estado_="abierto")
    with pytest.raises(DatosRechazados, match="no está cerrado"):
        asyncio.run(casos.reabrir(repo, "id-3", "Motivo suficiente"))
    assert [n for n, _ in repo.llamadas] == ["estado_actual"]


def test_corregir_limpia_revisa_y_pasa_a_la_base() -> None:
    """Script 62: el caso de uso limpia como la pantalla, compara con los datos actuales y solo entonces llama a la
    base; uno que la cuenta no ve «no existe» y uno del Excel no llega a la base."""
    repo = RepoFalso(para_corregir_=_ANTES_62)
    pedida = Correccion(
        " 2026ee004813 ", 3, 2, "  Asunto ficticio ", date(2026, 10, 1), date(2026, 10, 20), "  motivo 123  "
    )
    asyncio.run(casos.corregir(repo, "id-1", pedida))
    limpia = Correccion("2026EE004813", 3, 2, "Asunto ficticio", date(2026, 10, 1), date(2026, 10, 20), "motivo 123")
    assert repo.llamadas == [("para_corregir", ("id-1",)), ("corregir", ("id-1", limpia))]

    repo = RepoFalso()
    with pytest.raises(NoEncontrado, match=MENSAJE_NO_EXISTE):
        asyncio.run(casos.corregir(repo, "id-2", pedida))
    assert [n for n, _ in repo.llamadas] == ["para_corregir"]

    repo = RepoFalso(para_corregir_=DatosParaCorregir("CGR 1", 2026, 1, 2, "x", None, None))
    with pytest.raises(DatosRechazados, match=MENSAJE_DEL_EXCEL):
        asyncio.run(casos.corregir(repo, "id-3", pedida))
    assert [n for n, _ in repo.llamadas] == ["para_corregir"]

    repo = RepoFalso(para_corregir_=_ANTES_62)
    sin_motivo = Correccion("2026EE004813", 3, 2, "Asunto ficticio", date(2026, 10, 1), date(2026, 10, 20), " corto ")
    with pytest.raises(DatosRechazados, match="motivo"):
        asyncio.run(casos.corregir(repo, "id-1", sin_motivo))
    assert [n for n, _ in repo.llamadas] == ["para_corregir"]


def test_cerrar_con_orfeo_revisa_el_motivo_antes_de_llamar_a_la_base() -> None:
    """Script 70: sin motivo (o corto, o largo) no se llama a la base; con motivo va recortado."""
    lineas = [{"entrada": "900000000000000001", "salida": "910000000000000001"}]
    for malo in ("", "   ", " corto ", "x" * 1001):
        repo = RepoFalso()
        with pytest.raises(DatosRechazados, match="motivo"):
            asyncio.run(casos.cerrar_con_orfeo(repo, lineas, malo))
        assert repo.llamadas == []
    repo = RepoFalso()
    resultado = asyncio.run(casos.cerrar_con_orfeo(repo, lineas, "  Respuesta ya radicada en ORFEO  "))
    assert resultado["cerrados"] == 1
    assert repo.llamadas == [("cerrar_con_orfeo", (lineas, "Respuesta ya radicada en ORFEO"))]
    repo = RepoFalso()
    asyncio.run(casos.revisar_cierre_orfeo(repo, lineas))
    assert repo.llamadas == [("revisar_cierre_orfeo", (lineas,))]


def test_b51_sin_registro_de_la_descarga_no_hay_enlace() -> None:
    """Script 53: la 3.0 registra ANTES de pedir la URL firmada; si la base dice que no, no se pide."""
    with pytest.raises(NoEncontrado, match="El archivo no existe"):
        asyncio.run(casos.enlace_soporte(RegistroDescargasFalso(visibles=False), SoportesFalsos(), "2026/X_1.pdf"))


# --- Traducción de errores de la base ----------------------------------------------------------------------------


def _con_restriccion[E: Exception](tipo: type[E], restriccion: str) -> E:
    error = tipo("texto de PostgreSQL en inglés")
    error.constraint_name = restriccion  # type: ignore[attr-defined]
    return error


@pytest.mark.parametrize(
    ("error", "tipo", "mensaje"),
    [
        (
            _con_restriccion(asyncpg.UniqueViolationError, "requerimientos_radicado_app_unq"),
            Conflicto,
            MENSAJE_RADICADO_REPETIDO,
        ),
        (
            _con_restriccion(asyncpg.UniqueViolationError, "requerimientos_orfeo_unq"),
            Conflicto,
            MENSAJE_ORFEO_REGISTRADO,
        ),
        (
            _con_restriccion(asyncpg.CheckViolationError, "requerimientos_asunto_check"),
            DatosRechazados,
            "Escribe el asunto",
        ),
        (_con_restriccion(asyncpg.CheckViolationError, "requerimientos_limite_ok"), DatosRechazados, "fecha límite"),
        (
            _con_restriccion(asyncpg.ForeignKeyViolationError, "requerimientos_ente_id_fkey"),
            DatosRechazados,
            MENSAJE_LLAVE,
        ),
    ],
)
def test_restricciones_con_los_textos_de_la_3_0(error: Exception, tipo: type[Exception], mensaje: str) -> None:
    with (
        pytest.raises(tipo, match=re.escape(mensaje) if mensaje.endswith(".") else mensaje),
        errores_de_requerimientos(),
    ):
        raise error


def test_politica_rls_es_sin_permiso_y_otro_permiso_no_se_toca() -> None:
    rls = asyncpg.InsufficientPrivilegeError("x")
    rls.message = 'new row violates row-level security policy for table "requerimientos"'
    with pytest.raises(SinPermiso, match=MENSAJE_SIN_PERMISO), errores_de_requerimientos():
        raise rls
    otro = asyncpg.InsufficientPrivilegeError("x")
    otro.message = "permission denied for function cerrar_requerimiento"
    with pytest.raises(asyncpg.InsufficientPrivilegeError), errores_de_requerimientos():
        raise otro


def test_raise_exception_de_la_base_pasa_su_texto() -> None:
    error = asyncpg.RaiseError("x")
    error.message = "El requerimiento no existe o ya está cerrado"
    with pytest.raises(DatosRechazados, match="no existe o ya está cerrado"), errores_de_requerimientos():
        raise error


# --- Soportes en el almacén simulado -----------------------------------------------------------------------------


def _usuario(rol: Rol | None, sub: str = "00000000-0000-4000-8000-000000000001") -> UsuarioAlmacen:
    return UsuarioAlmacen(Sesion(sub=sub, aal="aal2", vence=datetime.now(UTC) + timedelta(hours=1)), rol, "token")


def test_soportes_se_suben_sin_reemplazar_y_nadie_los_borra(caplog: pytest.LogCaptureFixture) -> None:
    almacen = AlmacenEnMemoria()
    enlace = SoportesEnAlmacen(almacen, _usuario(Rol.ENLACE))
    asyncio.run(enlace.subir("2026/X_1.pdf", PDF))
    with pytest.raises(ArchivoYaExiste, match="Ya existe"):
        asyncio.run(enlace.subir("2026/X_1.pdf", PDF))
    with caplog.at_level(logging.WARNING):
        assert asyncio.run(enlace.descartar("2026/X_1.pdf")) is False  # soportes no tiene política de borrado
    assert almacen.contiene(DEPOSITO_SOPORTES, "2026/X_1.pdf")
    assert "soporte_sin_borrar" in caplog.text
    assert "token" not in caplog.text


def test_el_enlace_lo_pide_el_dueno_o_el_admin_y_otro_no_lo_ve() -> None:
    almacen = AlmacenEnMemoria()
    asyncio.run(SoportesEnAlmacen(almacen, _usuario(Rol.ENLACE)).subir("2026/X_1.pdf", PDF))
    assert asyncio.run(SoportesEnAlmacen(almacen, _usuario(Rol.ENLACE)).enlace("2026/X_1.pdf")).endswith("vence_en=300")
    assert asyncio.run(SoportesEnAlmacen(almacen, _usuario(Rol.ADMIN, "otro")).enlace("2026/X_1.pdf"))
    with pytest.raises(ArchivoNoEncontrado, match="no existe o no tiene permiso"):
        asyncio.run(SoportesEnAlmacen(almacen, _usuario(Rol.SECRETARIO, "otro")).enlace("2026/X_1.pdf"))


# --- Rutas que no necesitan base -----------------------------------------------------------------------------------


def test_rutas_sin_base_enlace_y_limites_del_pdf(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(rutas, "_descargas", lambda *_: RegistroDescargasFalso())  # el registro va a la base
    perfiles = PerfilesSimulados()
    sub_enlace = perfiles.agregar(Rol.ENLACE)
    enlace = cabecera(token_de(sub_enlace))
    almacen = AlmacenEnMemoria()
    asyncio.run(SoportesEnAlmacen(almacen, _usuario(Rol.ENLACE, sub_enlace)).subir("2026/X_1.pdf", PDF))
    app = crear_app(config_de_prueba(), verificador=VerificadorSimulado(), perfiles=perfiles, almacen=almacen)
    with TestClient(app) as cliente:
        r = cliente.post(f"{API}/soportes/enlace", json={"path": "2026/X_1.pdf"}, headers=enlace)
        assert r.status_code == 200
        assert r.json()["url"] == "memoria://soportes/2026/X_1.pdf?vence_en=300"
        r = cliente.post(f"{API}/soportes/enlace", json={"path": "../secreto.pdf"}, headers=enlace)
        assert (r.status_code, r.json()["codigo"]) == (422, "datos_invalidos")
        r = cliente.post(f"{API}/soportes/enlace", json={"path": "2026/otro_1.pdf"}, headers=enlace)
        assert r.status_code == 404
        r = cliente.post(
            f"{API}/00000000-0000-4000-8000-00000000ffff/cierre",
            **subida(
                {"orfeo": "20261100012345", "fecha": "2026-11-10", "tipo_archivo": TIPO_PDF},
                b"%PDF-" + b"x" * TAMANO_MAXIMO_SOPORTE,
                enlace,
            ),
        )
        assert (r.status_code, r.json()["detail"]) == (413, "El PDF supera los 10 MB")
        r = cliente.post(f"{API}/no-es-uuid/cierre", **subida({}, PDF, enlace))
        assert r.status_code == 422
        r = cliente.post(f"{API}", headers=enlace, json={"radicado": "2026EE004812", "extra": 1})
        assert r.status_code == 422
        # Script 62: «Corregir» es solo del Super administrador (403 sin llegar a la base) y no admite otros campos.
        correccion = {
            "radicado": "2026EE004812",
            "ente_id": 1,
            "dependencia_id": 2,
            "asunto": "Asunto ficticio",
            "fecha_radicacion": "2026-10-01",
            "fecha_limite": "2026-10-20",
            "motivo": "Se registró con el ente equivocado",
        }
        ruta_correccion = f"{API}/00000000-0000-4000-8000-00000000ffff/correccion"
        r = cliente.post(ruta_correccion, headers=enlace, json=correccion)
        assert r.status_code == 403
        admin = cabecera(token_de(perfiles.agregar(Rol.ADMIN)))
        r = cliente.post(ruta_correccion, headers=admin, json={**correccion, "estado": "abierto"})
        assert r.status_code == 422
        r = cliente.post(ruta_correccion, headers=admin, json={**correccion, "motivo": "x" * 1201})
        assert r.status_code == 422
        r = cliente.post(f"{API}/no-es-uuid/correccion", headers=admin, json=correccion)
        assert r.status_code == 422
