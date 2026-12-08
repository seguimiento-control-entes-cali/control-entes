"""Casos de uso de ``identidad`` (B-24). Mismo orden de decisiones que la 3.0 hoy."""

from __future__ import annotations

from control_entes.modules.identidad.dominio.modelos import (
    MENSAJE_ROL_NO_VALIDO,
    ROLES_VALIDOS,
    PerfilPropio,
    RepositorioIdentidad,
    RolNoValido,
)


async def mi_perfil(repositorio: RepositorioIdentidad) -> PerfilPropio | None:
    """Perfil de quien tiene la sesión, o ``None`` si no tiene perfil o la cuenta no está activa.

    Paridad con ``miPerfil`` (``frontend/src/datos/supabase/index.ts:280-285``): ``perfilDe`` convierte la fila con
    ``aPerfil``, que rechaza un rol desconocido ANTES de mirar si está activa (``index.ts:64-66``), y después se
    devuelve ``null`` si la cuenta está inactiva. El nivel de la sesión (``aal``) no cambia la respuesta: la 3.0 pide
    el código de dos pasos con ``RepositorioAuth`` (``index.ts:156-164``) y un administrador sin código necesita ver
    su perfil para que la app le pida activarlo (script 27).
    """
    perfil = await repositorio.perfil_propio()
    if perfil is None:
        return None
    if perfil.rol not in ROLES_VALIDOS:
        raise RolNoValido(MENSAJE_ROL_NO_VALIDO)
    return perfil if perfil.activo else None


async def registrar_acceso(repositorio: RepositorioIdentidad) -> None:
    """Deja una fila en ``public.accesos`` con el usuario real (política ``acc_ins``, ``05_actividad_informes.sql:28``).

    La 3.0 ignora cualquier error al registrar el acceso (``index.ts:286-295``); aquí el error SÍ se responde (la
    adaptación de la 3.0 decide si lo ignora, como hoy).
    """
    await repositorio.registrar_acceso()
