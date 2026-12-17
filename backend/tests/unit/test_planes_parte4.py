"""B-36, parte 4 (importación, papelera, prórrogas, informes, formulación y SIA) sin base: paridad de la carga con el
lector de Excel de la 3.0, SQL, conversión, casos de uso con un repositorio simulado, traducción de errores y cuerpos
cerrados en la API. La base, que decide, se prueba en ``tests/integracion/test_planes_parte4_api.py``.

* Paridad: ``paridad_importar.json`` lo generó ``generar_paridad_importar.mjs`` ejecutando el TypeScript de la 3.0
  (``leerLibroPlan`` + ``cargaImportacion`` sobre una hoja PM_01 ficticia y ``cargaNuevoPlan`` sobre la semilla
  ficticia de la demo). El backend debe ACEPTAR cada carga tal cual y mandarla igual a ``pm_importar``.
"""

from __future__ import annotations

import asyncio
import copy
import hashlib
import json
import re
from dataclasses import dataclass, field
from datetime import date
from pathlib import Path
from typing import Any

import asyncpg
import pytest
from fastapi.testclient import TestClient

from control_entes.core.sesion import Rol
from control_entes.core.sql_permitido import revisar_sql
from control_entes.main import crear_app
from control_entes.modules.planes.api.esquemas_parte4 import CargaPlanCuerpo, carga_recibida
from control_entes.modules.planes.aplicacion import parte4 as casos
from control_entes.modules.planes.dominio.escrituras import (
    MENSAJE_FECHA,
    MENSAJE_NADA_QUE_GUARDAR,
    MENSAJE_NO_EXISTE,
    MENSAJE_SIN_PERMISO,
    Resultado,
)
from control_entes.modules.planes.dominio.modelos import Fila
from control_entes.modules.planes.dominio.parte4 import (
    COLUMNAS_AL_CREAR_P4,
    MAX_ACCIONES,
    MENSAJE_CORTE_INFORME,
    MENSAJE_DEMASIADAS_ACCIONES,
    MENSAJE_PRORROGA_FECHA_NUEVA,
    MENSAJE_PRORROGA_UNA_VEZ,
    MENSAJE_REGISTRO_REPETIDO,
    CambioP4,
    TipoParte4,
    fecha_de,
    revisar_carga,
    valores_para_bd_p4,
)
from control_entes.modules.planes.infraestructura import parte4_bd
from control_entes.modules.planes.infraestructura.parte4_bd import errores_de_planes_p4
from control_entes.shared.errores import Conflicto, DatosRechazados, NoEncontrado, SinPermiso
from tests.ayudas import PerfilesSimulados, VerificadorSimulado, cabecera, token_de
from tests.conftest import RAIZ_REPOSITORIO, config_de_prueba

PARIDAD = Path(__file__).with_name("paridad_importar.json")
DATOS: dict[str, Any] = json.loads(PARIDAD.read_text(encoding="utf-8"))
UUID_X = "00000000-0000-4000-8000-00000000ffff"
# La semilla de la demo usa ids que no son UUID («pm-demo-1»); en la base real el plan de origen es un UUID.
ORIGEN_FICTICIO = "00000000-0000-4000-8000-00000000b0b0"


def _huella(texto: str) -> str:
    return hashlib.sha256(texto.replace("\r\n", "\n").encode("utf-8")).hexdigest()


def carga_de_paridad(nombre: str) -> dict[str, Any]:
    """Una carga generada por la 3.0, con el plan de origen de la demo cambiado por un UUID ficticio."""
    carga = copy.deepcopy(next(c["carga"] for c in DATOS["cargas"] if c["nombre"] == nombre))
    if "plan_origen_id" in carga["plan"]:
        carga["plan"]["plan_origen_id"] = ORIGEN_FICTICIO
    return dict(carga)


# --- paridad con el lector de la 3.0 ---------------------------------------------------------------------------------


@pytest.mark.parametrize("ruta", sorted(DATOS["fuentes"]))
def test_el_typescript_de_la_3_0_no_cambio_desde_que_se_genero_la_paridad(ruta: str) -> None:
    actual = _huella((RAIZ_REPOSITORIO / ruta).read_text(encoding="utf-8"))
    assert actual == DATOS["fuentes"][ruta], (
        f"{ruta} cambió: vuelva a generar tests/unit/paridad_importar.json (generar_paridad_importar.mjs) y revise "
        "modules/planes/api/esquemas_parte4.py para que el backend acepte la misma carga que la 3.0."
    )


