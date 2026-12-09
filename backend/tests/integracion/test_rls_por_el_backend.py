"""B-27: la RLS a través del backend. Repite, una por una, las verificaciones de ``tests/rls.test.mjs`` (PGlite), pero
actuando como lo hace el backend: conexión como ``ce_app`` y CADA operación dentro de ``core/contexto_bd.py``
(``contexto_de_usuario``: claims y ``auth.uid()`` locales a la transacción, ``set local role authenticated`` y
verificación de identidad, aquí después de cada sentencia).

Diferencias con ``rls.test.mjs``, todas a propósito:

* la base es la misma (``preparar_bd.crear_plantilla_rls``: mismas cuentas, mismos datos, sin factores de dos pasos),
  pero PostgreSQL 17 real en lugar de PGlite;
* «anon»: el backend NUNCA usa el rol ``anon`` (sin sesión responde 401 antes de tocar la base, B-26). Lo que se prueba
  aquí es la conexión de ``ce_app`` SIN contexto de usuario: la base debe negar el permiso o no devolver filas. El rol
  ``anon`` en sí sigue cubierto por ``rls.test.mjs``;
* flujos de planes (secciones 4 y 5): en el JS todos los pasos van en UNA transacción con puntos de guardado; aquí
  cada paso es su propia transacción confirmada (como cada petición al backend), sobre una COPIA propia de la base;
  un paso que falla se deshace solo, igual que el ``rollback to savepoint`` del JS. La comprobación final de la
  sección 4 («los hallazgos existentes quedan validados») se hace ANTES del flujo: en el JS se hace tras deshacerlo,
  o sea sobre el mismo estado inicial;
* la lista blanca de SQL va apagada (``revisar_sql=False``): estas sentencias son las de la prueba, no las de los
  módulos; la barrera que se prueba es la de la base (la lista blanca tiene sus propias pruebas).

Cada sección cuenta sus verificaciones y compara el total con el del JS (número de ``ok()`` de cada sección).
"""

from __future__ import annotations

import json
import re
from collections.abc import AsyncIterator, Iterator, Sequence
from contextlib import asynccontextmanager
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from typing import Any

import asyncpg
import pytest

from control_entes.core.bd import crear_pool
from control_entes.core.contexto_bd import contexto_de_usuario
from control_entes.core.sesion import Aal, Sesion
from tests.integracion.preparar_bd import (
    BaseDePrueba,
    CopiaRls,
    PlantillaRls,
    borrar_base_rls,
    copiar_plantilla_rls,
    crear_plantilla_rls,
)

pytestmark = pytest.mark.anyio

# Verificaciones de cada sección en tests/rls.test.mjs (contadas en el archivo: una por cada ``ok()`` ejecutado).
TOTAL_JS = {
    1: 72,
    2: 12,
    3: 11,
    4: 32,
    5: 18,
    6: 21,
    7: 7,
}  # suma 173: las 172 anotadas en docs/backend/AUDITORIA_DATIC.md:172 + 1 del script 39 (cierre sin PDF, sección 3)

ANON = "anon"  # en este archivo: ce_app SIN contexto de usuario (ver el encabezado)


# ---- Fixtures -----------------------------------------------------------------------------------------------------


@pytest.fixture(scope="session")
def plantilla(base: BaseDePrueba) -> Iterator[PlantillaRls]:
    p = crear_plantilla_rls(base)
    try:
        yield p
    finally:
        borrar_base_rls(p.url_admin_servidor, p.nombre)


@pytest.fixture(scope="module")
def copia_compartida(plantilla: PlantillaRls) -> Iterator[CopiaRls]:
    """Secciones 1, 2, 3, 6 y 7: cada operación se DESHACE, así que pueden compartir una copia."""
    c = copiar_plantilla_rls(plantilla)
    try:
        yield c
    finally:
        borrar_base_rls(plantilla.url_admin_servidor, c.nombre)


@pytest.fixture
def copia_propia(plantilla: PlantillaRls) -> Iterator[CopiaRls]:
    """Secciones 4 y 5: cada paso se CONFIRMA, así que cada flujo trabaja sobre su propia copia."""
    c = copiar_plantilla_rls(plantilla)
    try:
        yield c
    finally:
        borrar_base_rls(plantilla.url_admin_servidor, c.nombre)


@asynccontextmanager
async def pool_de(copia: CopiaRls) -> AsyncIterator[asyncpg.Pool[asyncpg.Record]]:
    p = await crear_pool(copia.url_app, min_size=1, max_size=1)
    try:
        yield p
    finally:
        await p.close()


# ---- Ayudantes: actuar como una cuenta A TRAVÉS del contexto del backend ------------------------------------------


@dataclass
class Resultado:
    filas: list[dict[str, Any]] | None = None
    cambiadas: int = 0
    error: str | None = None

    def n(self) -> Any:
        """``r.filas?.[0]?.n`` del JS."""
        return self.filas[0].get("n") if self.filas else None


