"""B-38, sin base: enmascarado en el servidor (``shared/enmascarado.py``).

* Celular (decisión C0 de Erika, 5-dic-2026): admin, alcalde y control interno ven el número completo; secretario y
  enlace, los últimos 4 dígitos, con el formato de ``public.ocultar_celular`` (script 41, líneas 78-83).
  Se prueba la función pura y las tres rutas que devuelven un celular (directorio, dependencias y bitácora de
  notificaciones), rol por rol.
* Asunto: PARIDAD con ``ocultarDatosPersonales`` de la 3.0 y ``maskPII`` de la 2.x. ``paridad_enmascarado.json`` lo
  generó ``generar_paridad_enmascarado.mjs`` ejecutando las dos funciones reales (y comprobando que dan lo mismo). Si
  alguien cambia el texto de cualquiera de las dos, la huella guardada deja de coincidir y esta prueba falla.
* Política del asunto (P-09 sin decidir): la vigente es la paridad de hoy (nadie cambia lo que ve); la opción
  recomendada de P-09 está escrita, probada y APAGADA; una ruta no declarada oculta el asunto (negar por defecto).
"""

from __future__ import annotations

import dataclasses
import hashlib
import json
from collections.abc import Iterator
from pathlib import Path
from typing import Any, cast

import pytest
from fastapi.testclient import TestClient

from control_entes.core.sesion import Rol
from control_entes.main import crear_app
from control_entes.modules.actividad.api import rutas as rutas_actividad
from control_entes.modules.actividad.dominio.modelos import Notificacion
from control_entes.modules.catalogos.api import rutas as rutas_catalogos
from control_entes.modules.catalogos.dominio.modelos import Dependencia
from control_entes.modules.directorio.api import rutas as rutas_directorio
from control_entes.modules.directorio.dominio.modelos import Responsable
from control_entes.modules.historico.api import rutas as rutas_historico
from control_entes.modules.historico.dominio.modelos import (
    DatosApp,
    LecturaCondicional,
    ListaJson,
    RadicadoHistorico,
    Radicados,
    radicados_en_json,
)
from control_entes.modules.requerimientos.api import rutas as rutas_requerimientos
from control_entes.modules.requerimientos.dominio.modelos import Requerimiento
from control_entes.shared import enmascarado
from control_entes.shared.enmascarado import (
    POLITICA_ASUNTO_VIGENTE,
    POLITICA_P09_RECOMENDADA,
    POLITICA_PARIDAD_HOY,
    ROLES_CELULAR_COMPLETO,
    TODOS_LOS_ROLES,
    PoliticaAsunto,
    RutaAsunto,
    celular_para_rol,
    celular_texto_para_rol,
    ocultar_celular,
    ocultar_datos_personales,
)
from tests.ayudas import PerfilesSimulados, VerificadorSimulado, cabecera, token_de
from tests.conftest import RAIZ_REPOSITORIO, config_de_prueba

PARIDAD = Path(__file__).with_name("paridad_enmascarado.json")
DATOS: dict[str, Any] = json.loads(PARIDAD.read_text(encoding="utf-8"))
CELULAR = "573001112233"
OCULTO = "********2233"


def _texto_de_funcion(texto: str, encabezado: str) -> str:
    """Igual que ``textoDeFuncion`` del generador: del encabezado a la primera línea que es solo «}»."""
    t = texto.replace("\r\n", "\n")
    ini = t.index(encabezado)
    fin = t.index("\n}\n", ini)
    return t[ini : fin + 2]


# --- Asunto: paridad con la 3.0 y la 2.x -----------------------------------------------------------------------------


@pytest.mark.parametrize("ruta", sorted(DATOS["fuentes"]))
def test_la_funcion_de_la_3_0_y_la_de_la_2x_no_cambiaron_desde_que_se_genero_la_paridad(ruta: str) -> None:
    fuente = DATOS["fuentes"][ruta]
    texto = _texto_de_funcion((RAIZ_REPOSITORIO / ruta).read_text(encoding="utf-8"), fuente["encabezado"])
    actual = hashlib.sha256(texto.encode("utf-8")).hexdigest()
    assert actual == fuente["huella"], (
        f"La función de {ruta} cambió: vuelva a generar tests/unit/paridad_enmascarado.json "
        "(generar_paridad_enmascarado.mjs) y revise shared/enmascarado.py para que el backend oculte lo mismo."
    )


