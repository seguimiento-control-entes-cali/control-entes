"""B-51: las DOS bases gemelas de la comparación, en el PostgreSQL desechable del runner.

* ``a`` la usa el camino directo (PostgREST y Storage, como la 3.0 de hoy);
* ``b`` la usa el backend (``ce_app``) y otro Storage igual.

Las dos son copias exactas (``create database … template``) de un mismo molde: mismos ids, mismas horas y misma cadena
de auditoría. Cada operación se hace una vez en cada lado, así que un camino nunca ve lo que escribió el otro y se puede
comparar también el EFECTO (qué filas cambiaron, auditoría incluida).

El molde se arma en el orden real de un proyecto de Supabase: roles y permisos por defecto de ``public`` → esquemas
simulados (``tests/integracion/supabase_simulado.sql``, sin sus tablas de Storage) → migraciones del Storage REAL (las
corre su contenedor) → ``supabase/00_instalar_todo.sql`` → datos ficticios.

``auth.uid()`` y ``auth.jwt()``: la simulación del repositorio lee ``request.jwt.claim.sub``, que PostgREST ya no
escribe; aquí se reemplazan por la definición de Supabase, que lee también ``request.jwt.claims`` (la que reciben los
dos caminos).

«Hoy» FIJO durante toda la corrida (H-1 de docs/backend/VALIDACION_PR_266.md §8): los dos caminos piden la fecha a SU
base con ``public.hoy_colombia()`` (``22_fecha_colombia.sql:61-62``, que lee ``now()``), cada uno en su instante y en
paralelo (``Promise.all`` en ``correr`` de ``frontend/pruebas/paridad/ejecutar.ts``). Si la corrida cruza la medianoche
de Colombia (05:00 UTC), un lado calcula los estados «a hoy» con un día y el otro con el siguiente (``hoy`` y ``ret``
distintos en ``historico.radicados``; también los ``dias_restantes`` de ``v_requerimientos``). Por eso, justo después
del instalador, el molde reemplaza ``hoy_colombia()`` por una fecha constante (la de Colombia al armar el molde, o la de
``CE_PARIDAD_HOY``) y las dos gemelas la heredan: un dato de entrada igual en los dos lados, como los datos ficticios.
No cambia la aplicación ni Supabase: solo estas bases desechables del runner.
"""

from __future__ import annotations

import json
import os
import secrets
from dataclasses import dataclass, field
from datetime import date
from pathlib import Path
from typing import Any, Final

import asyncpg

from tests.carga.preparar_local import VOLUMEN_SQL
from tests.integracion.preparar_bd import INSTALADOR, SUPABASE_SIMULADO, Cuenta, _datos_ficticios, url_para

SEMILLA_SQL: Final = Path(__file__).with_name("semilla.sql")
CLAVE_SERVICIOS: Final = "prueba-ficticia"  # la del contenedor de PostgreSQL, que muere con el trabajo

# Cuentas propias de la comparación, además de las siete de preparar_bd (tests/integracion/preparar_bd.py).
# Cuatro administradores: el backend limita la frecuencia por usuario (verificar, cargar y respaldar).
CUENTAS_EXTRA: Final[dict[str, tuple[str, str, str | None, bool, bool]]] = {
    "admin2": ("00000000-0000-4000-8000-0000000000e1", "admin", None, True, True),
    "admin3": ("00000000-0000-4000-8000-0000000000e2", "admin", None, True, True),
    "ci2": ("00000000-0000-4000-8000-0000000000e3", "control_interno", None, True, True),
    "enlB": ("00000000-0000-4000-8000-0000000000e4", "enlace", "B", True, False),
    "sinDep": ("00000000-0000-4000-8000-0000000000e5", "enlace", None, True, False),
}

ROLES_SQL: Final = """
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin noinherit; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin noinherit; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then
    create role service_role nologin noinherit bypassrls; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticator') then
    create role authenticator login noinherit; end if;
end $$;
grant anon, authenticated, service_role to authenticator;
-- Permisos que Supabase da por defecto sobre lo que se crea en public (tests/cuentas-nuevas-45.test.mjs:63)
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
"""

AUTH_REAL_SQL: Final = """
create or replace function auth.uid() returns uuid language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claim.sub', true), ''),
                  (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'))::uuid $$;
create or replace function auth.jwt() returns jsonb language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claim', true), ''),
                  nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
"""

VAR_HOY: Final = "CE_PARIDAD_HOY"  # opcional, AAAA-MM-DD: repetir la comparación en una fecha dada

# Misma firma, volatilidad y search_path que la del 22 (22_fecha_colombia.sql:61-62); «create or replace» conserva el
# dueño y los permisos (22_fecha_colombia.sql:64-65). Solo cambia de dónde sale la fecha.
HOY_FIJO_SQL: Final = (
    "create or replace function public.hoy_colombia() returns date language sql stable set search_path = '' "
    "as $$ select date '{hoy}' $$"
)