class _Deshacer(Exception):
    """Sale del contexto con error para que la transacción se deshaga (como el ``rollback`` del ``como`` del JS)."""


def _es_consulta(sql: str) -> bool:
    return sql.lstrip().lower().startswith("select")


async def como(
    pool: asyncpg.Pool[asyncpg.Record],
    plantilla: PlantillaRls,
    quien: str,
    sql: str,
    params: Sequence[object] = (),
    aal: Aal = "aal2",
    *,
    confirmar: bool = False,
) -> Resultado:
    """``como(quien, sql, params, aal)`` de ``rls.test.mjs:85-101``, por ``contexto_de_usuario``."""
    if quien == ANON:
        return await sin_contexto(pool, sql)
    sesion = Sesion(sub=plantilla.cuentas[quien].id, aal=aal, vence=datetime.now(UTC) + timedelta(hours=1))
    resultado = Resultado()
    try:
        async with contexto_de_usuario(pool, sesion, verificar_cada_sentencia=True, revisar_sql=False) as bd:
            if _es_consulta(sql):
                resultado.filas = [dict(f) for f in await bd.fetch(sql, *params)]
            else:
                estado = await bd.execute(sql, *params)
                resultado.cambiadas = int(estado.rsplit(" ", 1)[-1])
            if not confirmar:
                raise _Deshacer
    except _Deshacer:
        pass
    except asyncpg.PostgresError as exc:
        return Resultado(error=str(exc))
    return resultado


async def sin_contexto(pool: asyncpg.Pool[asyncpg.Record], sql: str) -> Resultado:
    """La conexión de ``ce_app`` tal cual, sin usuario (lo que haría el backend si se saltara el contexto)."""
    async with pool.acquire() as con:
        try:
            async with con.transaction(readonly=True):
                filas = await con.fetch(sql)  # sql-literal-ok (pruebas)
        except asyncpg.PostgresError as exc:
            return Resultado(error=str(exc))
    return Resultado(filas=[dict(f) for f in filas])


@dataclass
class Cuenta:
    """Junta las verificaciones de una sección: cuántas se hicieron y cuáles fallaron (todas se ven a la vez)."""

    hechas: int = 0
    fallas: list[str] = field(default_factory=list)

    def ok(self, condicion: bool, mensaje: str) -> None:
        self.hechas += 1
        if not condicion:
            self.fallas.append(mensaje)

    def igual(self, real: object, esperado: object, mensaje: str) -> None:
        self.ok(real == esperado, f"{mensaje}: esperaba {esperado!r}, obtuvo {real!r}")

    def cerrar(self, seccion: int) -> None:
        assert self.fallas == [], f"sección {seccion}: " + " | ".join(self.fallas)
        assert self.hechas == TOTAL_JS[seccion], (
            f"sección {seccion}: {self.hechas} verificaciones, el JS tiene {TOTAL_JS[seccion]}"
        )


def _tiene(r: Resultado, patron: str | None, flags: int = 0) -> bool:
    return r.error is not None and (patron is None or re.search(patron, r.error, flags) is not None)


# ---- 1. Qué ve cada rol (rls.test.mjs:113-132) --------------------------------------------------------------------


async def test_seccion_1_que_ve_cada_rol(plantilla: PlantillaRls, copia_compartida: CopiaRls) -> None:
    v = Cuenta()
    async with pool_de(copia_compartida) as pool:

        async def cuenta(quien: str, tabla: str) -> object:
            r = await como(pool, plantilla, quien, f"select count(*)::int as n from public.{tabla}")
            return "sin permiso" if r.error else r.n()

        async def matriz(tabla: str, esperado: dict[str, int]) -> None:
            for quien, n0 in esperado.items():
                v.igual(await cuenta(quien, tabla), n0, f"{tabla}: {quien}")

        todos2 = {"admin": 2, "alcalde": 2, "ci": 2, "secA": 1, "enlA": 1, "secB": 1, "inactivo": 0}
        for tabla in (
            "requerimientos",
            "v_requerimientos",  # la vista respeta los permisos de quien consulta (security_invoker)
            "historico_requerimientos",
            "directorio",
            "pm_acciones",
            "pm_avances",
            "pm_hallazgos",
        ):
            await matriz(tabla, todos2)
        await matriz("pm_planes", {"admin": 1, "alcalde": 1, "ci": 1, "secA": 1, "secB": 1, "inactivo": 0})
        await matriz("profiles", {"admin": 7, "alcalde": 7, "ci": 7, "secA": 1, "enlA": 1, "inactivo": 1})
        await matriz("pm_avisos", {"admin": 1, "ci": 1, "alcalde": 0, "secA": 0, "inactivo": 0})
        a, s, i = [await cuenta(q, "audit_log") for q in ("admin", "secA", "inactivo")]
        v.ok(isinstance(a, int) and a > 0 and s == 0 and i == 0, f"audit_log: admin {a}, secretario {s}, inactivo {i}")
        for t in ("requerimientos", "audit_log", "profiles", "pm_acciones", "config"):
            r = await como(pool, plantilla, ANON, f"select count(*)::int as n from public.{t}")
            v.ok(r.error is not None or r.n() == 0, f"ce_app sin usuario no debe ver {t}: {r}")
    v.cerrar(1)