def test_la_paridad_cubre_los_casos_pedidos() -> None:
    entradas = [c["entrada"] for c in DATOS["casos"]]
    assert len(entradas) >= 400
    assert None in entradas
    assert "" in entradas
    textos = [e for e in entradas if e]
    assert any("menor de edad" in e for e in textos)
    assert any("cédula" in e.lower() or "C.C." in e for e in textos)
    assert any(any(ord(ch) > 0xFFFF for ch in e) for e in textos)  # emoji (fuera del plano básico)
    assert any(" " in e or "　" in e for e in textos)  # espacios de JavaScript que no son « »
    assert any("\x85" in e for e in textos)  # U+0085: espacio para Python, no para JavaScript (validador B-38)
    assert any(len(e) > 3000 for e in textos)  # textos largos (validador B-38)
    ocultos = [c for c in DATOS["casos"] if c["entrada"] and c["entrada"] != c["salida"]]
    assert any("[documento reservado]" in c["salida"] for c in ocultos)
    assert any("[nombre reservado]" in c["salida"] for c in ocultos)


@pytest.mark.parametrize("caso", DATOS["casos"], ids=lambda c: repr(c["entrada"])[:60])
def test_ocultar_datos_personales_igual_a_la_3_0(caso: dict[str, Any]) -> None:
    assert ocultar_datos_personales(caso["entrada"]) == caso["salida"]


def test_ejemplos_legibles() -> None:
    assert ocultar_datos_personales("Derecho de petición del peticionario Juan Pérez Gómez sobre obras") == (
        "Derecho de petición del peticionario [nombre reservado] sobre obras"
    )
    assert ocultar_datos_personales("C.C. 1.234.567.890 del peticionario") == "[documento reservado] del peticionario"
    assert ocultar_datos_personales("menor de edad con discapacidad") == "menor de edad con discapacidad"
    assert ocultar_datos_personales(None) == ""


# --- Celular ---------------------------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("entrada", "salida"),
    [
        (None, None),
        ("", ""),
        ("1", "1"),
        ("1234", "1234"),
        ("12345", "*2345"),
        (CELULAR, OCULTO),
        ("3001112233", "******2233"),
        ("300 111 2233", "********2233"),
        ("+57 300 111 2233", "************2233"),
        ("ñandú😀12", "****ú😀12"),  # 8 caracteres (el emoji es uno, como en length() de PostgreSQL)
    ],
)
def test_ocultar_celular_igual_que_el_script_41(entrada: str | None, salida: str | None) -> None:
    assert ocultar_celular(entrada) == salida


def test_los_roles_de_la_politica_son_los_cinco_del_backend() -> None:
    assert {r.value for r in Rol} == TODOS_LOS_ROLES
    assert frozenset({"admin", "alcalde", "control_interno"}) == ROLES_CELULAR_COMPLETO


@pytest.mark.parametrize("rol", list(Rol))
def test_celular_por_rol_decision_c0(rol: Rol) -> None:
    esperado = CELULAR if rol in (Rol.ADMIN, Rol.ALCALDE, Rol.CONTROL_INTERNO) else OCULTO
    assert celular_para_rol(CELULAR, rol) == esperado
    assert celular_texto_para_rol(CELULAR, rol) == esperado
    assert celular_para_rol(None, rol) is None
    assert celular_texto_para_rol("", rol) == ""


@pytest.mark.parametrize("rol", [None, "", "otro", "ADMIN", "service_role", "anon"])
def test_un_rol_desconocido_o_ausente_ve_el_celular_oculto(rol: str | None) -> None:
    assert celular_para_rol(CELULAR, rol) == OCULTO


# --- Política del asunto ---------------------------------------------------------------------------------------------

ASUNTO = "Queja del peticionario Juan Pérez Gómez, C.C. 1.234.567"
ASUNTO_OCULTO = ocultar_datos_personales(ASUNTO)


def test_el_asunto_de_ejemplo_si_cambia_al_ocultarlo() -> None:
    assert ASUNTO_OCULTO != ASUNTO
    assert "Juan" not in ASUNTO_OCULTO
    assert "1.234.567" not in ASUNTO_OCULTO


def test_la_politica_vigente_es_la_paridad_de_hoy_mientras_p09_no_se_decida() -> None:
    assert POLITICA_ASUNTO_VIGENTE is POLITICA_PARIDAD_HOY


