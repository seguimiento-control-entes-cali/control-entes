"""B-36, parte 2 (escrituras de ``planes``) sin base: SQL de cada tipo, conversión de valores, casos de uso con un
repositorio simulado, traducción de errores y cuerpos cerrados en la API (la base, que decide, se prueba en
``tests/integracion/test_planes_escrituras_api.py``)."""

from __future__ import annotations

import asyncio
import re
from dataclasses import dataclass, field
from datetime import UTC, date, datetime, timedelta, timezone
from decimal import Decimal
from typing import Any
from uuid import UUID

import asyncpg
import pytest
from fastapi.testclient import TestClient

from control_entes.core.sesion import Rol
from control_entes.core.sql_permitido import revisar_sql
from control_entes.main import crear_app
from control_entes.modules.planes.aplicacion import escrituras as casos
from control_entes.modules.planes.dominio.escrituras import (
    ACTUALIZAR_ACCION,
    ACTUALIZAR_ACCION_SIN_CALIFICACION,
    COLUMNAS_AL_ACTUALIZAR,
    COLUMNAS_AL_CREAR,
    MENSAJE_CONFLICTO,
    MENSAJE_FECHA,
    MENSAJE_FECHA_HORA,
    MENSAJE_FECHAS_ACCION,
    MENSAJE_HALLAZGO_REPETIDO,
    MENSAJE_LLAVE,
    MENSAJE_NADA_QUE_GUARDAR,
    MENSAJE_NO_EXISTE,
    MENSAJE_SIN_PERMISO,
    MENSAJE_SIN_VERSION,
    TIPOS_CON_VERSION,
    TIPOS_DE_COLUMNA,
    Cambio,
    Resultado,
    Tipo,
    TipoBorrable,
    TipoConMotivo,
    columnas_al_actualizar,
    valor_para_bd,
)
from control_entes.modules.planes.dominio.modelos import MENSAJE_PLAN_NO_EXISTE, Columna
from control_entes.modules.planes.infraestructura import escrituras_bd
from control_entes.modules.planes.infraestructura.escrituras_bd import errores_de_planes
from control_entes.shared.errores import Conflicto, DatosRechazados, NoEncontrado, SinPermiso
from tests.ayudas import PerfilesSimulados, VerificadorSimulado, cabecera, token_de
from tests.conftest import config_de_prueba

TIPOS: tuple[Tipo, ...] = ("plan", "hall", "acc", "tras")
TABLA: dict[Tipo, tuple[str, str]] = {
    "plan": ("pm_planes", "p"),
    "hall": ("pm_hallazgos", "h"),
    "acc": ("pm_acciones", "a"),
    "tras": ("pm_traslados", "t"),
}
SUFIJO: dict[Tipo, str] = {"plan": "PLAN", "hall": "HALLAZGO", "acc": "ACCION", "tras": "TRASLADO"}
CAST = {
    "text": "text",
    "date": "date",
    "uuid": "uuid",
    "numeric(14,2)": "numeric",
    "numeric(18,2)": "numeric",
    "numeric(6,2)": "numeric",
    "bigint": "bigint",
    "integer": "integer",
    "smallint": "smallint",
    "jsonb": "jsonb",
    "text[]": "text[]",
    "timestamp with time zone": "timestamptz",
}
# Columnas que llena la base o las funciones del módulo: NINGUNA escritura directa las acepta.
LAS_LLENA_LA_BASE = {
    "id",
    "created_at",
    "created_by",
    "updated_at",
    "formulacion_estado",
    "formulacion_obs",
    "formulacion_enviado_por",
    "formulacion_enviado_at",
    "formulacion_enviado_uid",
    "formulacion_revisado_por",
    "formulacion_revisado_at",
    "sia_cargado_at",
    "avance",
    "fecha_corte",
    "fecha_fin_original",
}


def _sql(nombre: str) -> str:
    valor = getattr(escrituras_bd, nombre)
    assert isinstance(valor, str)
    return valor