# ---- 2. Qué puede cambiar cada rol (rls.test.mjs:134-159) ---------------------------------------------------------


async def test_seccion_2_que_puede_cambiar_cada_rol(plantilla: PlantillaRls, copia_compartida: CopiaRls) -> None:
    v = Cuenta()
    dep, ente, secA = plantilla.dependencias, plantilla.ente, plantilla.cuentas["secA"].id
    async with pool_de(copia_compartida) as pool:

        async def c(quien: str, sql: str, params: Sequence[object] = ()) -> Resultado:
            return await como(pool, plantilla, quien, sql, params)

        config = "update public.config set dias_rojo = 9 where id = 1"
        v.igual((await c("secA", config)).cambiadas, 0, "un secretario no cambia la configuración")
        v.igual((await c("admin", config)).cambiadas, 1, "el Super administrador cambia la configuración")
        r = await c("secA", "update public.profiles set rol = 'admin' where id = $1", [secA])
        v.igual(r.cambiadas, 0, "un secretario no se cambia el rol")

        def req(i: int) -> str:
            return (
                "insert into public.requerimientos (radicado, vigencia, ente_id, dependencia_id, asunto,"
                f" fecha_radicacion, fecha_limite) values ('2026EE0000020{i}', 2026, {ente}, $1, 'PRUEBA · nuevo',"
                " '2026-10-01', '2026-10-22')"
            )

        r = await c("enlA", req(1), [dep["A"]])
        v.ok(r.error is None, f"el enlace crea en su dependencia: {r.error}")
        v.ok((await c("enlA", req(2), [dep["B"]])).error is not None, "el enlace no crea en otra dependencia")
        v.ok((await c("secA", req(3), [dep["A"]])).error is not None, "el secretario no crea requerimientos")
        r = await c(
            "secA", "update public.requerimientos set asunto = 'cambiado' where dependencia_id = $1", [dep["A"]]
        )
        v.igual(r.cambiadas, 0, "el secretario no cambia requerimientos")
        v.ok((await c("admin", "delete from public.requerimientos")).error is not None, "nadie borra requerimientos")
        v.igual(
            (await c("secA", "update public.pm_planes set observaciones = 'x'")).cambiadas, 0, "secretario y planes"
        )
        v.igual(
            (await c("ci", "update public.pm_planes set observaciones = 'x'")).cambiadas, 1, "Control Interno y planes"
        )
        v.ok((await c("admin", "delete from public.audit_log")).error is not None, "nadie borra la auditoría")
        r = await c(
            "admin",
            "insert into public.pm_avisos (accion_id, tipo, fecha_fin)"
            " values ('00000000-0000-4000-8000-0000000000d2', 'previo', '2026-12-31')",
        )
        v.ok(r.error is not None, "solo la función del servidor registra avisos")
    v.cerrar(2)


# ---- 3. Funciones (rls.test.mjs:161-184) --------------------------------------------------------------------------