@pytest.mark.parametrize("ruta", list(RutaAsunto))
@pytest.mark.parametrize("rol", list(Rol))
def test_paridad_nadie_cambia_lo_que_ve_hoy(ruta: RutaAsunto, rol: Rol) -> None:
    assert POLITICA_PARIDAD_HOY.asunto_para(ruta, rol, ASUNTO) == ASUNTO
    assert POLITICA_PARIDAD_HOY.asunto_para(ruta, rol, None) is None


@pytest.mark.parametrize("ruta", list(RutaAsunto))
@pytest.mark.parametrize("rol", list(Rol))
def test_opcion_recomendada_p09_supervision_y_dependencia_duena_ven_completo(ruta: RutaAsunto, rol: Rol) -> None:
    """Secretario y enlace solo reciben filas de su dependencia en estas rutas (``hist_read`` y ``req_read``): son la
    dependencia dueña. Por eso, con la RLS de hoy, la opción recomendada entrega lo mismo en las rutas actuales."""
    assert POLITICA_P09_RECOMENDADA.asunto_para(ruta, rol, ASUNTO) == ASUNTO


@pytest.mark.parametrize("rol", [None, "otro"])
def test_un_rol_desconocido_recibe_el_asunto_oculto_en_las_dos_politicas(rol: str | None) -> None:
    for politica in (POLITICA_PARIDAD_HOY, POLITICA_P09_RECOMENDADA):
        assert politica.asunto_para(RutaAsunto.HISTORICO_RADICADOS, rol, ASUNTO) == ASUNTO_OCULTO


def test_una_ruta_no_declarada_oculta_el_asunto_a_todos() -> None:
    vacia = PoliticaAsunto(nombre="vacia", completo={})
    for rol in Rol:
        assert vacia.asunto_para(RutaAsunto.REQUERIMIENTOS_LISTA, rol, ASUNTO) == ASUNTO_OCULTO
        assert vacia.asunto_texto_para(RutaAsunto.REQUERIMIENTOS_LISTA, rol, "") == ""


# --- Las rutas aplican la regla (sin base: los casos de uso se reemplazan) -----------------------------------------


class _PoolFalso:
    """Las rutas solo guardan el pool en el repositorio; los casos de uso reemplazados no lo usan."""


@pytest.fixture
def cliente_y_tokens() -> Iterator[tuple[TestClient, dict[Rol, dict[str, str]]]]:
    perfiles = PerfilesSimulados()
    app = crear_app(
        config_de_prueba(), verificador=VerificadorSimulado(), perfiles=perfiles, pool=cast(Any, _PoolFalso())
    )
    tokens = {rol: cabecera(token_de(perfiles.agregar(rol))) for rol in Rol}
    with TestClient(app) as cliente:
        yield cliente, tokens


def _reemplazar(monkeypatch: pytest.MonkeyPatch, modulo: Any, nombre: str, valor: Any) -> None:
    async def falso(*_args: Any) -> Any:
        return valor

    monkeypatch.setattr(modulo.casos, nombre, falso)


@pytest.mark.parametrize("rol", list(Rol))
def test_las_tres_rutas_con_celular_aplican_la_decision_c0(
    cliente_y_tokens: tuple[TestClient, dict[Rol, dict[str, str]]], monkeypatch: pytest.MonkeyPatch, rol: Rol
) -> None:
    cliente, tokens = cliente_y_tokens
    _reemplazar(monkeypatch, rutas_directorio, "responsables", [Responsable("Dep A", "Secretario", "N", CELULAR, "")])
    _reemplazar(monkeypatch, rutas_catalogos, "dependencias", [Dependencia(1, "Dep A", "N", "", CELULAR, True, "")])
    _reemplazar(
        monkeypatch,
        rutas_actividad,
        "notificaciones",
        [Notificacion("2026-12-07T10:00:00Z", "Dep A", None, 1, "N", "", CELULAR, "", "whatsapp", "m")],
    )
    # Esperado escrito a mano (decisión C0), no leído del código: así una mutación de la lista no pasa inadvertida.
    esperado = CELULAR if rol in (Rol.ADMIN, Rol.ALCALDE, Rol.CONTROL_INTERNO) else OCULTO
    r = cliente.get("/api/v1/directorio/responsables", headers=tokens[rol])
    assert r.status_code == 200, r.text
    assert r.json()[0]["telefono"] == esperado
    r = cliente.get("/api/v1/catalogos/dependencias", headers=tokens[rol])
    assert r.status_code == 200, r.text
    assert r.json()[0]["telefono"] == esperado
    r = cliente.get("/api/v1/actividad/notificaciones", headers=tokens[rol])
    assert r.status_code == 200, r.text
    assert r.json()[0]["tel"] == esperado


