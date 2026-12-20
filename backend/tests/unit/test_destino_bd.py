"""Huecos H-3 y H-7 de la guía de conexión: la base, las sesiones y el entorno son del mismo lado, y la conexión a la
base va cifrada. Todas las cadenas son ficticias."""

from __future__ import annotations

import asyncio
from itertools import product
from typing import Any

import asyncpg
import pytest

from control_entes.core import bd
from control_entes.core.auth_config import ConfigAuth
from control_entes.core.config import Config, ErrorConfiguracion
from control_entes.core.destino_bd import REF_PROYECTO_PRODUCCION, REF_PROYECTO_PRUEBA, leer_destino

OTRO = "abcdefghij0123456789"
CLAVE = "clave-ficticia"
POOLER = "aws-0-us-east-1.pooler.supabase.com:6543/postgres"
SITIO = "https://seguimiento-control-entes-cali.github.io"


def _bd(ref: str, opciones: str = "?sslmode=require") -> str:
    return f"postgresql://ce_app.{ref}:{CLAVE}@{POOLER}{opciones}"


def _url(ref: str) -> str:
    return f"https://{ref}.supabase.co"


def _env(entorno: str, url: str = "", base: str = "", **otras: str) -> dict[str, str]:
    env = {"CE_ENTORNO": entorno, "CE_ORIGENES_PERMITIDOS": SITIO, "CE_SUPABASE_URL": url, "CE_BD_URL": base}
    return {**env, **otras}


def _problemas(env: dict[str, str]) -> list[str]:
    try:
        ConfigAuth.desde_entorno(env, Config.desde_entorno(env))
    except ErrorConfiguracion as exc:
        texto = str(exc)
        for secreto in (CLAVE, "supabase.com", REF_PROYECTO_PRODUCCION, REF_PROYECTO_PRUEBA, OTRO):
            assert secreto not in texto
        return exc.problemas
    return []


def test_las_variables_de_hoy_del_servicio_de_prueba_siguen_arrancando() -> None:
    """Las anotadas en CLAUDE.md (RENDER, 8-dic-2026, y CE_AUTH_MODO=jwks del 18-dic), con o sin sslmode."""
    for opciones in ("?sslmode=require", ""):
        env = _env(
            "prueba",
            _url(REF_PROYECTO_PRUEBA),
            _bd(REF_PROYECTO_PRUEBA, opciones),
            CE_SUPABASE_CLAVE_PUBLICABLE="sb_publishable_ficticia_123456",
            CE_AUTH_MODO="jwks",
            PORT="8000",
        )
        assert _problemas(env) == []


@pytest.mark.parametrize(
    "env",
    [
        _env("produccion", _url(REF_PROYECTO_PRODUCCION), _bd(REF_PROYECTO_PRODUCCION), CE_AUTH_MODO="jwks"),
        _env("desarrollo"),
        _env("produccion", "", "postgresql://ce_app:x@127.0.0.1:5432/ce"),
        # robot E2E con Supabase local (docs/backend/E2E_SUPABASE_LOCAL.md)
        _env("prueba", "http://127.0.0.1:54321", "postgresql://ce_app:x@127.0.0.1:54322/postgres", CE_AUTH_MODO="jwks"),
        # prueba de carga: proyecto de prueba en la dirección y base desechable en el mismo equipo
        _env("prueba", _url(REF_PROYECTO_PRUEBA), "postgresql://ce_app:x@localhost:5432/ce"),
        # instalación futura: un proyecto nuevo, o la base en un servidor de la Alcaldía
        _env("produccion", _url(OTRO), _bd(OTRO)),
        _env("produccion", _url(REF_PROYECTO_PRODUCCION), "postgresql://ce_app:x@bd.ejemplo.test:5432/ce"),
    ],
)
def test_configuraciones_legitimas(env: dict[str, str]) -> None:
    assert _problemas(env) == []