def test_la_paridad_cubre_el_excel_el_oficio_y_el_nuevo_plan() -> None:
    nombres = {c["nombre"] for c in DATOS["cargas"]}
    assert nombres == {"excel_pm01", "excel_pm01_con_oficio", "nuevo_plan"}
    excel = carga_de_paridad("excel_pm01")
    acciones = [a for h in excel["hallazgos"] for a in h["acciones"]]
    assert [a["avance"] for a in acciones] == [50, None]  # un avance con corte: entra validado (admin/CI)
    nuevo = carga_de_paridad("nuevo_plan")
    assert nuevo["plan"]["estado"] == "formulacion"
    assert {"resolucion", "plan_origen_id"} <= set(nuevo["plan"])


@pytest.mark.parametrize("nombre", ["excel_pm01", "excel_pm01_con_oficio", "nuevo_plan"])
def test_el_backend_acepta_la_carga_de_la_3_0_y_la_manda_igual(nombre: str) -> None:
    carga = carga_de_paridad(nombre)
    cuerpo = CargaPlanCuerpo.model_validate_json(json.dumps(carga))
    enviada = carga_recibida(cuerpo)
    assert enviada == carga  # mismas llaves y valores (100 == 100.0): ni quita ni agrega nada
    revisar_carga(enviada)


# --- revisar_carga ---------------------------------------------------------------------------------------------------


def test_una_fecha_que_no_existe_se_rechaza_antes_de_la_base() -> None:
    carga = carga_de_paridad("excel_pm01")
    carga["hallazgos"][0]["acciones"][0]["fecha_fin"] = "2026-02-31"
    with pytest.raises(DatosRechazados) as e:
        revisar_carga(carga)
    assert str(e.value) == MENSAJE_FECHA


@pytest.mark.parametrize(
    ("nivel", "campo"),
    [
        ("plan", "fecha_informe"),
        ("plan", "fecha_suscripcion"),
        ("plan", "fecha_radicacion_informe"),
        ("accion", "fecha_inicio"),
        ("accion", "fecha_fin"),
        ("accion", "fecha_corte"),
    ],
)
def test_validacion_cada_fecha_de_la_carga_que_no_existe_es_422_sin_llegar_a_la_base(nivel: str, campo: str) -> None:
    """Validador B-36 p4: cada una de las 6 fechas que ``pm_importar`` convierte con ``::date`` (39:324, :328, :354,
    :362) se revisa ANTES de la base. Sin esta prueba, quitar ``fecha_corte`` (o otra) de ``revisar_carga`` no se
    detectaba (mutación V4 de ``docs/backend/VALIDACION_B36_PARTE4.md``)."""
    carga = carga_de_paridad("excel_pm01")
    destino = carga["plan"] if nivel == "plan" else carga["hallazgos"][0]["acciones"][0]
    destino[campo] = "2026-02-31"  # cumple el patrón AAAA-MM-DD pero no existe
    cuerpo = CargaPlanCuerpo.model_validate_json(json.dumps(carga))  # el modelo de la API la deja pasar
    repositorio = RepositorioSimulado()
    with pytest.raises(DatosRechazados) as e:
        asyncio.run(casos.importar(repositorio, carga_recibida(cuerpo)))
    assert str(e.value) == MENSAJE_FECHA
    assert repositorio.llamadas == []