async def test_seccion_3_funciones(
    plantilla: PlantillaRls, copia_compartida: CopiaRls, conexion_admin_copia: asyncpg.Connection[asyncpg.Record]
) -> None:
    v = Cuenta()
    dep = plantilla.dependencias
    id_a = await conexion_admin_copia.fetchval(
        "select id from public.requerimientos where dependencia_id = $1 limit 1", dep["A"]
    )
    async with pool_de(copia_compartida) as pool:

        async def c(quien: str, sql: str, params: Sequence[object] = (), aal: Aal = "aal2") -> Resultado:
            return await como(pool, plantilla, quien, sql, params, aal)

        r = await c("admin", "select public.respaldo_lote('config', 'id', 0, 1)")
        v.ok(r.error is not None, "la app no puede leer la copia completa")
        # Script 39 (H10): el cierre exige el PDF del soporte (ruta que empieza por la vigencia y huella SHA-256).
        hash_ = "a" * 64  # huella ficticia, igual que en el JS (va como parámetro, no pegada al texto)
        # Script 47: el PDF tiene que haberlo subido la misma cuenta (owner de storage.objects) y tener el formato de la
        # app (<vigencia>/<radicado>_<hora>.pdf). Preparación con la conexión de administración, como en rls.test.mjs.
        ruta = "2026/soporte_1765000000000.pdf"
        await conexion_admin_copia.execute(
            "insert into storage.objects (bucket_id, name, owner) values ('soportes', $1, $2::text::uuid)",
            ruta,
            str(plantilla.cuentas["secA"].id),
        )
        cerrar = f"select public.cerrar_requerimiento($1, '2026111000000001', '2026-10-05', '{ruta}', $2)"
        r = await c("secB", cerrar, [id_a, hash_])
        v.ok(_tiene(r, "otra dependencia"), f"un secretario no cierra requerimientos de otra dependencia: {r}")
        sin_pdf = "select public.cerrar_requerimiento($1, '2026111000000001', '2026-10-05')"
        r = await c("secA", sin_pdf, [id_a])
        v.ok(_tiene(r, "Adjunta el soporte en PDF"), f"sin el PDF no se cierra (script 39, H10): {r}")
        r = await c("secA", cerrar, [id_a, hash_])
        v.ok(r.error is None, f"el secretario sí cierra los de su dependencia: {r.error}")
        v.ok((await c("inactivo", "select * from public.verificar_cadena_auditoria()")).error is not None, "inactivo")
        r = await c("admin", "select ok from public.verificar_cadena_auditoria()")
        v.igual(r.filas[0]["ok"] if r.filas else r.error, True, "la cadena verifica")
        r = await c("admin", "select public.current_rol() as r", aal="aal1")
        v.igual(r.filas[0]["r"] if r.filas else r.error, None, "admin sin código: sin rol")
        r = await c("admin", "update public.config set dias_rojo = 9 where id = 1", aal="aal1")
        v.igual(r.cambiadas, 0, "admin sin código no cambia la configuración")
        r = await c("admin", "select count(*)::int as n from public.profiles", aal="aal1")
        v.igual(r.n(), 1, "admin sin código solo ve su propio perfil")
        r = await c("admin", "select public.current_rol() as r")
        v.igual(r.filas[0]["r"] if r.filas else r.error, "admin", "admin con código: rol admin")
        r = await c("ci", "select public.current_rol() as r", aal="aal1")
        v.igual(r.filas[0]["r"] if r.filas else r.error, "control_interno", "CI sin verificación conserva su rol")
    v.cerrar(3)


@pytest.fixture
async def conexion_admin_copia(copia_compartida: CopiaRls) -> AsyncIterator[asyncpg.Connection[asyncpg.Record]]:
    """Solo para preparar (leer un id o dejar un PDF ficticio «subido»), como ``db.query`` sin rol en el JS; nunca para
    las verificaciones."""
    con = await asyncpg.connect(copia_compartida.url_admin)
    try:
        yield con
    finally:
        await con.close()


# ---- 4. Planes: quién hace qué, script 28 (rls.test.mjs:183-285) --------------------------------------------------


async def _flujo(
    pool: asyncpg.Pool[asyncpg.Record], plantilla: PlantillaRls, pasos: Sequence[tuple[str, str, Sequence[object]]]
) -> list[Resultado]:
    """Cada paso, su propia transacción CONFIRMADA por el contexto del backend (un paso con error se deshace solo)."""
    return [await como(pool, plantilla, quien, sql, params, confirmar=True) for quien, sql, params in pasos]