def _donde(tipo: str, a: str, n: int) -> str:
    """Final del ``update``: el id en ``$n`` y, para plan, hallazgo y acción, la versión en ``$n+1`` (PR #254)."""
    if tipo in TIPOS_CON_VERSION:
        v = f"${n + 1}::timestamptz"
        return f"where {a}.id = ${n} and ({v} is null or {a}.updated_at = {v}) returning {a}.id"
    return f"where {a}.id = ${n} returning {a}.id"


# --- SQL -----------------------------------------------------------------------------------------------------------


@pytest.mark.parametrize("tipo", TIPOS)
def test_insert_tiene_las_columnas_de_crear_en_orden_con_su_tipo(tipo: Tipo) -> None:
    tabla, _alias = TABLA[tipo]
    columnas = COLUMNAS_AL_CREAR[tipo]
    tipos = TIPOS_DE_COLUMNA[tipo]
    valores = ", ".join(f"${i + 1}::{CAST[tipos[c].tipo]}" for i, c in enumerate(columnas))
    esperado = f"insert into public.{tabla} ({', '.join(columnas)}) values ({valores}) returning id"  # noqa: S608 - texto esperado, no se ejecuta
    assert _sql(f"_SQL_CREAR_{SUFIJO[tipo]}") == esperado


@pytest.mark.parametrize("tipo", TIPOS)
def test_update_cambia_solo_las_columnas_recibidas(tipo: Tipo) -> None:
    tabla, a = TABLA[tipo]
    columnas = COLUMNAS_AL_ACTUALIZAR[tipo]
    tipos = TIPOS_DE_COLUMNA[tipo]
    sets = ", ".join(
        f"{c} = case when '{c}' = any($1::text[]) then ${i + 2}::{CAST[tipos[c].tipo]} else {a}.{c} end"
        for i, c in enumerate(columnas)
    )
    esperado = f"update public.{tabla} {a} set {sets} {_donde(tipo, a, len(columnas) + 2)}"  # noqa: S608
    assert _sql(f"_SQL_ACTUALIZAR_{SUFIJO[tipo]}") == esperado


def test_la_accion_sin_calificacion_no_nombra_las_columnas_de_la_guarda() -> None:
    """Validador B-36 p2: ``trg_pm_calificacion_guard`` es ``before update of cal_cumplimiento, cal_efectividad``
    (20:72); si no se califica, el SQL no las nombra (como la 3.0) y el resto queda igual."""
    columnas = ACTUALIZAR_ACCION_SIN_CALIFICACION
    assert set(ACTUALIZAR_ACCION) - set(columnas) == {"cal_cumplimiento", "cal_efectividad"}
    tipos = TIPOS_DE_COLUMNA["acc"]
    sets = ", ".join(
        f"{c} = case when '{c}' = any($1::text[]) then ${i + 2}::{CAST[tipos[c].tipo]} else a.{c} end"
        for i, c in enumerate(columnas)
    )
    esperado = f"update public.pm_acciones a set {sets} {_donde('acc', 'a', len(columnas) + 2)}"  # noqa: S608 - texto esperado
    texto = _sql("_SQL_ACTUALIZAR_ACCION_SIN_CALIFICACION")
    assert texto == esperado
    assert "cal_" not in texto


@pytest.mark.parametrize(
    ("recibidos", "esperadas"),
    [
        ({"obs_ci": "x"}, ACTUALIZAR_ACCION_SIN_CALIFICACION),
        ({"daci_por": "x", "meta": "y"}, ACTUALIZAR_ACCION_SIN_CALIFICACION),
        ({"cal_cumplimiento": 2}, ACTUALIZAR_ACCION),
        ({"cal_efectividad": None, "obs_ci": "x"}, ACTUALIZAR_ACCION),
    ],
)
def test_la_accion_usa_la_variante_sin_calificacion_solo_si_no_se_califica(
    recibidos: dict[str, object], esperadas: tuple[str, ...]
) -> None:
    assert columnas_al_actualizar("acc", recibidos) == esperadas


