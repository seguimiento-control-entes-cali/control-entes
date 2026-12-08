"""Proveedor REAL de perfiles para la matriz de permisos (B-24; DISENO_BACKEND §5, punto 3).

``core/permisos.py`` necesita el rol, si la cuenta está activa y si el rol vale con el ``aal`` de la sesión. Aquí se
leen de ``public.profiles`` DENTRO de la transacción del propio usuario (``core/contexto_bd.py``): la política
``profiles_read`` (``supabase/05_actividad_informes.sql:35-36``) deja a cada quien ver su propio perfil, también si está
inactivo. Junto con el perfil se pide ``public.current_rol()`` (``supabase/27_admin_exige_codigo.sql:28-42``), que es la
fuente única de la regla del rol efectivo: el backend NO lee ``auth.mfa_factors`` (no se supone que ``authenticated``
pueda leerla en Supabase; por verificar) y deduce el «factor verificado» del resultado de la base.

RS-1 (8-dic-2026): la lectura va en la MISMA consulta que fija y comprueba al usuario
(``core/contexto_bd.leer_perfil_propio``, consulta ``_SQL_FIJAR_VERIFICAR_Y_LEER_PERFIL``): una transacción de solo
lectura de 4 viajes en lugar de 18. La consulta es la misma de antes (perfil por ``auth.uid()`` y ``current_rol()``),
ahora escrita en ``core/contexto_bd.py`` porque va pegada al ``set_config`` que solo ese archivo puede contener.

Si el rol que calcula Python (``sesion.rol_efectivo``) no coincide con el de la base, se registra un error y se niega
(``None`` → 403): ante una discrepancia manda la base, nunca se concede de más.
"""

from __future__ import annotations

import logging
from collections.abc import Callable
from typing import Final

import asyncpg

from control_entes.core.contexto_bd import BdNoDisponible, leer_perfil_propio
from control_entes.core.registro import registrar
from control_entes.core.sesion import Perfil, Rol, Sesion, rol_efectivo

_ROLES_QUE_EXIGEN_CODIGO_SI_LO_TIENEN: Final = frozenset({Rol.ALCALDE, Rol.CONTROL_INTERNO})


def _rol_o_nada(valor: object) -> Rol | None:
    if not isinstance(valor, str):
        return None
    try:
        return Rol(valor)
    except ValueError:
        return None


class PerfilesBd:
    """Lee el perfil de quien tiene la sesión con su propia identidad (nunca con privilegios del backend)."""

    def __init__(self, pool_de: Callable[[], asyncpg.Pool[asyncpg.Record] | None]) -> None:
        # Se recibe una función y no el pool: el pool se abre al arrancar el servidor (main._ciclo_de_vida).
        self._pool_de = pool_de

    async def obtener(self, sesion: Sesion) -> Perfil | None:
        pool = self._pool_de()
        if pool is None:
            raise BdNoDisponible("La base de datos no está configurada.")
        fila = await leer_perfil_propio(pool, sesion)
        if fila is None or fila["perfil_rol"] is None:  # sin perfil (la consulta devuelve la fila con el perfil nulo)
            return None
        rol = _rol_o_nada(fila["perfil_rol"])
        if rol is None:  # el check de 01_schema.sql:49-50 lo impide; si pasara, se niega
            registrar(logging.ERROR, "perfil_con_rol_desconocido")
            return None
        activo = bool(fila["perfil_activo"])
        en_la_base = _rol_o_nada(fila["rol_efectivo"])
        # current_rol() da null a alcalde y control interno sin aal2 SOLO si tienen un factor verificado (27:35-38)
        factor = rol in _ROLES_QUE_EXIGEN_CODIGO_SI_LO_TIENEN and activo and sesion.aal != "aal2" and en_la_base is None
        perfil = Perfil(rol=rol, activo=activo, tiene_factor_verificado=factor)
        if rol_efectivo(perfil, sesion.aal) != en_la_base:
            registrar(logging.ERROR, "rol_efectivo_discrepante", rol=rol.value, aal=sesion.aal)
            return None
        return perfil