def test_demasiadas_acciones_en_total_se_rechazan() -> None:
    accion = {"fecha_inicio": "2026-01-01"}
    hallazgos = [{"acciones": [accion] * 100} for _ in range(MAX_ACCIONES // 100 + 1)]
    with pytest.raises(DatosRechazados) as e:
        revisar_carga({"plan": {}, "hallazgos": hallazgos})
    assert str(e.value) == MENSAJE_DEMASIADAS_ACCIONES


def test_fecha_de() -> None:
    assert fecha_de("2026-06-30") == date(2026, 6, 30)
    with pytest.raises(DatosRechazados):
        fecha_de("2026-06-31")


# --- SQL -------------------------------------------------------------------------------------------------------------

SQL = {n: v for n, v in vars(parte4_bd).items() if n.startswith("_SQL_")}


def test_todo_el_sql_pasa_la_lista_blanca_y_no_toca_la_auditoria() -> None:
    assert len(SQL) == 14
    for nombre, texto in SQL.items():
        revisar_sql(texto)
        assert "audit_log" not in texto, nombre


@pytest.mark.parametrize(
    ("tipo", "tabla", "sufijo"), [("pror", "pm_prorrogas", "PRORROGA"), ("inf", "pm_informes_avance", "INFORME")]
)
def test_insert_y_update_tienen_las_columnas_en_el_orden_del_dominio(tipo: TipoParte4, tabla: str, sufijo: str) -> None:
    columnas = COLUMNAS_AL_CREAR_P4[tipo]
    insert = SQL[f"_SQL_CREAR_{sufijo}"]
    m = re.match(rf"insert into public\.{tabla} \((.+?)\) values", insert)
    assert m is not None
    assert tuple(c.strip() for c in m.group(1).split(",")) == columnas
    update = SQL[f"_SQL_ACTUALIZAR_{sufijo}"]
    asignadas = re.findall(
        r"(\w+) = case when '(\w+)' = any\(\$1::text\[\]\) then \$(\d+)::\w+ else \w\.(\w+) end", update
    )
    assert [a[0] for a in asignadas] == list(columnas)
    for indice, (columna, nombre, parametro, actual) in enumerate(asignadas):
        assert columna == nombre == actual
        assert int(parametro) == indice + 2
    assert update.endswith(f"where {update.split()[2]}.id = ${len(columnas) + 2} returning {update.split()[2]}.id")


def test_las_funciones_se_llaman_con_los_argumentos_de_la_3_0() -> None:
    """Mismos argumentos (en número y tipo) que las RPC de ``frontend/src/datos/supabase/index.ts`` y que la firma de la
    huella (``supabase/huella_esquema.json``)."""
    huella = json.loads((RAIZ_REPOSITORIO / "supabase" / "huella_esquema.json").read_text(encoding="utf-8"))
    firmas = {f["nombre"]: f["argumentos"] for f in huella["funciones"]}
    esperado = {
        "_SQL_IMPORTAR": ("pm_importar", ["jsonb"]),
        "_SQL_RESTAURAR": ("pm_restaurar", ["bigint"]),
        "_SQL_RESOLVER_PRORROGA": ("pm_resolver_prorroga", ["uuid", "text", "text", "date"]),
        "_SQL_ENVIAR_FORMULACION": ("pm_enviar_formulacion", ["uuid"]),
        "_SQL_REVISAR_FORMULACION": ("pm_revisar_formulacion", ["uuid", "text", "text"]),
        "_SQL_MARCAR_SIA": ("pm_marcar_sia", ["uuid", "date"]),
        "_SQL_BUSCAR_INFORME": ("pm_buscar_informe", ["text", "text"]),
    }
    for constante, (funcion, tipos) in esperado.items():
        texto = SQL[constante]
        assert f"public.{funcion}(" in texto
        assert re.findall(r"\$\d+::(\w+)", texto) == tipos, constante
        tipos_huella = [argumento.split()[1] for argumento in firmas[funcion].split(", ")]
        assert tipos_huella == tipos, funcion
    assert firmas["pm_papelera"] == ""


# --- conversión y casos de uso ---------------------------------------------------------------------------------------


def test_valores_de_la_prorroga_se_convierten_segun_la_huella() -> None:
    valores = valores_para_bd_p4(
        "pror",
        {"plan_id": UUID_X, "accion_id": None, "fecha_nueva": "2026-02-15", "observaciones": "x"},
    )
    assert str(valores["plan_id"]) == UUID_X
    assert valores["accion_id"] is None
    assert valores["fecha_nueva"] == date(2026, 2, 15)
    with pytest.raises(DatosRechazados) as e:
        valores_para_bd_p4("pror", {"fecha_solicitud": None})
    assert str(e.value) == "El campo fecha_solicitud no puede quedar vacío"


@dataclass
class RepositorioSimulado:
    resultado: Resultado = "hecho"
    llamadas: list[tuple[str, Any]] = field(default_factory=list)

    async def crear(self, cambio: CambioP4) -> str:
        self.llamadas.append(("crear", cambio))
        return UUID_X

    async def actualizar(self, cambio: CambioP4, registro_id: str) -> Resultado:
        self.llamadas.append(("actualizar", cambio))
        return self.resultado

    async def importar(self, carga_json: str) -> str:
        self.llamadas.append(("importar", carga_json))
        return UUID_X

    async def papelera(self) -> list[Fila]:
        return []

    async def restaurar(self, audit_id: int) -> str:
        return "1 registro(s) restaurado(s)"

    async def resolver_prorroga(self, prorroga_id: str, estado: str, radicado: str, fecha: date) -> None:
        return None

    async def enviar_formulacion(self, hallazgo_id: str) -> None:
        return None

    async def revisar_formulacion(self, hallazgo_id: str, estado: str, observacion: str) -> None:
        return None

    async def marcar_sia(self, plan_id: str, fecha: date) -> int:
        return 2

    async def buscar_informe(self, contraloria: str, numero: str) -> list[Fila]:
        return []


def test_actualizar_sin_datos_no_llega_a_la_base() -> None:
    repositorio = RepositorioSimulado()
    with pytest.raises(DatosRechazados) as e:
        asyncio.run(casos.actualizar(repositorio, "inf", UUID_X, {}))
    assert str(e.value) == MENSAJE_NADA_QUE_GUARDAR
    assert repositorio.llamadas == []


@pytest.mark.parametrize(
    ("resultado", "error", "texto"),
    [("no_visible", NoEncontrado, MENSAJE_NO_EXISTE), ("sin_permiso", SinPermiso, MENSAJE_SIN_PERMISO)],
)
def test_sin_filas_es_404_o_403(resultado: Resultado, error: type[Exception], texto: str) -> None:
    with pytest.raises(error) as e:
        asyncio.run(casos.actualizar(RepositorioSimulado(resultado), "pror", UUID_X, {"observaciones": "x"}))
    assert str(e.value) == texto


def test_importar_manda_la_carga_como_json_y_no_llega_si_la_fecha_no_existe() -> None:
    repositorio = RepositorioSimulado()
    carga = carga_de_paridad("excel_pm01")
    assert asyncio.run(casos.importar(repositorio, carga)) == UUID_X
    assert json.loads(repositorio.llamadas[0][1]) == carga
    carga["plan"]["fecha_suscripcion"] = "2026-13-01"
    repositorio = RepositorioSimulado()
    with pytest.raises(DatosRechazados):
        asyncio.run(casos.importar(repositorio, carga))
    assert repositorio.llamadas == []


# --- errores de la base ----------------------------------------------------------------------------------------------


def _con(error: Exception, **atributos: str) -> Exception:
    for nombre, valor in atributos.items():
        setattr(error, nombre, valor)
    return error


@pytest.mark.parametrize(
    ("error", "esperado", "mensaje"),
    [
        (
            _con(asyncpg.UniqueViolationError("x"), constraint_name="pm_prorrogas_una_accion"),
            Conflicto,
            MENSAJE_PRORROGA_UNA_VEZ,
        ),
        (
            _con(asyncpg.UniqueViolationError("x"), constraint_name="pm_prorrogas_una_present"),
            Conflicto,
            MENSAJE_PRORROGA_UNA_VEZ,
        ),
        (
            _con(asyncpg.UniqueViolationError("x"), constraint_name="pm_informes_avance_plan_id_corte_key"),
            Conflicto,
            MENSAJE_REGISTRO_REPETIDO,
        ),
        (
            _con(asyncpg.CheckViolationError("x"), constraint_name="pm_prorrogas_check2"),
            DatosRechazados,
            MENSAJE_PRORROGA_FECHA_NUEVA,
        ),
        (
            _con(asyncpg.CheckViolationError("x"), constraint_name="pm_informes_avance_corte_check"),
            DatosRechazados,
            MENSAJE_CORTE_INFORME,
        ),
        (
            _con(asyncpg.RaiseError("x"), message="La prórroga ya fue resuelta"),
            DatosRechazados,
            "La prórroga ya fue resuelta",
        ),
        (
            _con(asyncpg.InsufficientPrivilegeError("x"), message="new row violates row-level security policy"),
            SinPermiso,
            MENSAJE_SIN_PERMISO,
        ),
    ],
)
def test_errores_de_la_base_con_los_textos_de_la_3_0(error: Exception, esperado: type[Exception], mensaje: str) -> None:
    with pytest.raises(esperado) as e, errores_de_planes_p4():
        raise error
    assert str(e.value) == mensaje


def test_los_textos_son_los_de_la_3_0() -> None:
    norma = (RAIZ_REPOSITORIO / "frontend/src/features/planes/Norma.tsx").read_text(encoding="utf-8")
    assert f"'{MENSAJE_PRORROGA_UNA_VEZ}'" in norma
    assert "una_accion|una_present|una_informe|duplicate" in norma
    fuente = (RAIZ_REPOSITORIO / "frontend/src/datos/supabase/index.ts").read_text(encoding="utf-8")
    assert f"'{MENSAJE_REGISTRO_REPETIDO}'" in fuente


# --- API sin base: cuerpos cerrados, rutas y roles -------------------------------------------------------------------

API = "/api/v1/planes"
PRORROGA = {
    "plan_id": UUID_X,
    "accion_id": None,
    "tipo": "presentacion",
    "corte": None,
    "fecha_solicitud": "2026-01-02",
    "radicado_solicitud": "",
    "fecha_vencimiento_anterior": "2026-01-30",
    "fecha_nueva": "2026-02-15",
    "estado": "solicitada",
    "observaciones": "",
}


@pytest.fixture
def api() -> tuple[TestClient, dict[Rol, dict[str, str]]]:
    perfiles = PerfilesSimulados()
    cabeceras = {rol: cabecera(token_de(perfiles.agregar(rol))) for rol in Rol}
    app = crear_app(config_de_prueba(), verificador=VerificadorSimulado(), perfiles=perfiles)
    return TestClient(app), cabeceras


def _carga_con(**cambios: Any) -> dict[str, Any]:
    carga = carga_de_paridad("excel_pm01")
    carga.update(cambios)
    return carga


def _plan_con(**cambios: Any) -> dict[str, Any]:
    carga = carga_de_paridad("excel_pm01")
    carga["plan"].update(cambios)
    return carga


def _accion_con(**cambios: Any) -> dict[str, Any]:
    carga = carga_de_paridad("excel_pm01")
    carga["hallazgos"][0]["acciones"][0].update(cambios)
    return carga


@pytest.mark.parametrize(
    ("metodo", "ruta", "cuerpo"),
    [
        ("POST", "/importaciones", _carga_con(otra="x")),
        ("POST", "/importaciones", _plan_con(created_by=UUID_X)),
        ("POST", "/importaciones", _plan_con(id=UUID_X)),
        ("POST", "/importaciones", _accion_con(estado="validado")),  # el avance lo valida la función, no el cuerpo
        ("POST", "/importaciones", _accion_con(soporte_path="pm/x.pdf")),
        ("POST", "/importaciones", _accion_con(cantidad="100")),
        ("POST", "/importaciones", _plan_con(fecha_suscripcion="")),
        ("POST", "/importaciones", _plan_con(ente_id="3")),
        ("POST", "/importaciones", _carga_con(hallazgos=[{}] * 501)),
        ("POST", "/prorrogas", {**PRORROGA, "radicado_respuesta": "1"}),
        ("POST", "/prorrogas", {**PRORROGA, "created_by": UUID_X}),
        ("POST", "/prorrogas", {k: v for k, v in PRORROGA.items() if k != "fecha_nueva"}),
        ("PUT", f"/prorrogas/{UUID_X}", {"fecha_respuesta": "2026-01-10"}),
        ("POST", f"/prorrogas/{UUID_X}/resolucion", {"estado": "concedida", "radicado": "", "fecha": "15/01/2026"}),
        ("POST", f"/prorrogas/{UUID_X}/resolucion", {"estado": "concedida", "radicado": ""}),
        ("POST", "/informes", {"plan_id": UUID_X, "corte": "2026-06-30"}),
        ("PUT", f"/informes/{UUID_X}", {"created_by": UUID_X}),
        ("POST", f"/hallazgos/{UUID_X}/revision", {"estado": "validado"}),
        ("POST", f"/hallazgos/{UUID_X}/revision", {"estado": "validado", "observacion": "", "revisado_por": "x"}),
        ("POST", f"/{UUID_X}/sia", {"fecha": "2026-01-15", "plan_id": UUID_X}),
        ("POST", "/papelera/0/restauracion", None),
        ("POST", "/papelera/abc/restauracion", None),
    ],
)
def test_cuerpo_con_campos_ajenos_o_mal_tipados_es_422_sin_llegar_a_la_base(
    api: tuple[TestClient, dict[Rol, dict[str, str]]], metodo: str, ruta: str, cuerpo: dict[str, Any] | None
) -> None:
    cliente, cabeceras = api
    with cliente:
        r = cliente.request(metodo, API + ruta, json=cuerpo, headers=cabeceras[Rol.ADMIN])
    assert (r.status_code, r.json()["codigo"]) == (422, "datos_invalidos"), r.text


def test_una_fecha_inexistente_en_la_resolucion_es_422_sin_llegar_a_la_base(
    api: tuple[TestClient, dict[Rol, dict[str, str]]],
) -> None:
    cliente, cabeceras = api
    cuerpo = {"estado": "concedida", "radicado": "", "fecha": "2026-02-30"}
    with cliente:
        r = cliente.post(f"{API}/prorrogas/{UUID_X}/resolucion", json=cuerpo, headers=cabeceras[Rol.CONTROL_INTERNO])
    assert (r.status_code, r.json()["detail"]) == (422, MENSAJE_FECHA), r.text


def test_la_papelera_no_se_confunde_con_el_id_de_un_plan(api: tuple[TestClient, dict[Rol, dict[str, str]]]) -> None:
    """``GET /papelera`` se registra ANTES de ``GET /{plan_id}``: con la regla de la papelera (admin y control interno)
    y sin base responde 503, no 422 de «papelera no es un UUID» ni el 403 de otra regla."""
    cliente, cabeceras = api
    with cliente:
        assert cliente.get(f"{API}/papelera", headers=cabeceras[Rol.ADMIN]).status_code == 503
        assert cliente.get(f"{API}/papelera", headers=cabeceras[Rol.SECRETARIO]).status_code == 403


SUPERVISA = {Rol.ADMIN, Rol.CONTROL_INTERNO}
EDITAN = {Rol.ADMIN, Rol.CONTROL_INTERNO, Rol.SECRETARIO, Rol.ENLACE}


@pytest.mark.parametrize(
    ("metodo", "ruta", "cuerpo", "roles"),
    [
        ("POST", "/importaciones", carga_de_paridad("excel_pm01"), EDITAN),
        ("GET", "/papelera", None, SUPERVISA),
        ("POST", "/papelera/7/restauracion", None, SUPERVISA),
        ("POST", "/prorrogas", PRORROGA, SUPERVISA),
        ("PUT", f"/prorrogas/{UUID_X}", {"observaciones": "x"}, SUPERVISA),
        (
            "POST",
            f"/prorrogas/{UUID_X}/resolucion",
            {"estado": "negada", "radicado": "", "fecha": "2026-01-15"},
            SUPERVISA,
        ),
        ("PUT", f"/informes/{UUID_X}", {"observaciones": "x"}, SUPERVISA),
        ("POST", "/informes/buscar", {"contraloria": "x", "numero": "1"}, set(Rol)),
        ("POST", f"/hallazgos/{UUID_X}/envio", None, {Rol.ADMIN, Rol.SECRETARIO, Rol.ENLACE}),
        ("POST", f"/hallazgos/{UUID_X}/revision", {"estado": "validado", "observacion": ""}, SUPERVISA),
        ("POST", f"/{UUID_X}/sia", {"fecha": "2026-01-15"}, EDITAN),
    ],
)
def test_roles_de_cada_ruta_son_los_de_la_base(
    api: tuple[TestClient, dict[Rol, dict[str, str]]], metodo: str, ruta: str, cuerpo: Any, roles: set[Rol]
) -> None:
    cliente, cabeceras = api
    with cliente:
        for rol in Rol:
            r = cliente.request(metodo, API + ruta, json=cuerpo, headers=cabeceras[rol])
            assert r.status_code == (503 if rol in roles else 403), (rol, r.text)
        assert cliente.request(metodo, API + ruta, json=cuerpo).status_code == 401