@pytest.mark.parametrize("tipo", ["plan", "hall", "tras"])
def test_los_demas_tipos_nombran_todas_sus_columnas(tipo: Tipo) -> None:
    assert columnas_al_actualizar(tipo, {}) == COLUMNAS_AL_ACTUALIZAR[tipo]


@pytest.mark.parametrize("tipo", ["hall", "acc", "tras"])
def test_delete_y_visible_por_id(tipo: Tipo) -> None:
    tabla, a = TABLA[tipo]
    borrar = f"delete from public.{tabla} {a} where {a}.id = $1 returning {a}.id"  # noqa: S608 - texto esperado
    visible = f"select exists (select 1 from public.{tabla} {a} where {a}.id = $1) as visible"  # noqa: S608
    assert _sql(f"_SQL_BORRAR_{SUFIJO[tipo]}") == borrar
    assert _sql(f"_SQL_VISIBLE_{SUFIJO[tipo]}") == visible


def test_el_plan_se_borra_solo_con_la_funcion_del_modulo() -> None:
    assert _sql("_SQL_ELIMINAR_PLAN") == "select public.pm_eliminar_plan($1)"
    assert not hasattr(escrituras_bd, "_SQL_BORRAR_PLAN")


def test_eliminar_con_motivo_usa_la_funcion_del_60_con_parametros() -> None:
    # Script 60: el motivo viaja como parámetro (nunca dentro del texto del SQL)
    assert _sql("_SQL_ELIMINAR_CON_MOTIVO") == "select public.pm_eliminar_con_motivo($1::text, $2::uuid, $3::text)"


def test_el_motivo_del_cierre_se_actualiza_solo_si_llega() -> None:
    assert "cierre_motivo" in COLUMNAS_AL_ACTUALIZAR["plan"]
    assert "cierre_por" not in COLUMNAS_AL_ACTUALIZAR["plan"]  # quién y cuándo los pone la base (60)
    assert "cierre_at" not in COLUMNAS_AL_ACTUALIZAR["plan"]
    assert (
        "cierre_motivo = case when 'cierre_motivo' = any($1::text[]) then $27::text else p.cierre_motivo end"
        in _sql("_SQL_ACTUALIZAR_PLAN")
    )


def test_todo_el_sql_pasa_la_lista_blanca_y_no_toca_la_auditoria() -> None:
    nombres = [n for n in dir(escrituras_bd) if n.startswith("_SQL_")]
    # crear, actualizar y visible por tipo; borrar 3; eliminar plan; acción sin calificación (validador B-36 p2);
    # eliminar con motivo (script 60); versión actual de plan, hallazgo y acción (PR #254)
    assert len(nombres) == 4 * 3 + 3 + 1 + 1 + 1 + 3
    for nombre in nombres:
        texto = _sql(nombre)
        assert revisar_sql(texto) == [], nombre
        assert "audit_log" not in texto, nombre


@pytest.mark.parametrize("tipo", TIPOS)
def test_las_columnas_existen_y_ninguna_la_llena_la_base(tipo: Tipo) -> None:
    for columna in {*COLUMNAS_AL_CREAR[tipo], *COLUMNAS_AL_ACTUALIZAR[tipo]}:
        assert columna in TIPOS_DE_COLUMNA[tipo], columna
        assert columna not in LAS_LLENA_LA_BASE, columna


# --- valores -------------------------------------------------------------------------------------------------------

TEXTO = Columna("x", "text", False)
FECHA = Columna("f", "date", True)
FECHA_NO_NULA = Columna("fecha_fin", "date", False)


