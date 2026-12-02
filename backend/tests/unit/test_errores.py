"""B-04: errores RFC 9457 con ``codigo`` estable alineado con ``frontend/src/datos/contratos/index.ts:32``."""

from __future__ import annotations

import re
from typing import Any

from fastapi.testclient import TestClient

from control_entes.core.errores import CODIGOS_COMPARTIDOS_CON_LA_3_0
from control_entes.core.sesion import Rol
from tests.ayudas import PerfilesSimulados, cabecera, token_de
from tests.conftest import RAIZ_REPOSITORIO

CAMPOS = {"type", "title", "status", "detail", "instance", "codigo", "id_peticion"}


def _verificar_formato(r: Any, estado: int, codigo: str) -> dict[str, Any]:
    assert r.status_code == estado
    assert r.headers["content-type"].startswith("application/problem+json")
    cuerpo = r.json()
    assert CAMPOS <= set(cuerpo)
    assert cuerpo["status"] == estado
    assert cuerpo["codigo"] == codigo
    assert cuerpo["type"].endswith(codigo)
    assert cuerpo["id_peticion"] == r.headers["x-request-id"]
    assert cuerpo["detail"]
    return dict(cuerpo)


def test_401_sin_token(cliente: TestClient) -> None:
    r = cliente.get("/prueba/sesion")
    cuerpo = _verificar_formato(r, 401, "credenciales")
    assert cuerpo["instance"] == "/prueba/sesion"
    assert r.headers["www-authenticate"] == "Bearer"


def test_403_sin_permiso(cliente: TestClient, perfiles: PerfilesSimulados) -> None:
    sub = perfiles.agregar(Rol.ENLACE)
    r = cliente.get("/prueba/solo-admin", headers=cabecera(token_de(sub)))
    _verificar_formato(r, 403, "sin_permiso")


def test_404_ruta_inexistente(cliente: TestClient) -> None:
    r = cliente.get("/no/existe")
    _verificar_formato(r, 404, "no_encontrado")


def test_405_metodo_no_permitido(cliente: TestClient) -> None:
    r = cliente.delete("/prueba/publica")
    _verificar_formato(r, 405, "otro")


def test_409_conflicto(cliente: TestClient) -> None:
    r = cliente.post("/prueba/conflicto")
    cuerpo = _verificar_formato(r, 409, "conflicto")
    assert cuerpo["detail"] == "Ya existe un registro con ese radicado."  # el mensaje en español pasa tal cual


def test_422_validacion_sin_devolver_el_valor(cliente: TestClient) -> None:
    r = cliente.get("/prueba/numero/ana@ejemplo.com")
    cuerpo = _verificar_formato(r, 422, "datos_invalidos")
    assert cuerpo["errores"] == [{"campo": "path.n", "tipo": "int_parsing"}]
    # El valor recibido no se repite ni en el detalle ni en la lista de errores (``instance`` es la dirección pedida).
    assert "ana@ejemplo.com" not in cuerpo["detail"]
    assert "ana@ejemplo.com" not in str(cuerpo["errores"])


def test_500_no_filtra_detalles(cliente: TestClient) -> None:
    r = cliente.get("/prueba/explota")
    cuerpo = _verificar_formato(r, 500, "error_interno")
    assert "ana@ejemplo.com" not in r.text
    assert "RuntimeError" not in r.text
    assert "id de la petición" in cuerpo["detail"]


def test_los_codigos_compartidos_son_los_de_la_3_0() -> None:
    """Compara con ``CodigoError`` del frontend (si cambia allá, esta prueba obliga a alinear)."""
    ts = (RAIZ_REPOSITORIO / "frontend" / "src" / "datos" / "contratos" / "index.ts").read_text(encoding="utf-8")
    coincidencia = re.search(r"export type CodigoError\s*=\s*([^;]+);", ts)
    assert coincidencia, "no se encontró CodigoError en contratos/index.ts"
    del_frontend = set(re.findall(r"'([a-z_]+)'", coincidencia.group(1)))
    assert del_frontend == {c.value for c in CODIGOS_COMPARTIDOS_CON_LA_3_0}
    assert del_frontend == {"credenciales", "codigo", "sin_permiso", "cuenta_inactiva", "red", "otro"}

