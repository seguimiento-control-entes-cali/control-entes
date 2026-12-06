"""B-26: la matriz endpoint × rol ESPERADA, escrita a mano (DISENO_BACKEND §5, punto 4 y §10).

Una fila por ruta de la API. Para cada ruta: la política declarada (como la describe
``core/permisos.describir_permisos``) y el código HTTP esperado para cada perfil de sesión. La usan dos pruebas:

* ``tests/permisos/test_matriz_endpoint_rol.py`` (sin base): la tabla cubre EXACTAMENTE las rutas registradas, con la
  política declarada, y el FILTRO del backend responde lo esperado; donde el filtro deja pasar y la ruta necesita la
  base, sin base responde 503 (prueba de que pasó el filtro y no hay respuesta inventada);
* ``tests/integracion/test_matriz_endpoint_rol_bd.py`` (con PostgreSQL de prueba): los mismos perfiles con cuentas
  reales de la base y los códigos FINALES (200/204/401/403).

Fuente de cada fila: las políticas y funciones de la base (DISENO §11): ``audit_read`` (``01_schema.sql:368-369``),
``acc_ins`` (``05_actividad_informes.sql:28``), ``verificar_cadena_auditoria`` (``01:257-259``) y ``profiles_read``
(``05:35-36``). Agregar una ruta sin agregarla aquí hace fallar la prueba sin base.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Final, Literal

# Perfiles de sesión. Los 5 roles con su código de dos pasos (aal2), sin sesión, un token inválido, el admin sin aal2
# (script 27), el alcalde sin aal2 CON factor verificado (27:35-38) y una cuenta inactiva.
Perfil = Literal[
    "sin_sesion",
    "token_invalido",
    "admin",
    "admin_sin_aal2",
    "alcalde",
    "alcalde_sin_aal2_con_factor",
    "secretario",
    "enlace",
    "control_interno",
    "inactivo",
]
PERFILES: Final[tuple[Perfil, ...]] = (
    "sin_sesion",
    "token_invalido",
    "admin",
    "admin_sin_aal2",
    "alcalde",
    "alcalde_sin_aal2_con_factor",
    "secretario",
    "enlace",
    "control_interno",
    "inactivo",
)
ROLES_ACTIVOS: Final[tuple[Perfil, ...]] = ("admin", "alcalde", "secretario", "enlace", "control_interno")
SIN_ROL: Final[tuple[Perfil, ...]] = ("admin_sin_aal2", "alcalde_sin_aal2_con_factor", "inactivo")


@dataclass(frozen=True, slots=True)
class FilaMatriz:
    metodo: str
    ruta: str
    politica: str  # texto de Politica.describir()
    usa_base: bool  # si la ruta (o su filtro) necesita la base después de pasar el filtro
    esperado: dict[Perfil, int]  # código final con base


def _todos(codigo: int) -> dict[Perfil, int]:
    return dict.fromkeys(PERFILES, codigo)


def _con_sesion(ok: int) -> dict[Perfil, int]:
    """Política ``sesion``: todo token válido entra (también sin rol); sin token o token falso, 401."""
    return {**_todos(ok), "sin_sesion": 401, "token_invalido": 401}


def _con_rol(ok: int, roles: tuple[Perfil, ...]) -> dict[Perfil, int]:
    """Políticas ``cualquier_rol`` y ``roles``: 401 sin token; 403 sin rol o con otro rol; ``ok`` con uno de
    ``roles``."""
    esperado = {**_todos(403), "sin_sesion": 401, "token_invalido": 401}
    esperado.update(dict.fromkeys(roles, ok))
    return esperado


SUPERVISION: Final[tuple[Perfil, ...]] = ("admin", "alcalde", "control_interno")

MATRIZ: Final[tuple[FilaMatriz, ...]] = (
    FilaMatriz("GET", "/salud", "publico", usa_base=False, esperado=_todos(200)),
    FilaMatriz("GET", "/api/v1/identidad/yo", "sesion", usa_base=True, esperado=_con_sesion(200)),
    FilaMatriz(
        "POST", "/api/v1/identidad/acceso", "cualquier_rol", usa_base=True, esperado=_con_rol(204, ROLES_ACTIVOS)
    ),
    FilaMatriz(
        "GET",
        "/api/v1/auditoria/eventos",
        "roles: admin, alcalde, control_interno",
        usa_base=True,
        esperado=_con_rol(200, SUPERVISION),
    ),
    FilaMatriz(
        "POST", "/api/v1/auditoria/verificar", "cualquier_rol", usa_base=True, esperado=_con_rol(200, ROLES_ACTIVOS)
    ),
)