def test_conversion_de_cada_tipo() -> None:
    assert valor_para_bd(FECHA, "2026-02-28") == date(2026, 2, 28)
    assert valor_para_bd(Columna("u", "uuid", True), "00000000-0000-4000-8000-0000000000b1") == UUID(
        "00000000-0000-4000-8000-0000000000b1"
    )
    assert valor_para_bd(Columna("n", "numeric(14,2)", False), 0.1) == Decimal("0.1")
    assert valor_para_bd(Columna("n", "numeric(14,2)", False), 100) == Decimal("100")
    assert valor_para_bd(Columna("j", "jsonb", False), {"á": [1]}) == '{"á": [1]}'
    assert valor_para_bd(Columna("t", "timestamp with time zone", True), "2026-12-07T10:00:00.123Z") == datetime(
        2026, 12, 7, 10, 0, 0, 123000, tzinfo=UTC
    )
    assert valor_para_bd(TEXTO, "igual") == "igual"
    assert valor_para_bd(FECHA, None) is None


@pytest.mark.parametrize(
    ("columna", "valor", "mensaje"),
    [
        (FECHA, "2026-02-30", MENSAJE_FECHA),
        (Columna("t", "timestamp with time zone", True), "2026-12-07T10:00:00", MENSAJE_FECHA_HORA),
        (Columna("t", "timestamp with time zone", True), "ayer", MENSAJE_FECHA_HORA),
        (FECHA_NO_NULA, None, "El campo fecha_fin no puede quedar vacío"),
        (TEXTO, None, "El campo x no puede quedar vacío"),
    ],
)
def test_valores_que_no_se_pueden_guardar_son_422(columna: Columna, valor: object, mensaje: str) -> None:
    with pytest.raises(DatosRechazados) as error:
        valor_para_bd(columna, valor)
    assert str(error.value) == mensaje


# --- casos de uso ----------------------------------------------------------------------------------------------------


@dataclass
class RepositorioSimulado:
    resultado: Resultado = "hecho"
    llamadas: list[tuple[str, Any]] = field(default_factory=list)

    async def crear(self, cambio: Cambio) -> str:
        self.llamadas.append(("crear", cambio))
        return "nuevo-id"

    async def actualizar(self, cambio: Cambio, registro_id: str) -> Resultado:
        self.llamadas.append(("actualizar", (cambio, registro_id)))
        return self.resultado

    async def eliminar(self, tipo: TipoBorrable, registro_id: str) -> Resultado:
        self.llamadas.append(("eliminar", (tipo, registro_id)))
        return self.resultado

    async def eliminar_plan(self, plan_id: str) -> Resultado:
        self.llamadas.append(("eliminar_plan", plan_id))
        return self.resultado

    async def eliminar_con_motivo(self, tipo: TipoConMotivo, registro_id: str, motivo: str) -> Resultado:
        self.llamadas.append(("eliminar_con_motivo", (tipo, registro_id, motivo)))
        return self.resultado


def test_crear_convierte_y_devuelve_el_id() -> None:
    repo = RepositorioSimulado()
    nuevo = asyncio.run(casos.crear(repo, "tras", {"fecha": "2026-01-02", "tipo": "fiscal"}))
    assert nuevo == "nuevo-id"
    assert repo.llamadas == [("crear", Cambio("tras", {"fecha": date(2026, 1, 2), "tipo": "fiscal"}))]


def test_el_motivo_del_cierre_es_opcional_al_crear_y_va_al_final_del_insert() -> None:
    # Script 60: un plan creado ya «Cerrado» lleva su motivo; si no llega, va nulo (60:101, sin valor por defecto)
    assert COLUMNAS_AL_CREAR["plan"][-1] == "cierre_motivo"
    assert COLUMNAS_AL_ACTUALIZAR["plan"].count("cierre_motivo") == 1
    assert COLUMNAS_AL_ACTUALIZAR["plan"][:21] == COLUMNAS_AL_CREAR["plan"][:21]


def test_actualizar_sin_datos_no_llega_a_la_base() -> None:
    repo = RepositorioSimulado()
    with pytest.raises(DatosRechazados, match=MENSAJE_NADA_QUE_GUARDAR):
        asyncio.run(casos.actualizar(repo, "plan", "x", {}))
    assert repo.llamadas == []