async def test_seccion_4_planes_quien_hace_que(plantilla: PlantillaRls, copia_propia: CopiaRls) -> None:
    v = Cuenta()
    dep = plantilla.dependencias
    p, h = "00000000-0000-4000-8000-0000000000e1", "00000000-0000-4000-8000-0000000000e2"
    e4 = "00000000-0000-4000-8000-0000000000e4"

    # rls.test.mjs:283-284 (se mide tras deshacer el flujo, o sea sobre el estado inicial: aquí, antes del flujo)
    con = await asyncpg.connect(copia_propia.url_admin)
    try:
        viejos = await con.fetchval(
            "select count(*)::int from public.pm_hallazgos where formulacion_estado <> 'validado'"
        )
    finally:
        await con.close()

    def acc(id_: str) -> tuple[str, Sequence[object]]:
        return (
            "insert into public.pm_acciones (id, plan_id, hallazgo_id, dependencia_id, accion, fecha_inicio, fecha_fin)"
            " values ($1, $2, $3, $4, 'PRUEBA · acción formulada', '2026-12-01', '2027-06-30')",
            [id_, p, h, dep["A"]],
        )

    est: tuple[str, Sequence[object]] = ("select formulacion_estado as e from public.pm_hallazgos where id = $1", [h])
    pasos: list[tuple[str, str, Sequence[object]]] = [
        # Script 39 (H5): el plan y sus hallazgos los crea Control Interno (o el Super administrador), no la dependencia.
        (
            "ci",
            "insert into public.pm_planes (id, formato, contraloria, ejercicio, fecha_suscripcion, numero_informe, estado)"
            " values ($1, 'PM_01_CGSC', 'Contraloría ficticia', 'PRUEBA · plan cargado por Control Interno',"
            " '2026-11-01', 'INF-77', 'formulacion')",
            [p],
        ),  # 0
        ("ci", "select estado from public.pm_planes where id = $1", [p]),  # 1
        (
            "ci",
            "insert into public.pm_hallazgos (id, plan_id, numero, descripcion, dependencia_id)"
            " values ($1, $2, '1', 'PRUEBA · hallazgo de A', $3)",
            [h, p, dep["A"]],
        ),  # 2
        (
            "secA",
            "insert into public.pm_hallazgos (plan_id, numero, descripcion, dependencia_id)"
            " values ($1, '2', 'PRUEBA · hallazgo ajeno', $2)",
            [p, dep["B"]],
        ),  # 3
        ("secA", *est),  # 4
        ("ci", "update public.pm_hallazgos set causa_raiz = 'Control Interno no formula' where id = $1", [h]),  # 5
        ("ci", *acc("00000000-0000-4000-8000-0000000000e3")),  # 6
        ("secA", "select public.pm_enviar_formulacion($1)", [h]),  # 7
        (
            "secA",
            "update public.pm_hallazgos set causa_metodo = 'cinco_porques',"
            " causa_raiz = 'Falta de lista de chequeo en la supervisión',"
            ' causa_detalle = \'{"cinco_porques":[{"problema":"Publicación tardía","porques":["a","b","c","d","e"],'
            '"resultado":"Falta lista de chequeo"}]}\' where id = $1',
            [h],
        ),  # 8
        ("secA", *acc(e4)),  # 9
        ("secA", "update public.pm_hallazgos set formulacion_estado = 'validado' where id = $1", [h]),  # 10
        ("secA", "select public.pm_enviar_formulacion($1)", [h]),  # 11
        ("secA", "update public.pm_hallazgos set causa_raiz = 'Cambio después de enviar' where id = $1", [h]),  # 12
        ("secB", "select public.pm_revisar_formulacion($1, 'validado')", [h]),  # 13
        ("ci", "select public.pm_revisar_formulacion($1, 'devuelto', '')", [h]),  # 14
        ("ci", "select public.pm_revisar_formulacion($1, 'devuelto', 'Ajustar la meta de la acción')", [h]),  # 15
        ("secA", "update public.pm_acciones set meta = 'Meta ajustada' where id = $1", [e4]),  # 16
        ("secA", "select public.pm_enviar_formulacion($1)", [h]),  # 17
        ("ci", "select public.pm_revisar_formulacion($1, 'validado', 'Bien formulado')", [h]),  # 18
        ("secA", *acc("00000000-0000-4000-8000-0000000000e5")),  # 19
        ("secA", "select public.pm_marcar_sia($1, '2026-11-10') as n", [p]),  # 20
        ("ci", "update public.pm_acciones set obs_ci = 'Revisar soporte' where id = $1", [e4]),  # 21
        ("ci", "update public.pm_acciones set accion = 'Reescrita por CI' where id = $1", [e4]),  # 22
        ("secB", "select * from public.pm_buscar_informe('contraloría ficticia', ' inf-77 ')", []),  # 23
        ("secB", "select count(*)::int as n from public.pm_planes where id = $1", [p]),  # 24
        (
            "ci",
            "update public.pm_hallazgos set eval_cgsc = 'efectiva', eval_cgsc_fecha = '2027-08-01' where id = $1",
            [h],
        ),  # 25
        ("secA", "update public.pm_planes set puntaje_cgsc = 95 where id = $1", [p]),  # 26
        ("alcalde", *acc("00000000-0000-4000-8000-0000000000e6")),  # 27
        ("secA", *est),  # 28
        ("ci", "update public.pm_hallazgos set causa_detalle = '{}' where id = $1", [h]),  # 29
        (
            "ci",
            "select causa_detalle->'cinco_porques'->0->>'resultado' as r from public.pm_hallazgos where id = $1",
            [h],
        ),  # 30
    ]
    async with pool_de(copia_propia) as pool:
        r = await _flujo(pool, plantilla, pasos)

    def err(i: int, patron: str | None, msg: str) -> None:
        v.ok(_tiene(r[i], patron), f"{msg} (paso {i}: {r[i]})")

    def bien(i: int, msg: str) -> None:
        v.ok(r[i].error is None, f"{msg} (paso {i}: {r[i].error})")

    def fila(i: int, col: str) -> object:
        filas = r[i].filas
        return filas[0].get(col) if filas else r[i].error

    bien(0, "Control Interno crea el plan (script 39, H5: la dependencia ya no lo crea a mano)")
    v.igual(fila(1, "estado"), "formulacion", "el plan queda en formulación")
    bien(2, "Control Interno carga el hallazgo y lo asigna a la dependencia")
    err(3, "row-level security", "la dependencia no agrega hallazgos a mano (script 39, H5)")
    v.igual(fila(4, "e"), "borrador", "el hallazgo nuevo empieza en borrador")
    err(5, "análisis de causa lo formula la dependencia", "Control Interno no escribe el análisis de causa")
    err(6, "las formula la dependencia", "Control Interno no crea acciones")
    err(7, "Falta el análisis de causa", "no se envía sin análisis de causa")
    bien(8, "la dependencia escribe el análisis de causa")
    bien(9, "la dependencia formula la acción")
    err(10, "cambia al enviarla", "nadie se valida a sí mismo")
    bien(11, "la dependencia envía a Control Interno")
    err(12, "ya fue enviado", "enviado: la dependencia ya no lo cambia")
    err(13, "Solo Control Interno", "otra dependencia no revisa")
    err(14, "escriba la observación", "devolver exige observación")
    bien(15, "Control Interno devuelve con observación")
    bien(16, "devuelto: la dependencia ajusta la acción")
    bien(17, "la dependencia reenvía")
    bien(18, "Control Interno valida")
    err(19, None, "validado: la dependencia ya no agrega acciones")
    v.igual(r[20].n(), 1, f"la dependencia registra el cargue en el SIA ({r[20]})")
    bien(21, "Control Interno deja su observación en la acción")
    err(22, r"no modifica la acción \(accion\)", "Control Interno no reescribe la acción")
    v.igual(len(r[23].filas) if r[23].filas is not None else r[23].error, 1, "otra dependencia sabe que ya se cargó")
    v.igual(r[24].n(), 0, "pero no ve el plan ajeno")
    bien(25, "Control Interno registra la evaluación de la Contraloría")
    v.ok(r[26].error is not None or r[26].cambiadas == 0, f"la dependencia no registra el puntaje ({r[26]})")
    err(27, None, "el Alcalde no formula")
    v.igual(fila(28, "e"), "validado", "al final queda validado")
    err(29, "análisis de causa lo formula la dependencia", "Control Interno no cambia el formato de análisis")
    v.igual(fila(30, "r"), "Falta lista de chequeo", "Control Interno sí ve lo que diligenció la dependencia")
    v.igual(viejos, 0, "los hallazgos existentes quedan validados")
    v.cerrar(4)