def _fecha(valor: str) -> str:
    """``valor`` si es exactamente una fecha AAAA-MM-DD; si no, detiene la corrida (nada más llega a la orden SQL)."""
    try:
        # fromisoformat acepta también «20261227» y «2026-W52-1» (semana ISO): solo vale si vuelve igual a lo escrito
        if date.fromisoformat(valor).isoformat() == valor:
            return valor
    except ValueError:
        pass
    raise RuntimeError(f"La fecha de la corrida debe ser AAAA-MM-DD; llegó {valor!r} ({VAR_HOY}).")


def hoy_pedido(entorno: dict[str, str] | None = None) -> str | None:
    """La fecha de ``CE_PARIDAD_HOY`` o ``None`` si no se indicó."""
    valor = (os.environ if entorno is None else entorno).get(VAR_HOY, "").strip()
    return _fecha(valor) if valor else None


async def fijar_hoy(con: asyncpg.Connection[asyncpg.Record], hoy: str | None = None) -> str:
    """Deja ``public.hoy_colombia()`` en una fecha constante y la devuelve: ``hoy`` si se indicó; si no, la fecha de
    Colombia en este instante (``public.fecha_colombia(now())``, la misma cuenta del 22)."""
    valor = _fecha(hoy or str(await con.fetchval("select public.fecha_colombia(now())::text")))
    await con.execute(HOY_FIJO_SQL.format(hoy=valor))
    return valor


@dataclass(slots=True)
class Gemelas:
    servidor: str  # URL de administrador al servidor
    molde: str
    a: str
    b: str
    cuentas: dict[str, Cuenta] = field(default_factory=dict)
    dependencias: dict[str, int] = field(default_factory=dict)
    nombres: dict[str, str] = field(default_factory=dict)
    ente: int = 0
    hoy: str = ""  # la fecha fija de la corrida (fijar_hoy)
    url_app_b: str = field(default="", repr=False)

    def url(self, nombre: str) -> str:
        return url_para(self.servidor, nombre)


_STORAGE = ("create table storage.", "alter table storage.", "grant select, insert, update, delete on storage.")


def _esquemas_sin_storage() -> str:
    """``supabase_simulado.sql`` sin las cuatro sentencias de las tablas de Storage (las crea el Storage real)."""
    lineas = SUPABASE_SIMULADO.read_text(encoding="utf-8").splitlines()
    quedan = [x for x in lineas if not x.startswith(_STORAGE)]
    if len(lineas) - len(quedan) != 4:
        raise RuntimeError("supabase_simulado.sql cambió: revise qué líneas crean las tablas de Storage.")
    return "\n".join(quedan)


async def crear_molde(servidor: str) -> Gemelas:
    """Paso 1: base vacía con roles y esquemas. Después corre el Storage real (sus migraciones) y sigue ``llenar``."""
    sello = secrets.token_hex(4)
    g = Gemelas(servidor, f"ce_molde_{sello}", f"ce_directo_{sello}", f"ce_api_{sello}")
    con = await asyncpg.connect(servidor)
    try:
        await con.execute(f'create database "{g.molde}"')  # nombre generado aquí, sin entrada externa
    finally:
        await con.close()
    con = await asyncpg.connect(g.url(g.molde))
    try:
        await con.execute(ROLES_SQL)
        await con.execute(f"alter role authenticator password '{CLAVE_SERVICIOS}'")
        await con.execute(_esquemas_sin_storage())
        await con.execute(AUTH_REAL_SQL)
    finally:
        await con.close()
    return g


async def llenar(g: Gemelas) -> None:
    """Paso 2: instalador, volumen y datos ficticios; después las dos copias."""
    con = await asyncpg.connect(g.url(g.molde), timeout=60)
    try:
        await con.execute(INSTALADOR.read_text(encoding="utf-8"))
        # Antes de los datos: lo que dependa de «hoy» (valores por defecto, semilla) usa ya la fecha de la corrida
        g.hoy = await fijar_hoy(con, hoy_pedido())
        # Los grants de Supabase sobre storage.objects los puso la migración del Storage; la RLS decide las filas
        await con.execute("select set_config('ce_carga.factor', '1', false)")
        await con.execute(VOLUMEN_SQL.read_text(encoding="utf-8"))
        g.cuentas = await _datos_ficticios(con)
        deps = await con.fetch("select id, nombre from public.dependencias order by id limit 2")
        g.dependencias = {letra: int(f["id"]) for letra, f in zip("AB", deps, strict=True)}
        g.nombres = {letra: str(f["nombre"]) for letra, f in zip("AB", deps, strict=True)}
        g.ente = int(await con.fetchval("select min(id) from public.entes"))
        for clave, (uid, rol, letra, activo, factor) in CUENTAS_EXTRA.items():
            dep = g.dependencias[letra] if letra else None
            correo = f"{clave.lower()}.ficticio@ficticio.test"
            await con.execute("insert into auth.users (id, email) values ($1::uuid, $2)", uid, correo)
            await con.execute(
                "update public.profiles set rol = $2, dependencia_id = $3, activo = $4 where id = $1::uuid",
                uid,
                rol,
                dep,
                activo,
            )
            if factor:
                await con.execute("insert into auth.mfa_factors (user_id, status) values ($1::uuid, 'verified')", uid)
            g.cuentas[clave] = Cuenta(clave, uid, rol, dep, activo)
        await con.execute(SEMILLA_SQL.read_text(encoding="utf-8"))
        clave = secrets.token_urlsafe(24)  # aleatoria, solo en memoria
        await con.execute(await con.fetchval("select format('alter role ce_app password %L', $1::text)", clave))
    finally:
        await con.close()
    servidor = await asyncpg.connect(g.servidor)
    try:
        for copia in (g.a, g.b):
            await servidor.execute(f'create database "{copia}" template "{g.molde}"')
            # 'alter role … in database' no existe en el instalador: las copias heredan todo del molde
    finally:
        await servidor.close()
    g.url_app_b = url_para(g.servidor, g.b, "ce_app", clave)


