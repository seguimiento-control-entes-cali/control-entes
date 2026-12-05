"""Ronda 5, observación O-2: el clasificador de ``tests/mutaciones.py`` no debe contar como «detectada» una corrida en
la que pytest no ejecutó ninguna prueba (error de la evidencia de la ronda 4: «DETECTADA | no tests ran»).

Las salidas de ejemplo son textos reales de pytest 8 (la línea final de resumen)."""

from __future__ import annotations

from pathlib import Path

from tests import mutaciones
from tests.mutaciones import CONTROLES, MUTACIONES, clasificar_node, clasificar_pytest, contar

NO_TESTS_RAN = "\n============================ no tests ran in 0.00s ============================\n"
UNA_FALLA = (
    "FAILED tests/unit/x.py::test_a - assert False\n=========== 1 failed, 311 passed, 3 xfailed in 4.16s ===========\n"
)
TODAS_PASAN = "=========== 312 passed, 3 xfailed in 3.90s ===========\n"
ERROR_DE_RECOLECCION = (
    "ERROR tests/unit/x.py\n"
    "!!!! Interrupted: 1 error during collection !!!!\n"
    "=========== 1 error in 0.20s ===========\n"
)
TODAS_OMITIDAS = "=========== 7 skipped in 0.10s ===========\n"


def test_sin_pruebas_ejecutadas_no_cuenta_como_detectada() -> None:
    # El caso de la ronda 4: pytest sale con 5 y dice «no tests ran».
    assert clasificar_pytest(5, NO_TESTS_RAN) == "SIN PRUEBAS"
    # Aunque la salida fuera distinta de cero por otro motivo, sin pruebas ejecutadas no es «detectada».
    assert clasificar_pytest(1, NO_TESTS_RAN) == "SIN PRUEBAS"
    assert clasificar_pytest(0, TODAS_OMITIDAS) == "SIN PRUEBAS"


def test_detectada_exige_una_prueba_fallida_y_pruebas_ejecutadas() -> None:
    assert clasificar_pytest(1, UNA_FALLA) == "DETECTADA"


def test_no_detectada_exige_pruebas_que_pasan() -> None:
    assert clasificar_pytest(0, TODAS_PASAN) == "NO DETECTADA"


def test_error_de_recoleccion_no_cuenta_como_detectada() -> None:
    assert clasificar_pytest(2, ERROR_DE_RECOLECCION) == "ERROR DE EJECUCIÓN"


def test_contar_lee_la_linea_de_resumen() -> None:
    assert contar(UNA_FALLA) == {"failed": 1, "passed": 311, "xfailed": 3}
    assert contar(NO_TESTS_RAN) == {}
    assert contar("") == {}


def test_node_pide_verificaciones_o_error_de_asercion() -> None:
    assert clasificar_node(0, "OK: 158 verificaciones") == "NO DETECTADA"
    assert clasificar_node(0, "OK: 0 verificaciones") == "INESPERADA"
    assert clasificar_node(1, "AssertionError [ERR_ASSERTION]: algo") == "DETECTADA"
    assert clasificar_node(1, "Error: no se pudo cargar PGlite") == "INESPERADA"


def test_las_mutaciones_tienen_ids_unicos_y_el_texto_a_mutar_aparece_una_sola_vez() -> None:
    ids = [m.id for m in MUTACIONES]
    assert len(ids) == len(set(ids))
    assert ids[:2] == ["M0", "M0b"]
    for m in MUTACIONES:
        if m.id in CONTROLES:
            continue
        texto = m.archivo.read_text(encoding="utf-8")
        assert texto.count(m.viejo) == 1, f"{m.id}: el texto a mutar aparece {texto.count(m.viejo)} veces"
        assert m.viejo != m.nuevo, f"{m.id}: la mutación no cambia nada"
        assert m.pruebas, f"{m.id}: sin pruebas que la vigilen"


def test_el_script_exporta_las_funciones_que_usa_el_informe() -> None:
    assert callable(mutaciones.ejecutar)
    assert callable(mutaciones.main)


def test_una_mutacion_inexistente_se_dice_no_encontrada(tmp_path: Path) -> None:
    archivo = tmp_path / "x.py"
    archivo.write_text("a = 1\n", encoding="utf-8")
    m = mutaciones.Mutacion("MX", "prueba", archivo, "no esta", "b = 2", ["tests/unit/test_config.py"])
    clasificacion, _ = mutaciones.ejecutar(m)
    assert clasificacion == "NO ENCONTRADO"
    assert archivo.read_text(encoding="utf-8") == "a = 1\n"


def test_el_control_corre_la_union_de_las_pruebas_de_todas_las_mutaciones() -> None:
    """Ronda 6: el control (M0) solo corría 3 archivos; una prueba rota en otro de los que usan las mutaciones no lo
    avisaba y todas las mutaciones «detectadas» eran dudosas. Ahora M0 corre TODO lo que usa alguna mutación de pytest y
    M0b todo lo de Node."""
    m0, m0b = MUTACIONES[0], MUTACIONES[1]
    de_pytest = {p.split("::")[0] for m in MUTACIONES if not m.con_node for p in m.pruebas}
    de_node = {p for m in MUTACIONES if m.con_node for p in m.pruebas}
    assert {p.split("::")[0] for p in m0.pruebas} == de_pytest
    assert len(m0.pruebas) == len(set(m0.pruebas)), "archivos repetidos en el control"
    assert m0.necesita_base
    assert not m0.con_node
    assert set(m0b.pruebas) == de_node
    assert m0b.con_node
    assert "tests/integracion/test_sql_diferencial_en_bd.py" in m0.pruebas


def test_la_ronda_6_tiene_sus_mutaciones() -> None:
    ids = {m.id for m in MUTACIONES}
    assert {"M34", "M34b", "M35", "M36", "M36b", "M37", "M38", "M39", "M39b", "M40"} <= ids