# ---- 5. Script 29: la dependencia importa el informe desde el archivo (rls.test.mjs:287-348) ----------------------


async def test_seccion_5_importar_informe(plantilla: PlantillaRls, copia_propia: CopiaRls) -> None:
    v = Cuenta()
    dep = plantilla.dependencias
    # Nombre de la dependencia A (en el JS, DEP.A.nombre): solo para leer un dato de preparación, nunca para verificar.
    con = await asyncpg.connect(copia_propia.url_admin)
    try:
        nombre_a = await con.fetchval("select nombre from public.dependencias where id = $1", dep["A"])
    finally:
        await con.close()

    def carga(numero: str, estado: str) -> str:
        return json.dumps(
            {
                "archivo": "informe.xlsx",
                "plan": {
                    "formato": "PM_01_CGSC",
                    "contraloria": "Contraloría ficticia",
                    "ejercicio": "PRUEBA · informe importado",
                    "fecha_suscripcion": "2026-11-01",
                    "numero_informe": numero,
                    "estado": estado,
                },
                "hallazgos": [
                    {
                        "numero": "1",
                        "descripcion": "PRUEBA · hallazgo de A importado",
                        "dependencia_id": dep["A"],
                        "acciones": [
                            {
                                "accion": "PRUEBA · acción de A",
                                "dependencia_id": dep["A"],
                                "fecha_inicio": "2026-12-01",
                                "fecha_fin": "2027-06-30",
                                "avance": 50,
                                "fecha_corte": "2026-12-15",
                            },
                            {
                                "accion": "PRUEBA · acción de B",
                                "dependencia_id": dep["B"],
                                "fecha_inicio": "2026-12-01",
                                "fecha_fin": "2027-06-30",
                            },
                        ],
                    },
                    {"numero": "2", "descripcion": "PRUEBA · hallazgo sin dependencia"},
                ],
            },
            ensure_ascii=False,
        )

    resumen_1 = (
        "select p.estado, (select count(*)::int from public.pm_hallazgos h where h.plan_id = p.id) as h,"
        " (select count(*)::int from public.pm_acciones a where a.plan_id = p.id) as a,"
        " (select count(*)::int from public.pm_avances v where v.plan_id = p.id) as v,"
        " (select string_agg(distinct a.dependencia_id::text, ',') from public.pm_acciones a where a.plan_id = p.id)"
        " as deps,"
        " (select string_agg(h.formulacion_estado, ',' order by h.numero) from public.pm_hallazgos h"
        " where h.plan_id = p.id) as est"
        " from public.pm_planes p where p.numero_informe = 'INF-IMP-1'"
    )
    resumen_3 = (
        "select p.estado, (select count(*)::int from public.pm_acciones a where a.plan_id = p.id) as a,"
        " (select count(*)::int from public.pm_avances v where v.plan_id = p.id) as v"
        " from public.pm_planes p where p.numero_informe = 'INF-IMP-3'"
    )
    importar = "select public.pm_importar($1::jsonb) as id"
    pasos: list[tuple[str, str, Sequence[object]]] = [
        ("secA", importar, [carga("INF-IMP-1", "en_ejecucion")]),  # 0
        ("admin", resumen_1, []),  # 1
        ("secA", "select count(*)::int as n from public.pm_planes where numero_informe = 'INF-IMP-1'", []),  # 2
        ("secB", importar, [carga("inf-imp-1 ", "formulacion")]),  # 3
        ("alcalde", importar, [carga("INF-IMP-2", "formulacion")]),  # 4
        ("ci", importar, [carga("INF-IMP-3", "en_ejecucion")]),  # 5
        ("admin", resumen_3, []),  # 6
        ("enlA", importar, [carga("", "formulacion")]),  # 7
        (
            "secA",
            "insert into public.archivo_documentos (plan_id, tipo, nombre, path, sha256, subido_por)"
            " select p.id, 'informe_final', 'informe.pdf', p.id || '/2026/x-a.pdf', repeat('a', 64), auth.uid()"
            " from public.pm_planes p where p.numero_informe = 'INF-IMP-1'",
            [],
        ),  # 8
        ("secA", "select count(*)::int as n from public.archivo_documentos where nombre = 'informe.pdf'", []),  # 9
        (
            "secB",
            "insert into public.archivo_documentos (plan_id, tipo, nombre, path, sha256, subido_por)"
            " select id, 'otro', 'ajeno.pdf', id || '/2026/b.pdf', repeat('b', 64), auth.uid()"
            " from public.pm_planes where numero_informe = 'INF-IMP-1'",
            [],
        ),  # 10
        ("secB", "select count(*)::int as n from public.archivo_documentos", []),  # 11
        ("ci", "select count(*)::int as n from public.archivo_documentos where nombre = 'informe.pdf'", []),  # 12
    ]
    async with pool_de(copia_propia) as pool:
        r = await _flujo(pool, plantilla, pasos[:8])
        # Script 50 (B-1): la ruta del documento debe ser un archivo que la misma cuenta subió al depósito «archivo» (como
        # hace la 3.0 antes de registrarlo). Preparación con la conexión de administración, como el soporte del 47.
        con = await asyncpg.connect(copia_propia.url_admin)
        try:
            await con.execute(
                "insert into storage.objects (bucket_id, name, owner) select 'archivo', p.id || '/2026/x-a.pdf',"
                " $1::text::uuid from public.pm_planes p where p.numero_informe = 'INF-IMP-1'",
                str(plantilla.cuentas["secA"].id),
            )
        finally:
            await con.close()
        r += await _flujo(pool, plantilla, pasos[8:])

    def fila(i: int) -> dict[str, Any]:
        filas = r[i].filas
        return filas[0] if filas else {"error": r[i].error}

    v.ok(r[0].error is None, f"la dependencia importa el informe: {r[0]}")
    f1 = fila(1)
    v.igual(f1.get("estado"), "formulacion", "el plan importado por la dependencia queda en formulación")
    v.igual(f1.get("h"), 2, "trae los 2 hallazgos")
    v.igual(f1.get("a"), 1, "solo la acción de su dependencia")
    v.igual(str(f1.get("deps")), str(dep["A"]), "la acción queda en su dependencia")
    v.igual(f1.get("v"), 0, "no importa avances")
    v.igual(f1.get("est"), "borrador,borrador", "los hallazgos quedan en borrador para formular")
    v.igual(r[2].n(), 1, "la dependencia ve el plan que cargó")
    v.ok(
        _tiene(r[3], "ya fue cargado")
        and r[3].error is not None
        and str(nombre_a) in r[3].error
        and _tiene(r[3], r"\d\d/\d\d/\d{4}")
        and "@" not in r[3].error,
        "otra dependencia no lo carga dos veces; sabe qué dependencia lo cargó y cuándo, sin ver ningún correo"
        f" (script 39, H8): {r[3]}",
    )
    v.ok(_tiene(r[4], "no puede importar"), f"el Alcalde no importa: {r[4]}")
    v.ok(r[5].error is None, f"Control Interno importa igual que antes: {r[5]}")
    f6 = fila(6)
    v.igual([f6.get("estado"), f6.get("a"), f6.get("v")], ["en_ejecucion", 2, 1], "para CI trae acciones y avances")
    v.ok(_tiene(r[7], "número del informe"), f"la dependencia debe escribir el número del informe: {r[7]}")
    v.ok(r[8].error is None and r[8].cambiadas == 1, f"la dependencia guarda el informe en su plan: {r[8]}")
    v.igual(r[9].n(), 1, "ve el documento que ella subió")
    v.ok(r[10].error is not None or r[10].cambiadas == 0, f"otra dependencia no sube documentos ajenos: {r[10]}")
    v.igual(r[11].n(), 0, "otra dependencia no ve los documentos ajenos")
    v.igual(r[12].n(), 1, "Control Interno ve el documento")
    v.cerrar(5)