@pytest.mark.parametrize(
    ("resultado", "error", "mensaje"),
    [("no_visible", NoEncontrado, MENSAJE_NO_EXISTE), ("sin_permiso", SinPermiso, MENSAJE_SIN_PERMISO)],
)
def test_sin_filas_es_404_si_no_la_ve_y_403_si_la_ve(
    resultado: Resultado, error: type[Exception], mensaje: str
) -> None:
    repo = RepositorioSimulado(resultado)
    with pytest.raises(error) as e:
        asyncio.run(casos.actualizar(repo, "hall", "x", {"causa": "c"}))
    assert str(e.value) == mensaje
    with pytest.raises(error):
        asyncio.run(casos.eliminar(repo, "acc", "x"))


def test_actualizar_hecho_devuelve_el_mismo_id() -> None:
    assert asyncio.run(casos.actualizar(RepositorioSimulado(), "acc", "id-1", {"obs_ci": "o"})) == "id-1"


# --- ediciones a la vez (versión, PR #254) ---------------------------------------------------------------------------

VERSION = datetime(2026, 12, 20, 15, 30, 12, 123456, tzinfo=UTC)


def test_el_traslado_no_lleva_version_en_su_sql() -> None:
    # La 3.0 solo compara versión en plan, hallazgo y acción (conVersion en datos/supabase/index.ts)
    assert {"plan", "hall", "acc"} == TIPOS_CON_VERSION
    assert "updated_at" not in _sql("_SQL_ACTUALIZAR_TRASLADO")


@pytest.mark.parametrize(("tipo", "sufijo"), [("plan", "PLAN"), ("hall", "HALLAZGO"), ("acc", "ACCION")])
def test_la_version_actual_se_lee_por_id(tipo: str, sufijo: str) -> None:
    tabla, a = TABLA[tipo]  # type: ignore[index]  # el parámetro es un Tipo
    assert _sql(f"_SQL_VERSION_{sufijo}") == f"select {a}.updated_at from public.{tabla} {a} where {a}.id = $1"  # noqa: S608


UN_CAMPO: dict[str, dict[str, object]] = {
    "plan": {"observaciones": "o"},
    "hall": {"causa": "c"},
    "acc": {"obs_ci": "o"},
}


@pytest.mark.parametrize("tipo", ["plan", "hall", "acc"])
def test_la_version_llega_al_repositorio(tipo: Tipo) -> None:
    repo = RepositorioSimulado()
    asyncio.run(casos.actualizar(repo, tipo, "x", UN_CAMPO[tipo], VERSION))
    cambio, _registro = repo.llamadas[0][1]
    assert cambio.version == VERSION


def test_sin_version_se_guarda_como_siempre() -> None:
    repo = RepositorioSimulado()
    asyncio.run(casos.actualizar(repo, "hall", "x", {"causa": "c"}))
    assert repo.llamadas[0][1][0].version is None


def test_el_conflicto_es_409_con_el_texto_de_la_3_0() -> None:
    with pytest.raises(Conflicto) as e:
        asyncio.run(casos.actualizar(RepositorioSimulado("conflicto"), "acc", "x", {"obs_ci": "o"}, VERSION))
    assert str(e.value) == MENSAJE_CONFLICTO


def test_version_sin_zona_o_en_un_traslado_es_422_sin_llegar_a_la_base() -> None:
    repo = RepositorioSimulado()
    with pytest.raises(DatosRechazados, match=MENSAJE_FECHA_HORA):
        asyncio.run(casos.actualizar(repo, "plan", "x", {"observaciones": "o"}, datetime(2026, 12, 20, 15, 30)))
    with pytest.raises(DatosRechazados, match=MENSAJE_SIN_VERSION):
        asyncio.run(casos.actualizar(repo, "tras", "x", {"destino": "d"}, VERSION))
    assert repo.llamadas == []


def test_el_conflicto_tiene_el_texto_de_la_3_0() -> None:
    from tests.conftest import RAIZ_REPOSITORIO

    fuente = (RAIZ_REPOSITORIO / "frontend/src/datos/contratos/index.ts").read_text(encoding="utf-8")
    texto = re.search(r"export const MENSAJE_CONFLICTO =\s*'([^']+)'", fuente)
    assert texto is not None
    assert texto.group(1) == MENSAJE_CONFLICTO