# --- Efecto en la base ------------------------------------------------------------------------------------------------

_TABLAS_SQL: Final = """
select n.nspname || '.' || c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
 where c.relkind = 'r' and (n.nspname = 'public' or (n.nspname = 'storage' and c.relname = 'objects')) order by 1"""
_SECUENCIAS_SQL: Final = (
    "select schemaname || '.' || quote_ident(sequencename) from pg_sequences where schemaname = 'public'"
)


class Testigo:
    """Mira una de las dos bases después de cada operación y dice qué filas aparecieron, cambiaron o se fueron."""

    def __init__(self, url: str) -> None:
        self._url = url
        self._con: asyncpg.Connection[asyncpg.Record] | None = None
        self._firmas: dict[str, str] = {}
        self._filas: dict[str, dict[str, str]] = {}
        self._tablas: list[str] = []
        self._llaves: dict[str, list[str]] = {}

    @property
    def con(self) -> asyncpg.Connection[asyncpg.Record]:
        if self._con is None:
            raise RuntimeError("Testigo sin abrir")
        return self._con

    async def abrir(self) -> None:
        self._con = await asyncpg.connect(self._url)
        self._tablas = [str(f[0]) for f in await self.con.fetch(_TABLAS_SQL)]
        for t in self._tablas:
            self._llaves[t] = [
                str(f[0])
                for f in await self.con.fetch(
                    "select a.attname from pg_index i join pg_attribute a on a.attrelid = i.indrelid "
                    "and a.attnum = any(i.indkey) where i.indrelid = $1::regclass and i.indisprimary order by 1",
                    t,
                )
            ]
        await self.cambios()

    async def cerrar(self) -> None:
        if self._con is not None:
            await self._con.close()

    async def cambios(self) -> dict[str, dict[str, Any]]:
        """Cambios desde la llamada anterior: ``{tabla: {nuevas, cambiadas: [{antes, despues}], borradas}}``."""
        firma = " union all ".join(  # nombres del catálogo, no de fuera
            f"select '{t}' as t, count(*) || ':' || coalesce(sum(hashtextextended(x::text, 0)), 0) as f from {t} x"
            for t in self._tablas
        )
        firmas = {str(r["t"]): str(r["f"]) for r in await self.con.fetch(firma)}
        salida: dict[str, dict[str, Any]] = {}
        for t, f in firmas.items():
            if self._firmas.get(t) == f:
                continue
            filas: dict[str, str] = {}
            for r in await self.con.fetch(f"select to_jsonb(x)::text as j from {t} x"):
                fila = json.loads(str(r["j"]))
                filas["|".join(str(fila[k]) for k in self._llaves[t]) or str(r["j"])] = str(r["j"])
            antes = self._filas.get(t, {})
            if self._firmas:
                salida[t] = {
                    "nuevas": [json.loads(j) for k, j in filas.items() if k not in antes],
                    "cambiadas": [
                        {"antes": json.loads(antes[k]), "despues": json.loads(j)}
                        for k, j in filas.items()
                        if k in antes and antes[k] != j
                    ],
                    "borradas": [json.loads(j) for k, j in antes.items() if k not in filas],
                }
            self._filas[t] = filas
            self._firmas[t] = f
        return salida

    async def ejecutar(self, sql: str) -> None:
        """Preparación IGUAL en las dos bases (p. ej. más de 1000 filas); no cuenta como efecto de ningún camino."""
        await self.con.execute(sql)
        await self.cambios()


async def igualar_secuencias(a: Testigo, b: Testigo) -> None:
    """Los contadores de ``public`` quedan iguales en las dos bases. Un intento rechazado gasta un número de la
    secuencia solo si llegó a la base; sin esto, un hueco (que no es una diferencia para nadie) correría todos los
    números que siguen."""
    nombres = [str(f[0]) for f in await a.con.fetch(_SECUENCIAS_SQL)]
    for s in nombres:
        va = await a.con.fetchrow(f"select last_value, is_called from {s}")
        vb = await b.con.fetchrow(f"select last_value, is_called from {s}")
        assert va is not None
        assert vb is not None
        if tuple(va) == tuple(vb):
            continue
        mayor = max(int(va["last_value"]), int(vb["last_value"]))
        for t in (a, b):
            await t.con.execute("select setval($1::regclass, $2, true)", s, mayor)
