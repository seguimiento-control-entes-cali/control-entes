"""B-26 con PostgreSQL de PRUEBA: cada ruta × perfil de ``tests/permisos/matriz_esperada.py`` con las cuentas ficticias
de la base (perfil leído con ``core/perfiles_bd.py`` y ``current_rol()``), la lista blanca de SQL encendida y los
códigos FINALES. Una prueba por ruta que junta todas las diferencias (así se ve la tabla completa si algo cambia).
"""

from __future__ import annotations

import httpx2
import pytest

from control_entes.core.sesion import Aal
from tests.ayudas import cabecera, token_de
from tests.integracion.preparar_bd import BaseDePrueba
from tests.permisos.matriz_esperada import MATRIZ, PERFILES, FilaMatriz, Perfil
from tests.permisos.test_matriz_endpoint_rol import TOKEN_INVALIDO, codigo_de_error_esperado

pytestmark = pytest.mark.anyio

# perfil -> (cuenta de preparar_bd.CUENTAS_FICTICIAS, aal). Alcalde y control interno tienen factor verificado.
CUENTA_DE: dict[Perfil, tuple[str, Aal]] = {
    "admin": ("admin", "aal2"),
    "admin_sin_aal2": ("admin", "aal1"),
    "alcalde": ("alcalde", "aal2"),
    "alcalde_sin_aal2_con_factor": ("alcalde", "aal1"),
    "secretario": ("secA", "aal2"),
    "enlace": ("enlA", "aal2"),
    "control_interno": ("ci", "aal2"),
    "inactivo": ("inactivo", "aal2"),
}


def _cabeceras(base: BaseDePrueba, perfil: Perfil) -> dict[str, str]:
    if perfil == "sin_sesion":
        return {}
    if perfil == "token_invalido":
        return cabecera(TOKEN_INVALIDO)
    clave, aal = CUENTA_DE[perfil]
    return cabecera(token_de(base.cuentas[clave].id, aal))


@pytest.mark.parametrize("fila", MATRIZ, ids=lambda f: f"{f.metodo} {f.ruta}")
async def test_cada_ruta_responde_lo_esperado_a_cada_perfil_con_la_base(
    cliente_api: httpx2.AsyncClient, base: BaseDePrueba, fila: FilaMatriz
) -> None:
    diferencias: list[str] = []
    for perfil in PERFILES:
        r = await cliente_api.request(
            fila.metodo, fila.url, headers={**fila.cabeceras, **_cabeceras(base, perfil)}, **fila.argumentos()
        )
        esperado = fila.esperado[perfil]
        codigo = codigo_de_error_esperado(esperado, perfil)
        obtenido = r.json().get("codigo") if r.status_code >= 400 else None
        if r.status_code != esperado or obtenido != codigo:
            diferencias.append(f"{perfil}: esperaba {esperado}/{codigo}, obtuvo {r.status_code}/{obtenido}")
    assert diferencias == [], f"{fila.metodo} {fila.ruta}: " + "; ".join(diferencias)