@dataclass
class BdVersion:
    """Conexión simulada para ``_sin_filas_con_version``: devuelve la versión actual (o ``None`` si no la ve)."""

    actual: object
    consultas: list[str] = field(default_factory=list)

    async def fetchval(self, consulta: str, *parametros: object) -> object:
        self.consultas.append(consulta)
        return self.actual


@pytest.mark.parametrize(
    ("actual", "esperado"),
    [
        (None, "no_visible"),
        (datetime(2026, 12, 20, 15, 31, tzinfo=UTC), "conflicto"),
        (VERSION, "sin_permiso"),
        # la misma marca en otra zona horaria es la misma versión (PostgREST compara timestamptz)
        (VERSION.astimezone(timezone(timedelta(hours=-5))), "sin_permiso"),
    ],
)
def test_sin_filas_con_version_distingue_conflicto_permiso_y_no_visible(actual: object, esperado: str) -> None:
    bd = BdVersion(actual)
    resultado = asyncio.run(escrituras_bd._sin_filas_con_version(bd, "plan", UUID(int=1), VERSION))  # type: ignore[arg-type]
    assert resultado == esperado
    assert bd.consultas == [_sql("_SQL_VERSION_PLAN")]


@pytest.mark.parametrize("tipo", ["plan", "hall", "acc"])
def test_eliminar_con_motivo_llega_al_repositorio_tal_cual(tipo: TipoConMotivo) -> None:
    repo = RepositorioSimulado()
    asyncio.run(casos.eliminar_con_motivo(repo, tipo, "x", "  Registro duplicado  "))
    assert repo.llamadas == [("eliminar_con_motivo", (tipo, "x", "  Registro duplicado  "))]


@pytest.mark.parametrize(
    ("tipo", "resultado", "error", "mensaje"),
    [
        ("plan", "no_visible", NoEncontrado, MENSAJE_PLAN_NO_EXISTE),
        ("hall", "no_visible", NoEncontrado, MENSAJE_NO_EXISTE),
        ("acc", "sin_permiso", SinPermiso, MENSAJE_SIN_PERMISO),
    ],
)
def test_eliminar_con_motivo_404_y_403(
    tipo: TipoConMotivo, resultado: Resultado, error: type[Exception], mensaje: str
) -> None:
    with pytest.raises(error) as e:
        asyncio.run(casos.eliminar_con_motivo(RepositorioSimulado(resultado), tipo, "x", "Motivo de prueba"))
    assert str(e.value) == mensaje


def test_eliminar_un_plan_que_no_ve_es_el_404_del_plan() -> None:
    with pytest.raises(NoEncontrado) as e:
        asyncio.run(casos.eliminar_plan(RepositorioSimulado("no_visible"), "x"))
    assert str(e.value) == MENSAJE_PLAN_NO_EXISTE


# --- errores de la base ----------------------------------------------------------------------------------------------


def _con(error: Exception, **atributos: str) -> Exception:
    for nombre, valor in atributos.items():
        setattr(error, nombre, valor)
    return error


@pytest.mark.parametrize(
    ("error", "esperado", "mensaje"),
    [
        (
            _con(asyncpg.UniqueViolationError("x"), constraint_name="pm_hallazgos_numero_unq"),
            Conflicto,
            MENSAJE_HALLAZGO_REPETIDO,
        ),
        (
            _con(asyncpg.CheckViolationError("x"), constraint_name="pm_acciones_fechas_ok"),
            DatosRechazados,
            MENSAJE_FECHAS_ACCION,
        ),
        (
            _con(asyncpg.RaiseError("x"), message="Hallazgos sin acciones: 2."),
            DatosRechazados,
            "Hallazgos sin acciones: 2.",
        ),
        (
            _con(asyncpg.InsufficientPrivilegeError("x"), message="new row violates row-level security policy"),
            SinPermiso,
            MENSAJE_SIN_PERMISO,
        ),
        (asyncpg.ForeignKeyViolationError("x"), DatosRechazados, MENSAJE_LLAVE),
        (
            asyncpg.NumericValueOutOfRangeError("x"),
            DatosRechazados,
            "Los datos no cumplen las reglas de la base de datos.",
        ),
    ],
)
def test_errores_de_la_base_con_los_textos_de_la_3_0(error: Exception, esperado: type[Exception], mensaje: str) -> None:
    with pytest.raises(esperado) as e, errores_de_planes():
        raise error
    assert str(e.value) == mensaje