@pytest.mark.parametrize(
    ("env", "dice"),
    [
        (
            _env("produccion", _url(REF_PROYECTO_PRODUCCION), _bd(REF_PROYECTO_PRUEBA)),
            "proyectos de Supabase distintos",
        ),
        (_env("prueba", _url(REF_PROYECTO_PRUEBA), _bd(REF_PROYECTO_PRODUCCION)), "proyectos de Supabase distintos"),
        (_env("produccion", _url(OTRO), _bd("z" * 20)), "proyectos de Supabase distintos"),
        (
            _env("produccion", _url(OTRO), f"postgresql://ce_app:x@db.{'z' * 20}.supabase.co:5432/postgres"),
            "proyectos de Supabase distintos",
        ),
        (
            _env("produccion", _url(OTRO), f"postgresql://:x@{POOLER}?user=ce_app.{'z' * 20}"),
            "proyectos de Supabase distintos",
        ),
        (
            _env("prueba", _url(OTRO), f"postgresql://ce_app.{OTRO}:x@db.{'z' * 20}.supabase.co/postgres"),
            "nombra dos proyectos",
        ),
        (_env("prueba", _url(REF_PROYECTO_PRODUCCION)), "exige CE_ENTORNO=produccion"),
        (_env("desarrollo", "", _bd(REF_PROYECTO_PRODUCCION)), "exige CE_ENTORNO=produccion"),
        (
            _env("prueba", "", f"postgresql://ce_app.%58NERFQMJGUNQDDPWPOEP:x@{POOLER}"),  # codificado y en mayúsculas
            "exige CE_ENTORNO=produccion",
        ),
        (_env("produccion", _url(REF_PROYECTO_PRUEBA), _bd(REF_PROYECTO_PRUEBA)), "no admite el proyecto de prueba"),
        (_env("produccion", "", _bd(REF_PROYECTO_PRUEBA)), "no admite el proyecto de prueba"),
        (_env("prueba", "http://127.0.0.1:54321", _bd(REF_PROYECTO_PRUEBA)), "CE_SUPABASE_URL es local"),
        (
            _env("prueba", _url(OTRO), CE_AUTH_MODO="jwks", CE_AUTH_EMISOR=f"{_url('z' * 20)}/auth/v1"),
            "CE_AUTH_EMISOR es de un proyecto",
        ),
        (
            _env("prueba", _url(OTRO), CE_AUTH_MODO="jwks", CE_AUTH_JWKS_URL=f"{_url('z' * 20)}/auth/v1/jwks.json"),
            "CE_AUTH_JWKS_URL es de un proyecto",
        ),
    ],
)
def test_un_cruce_no_arranca(env: dict[str, str], dice: str) -> None:
    assert [p for p in _problemas(env) if dice in p]


@pytest.mark.parametrize(
    ("cadena", "dice"),
    [
        # el pooler también recibe el proyecto en las opciones: ce_app solo no dice de quién es la base
        (f"postgresql://ce_app:{CLAVE}@{POOLER}", "no dice de qué proyecto"),
        (
            f"postgresql://ce_app:{CLAVE}@{POOLER}?options=reference%3D{REF_PROYECTO_PRODUCCION}",
            "proyectos de Supabase",
        ),
        (f"{_bd(REF_PROYECTO_PRUEBA)}&options=reference%3D{REF_PROYECTO_PRODUCCION}", "nombra dos proyectos"),
        # sin servidor, asyncpg lo toma de PGHOST o de un archivo de servicios
        (f"postgresql://ce_app.{REF_PROYECTO_PRUEBA}:{CLAVE}@/postgres", "no se puede interpretar"),
        ("postgresql:///postgres?service=otro", "no se puede interpretar"),
        # contraseña con signos sin codificar: se leería otro servidor y asyncpg mostraría un trozo en su error
        *(
            (f"postgresql://ce_app.{REF_PROYECTO_PRUEBA}:{mala}@{POOLER}", "no se puede interpretar")
            for mala in (f"{CLAVE}/x", f"12/{CLAVE}", f"{CLAVE}#x", f"{CLAVE}?x=1", f"a@{CLAVE}", f"a@b:{CLAVE}", "a[b")
        ),
    ],
)
def test_una_cadena_dudosa_no_arranca_ni_muestra_la_clave(cadena: str, dice: str) -> None:
    problemas = _problemas(_env("prueba", _url(REF_PROYECTO_PRUEBA), cadena))  # revisa también que no salga la clave
    assert [p for p in problemas if dice in p]


