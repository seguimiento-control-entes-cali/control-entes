"""DOBLE de prueba de Supabase Storage sobre la base PostgreSQL de PRUEBA (B-34/B-35). Solo para ``tests/``.

Por qué: Storage no corre en local (no hay Docker en el equipo; ``docs/backend``), pero lo que decide quién sube, ve o
borra un archivo son las POLÍTICAS RLS de ``storage.objects`` de los scripts del repositorio (01:393-396, 39:117-118,
46:81-91, ...). Este doble las aplica de verdad: cada operación corre en la base de prueba como ``authenticated`` con
los datos del token del usuario (``request.jwt.claims`` y ``request.jwt.claim.sub``, igual que ``core/contexto_bd``), y
los BYTES se guardan en memoria. Lo que hace aquí y que en Supabase hace el servidor de Storage (por verificar en
``control-entes-prueba``, B-43):

* ``owner`` = el ``sub`` del token al subir (en producción Storage lo llena con sesión: CLAUDE.md, script 46, V-1);
* tamaño y tipo según ``storage.buckets`` (``file_size_limit`` y ``allowed_mime_types``);
* «ya existe» (409) se revisa sin RLS, como un índice único de Storage (``bucket_id``, ``name``);
* lo que la RLS no deja ver se trata como inexistente (descarga ``None``; enlace 404).

Permisos: Supabase da a ``authenticated`` select/insert/update/delete sobre ``storage.objects`` y la RLS decide
(``tests/rls.test.mjs:353-354``). La base de sesión de pytest NO los tiene (``preparar_bd``), y otras pruebas
(``test_rol_aplicacion.py``) cuentan con eso; por eso este doble los concede DENTRO de cada transacción y los retira
antes de confirmarla: al terminar, los permisos quedan exactamente como estaban.
"""

from __future__ import annotations

import json
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Final

import asyncpg

from control_entes.core.almacen import (
    MENSAJE_NO_ENCONTRADO,
    MENSAJE_SIN_PERMISO,
    AlmacenSinPermiso,
    ArchivoDemasiadoGrande,
    ArchivoNoEncontrado,
    ArchivoYaExiste,
    TipoNoPermitido,
    UsuarioAlmacen,
)

_PRIVILEGIOS: Final = ("SELECT", "INSERT", "UPDATE", "DELETE")


class StorageEnBaseLocal:
    """Cumple ``core/almacen.AlmacenArchivos``; ``url_admin`` es la base de PRUEBA (nunca producción)."""

    def __init__(self, url_admin: str) -> None:
        self._url_admin = url_admin
        self._bytes: dict[tuple[str, str], bytes] = {}

    @asynccontextmanager
    async def _como(self, usuario: UsuarioAlmacen) -> AsyncIterator[asyncpg.Connection[asyncpg.Record]]:
        if usuario.rol is None or not usuario.token:
            raise AlmacenSinPermiso(MENSAJE_SIN_PERMISO)
        con = await asyncpg.connect(self._url_admin)
        try:
            async with con.transaction():
                faltan = [
                    p
                    for p in _PRIVILEGIOS
                    if not await con.fetchval("select has_table_privilege('authenticated', 'storage.objects', $1)", p)
                ]
                if faltan:
                    await con.execute(f"grant {', '.join(faltan)} on storage.objects to authenticated")
                claims = dict(usuario.sesion.claims) or {"sub": usuario.sesion.sub, "aal": usuario.sesion.aal}
                await con.execute(
                    "select set_config('request.jwt.claims', $1, true), set_config('request.jwt.claim.sub', $2, true)",
                    json.dumps(claims),
                    usuario.sesion.sub,
                )
                await con.execute("set local role authenticated")
                yield con
                await con.execute("reset role")
                if faltan:
                    await con.execute(f"revoke {', '.join(faltan)} on storage.objects from authenticated")
        finally:
            await con.close()

    async def descargar(self, usuario: UsuarioAlmacen, deposito: str, ruta: str) -> bytes | None:
        async with self._como(usuario) as con:
            visible = await con.fetchval(
                "select count(*) from storage.objects where bucket_id = $1 and name = $2", deposito, ruta
            )
        return self._bytes.get((deposito, ruta)) if visible else None

    async def subir(
        self, usuario: UsuarioAlmacen, deposito: str, ruta: str, contenido: bytes, tipo: str, *, reemplazar: bool
    ) -> None:
        admin = await asyncpg.connect(self._url_admin)
        try:
            reglas = await admin.fetchrow(
                "select file_size_limit, allowed_mime_types from storage.buckets where id = $1", deposito
            )
            existe = await admin.fetchval(
                "select count(*) from storage.objects where bucket_id = $1 and name = $2", deposito, ruta
            )
        finally:
            await admin.close()
        if reglas is None:
            raise AlmacenSinPermiso("El depósito pedido no existe o no está permitido.")
        if reglas["allowed_mime_types"] and tipo not in reglas["allowed_mime_types"]:
            raise TipoNoPermitido("Ese tipo de archivo no se admite en este depósito.")
        if reglas["file_size_limit"] is not None and len(contenido) > int(reglas["file_size_limit"]):
            raise ArchivoDemasiadoGrande("El archivo supera el tamaño máximo permitido.")
        if existe and not reemplazar:
            raise ArchivoYaExiste("Ya existe un archivo con ese nombre.")
        try:
            async with self._como(usuario) as con:
                if existe:
                    cambiadas = await con.execute(
                        "update storage.objects set owner = $3::uuid where bucket_id = $1 and name = $2",
                        deposito,
                        ruta,
                        usuario.sesion.sub,
                    )
                    if cambiadas == "UPDATE 0":
                        raise AlmacenSinPermiso(MENSAJE_SIN_PERMISO)
                else:
                    await con.execute(
                        "insert into storage.objects (bucket_id, name, owner) values ($1, $2, $3::uuid)",
                        deposito,
                        ruta,
                        usuario.sesion.sub,
                    )
        except asyncpg.InsufficientPrivilegeError as exc:  # la política de inserción lo rechazó
            raise AlmacenSinPermiso(MENSAJE_SIN_PERMISO) from exc
        self._bytes[(deposito, ruta)] = bytes(contenido)

    async def listar(self, usuario: UsuarioAlmacen, deposito: str, carpeta: str) -> list[str]:
        prefijo = carpeta.rstrip("/") + "/"
        async with self._como(usuario) as con:
            filas = await con.fetch(
                "select name from storage.objects where bucket_id = $1 and starts_with(name, $2) order by name",
                deposito,
                prefijo,
            )
        nombres = (str(f["name"])[len(prefijo) :] for f in filas)
        return [n for n in nombres if n and "/" not in n]

    async def borrar(self, usuario: UsuarioAlmacen, deposito: str, ruta: str) -> bool:
        async with self._como(usuario) as con:
            borrado = await con.fetchval(
                "delete from storage.objects where bucket_id = $1 and name = $2 returning name", deposito, ruta
            )
        if borrado is None:
            return False  # sin política de borrado o sin el archivo: como ``remove``, simplemente no aparece
        self._bytes.pop((deposito, ruta), None)
        return True

    async def enlace_temporal(self, usuario: UsuarioAlmacen, deposito: str, ruta: str, segundos: int) -> str:
        if await self.descargar(usuario, deposito, ruta) is None:
            raise ArchivoNoEncontrado(MENSAJE_NO_ENCONTRADO)
        return f"local://{deposito}/{ruta}?vence_en={segundos}"

    # --- Solo para las pruebas -----------------------------------------------------------------------------------

    def contiene(self, deposito: str, ruta: str) -> bool:
        return (deposito, ruta) in self._bytes