def test_otro_permiso_negado_no_se_disfraza() -> None:
    otro = _con(asyncpg.InsufficientPrivilegeError("x"), message="permission denied for table pm_planes")
    with pytest.raises(asyncpg.InsufficientPrivilegeError), errores_de_planes():
        raise otro


# --- API sin base: cuerpos cerrados y roles ---------------------------------------------------------------------------

API = "/api/v1/planes"
UUID_X = "00000000-0000-4000-8000-00000000ffff"
TRASLADO = {
    "plan_id": UUID_X,
    "hallazgo_id": UUID_X,
    "tipo": "fiscal",
    "estado": "trasladado",
    "destino": "Destino",
    "radicado": "",
    "fecha": None,
    "observaciones": "",
}


@pytest.fixture
def api() -> tuple[TestClient, dict[Rol, dict[str, str]]]:
    perfiles = PerfilesSimulados()
    cabeceras = {rol: cabecera(token_de(perfiles.agregar(rol))) for rol in Rol}
    app = crear_app(config_de_prueba(), verificador=VerificadorSimulado(), perfiles=perfiles)
    return TestClient(app), cabeceras


@pytest.mark.parametrize(
    ("metodo", "ruta", "cuerpo"),
    [
        ("POST", "/traslados", {**TRASLADO, "id": UUID_X}),
        ("POST", "/traslados", {**TRASLADO, "created_by": UUID_X}),
        ("PUT", f"/hallazgos/{UUID_X}", {"formulacion_estado": "validado"}),
        ("PUT", f"/hallazgos/{UUID_X}", {"sia_cargado_at": "2026-01-01"}),
        ("PUT", f"/hallazgos/{UUID_X}", {"orden": 3}),  # el orden solo se escribe al crear
        ("PUT", f"/acciones/{UUID_X}", {"avance": 100}),
        ("PUT", f"/acciones/{UUID_X}", {"fecha_fin_original": "2026-01-01"}),
        ("PUT", f"/{UUID_X}", {"created_by": UUID_X}),
        ("POST", "/traslados", {k: v for k, v in TRASLADO.items() if k != "destino"}),  # al crear, todo es obligatorio
        ("PUT", f"/acciones/{UUID_X}", {"cantidad": "100"}),  # número como texto
        ("PUT", f"/acciones/{UUID_X}", {"cal_cumplimiento": True}),  # booleano como número
        ("PUT", f"/acciones/{UUID_X}", {"cantidad": 1e13}),  # no cabe en numeric(14,2)
        ("PUT", f"/acciones/{UUID_X}", {"fecha_fin": "31/12/2026"}),
        ("PUT", f"/traslados/{UUID_X}", {"plan_id": "no-es-uuid"}),
        ("POST", f"/{UUID_X}/eliminacion", {}),  # script 60: sin motivo
        ("POST", f"/hallazgos/{UUID_X}/eliminacion", {"motivo": "x" * 1001}),  # más de 1000 caracteres
        ("POST", f"/acciones/{UUID_X}/eliminacion", {"motivo": "Motivo válido", "id": UUID_X}),  # campo ajeno
        ("POST", f"/acciones/{UUID_X}/eliminacion", {"motivo": 12345678901}),  # no es texto
    ],
)
def test_cuerpo_con_columnas_ajenas_o_mal_tipadas_es_422_sin_llegar_a_la_base(
    api: tuple[TestClient, dict[Rol, dict[str, str]]], metodo: str, ruta: str, cuerpo: dict[str, Any]
) -> None:
    cliente, cabeceras = api
    with cliente:
        r = cliente.request(metodo, API + ruta, json=cuerpo, headers=cabeceras[Rol.ADMIN])
    assert (r.status_code, r.json()["codigo"]) == (422, "datos_invalidos"), r.text


