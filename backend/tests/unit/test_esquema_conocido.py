"""B-22c, ronda 4: ``core/esquema_conocido.py`` coincide con la huella del esquema del repositorio (sin base de datos).

La lista de columnas conocidas (regla 7 de ``core/sql_permitido.py``) se GENERA de ``supabase/huella_esquema.json``.
Aquí se comprueba que el módulo guardado es exactamente lo que genera la herramienta; si un script nuevo cambia el
esquema, se regenera la huella (``npm run bd:huella``) y después este módulo
(``uv run python -m control_entes.herramientas.esquema_conocido``). La coincidencia con el esquema REALMENTE instalado
en PostgreSQL la comprueba ``tests/integracion/test_esquema_conocido_en_bd.py``.
"""

from __future__ import annotations

import pytest

from control_entes.core import esquema_conocido
from control_entes.herramientas.esquema_conocido import (
    RUTA_MODULO,
    columnas_de_resultado,
    esquema_de_la_huella,
    leer_huella,
    main,
    texto_del_modulo,
)


def test_el_modulo_guardado_es_exactamente_lo_que_genera_la_herramienta() -> None:
    esperado = texto_del_modulo(leer_huella())
    assert RUTA_MODULO.read_text(encoding="utf-8") == esperado, (
        "core/esquema_conocido.py no coincide con supabase/huella_esquema.json: ejecute "
        "uv run python -m control_entes.herramientas.esquema_conocido"
    )


def test_la_herramienta_con_revisar_sale_en_cero_si_esta_al_dia(capsys: pytest.CaptureFixture[str]) -> None:
    assert main(["--revisar"]) == 0
    assert "al día" in capsys.readouterr().out


def test_el_modulo_trae_todas_las_tablas_y_vistas_de_la_huella_y_nada_mas() -> None:
    huella = leer_huella()
    esperadas = {t["tabla"] for t in huella["tablas"]} | {v["vista"] for v in huella["vistas"]}
    assert esperadas, "la prueba estaría vacía"
    assert set(esquema_conocido.RELACIONES) == esperadas
    for columna in huella["columnas"]:
        assert columna["columna"] in esquema_conocido.COLUMNAS_POR_RELACION[columna["tabla"]]


def test_las_columnas_de_salida_de_las_funciones_se_toman_del_resultado_table() -> None:
    assert {"ok", "total", "primer_id_roto"} <= esquema_conocido.COLUMNAS_DE_FUNCIONES  # verificar_cadena_auditoria()
    assert {"plan_id", "audit_id"} <= esquema_conocido.COLUMNAS_DE_FUNCIONES  # pm_buscar_informe(), pm_papelera()
    assert esquema_conocido.COLUMNAS_CONOCIDAS >= esquema_conocido.COLUMNAS_DE_FUNCIONES


def test_el_total_de_columnas_conocidas_es_la_union_de_todo() -> None:
    union = set(esquema_conocido.COLUMNAS_DE_FUNCIONES)
    for columnas in esquema_conocido.COLUMNAS_POR_RELACION.values():
        union |= set(columnas)
    assert union == set(esquema_conocido.COLUMNAS_CONOCIDAS)


def test_los_nombres_son_identificadores_simples_en_minusculas() -> None:
    """La regla 7 compara en minúsculas; un nombre con mayúsculas o comillas nunca coincidiría."""
    nombres = set(esquema_conocido.COLUMNAS_CONOCIDAS) | set(esquema_conocido.RELACIONES)
    assert all(n.isidentifier() and n == n.lower() for n in nombres), sorted(
        n for n in nombres if not (n.isidentifier() and n == n.lower())
    )


@pytest.mark.parametrize(
    ("devuelve", "esperado"),
    [
        ("TABLE(ok boolean, total bigint, primer_id_roto bigint)", ["ok", "total", "primer_id_roto"]),
        ("TABLE(a numeric(10,2), b text)", ["a", "b"]),  # la coma de numeric(10,2) no parte el elemento
        ("TABLE(a timestamp with time zone, b integer)", ["a", "b"]),
        ("jsonb", []),
        ("SETOF record", []),
        ("void", []),
    ],
)
def test_columnas_de_resultado(devuelve: str, esperado: list[str]) -> None:
    assert columnas_de_resultado(devuelve) == esperado


def test_un_nombre_de_resultado_con_comillas_se_rechaza() -> None:
    with pytest.raises(ValueError, match="no admitido"):
        columnas_de_resultado('TABLE("Mayus" text)')


def test_esquema_de_la_huella_con_datos_minimos() -> None:
    huella = {
        "tablas": [{"tabla": "t1"}, {"tabla": "t2"}],
        "columnas": [{"tabla": "t1", "columna": "b"}, {"tabla": "t1", "columna": "a"}],
        "vistas": [{"vista": "v1", "columnas": ["x", "y"]}, {"vista": "v2", "columnas": None}],
        "funciones": [
            {"nombre": "f", "devuelve": "TABLE(z integer)"},
            {"nombre": "g", "devuelve": "text"},
        ],
    }
    relaciones, de_funciones = esquema_de_la_huella(huella)
    assert relaciones == {"t1": ["a", "b"], "t2": [], "v1": ["x", "y"], "v2": []}
    assert de_funciones == ["z"]