@pytest.mark.parametrize(
    "cadena",
    [
        "postgresql://ce_app:x@[::1]:5432/ce?sslmode=disable",
        "postgresql://ce_app:x@localhost,127.0.0.1:5433/ce",
        "postgresql://ce_app:"
        + "a%40b%2Fc%23d"
        + "@127.0.0.1/ce",  # signos codificados: valen (en dos partes por la revisión de secretos)
        "postgresql:///ce?host=/run/postgresql&user=ce_app",
    ],
)
def test_cadenas_locales_que_siguen_valiendo(cadena: str) -> None:
    assert leer_destino(cadena).local
    assert _problemas(_env("prueba", "", cadena)) == []


def test_las_variables_de_hoy_con_espacios_y_barra_final() -> None:
    env = _env("prueba", f" {_url(REF_PROYECTO_PRUEBA)}/ ", f"  {_bd(REF_PROYECTO_PRUEBA)} \n", CE_AUTH_MODO=" jwks ")
    assert _problemas({**env, "CE_ENTORNO": " prueba ", "CE_ORIGENES_PERMITIDOS": f" {SITIO} "}) == []


def test_ninguna_combinacion_cruzada_de_sesiones_base_y_entorno_arranca() -> None:
    """Las 32 combinaciones de producción y prueba: solo arrancan las dos que no mezclan nada."""
    arrancan = []
    refs = (REF_PROYECTO_PRODUCCION, REF_PROYECTO_PRUEBA)
    for entorno, proyecto, base, emisor, jwks in product(("produccion", "prueba"), refs, refs, refs, refs):
        env = _env(
            entorno,
            _url(proyecto),
            _bd(base),
            CE_AUTH_MODO="jwks",
            CE_AUTH_EMISOR=f"{_url(emisor)}/auth/v1",
            CE_AUTH_JWKS_URL=f"{_url(jwks)}/auth/v1/.well-known/jwks.json",
        )
        if not _problemas(env):
            arrancan.append((entorno, {proyecto, base, emisor, jwks}))
    assert arrancan == [("produccion", {REF_PROYECTO_PRODUCCION}), ("prueba", {REF_PROYECTO_PRUEBA})]


@pytest.mark.parametrize("variable", ["CE_AUTH_EMISOR", "CE_AUTH_JWKS_URL"])
def test_el_otro_proyecto_se_reconoce_aunque_se_escriba_distinto(variable: str) -> None:
    """Con la base de producción, o con una base que no dice de qué proyecto es."""
    for base in (_bd(REF_PROYECTO_PRODUCCION), "postgresql://ce_app:x@bd.ejemplo.test/ce", ""):
        for otro in (
            _url(REF_PROYECTO_PRUEBA).upper(),
            _url(REF_PROYECTO_PRUEBA).replace("z", "%7a"),
            f"https://ejemplo.test/{REF_PROYECTO_PRUEBA}.supabase.co",
        ):
            env = _env("produccion", _url(REF_PROYECTO_PRODUCCION), base, CE_AUTH_MODO="jwks", **{variable: otro})
            assert any(variable in p and "distinto" in p for p in _problemas(env)), otro