def test_un_cuerpo_valido_pasa_el_filtro_y_sin_base_es_503(api: tuple[TestClient, dict[Rol, dict[str, str]]]) -> None:
    cliente, cabeceras = api
    with cliente:
        r = cliente.post(f"{API}/traslados", json=TRASLADO, headers=cabeceras[Rol.CONTROL_INTERNO])
    assert r.status_code == 503


@pytest.mark.parametrize(
    ("metodo", "ruta", "roles"),
    [
        ("PUT", f"/{UUID_X}", {Rol.ADMIN, Rol.CONTROL_INTERNO}),
        ("DELETE", f"/{UUID_X}", {Rol.ADMIN, Rol.CONTROL_INTERNO}),
        ("PUT", f"/hallazgos/{UUID_X}", {Rol.ADMIN, Rol.CONTROL_INTERNO, Rol.SECRETARIO, Rol.ENLACE}),
        ("DELETE", f"/hallazgos/{UUID_X}", {Rol.ADMIN, Rol.CONTROL_INTERNO}),
        ("PUT", f"/acciones/{UUID_X}", {Rol.ADMIN, Rol.CONTROL_INTERNO, Rol.SECRETARIO, Rol.ENLACE}),
        ("DELETE", f"/acciones/{UUID_X}", {Rol.ADMIN, Rol.SECRETARIO, Rol.ENLACE}),
        ("DELETE", f"/traslados/{UUID_X}", {Rol.ADMIN, Rol.CONTROL_INTERNO}),
        # Script 60: eliminar con motivo, los mismos roles que el DELETE de cada uno
        ("POST", f"/{UUID_X}/eliminacion", {Rol.ADMIN, Rol.CONTROL_INTERNO}),
        ("POST", f"/hallazgos/{UUID_X}/eliminacion", {Rol.ADMIN, Rol.CONTROL_INTERNO}),
        ("POST", f"/acciones/{UUID_X}/eliminacion", {Rol.ADMIN, Rol.SECRETARIO, Rol.ENLACE}),
    ],
)
def test_roles_de_cada_ruta_son_los_de_la_politica(
    api: tuple[TestClient, dict[Rol, dict[str, str]]], metodo: str, ruta: str, roles: set[Rol]
) -> None:
    cliente, cabeceras = api
    cuerpo = {"observaciones": "x"} if ruta == f"/{UUID_X}" else ({"causa": "x"} if "/hallazgos" in ruta else None)
    if ruta.startswith("/acc"):
        cuerpo = {"obs_ci": "x"} if metodo == "PUT" else None
    if ruta.endswith("/eliminacion"):
        cuerpo = {"motivo": "Motivo de la prueba de roles"}
    with cliente:
        for rol in Rol:
            r = cliente.request(metodo, API + ruta, json=cuerpo, headers=cabeceras[rol])
            assert r.status_code == (503 if rol in roles else 403), (rol, r.text)
        assert cliente.request(metodo, API + ruta, json=cuerpo).status_code == 401


def test_los_textos_de_error_planes_son_los_de_la_3_0() -> None:
    from tests.conftest import RAIZ_REPOSITORIO

    fuente = (RAIZ_REPOSITORIO / "frontend/src/datos/supabase/index.ts").read_text(encoding="utf-8")
    funcion = re.search(r"export function errorPlanes[\s\S]+?\n}\n", fuente)
    assert funcion is not None
    for texto in (MENSAJE_HALLAZGO_REPETIDO, MENSAJE_FECHAS_ACCION, "pm_hallazgos_numero_unq", "pm_acciones_fechas_ok"):
        assert texto in funcion.group(0), texto
    assert f"'{MENSAJE_SIN_PERMISO}'" in fuente
