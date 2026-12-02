"""B-15: candado de código. Todo ``mount`` (y toda ruta que no sea ``APIRoute``) se registra DENTRO de ``crear_app``.

Por qué: la guardia que niega por defecto es una dependencia de la aplicación; una sub-aplicación montada con ``mount``
no pasa por ella. Dentro de ``crear_app`` el arranque revisa todas las rutas (``rutas_sin_politica``) y se detiene si
alguna no declara acceso; hecho DESPUÉS de ``crear_app`` el montaje saltaría esa revisión y la guardia.
"""

from __future__ import annotations

import ast

from fastapi import FastAPI
from fastapi.testclient import TestClient
from starlette.responses import PlainTextResponse
from starlette.routing import Mount

from tests.conftest import RAIZ_BACKEND, config_de_prueba

CODIGO = RAIZ_BACKEND / "src" / "control_entes"
MONTAJES = {"mount", "host", "add_route", "add_websocket_route"}
CONSTRUCTORES = {"Mount", "Host"}
LISTAS_DE_RUTAS = {"append", "insert", "extend"}


def _nombre(llamada: ast.Call) -> str:
    f = llamada.func
    return f.attr if isinstance(f, ast.Attribute) else f.id if isinstance(f, ast.Name) else ""


def _es_lista_de_rutas(llamada: ast.Call) -> bool:
    f = llamada.func
    return (
        isinstance(f, ast.Attribute)
        and f.attr in LISTAS_DE_RUTAS
        and isinstance(f.value, ast.Attribute)
        and f.value.attr == "routes"
    )


def montajes_fuera_de_crear_app(codigo: str, archivo: str) -> list[str]:
    """Líneas con un montaje o registro de ruta que no es ``APIRoute`` y que no están dentro de ``crear_app``."""
    arbol = ast.parse(codigo)
    permitidas: set[int] = set()
    for nodo in ast.walk(arbol):
        if isinstance(nodo, ast.FunctionDef | ast.AsyncFunctionDef) and nodo.name == "crear_app":
            permitidas.update(id(n) for n in ast.walk(nodo))
    hallazgos: list[tuple[int, str]] = []
    for nodo in ast.walk(arbol):
        if not isinstance(nodo, ast.Call):
            continue
        nombre = _nombre(nodo)
        if (nombre in MONTAJES or nombre in CONSTRUCTORES or _es_lista_de_rutas(nodo)) and id(nodo) not in permitidas:
            hallazgos.append((nodo.lineno, f"{archivo}:{nodo.lineno}: {nombre or 'routes'}(...) fuera de crear_app"))
    return [texto for _, texto in sorted(hallazgos)]


def test_el_codigo_de_la_aplicacion_no_monta_nada_fuera_de_crear_app() -> None:
    hallazgos: list[str] = []
    archivos = sorted(CODIGO.rglob("*.py"))
    assert archivos  # la prueba no es vacía
    for archivo in archivos:
        hallazgos += montajes_fuera_de_crear_app(archivo.read_text(encoding="utf-8"), str(archivo.relative_to(CODIGO)))
    assert hallazgos == []


def test_el_candado_detecta_montajes_sembrados_a_proposito() -> None:
    sembrado = """
from fastapi import FastAPI
from starlette.routing import Mount

app = FastAPI()
app.mount("/estatico", sub)                  # 6: prohibido (nivel de módulo)

def crear_app():
    app.mount("/permitido", sub)             # 9: dentro de crear_app: permitido
    return app

def despues(app):
    app.mount("/tarde", sub)                 # 13: prohibido
    app.router.routes.append(Mount("/y", sub))  # 14: prohibido (lista de rutas) y 14 otra vez (Mount)
    app.add_route("/z", f)                   # 15: prohibido
"""
    lineas = [h.split(": ")[0] for h in montajes_fuera_de_crear_app(sembrado, "sembrado.py")]
    assert lineas == ["sembrado.py:6", "sembrado.py:13", "sembrado.py:14", "sembrado.py:14", "sembrado.py:15"]


def test_ejemplo_del_hueco_una_sub_aplicacion_montada_despues_salta_la_guardia() -> None:
    """Documenta por qué existe el candado: un montaje posterior responde sin sesión y sin pasar por la guardia."""
    from control_entes.main import crear_app

    app: FastAPI = crear_app(config_de_prueba())

    async def abierta(scope: object, receive: object, send: object) -> None:
        await PlainTextResponse("sin guardia")(scope, receive, send)  # type: ignore[arg-type]

    app.router.routes.append(Mount("/hueco", app=abierta))
    with TestClient(app) as cliente:
        r = cliente.get("/hueco/")
        assert r.status_code == 200
        assert r.text == "sin guardia"
    # ...y el arranque ya no la revisó: por eso el candado de código exige montar dentro de crear_app.
    from control_entes.core.permisos import rutas_sin_politica

    assert any("Mount" in f and "/hueco" in f for f in rutas_sin_politica(app))