@pytest.mark.parametrize("modo", ["disable", "allow", "prefer", "REQUIRE", "otro"])
def test_una_base_de_otro_equipo_sin_cifrar_no_arranca(modo: str) -> None:
    for entorno in ("desarrollo", "prueba", "produccion"):
        remota = f"postgresql://ce_app:{CLAVE}@bd.ejemplo.test/ce?sslmode={modo}"
        assert any("sin cifrar" in p for p in _problemas(_env(entorno, "", remota)))
    assert _problemas(_env("produccion", "", f"postgresql://ce_app:x@127.0.0.1/ce?sslmode={modo}")) == []


def test_una_cadena_que_no_se_puede_leer_se_explica_sin_mostrarla() -> None:
    for mala in (f"postgresql://ce_app:{CLAVE}@[::1/ce", f"postgresql://ce_app:{CLAVE}@h/ce?sslmode"):
        assert _problemas(_env("prueba", "", mala)) == ["CE_BD_URL no se puede interpretar; revise que esté completa"]


@pytest.mark.parametrize(
    ("servidor", "local"),
    [
        ("127.0.0.1:5432", True),
        ("localhost", True),
        ("[::1]:5432", True),
        ("%2Fvar%2Frun%2Fpostgresql", True),
        ("127.0.0.1,bd.ejemplo.test", False),  # uno de los dos es ajeno
        ("localhost.ejemplo.test", False),
        ("10.0.0.5", False),
    ],
)
def test_que_cuenta_como_el_mismo_equipo(servidor: str, local: bool) -> None:
    assert leer_destino(f"postgresql://ce_app:x@{servidor}/ce").local is local


@pytest.mark.parametrize(
    ("cadena", "ssl"),
    [
        ("postgresql://ce_app:x@bd.ejemplo.test/ce", "require"),
        (_bd(REF_PROYECTO_PRUEBA, ""), "require"),
        (_bd(REF_PROYECTO_PRUEBA, "?sslmode=verify-full"), None),  # manda lo que dice la cadena, más estricto
        ("postgresql://ce_app:x@127.0.0.1:5432/ce", None),
    ],
)
def test_el_pool_exige_cifrado_si_la_cadena_no_dice_nada(
    monkeypatch: pytest.MonkeyPatch, cadena: str, ssl: str | None
) -> None:
    recibido: dict[str, Any] = {}

    async def falso(dsn: str, **opciones: Any) -> object:
        recibido.update(opciones, dsn=dsn)
        return object()

    monkeypatch.setattr(asyncpg, "create_pool", falso)
    asyncio.run(bd.crear_pool(cadena))
    assert (recibido["dsn"], recibido["ssl"]) == (cadena, ssl)


def test_el_pool_rechaza_una_cadena_sin_cifrar_pasada_a_mano() -> None:
    with pytest.raises(bd.ConexionNoPermitida, match="cifrada"):
        asyncio.run(bd.crear_pool("postgresql://ce_app:x@bd.ejemplo.test/ce?sslmode=prefer"))


def test_un_servidor_remoto_sin_cifrado_se_rechaza_de_verdad(monkeypatch: pytest.MonkeyPatch) -> None:
    """Con un servidor de verdad que contesta «no tengo cifrado» (``N``): no se le envía ni el usuario."""

    async def caso() -> list[bytes]:
        llegaron: list[bytes] = []

        async def atender(lector: asyncio.StreamReader, escritor: asyncio.StreamWriter) -> None:
            llegaron.append(await lector.readexactly(8))  # SSLRequest
            escritor.write(b"N")
            await escritor.drain()
            llegaron.append(await lector.read())
            escritor.close()

        servidor = await asyncio.start_server(atender, "127.0.0.1", 0)
        puerto = servidor.sockets[0].getsockname()[1]
        monkeypatch.setattr("control_entes.core.destino_bd._es_este_equipo", lambda _: False)
        with pytest.raises(ConnectionError):
            await bd.crear_pool(f"postgresql://ce_app:x@127.0.0.1:{puerto}/ce")
        servidor.close()
        await asyncio.sleep(0.1)
        return llegaron

    pedido, resto = asyncio.run(caso())
    assert pedido.hex() == "0000000804d2162f"
    assert resto == b""
