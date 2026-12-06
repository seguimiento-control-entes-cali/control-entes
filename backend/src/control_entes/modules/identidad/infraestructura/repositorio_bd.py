"""Repositorio de ``identidad`` sobre PostgreSQL, SIEMPRE con la identidad del usuario (``core/contexto_bd.py``).

Consultas (lista blanca de ``core/sql_permitido.py``; solo parámetros):

* perfil: ``public.profiles`` filtrado por ``auth.uid()``. La política ``profiles_read``
  (``supabase/05_actividad_informes.sql:35-36``) deja a cada quien ver el suyo; el filtro por ``auth.uid()`` evita que
  un supervisor reciba otro perfil (la 3.0 filtra igual: ``.eq('id', usuarioId)``, ``index.ts:144``).
* acceso: ``insert`` en ``public.accesos`` con ``user_id = auth.uid()`` explícito. La 3.0 inserta ``{}`` y deja el
  valor por defecto ``auth.uid()`` (``05_actividad_informes.sql:8``); el resultado es el mismo y la política
  ``acc_ins`` (``05:28``) exige ``user_id = auth.uid()`` y un rol efectivo.
"""

from __future__ import annotations

from typing import Final

from control_entes.core.transacciones import TransaccionesDeUsuario
from control_entes.modules.identidad.dominio.modelos import PerfilPropio

_SQL_PERFIL_PROPIO: Final = (
    "select p.id::text as id, p.email, p.nombre, p.rol, p.dependencia_id, p.activo"
    " from public.profiles p where p.id = auth.uid()"
)
_SQL_REGISTRAR_ACCESO: Final = "insert into public.accesos (user_id) values (auth.uid())"


class RepositorioIdentidadBd:
    """Una transacción corta por operación, como el usuario de la petición."""

    def __init__(self, transacciones: TransaccionesDeUsuario) -> None:
        self._transacciones = transacciones

    async def perfil_propio(self) -> PerfilPropio | None:
        async with self._transacciones.abrir(solo_lectura=True) as bd:
            fila = await bd.fetchrow(_SQL_PERFIL_PROPIO)
        if fila is None:
            return None
        dependencia = fila["dependencia_id"]
        return PerfilPropio(
            id=str(fila["id"]),
            correo=fila["email"] or "",  # la 3.0: f.email ?? '' (index.ts:69)
            nombre=fila["nombre"] or "",  # f.nombre ?? '' (index.ts:70)
            rol=str(fila["rol"]),
            dependencia_id=int(dependencia) if dependencia is not None else None,
            activo=bool(fila["activo"]),
        )

    async def registrar_acceso(self) -> None:
        async with self._transacciones.abrir() as bd:
            await bd.execute(_SQL_REGISTRAR_ACCESO)