# ---- 6. Script 30: plantillas de oficio y titular del ente (rls.test.mjs:350-374) --------------------------------


async def test_seccion_6_plantillas_y_titular(plantilla: PlantillaRls, copia_compartida: CopiaRls) -> None:
    v = Cuenta()
    dep, ente = plantilla.dependencias, plantilla.ente
    async with pool_de(copia_compartida) as pool:

        async def c(quien: str, sql: str, params: Sequence[object] = (), aal: Aal = "aal2") -> Resultado:
            return await como(pool, plantilla, quien, sql, params, aal)

        async def sube(quien: str) -> Resultado:
            return await c(
                quien, "insert into storage.objects (bucket_id, name) values ('plantillas', 'oficio/dep-999.docx')"
            )

        async def ve(quien: str) -> object:
            return (await c(quien, "select count(*)::int as n from storage.objects where bucket_id = 'plantillas'")).n()

        for q in ("secA", "enlA", "secB", "ci", "alcalde"):
            v.igual(await ve(q), 1, f"{q} lee la plantilla (descarga su membrete)")
        v.igual(await ve("inactivo"), 0, "una cuenta inactiva no lee plantillas")
        v.ok(not await ve(ANON), "ce_app sin usuario no lee plantillas (rechazo o cero filas)")
        for q in ("secA", "enlA", "ci", "alcalde"):
            v.ok((await sube(q)).error is not None, f"{q} no sube plantillas")
        r = await sube("admin")
        v.ok(r.error is None, f"el Super administrador sube plantillas: {r.error}")
        r = await c(
            "admin", "insert into storage.objects (bucket_id, name) values ('plantillas', 'x.docx')", aal="aal1"
        )
        v.ok(r.error is not None, "el Super administrador sin código no sube")
        borrar = "delete from storage.objects where bucket_id = 'plantillas'"
        v.igual((await c("secA", borrar)).cambiadas, 0, "el secretario no borra plantillas")
        v.igual((await c("admin", borrar)).cambiadas, 1, "el Super administrador borra (reemplaza) plantillas")
        reemplazar = "update storage.objects set name = name where bucket_id = 'plantillas'"
        v.igual((await c("enlA", reemplazar)).cambiadas, 0, "el enlace no reemplaza plantillas")
        v.igual((await c("admin", reemplazar)).cambiadas, 1, "el Super administrador reemplaza plantillas")
        r = await c("secA", "update public.entes set titular_nombre = 'Persona inventada'")
        v.igual(r.cambiadas, 0, "el secretario no edita el titular")
        r = await c(
            "admin",
            "update public.entes set titular_nombre = 'Persona inventada', titular_cargo = 'Cargo inventado'"
            " where id = $1",
            [ente],
        )
        v.igual(r.cambiadas, 1, "el Super administrador edita el titular")
        r = await c(
            "admin",
            "update public.dependencias set cargo_remitente = 'Secretario(a) inventado' where id = $1",
            [dep["A"]],
        )
        v.igual(r.cambiadas, 1, "el Super administrador edita el cargo del remitente")
        n = (await c("enlA", "select count(*)::int as n from public.entes where titular_cargo = ''")).n()
        v.ok(isinstance(n, int) and n > 0, f"todas las cuentas leen el titular (para armar el oficio): {n}")
    v.cerrar(6)