def _radicado(asu: str | None) -> RadicadoHistorico:
    campos: dict[str, Any] = dict.fromkeys(RadicadoHistorico.__dataclass_fields__)
    campos.update(
        i=1, v=2026, ente="Ente", org="Dep A", niv="Secretaría", asu=asu, resp=1, opo=0, cerradaApp=False, regApp=False
    )
    return RadicadoHistorico(**campos)


def _requerimiento(asunto: str) -> Requerimiento:
    campos: dict[str, Any] = dict.fromkeys(Requerimiento.__dataclass_fields__)
    campos.update(
        id="r1",
        radicado="R-1",
        vigencia=2026,
        ente_id=1,
        dependencia_id=1,
        asunto=asunto,
        fecha_radicacion="2026-12-01",
        fecha_limite="2026-12-15",
        estado="abierto",
    )
    return Requerimiento(**campos)


@pytest.mark.parametrize("rol", [*list(Rol), None])
@pytest.mark.parametrize("politica", [POLITICA_PARIDAD_HOY, POLITICA_P09_RECOMENDADA, PoliticaAsunto("vacia", {})])
def test_entrega_completo_es_verdadero_solo_si_asunto_para_no_cambia_nada(
    politica: PoliticaAsunto, rol: Rol | None
) -> None:
    """La lista armada en la base (rendimiento ×100) solo se usa si ``entrega_completo``; debe coincidir con que
    ``asunto_para`` devuelva el asunto tal cual para ese rol y esa ruta."""
    for ruta in RutaAsunto:
        sin_cambios = politica.asunto_para(ruta, rol, ASUNTO) == ASUNTO
        assert politica.entrega_completo(ruta, rol) is sin_cambios, (ruta, rol)


@pytest.mark.parametrize("politica", [POLITICA_PARIDAD_HOY, POLITICA_P09_RECOMENDADA, PoliticaAsunto("vacia", {})])
@pytest.mark.parametrize("rol", list(Rol))
def test_las_rutas_con_asunto_usan_la_politica_vigente(
    cliente_y_tokens: tuple[TestClient, dict[Rol, dict[str, str]]],
    monkeypatch: pytest.MonkeyPatch,
    rol: Rol,
    politica: PoliticaAsunto,
) -> None:
    """Con la política de hoy y con la recomendada (apagada) todos reciben el asunto completo; con una política que no
    declara las rutas, oculto: prueba que las rutas de verdad pasan por la política (no solo la función)."""
    cliente, tokens = cliente_y_tokens
    monkeypatch.setattr(enmascarado, "POLITICA_ASUNTO_VIGENTE", politica)
    _reemplazar(monkeypatch, rutas_historico, "radicados", Radicados(filas=[_radicado(ASUNTO)], corte="2026-12-01"))
    # Sin asunto que ocultar la ruta usa la lista armada en la base (rendimiento ×100): el mismo radicado, en JSON.
    fila = json.dumps(dataclasses.asdict(_radicado(ASUNTO)), ensure_ascii=False, separators=(",", ":"))
    armada = radicados_en_json(ListaJson(fila, [], [], None, "2026-12-01"), [], DatosApp([], "2026-12-28"))
    _reemplazar(monkeypatch, rutas_historico, "radicados_json", LecturaCondicional("a" * 32, armada))
    _reemplazar(monkeypatch, rutas_requerimientos, "lista", [_requerimiento(ASUNTO)])
    esperado = ASUNTO if politica.completo else ASUNTO_OCULTO
    r = cliente.get("/api/v1/historico/radicados", headers=tokens[rol])
    assert r.status_code == 200, r.text
    assert r.json()["filas"][0]["asu"] == esperado
    r = cliente.get("/api/v1/requerimientos", params={"vigencia": 2026}, headers=tokens[rol])
    assert r.status_code == 200, r.text
    assert r.json()[0]["asunto"] == esperado