# ---- 7. Script 31: seguimiento del DACI (rls.test.mjs:376-389) ----------------------------------------------------


async def test_seccion_7_seguimiento_daci(plantilla: PlantillaRls, copia_compartida: CopiaRls) -> None:
    v = Cuenta()
    dep = plantilla.dependencias
    acc = "00000000-0000-4000-8000-0000000000d1"
    async with pool_de(copia_compartida) as pool:

        async def c(quien: str, sql: str) -> Resultado:
            return await como(pool, plantilla, quien, sql)

        verifica = (
            "update public.pm_acciones set daci_verificacion = 'verificada', daci_fecha = '2026-11-24', daci_por = 'x'"
            f" where id = '{acc}'"
        )
        r = await c("ci", verifica)
        v.igual(r.cambiadas, 1, f"Control Interno registra la verificación del DACI ({r})")
        v.igual((await c("admin", verifica)).cambiadas, 1, "el Super administrador también")
        r = await c("enlA", verifica)
        v.ok(
            _tiene(r, "Control Interno") or (r.error is None and r.cambiadas == 0),
            f"el enlace de la dependencia NO la registra: {r}",
        )
        r = await c("secA", verifica)
        v.ok(r.error is not None or r.cambiadas == 0, "el secretario NO la registra")
        r = await c("ci", f"update public.pm_acciones set daci_verificacion = 'aprobada' where id = '{acc}'")
        v.ok(r.error is not None, "solo verificada o no_verificada")
        r = await c("ci", f"update public.pm_acciones set accion = 'otra' where id = '{acc}'")
        v.ok(r.error is not None, "Control Interno sigue sin poder reescribir la acción")
        r = await c(
            "enlA",
            "insert into public.pm_acciones (plan_id, hallazgo_id, dependencia_id, accion, fecha_fin, daci_verificacion)"
            " values ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000c1',"
            f" {dep['A']}, 'x', '2026-12-31', 'verificada')",
        )
        v.ok(r.error is not None, "la dependencia no crea una acción ya verificada")
    v.cerrar(7)
