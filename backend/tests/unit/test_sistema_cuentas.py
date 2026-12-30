"""B-37 · ``modules/sistema`` y ``modules/cuentas`` sin base de datos.

* Reglas del dominio (validaciones de la pantalla repetidas en el servidor, conversión de lo que responden las
  funciones, nombres de copias, barreras de ``revisar_cambio``).
* Rutas que reenvían a las funciones, con ``tests/ayudas_funciones.FuncionesSimuladas``: el token que llega a la
  función es el de la petición, el rol se filtra ANTES de llamar, el cuerpo es el de la 3.0, no-store, límites de
  frecuencia y entradas con campos de más.
* Copias guardadas con ``core/almacen.AlmacenEnMemoria`` sembrado (lo que haría la función «respaldo»).
"""

from __future__ import annotations

from collections.abc import Iterator, Mapping
from typing import Any

import pytest
from fastapi.testclient import TestClient

from control_entes.core.almacen import AlmacenEnMemoria
from control_entes.core.errores import Codigo, ErrorApi
from control_entes.core.funciones import UsuarioFunciones
from control_entes.core.sesion import Rol
from control_entes.main import crear_app
from control_entes.modules.cuentas.dominio.modelos import (
    MENSAJE_ACTIVAR,
    MENSAJE_FUNCION_VIEJA,
    MENSAJE_LISTO,
    MENSAJE_PROPIA,
    MENSAJE_SIN_CLAVE,
    CambioCuenta,
    clave_de,
    mensaje_de_gestion,
    revisar_cambio,
)
from control_entes.modules.sistema.api import rutas as rutas_sistema
from control_entes.modules.sistema.dominio.modelos import (
    MENSAJE_COPIA,
    MENSAJE_COPIA_CI,
    MENSAJE_DIAS,
    MENSAJE_FIRMANTE_CARGO,
    MENSAJE_FIRMANTE_LARGO,
    MENSAJE_FIRMANTE_NOMBRE,
    MENSAJE_SIN_CAMBIOS,
    PREFIJO_ERROR_CORREO,
    CambiosConfiguracion,
    es_respaldo,
    kb_de,
    limpiar_cambios,
    nombre_respaldo_valido,
    respaldo_creado,
    resultado_resumen,
    vista_previa_de,
    vista_previa_requerimientos_de,
)
from tests.ayudas import PerfilesSimulados, RegistroDescargasFalso, VerificadorSimulado, cabecera, token_de
from tests.ayudas_funciones import RESPUESTAS_SIMULADAS, FuncionesSimuladas
from tests.conftest import config_de_prueba

SISTEMA = "/api/v1/sistema"
CUENTAS = "/api/v1/cuentas"
ID = "00000000-0000-4000-8000-0000000000b1"

# --- Reglas del dominio de sistema -------------------------------------------------------------------------------


@pytest.mark.parametrize(("dias", "error"), [(0, MENSAJE_DIAS), (1, None), (30, None), (31, MENSAJE_DIAS)])
def test_dias_rojo_entre_1_y_30(dias: int, error: str | None) -> None:
    assert limpiar_cambios(CambiosConfiguracion(dias_rojo=dias))[1] == error


def test_cambios_vacios_se_rechazan() -> None:
    assert limpiar_cambios(CambiosConfiguracion())[1] == MENSAJE_SIN_CAMBIOS


@pytest.mark.parametrize(
    ("copia", "limpia", "error"),
    [
        ("", "", None),
        ("  Control.Interno@Cali.Gov.Co ", "control.interno@cali.gov.co", None),
        ("persona@gmail.com", None, MENSAJE_COPIA),
        ("persona@cali.gov.co.evil.com", None, MENSAJE_COPIA),
    ],
)
def test_copia_de_avisos_vacia_o_cali(copia: str, limpia: str | None, error: str | None) -> None:
    cambios, encontrado = limpiar_cambios(CambiosConfiguracion(avisos_copia_correo=copia))
    assert encontrado == error
    if error is None:
        assert cambios.avisos_copia_correo == limpia


@pytest.mark.parametrize(
    ("copia", "limpia", "error"),
    [
        ("", "", None),
        ("  Enlace.CI@Cali.gov.co ", "enlace.ci@cali.gov.co", None),
        ("persona@gmail.com", None, MENSAJE_COPIA_CI),
        ("persona@cali.gov.co.evil.com", None, MENSAJE_COPIA_CI),
        ("a@cali.gov.co,b@cali.gov.co", None, MENSAJE_COPIA_CI),
    ],
)
def test_copia_de_control_interno_vacia_o_cali(copia: str, limpia: str | None, error: str | None) -> None:
    """Script 66: el correo del enlace de Control Interno es vacío (sin copia) o uno solo @cali.gov.co."""
    cambios, encontrado = limpiar_cambios(CambiosConfiguracion(avisos_req_copia_ci=copia))
    assert encontrado == error
    if error is None:
        assert cambios.avisos_req_copia_ci == limpia


def test_casilla_del_aviso_de_requerimientos_es_un_cambio() -> None:
    cambios, error = limpiar_cambios(CambiosConfiguracion(avisos_req_activo=True))
    assert error is None
    assert cambios == CambiosConfiguracion(avisos_req_activo=True)
    assert not CambiosConfiguracion(avisos_req_activo=False).vacio()


def test_correo_disciplinario_sin_espacios_y_lo_demas_igual() -> None:
    cambios, error = limpiar_cambios(
        CambiosConfiguracion(correo_disciplinario="  x@cali.gov.co ", resumen_activo=False)
    )
    assert error is None
    assert cambios == CambiosConfiguracion(correo_disciplinario="x@cali.gov.co", resumen_activo=False)


@pytest.mark.parametrize(
    ("nombre", "cargo", "error"),
    [
        ("", "Alcalde Distrital de Santiago de Cali", None),  # nombre sin configurar: se permite
        ("  Nombre Ficticio ", " Alcalde ", None),
        ("Ana", "Alcalde", MENSAJE_FIRMANTE_NOMBRE),
        ("Nombre Ficticio", " a ", MENSAJE_FIRMANTE_CARGO),
        ("N" * 201, "Alcalde", MENSAJE_FIRMANTE_LARGO),
        ("Nombre Ficticio", "C" * 201, MENSAJE_FIRMANTE_LARGO),
        (None, "Alcalde", None),
        ("Nombre Ficticio", None, None),
    ],
)
def test_firmante_de_los_planes_como_la_3_0(nombre: str | None, cargo: str | None, error: str | None) -> None:
    """Script 43 (validador, 8-dic-2026): mismas reglas que ``validarFirmantePlanes`` (configuracion.ts)."""
    cambios, encontrado = limpiar_cambios(
        CambiosConfiguracion(firmante_planes_nombre=nombre, firmante_planes_cargo=cargo)
    )
    assert encontrado == error
    if error is None:
        assert cambios.firmante_planes_nombre == (nombre.strip() if nombre is not None else None)
        assert cambios.firmante_planes_cargo == (cargo.strip() if cargo is not None else None)


@pytest.mark.parametrize(
    ("nombre", "listado", "valido"),
    [
        ("respaldo_2026-12-05_2300.json.gz", True, True),
        ("respaldo_.json.gz", True, True),
        ("respaldo_2026 12.json.gz", True, False),  # se lista (la 3.0 lo muestra) pero no se pide su enlace
        ("respaldo_x.json", False, False),
        ("otro_2026.json.gz", False, False),
        ("respaldo_../../soportes/x.json.gz", True, False),
        ("respaldo_a\n.json.gz", False, False),
        ("respaldo_" + "a" * 101 + ".json.gz", True, False),
    ],
)
def test_nombres_de_copias(nombre: str, listado: bool, valido: bool) -> None:
    assert es_respaldo(nombre) is listado
    assert nombre_respaldo_valido(nombre) is valido


@pytest.mark.parametrize(
    ("tamano", "kb"), [(None, None), (0, None), (1, 0), (511, 0), (512, 1), (1536, 2), (423_936, 414)]
)
def test_kb_como_math_round(tamano: int | None, kb: int | None) -> None:
    assert kb_de(tamano) == kb


def test_resultado_del_resumen_y_de_la_copia() -> None:
    assert resultado_resumen({"enviados": 3, "errores": []}).enviados == 3
    con_error = resultado_resumen({"enviados": 0, "errores": ["535 rechazado", "otro"]})
    assert con_error.error_correo == PREFIJO_ERROR_CORREO + "535 rechazado"
    assert resultado_resumen({"enviados": "3"}).enviados == 0  # Number(x ?? 0) de algo que no es número → 0 aquí
    assert resultado_resumen({"enviados": True}).enviados == 0
    creado = respaldo_creado({"registros": 4252, "kb": 414})
    assert (creado.registros, creado.kb) == (4252, 414)
    assert respaldo_creado({}).registros == 0


def test_vista_previa_exige_la_forma_de_la_funcion() -> None:
    buena = dict(RESPUESTAS_SIMULADAS["avisos-planes"])
    buena["dependencias"] = [{"dependencia": "Ficticia", "previo": 1, "atraso": 0, "correo": "t@cali.gov.co"}]
    vista = vista_previa_de(buena)
    assert vista is not None
    assert vista.dependencias[0].dependencia == "Ficticia"
    assert vista_previa_de({**buena, "hoy": None}) is None
    assert vista_previa_de({**buena, "sin_dependencia": True}) is None
    assert vista_previa_de({**buena, "dependencias": [{"dependencia": "X"}]}) is None
    assert vista_previa_de({**buena, "dependencias": ["texto"]}) is None


def test_vista_previa_de_requerimientos_exige_la_forma_de_la_funcion() -> None:
    buena = dict(RESPUESTAS_SIMULADAS["avisos-requerimientos"])
    buena["dependencias"] = [{"dependencia": "Ficticia", "previo": 2, "vencido": 1, "correo": "t@cali.gov.co"}]
    buena["administradores"] = ["admin.ficticio@cali.gov.co"]
    vista = vista_previa_requerimientos_de(buena)
    assert vista is not None
    assert (vista.dependencias[0].previo, vista.dependencias[0].vencido) == (2, 1)
    assert vista.administradores == ["admin.ficticio@cali.gov.co"]
    assert vista_previa_requerimientos_de({**buena, "copia_ci": None}) is None
    assert vista_previa_requerimientos_de({**buena, "administradores": [3]}) is None
    assert vista_previa_requerimientos_de({**buena, "copia_ci_requerimientos": True}) is None
    assert vista_previa_requerimientos_de({**buena, "dependencias": [{"dependencia": "X"}]}) is None
    assert vista_previa_requerimientos_de(dict(RESPUESTAS_SIMULADAS["avisos-planes"])) is None
    # Script 68: sin los campos (función anterior), None; con ellos, se pasan; si no son bool, None
    assert (vista.a_dependencias, vista.columna_68) == (None, None)
    con_68 = vista_previa_requerimientos_de({**buena, "a_dependencias": False, "columna_68": True})
    assert con_68 is not None
    assert (con_68.a_dependencias, con_68.columna_68) == (False, True)
    raro = vista_previa_requerimientos_de({**buena, "a_dependencias": "no", "columna_68": 1})
    assert raro is not None
    assert (raro.a_dependencias, raro.columna_68) == (None, None)


def test_casilla_a_dependencias_del_68_es_un_cambio() -> None:
    """Script 68: «Enviar también a las dependencias» se guarda tal cual (False = solo Control Interno)."""
    cambios, error = limpiar_cambios(CambiosConfiguracion(avisos_req_a_dependencias=False))
    assert error is None
    assert cambios == CambiosConfiguracion(avisos_req_a_dependencias=False)
    assert not CambiosConfiguracion(avisos_req_a_dependencias=False).vacio()
    cambios, error = limpiar_cambios(
        CambiosConfiguracion(
            avisos_req_activo=True, avisos_req_copia_ci=" Enlace@Cali.gov.co", avisos_req_a_dependencias=True
        )
    )
    assert error is None
    assert cambios == CambiosConfiguracion(
        avisos_req_activo=True, avisos_req_copia_ci="enlace@cali.gov.co", avisos_req_a_dependencias=True
    )


def test_fecha_del_ultimo_resumen_del_72_llega_como_en_el_directo() -> None:
    """Validación del PR #291 (paridad B-51): el directo hace select * de config y trae avisos_req_ultimo_resumen; el
    backend debe devolverla también (la escribe solo la función; la 3.0 no la edita)."""
    from control_entes.modules.sistema.dominio.modelos import CAMPOS_CONFIGURACION

    assert "avisos_req_ultimo_resumen" in CAMPOS_CONFIGURACION
    datos = {"dias_rojo": 5, "correo_disciplinario": "", "avisos_req_ultimo_resumen": "2026-12-30"}
    r = rutas_sistema.ConfiguracionGeneralRespuesta.model_validate(datos)
    assert r.model_dump(exclude_unset=True)["avisos_req_ultimo_resumen"] == "2026-12-30"
    assert "avisos_req_ultimo_resumen" not in rutas_sistema.CambiosConfiguracionEntrada.model_fields


# --- Reglas del dominio de cuentas -------------------------------------------------------------------------------


def _cambio(id_: str = ID, rol: Any = "enlace", activo: bool = True) -> CambioCuenta:
    return CambioCuenta(id=id_, rol=rol, dependencia_id=3, activo=activo)


def test_revisar_cambio() -> None:
    quien = "00000000-0000-4000-8000-0000000000a1"
    assert revisar_cambio(_cambio(), activo_antes=True, quien=quien) is None
    assert revisar_cambio(_cambio(activo=False), activo_antes=True, quien=quien) is None
    assert revisar_cambio(_cambio(activo=False), activo_antes=False, quien=quien) is None
    # Activar una inactiva por la base saltaría el aseguramiento de gestion-cuentas (L-53).
    assert revisar_cambio(_cambio(activo=True), activo_antes=False, quien=quien) == MENSAJE_ACTIVAR
    # La propia cuenta: ni quitarse el rol admin ni desactivarse; sí cambiar su dependencia.
    assert revisar_cambio(_cambio(quien, "enlace"), activo_antes=True, quien=quien) == MENSAJE_PROPIA
    assert revisar_cambio(_cambio(quien, "admin", activo=False), activo_antes=True, quien=quien) == MENSAJE_PROPIA
    assert revisar_cambio(_cambio(quien, "admin"), activo_antes=True, quien=quien) is None


def test_mensaje_y_clave_de_la_funcion() -> None:
    assert mensaje_de_gestion({"ok": True}) == MENSAJE_LISTO
    assert mensaje_de_gestion({"mensaje": "Hecho"}) == "Hecho"
    assert mensaje_de_gestion({"mensaje": 5}) == MENSAJE_LISTO
    assert len(mensaje_de_gestion({"mensaje": "x" * 900})) == 500
    assert clave_de({"ok": True}) is None
    assert clave_de({"clave": ""}) is None
    assert clave_de({"clave": "CaliX", "mensaje": "m"}) == ("CaliX", "m")
    assert clave_de({"clave": "CaliX"}) == ("CaliX", "")


# --- Rutas con funciones simuladas -------------------------------------------------------------------------------


class _Entorno:
    def __init__(self, funciones: Any = None, almacen: AlmacenEnMemoria | None = None) -> None:
        self.perfiles = PerfilesSimulados()
        self.funciones = funciones if funciones is not None else FuncionesSimuladas()
        self.almacen = almacen or AlmacenEnMemoria()
        self.subs = {rol: self.perfiles.agregar(rol) for rol in Rol}
        self.tokens = {rol: token_de(sub) for rol, sub in self.subs.items()}

    def h(self, rol: Rol) -> dict[str, str]:
        return cabecera(self.tokens[rol])

    def cliente(self) -> Iterator[TestClient]:
        app = crear_app(
            config_de_prueba(),
            verificador=VerificadorSimulado(),
            perfiles=self.perfiles,
            almacen=self.almacen,
            funciones=self.funciones,
        )
        with TestClient(app) as c:
            yield c


@pytest.fixture
def entorno() -> _Entorno:
    return _Entorno()


@pytest.fixture
def cliente(entorno: _Entorno) -> Iterator[TestClient]:
    yield from entorno.cliente()


def test_proxys_llevan_el_token_de_la_peticion_y_el_cuerpo_de_la_3_0(entorno: _Entorno, cliente: TestClient) -> None:
    admin = entorno.h(Rol.ADMIN)
    r = cliente.post(f"{SISTEMA}/resumen/prueba", headers=admin)
    assert (r.status_code, r.json()) == (200, {"enviados": 1})
    r = cliente.get(f"{SISTEMA}/avisos/vista-previa", headers=admin)
    assert r.status_code == 200
    assert r.json()["hoy"] == "2026-12-07"
    r = cliente.get(f"{SISTEMA}/avisos-requerimientos/vista-previa", headers=admin)
    assert r.status_code == 200
    assert r.json()["copia_ci"] == ""
    # Script 68: la respuesta simulada (anterior al 68) no trae los campos y la ruta tampoco los inventa
    assert "a_dependencias" not in r.json()
    assert "columna_68" not in r.json()
    r = cliente.post(f"{SISTEMA}/respaldos", headers=admin)
    assert (r.status_code, r.json()) == (200, {"registros": 10, "kb": 1})
    llamadas = entorno.funciones.llamadas
    assert [(n, c) for n, c, _ in llamadas] == [
        ("resumen-semanal", {"prueba": True}),
        ("avisos-planes", {"vista_previa": True}),
        ("avisos-requerimientos", {"vista_previa": True}),
        ("respaldo", {}),
    ]
    assert all(t == entorno.tokens[Rol.ADMIN] for _, _, t in llamadas)


def test_vista_previa_de_requerimientos_pasa_lo_del_68(monkeypatch: pytest.MonkeyPatch) -> None:
    """Script 68: si la función dice a_dependencias y columna_68, la ruta los devuelve igual (como la 3.0)."""
    monkeypatch.setitem(
        RESPUESTAS_SIMULADAS,
        "avisos-requerimientos",
        {**RESPUESTAS_SIMULADAS["avisos-requerimientos"], "a_dependencias": False, "columna_68": False},
    )
    e = _Entorno()
    for c in e.cliente():
        r = c.get(f"{SISTEMA}/avisos-requerimientos/vista-previa", headers=e.h(Rol.ADMIN))
        assert r.status_code == 200
        assert (r.json()["a_dependencias"], r.json()["columna_68"]) == (False, False)


RESUMEN_72 = {
    "copia_ci_vencidos": 8,
    "copia_ci_respondidos": 2,
    "dia_resumen": False,
    "proximo_resumen": "2027-01-04",
    "ultimo_resumen": "2026-12-30",
    "columna_72": True,
}


def test_vista_previa_de_requerimientos_lee_lo_del_72() -> None:
    """Scripts 69 y 72 (resumen cada 5 días): se pasan si tienen la forma; si no, None (como el 68)."""
    base = dict(RESPUESTAS_SIMULADAS["avisos-requerimientos"])
    vacia = vista_previa_requerimientos_de(base)
    assert vacia is not None
    assert [getattr(vacia, k) for k in RESUMEN_72] == [None] * 6
    con = vista_previa_requerimientos_de({**base, **RESUMEN_72})
    assert con is not None
    assert {k: getattr(con, k) for k in RESUMEN_72} == RESUMEN_72
    raro = vista_previa_requerimientos_de(
        {
            **base,
            "copia_ci_vencidos": True,
            "copia_ci_respondidos": "2",
            "dia_resumen": 1,
            "proximo_resumen": 5,
            "ultimo_resumen": None,
            "columna_72": "si",
        }
    )
    assert raro is not None
    assert [getattr(raro, k) for k in RESUMEN_72] == [None] * 6


def test_vista_previa_de_requerimientos_pasa_lo_del_72(monkeypatch: pytest.MonkeyPatch) -> None:
    """La ruta devuelve los campos del resumen cada 5 días igual que la función; sin ellos, no los inventa."""
    monkeypatch.setitem(
        RESPUESTAS_SIMULADAS, "avisos-requerimientos", {**RESPUESTAS_SIMULADAS["avisos-requerimientos"], **RESUMEN_72}
    )
    e = _Entorno()
    for c in e.cliente():
        r = c.get(f"{SISTEMA}/avisos-requerimientos/vista-previa", headers=e.h(Rol.ADMIN))
        assert r.status_code == 200
        assert {k: r.json()[k] for k in RESUMEN_72} == RESUMEN_72


def test_vista_previa_de_requerimientos_sin_lo_del_72_no_lo_inventa(entorno: _Entorno, cliente: TestClient) -> None:
    r = cliente.get(f"{SISTEMA}/avisos-requerimientos/vista-previa", headers=entorno.h(Rol.ADMIN))
    assert r.status_code == 200
    assert not set(RESUMEN_72) & set(r.json())


@pytest.mark.parametrize("rol", [Rol.ALCALDE, Rol.CONTROL_INTERNO, Rol.SECRETARIO, Rol.ENLACE])
def test_proxys_rechazan_otros_roles_sin_llamar_a_la_funcion(rol: Rol, entorno: _Entorno, cliente: TestClient) -> None:
    for metodo, ruta, cuerpo in [
        ("POST", f"{SISTEMA}/resumen/prueba", None),
        ("GET", f"{SISTEMA}/avisos/vista-previa", None),
        ("GET", f"{SISTEMA}/avisos-requerimientos/vista-previa", None),
        ("POST", f"{SISTEMA}/respaldos", None),
        ("POST", f"{CUENTAS}/acciones", {"accion": "enlace_clave", "correo": "persona.ficticia@cali.gov.co"}),
        ("POST", f"{CUENTAS}/{ID}/clave-temporal", None),
    ]:
        r = cliente.request(metodo, ruta, headers=entorno.h(rol), json=cuerpo)
        assert r.status_code == 403, (ruta, r.text)
    assert entorno.funciones.llamadas == []


def test_sin_sesion_401_y_admin_sin_aal2_403(entorno: _Entorno, cliente: TestClient) -> None:
    assert cliente.post(f"{SISTEMA}/respaldos").status_code == 401
    aal1 = cabecera(token_de(entorno.subs[Rol.ADMIN], aal="aal1"))
    assert cliente.post(f"{SISTEMA}/respaldos", headers=aal1).status_code == 403
    assert entorno.funciones.llamadas == []


def test_x_cron_clave_del_cliente_no_llega_a_la_funcion(entorno: _Entorno, cliente: TestClient) -> None:
    """El backend no reenvía cabeceras del cliente: la función solo recibe el token (lo comprueba en detalle
    test_funciones_supabase con el transporte)."""
    r = cliente.post(f"{SISTEMA}/respaldos", headers={**entorno.h(Rol.ADMIN), "x-cron-clave": "inventada"})
    assert r.status_code == 200
    assert entorno.funciones.llamadas[0][1] == {}


def test_limite_de_frecuencia_de_copia_y_resumen(entorno: _Entorno, cliente: TestClient) -> None:
    admin = entorno.h(Rol.ADMIN)
    assert cliente.post(f"{SISTEMA}/respaldos", headers=admin).status_code == 200
    r = cliente.post(f"{SISTEMA}/respaldos", headers=admin)
    assert (r.status_code, r.json()["codigo"]) == (429, Codigo.DEMASIADAS_SOLICITUDES.value)
    assert int(r.headers["Retry-After"]) >= 1
    assert cliente.post(f"{SISTEMA}/resumen/prueba", headers=admin).status_code == 200
    assert cliente.post(f"{SISTEMA}/resumen/prueba", headers=admin).status_code == 429
    assert len(entorno.funciones.llamadas) == 2


class _FuncionesConRespuesta:
    """Responde lo indicado o lanza el error indicado (una sola respuesta para todas las llamadas)."""

    def __init__(self, respuesta: dict[str, Any] | ErrorApi) -> None:
        self.respuesta = respuesta
        self.llamadas: list[tuple[str, dict[str, Any], str]] = []

    async def invocar(self, usuario: UsuarioFunciones, nombre: str, cuerpo: Mapping[str, Any]) -> dict[str, Any]:
        self.llamadas.append((nombre, dict(cuerpo), usuario.token))
        if isinstance(self.respuesta, ErrorApi):
            raise self.respuesta
        return dict(self.respuesta)


def _con(respuesta: dict[str, Any] | ErrorApi) -> tuple[_Entorno, Iterator[TestClient]]:
    e = _Entorno(funciones=_FuncionesConRespuesta(respuesta))
    return e, e.cliente()


def test_resumen_con_error_de_correo_es_502() -> None:
    e, gen = _con({"ok": True, "enviados": 0, "errores": ["535 autenticación rechazada"]})
    for c in gen:
        r = c.post(f"{SISTEMA}/resumen/prueba", headers=e.h(Rol.ADMIN))
        assert r.status_code == 502
        assert r.json()["detail"] == PREFIJO_ERROR_CORREO + "535 autenticación rechazada"


def test_vista_previa_con_otra_forma_es_504() -> None:
    e, gen = _con({"ok": True, "vista_previa": True})
    for c in gen:
        r = c.get(f"{SISTEMA}/avisos/vista-previa", headers=e.h(Rol.ADMIN))
        assert r.status_code == 504
        r = c.get(f"{SISTEMA}/avisos-requerimientos/vista-previa", headers=e.h(Rol.ADMIN))
        assert r.status_code == 504


def test_error_de_la_funcion_pasa_traducido() -> None:
    e, gen = _con(ErrorApi(409, "Esa cuenta ya existe y está activa.", Codigo.CONFLICTO))
    for c in gen:
        r = c.post(
            f"{CUENTAS}/acciones",
            headers=e.h(Rol.ADMIN),
            json={"accion": "preparar", "correo": "p@cali.gov.co", "nombre": "P", "rol": "enlace", "dependencia": "D"},
        )
        assert (r.status_code, r.json()["detail"]) == (409, "Esa cuenta ya existe y está activa.")


def test_gestionar_cuerpo_igual_a_la_3_0_y_no_store(entorno: _Entorno, cliente: TestClient) -> None:
    r = cliente.post(
        f"{CUENTAS}/acciones",
        headers=entorno.h(Rol.ADMIN),
        json={"accion": "cambiar_correo", "id": ID, "correo": "nuevo@cali.gov.co", "nombre": "Nuevo"},
    )
    assert r.status_code == 200
    assert r.json() == {"mensaje": "Acción cambiar_correo hecha (simulación)."}
    assert r.headers["Cache-Control"] == "no-store"
    nombre, cuerpo, _ = entorno.funciones.llamadas[0]
    assert nombre == "gestion-cuentas"
    assert list(cuerpo) == ["accion", "id", "correo", "nombre"]
    assert cuerpo == {"accion": "cambiar_correo", "id": ID, "correo": "nuevo@cali.gov.co", "nombre": "Nuevo"}


@pytest.mark.parametrize(
    "cuerpo",
    [
        {"accion": "clave_temporal", "id": ID},  # tiene su propia ruta
        {"accion": "borrar", "id": ID},
        {"accion": "activar", "id": ID, "extra": 1},
        {"accion": "activar", "id": "no-es-uuid"},
        {"accion": "invitar", "correo": "p@cali.gov.co", "rol": "superusuario"},
        {"id": ID},
    ],
)
def test_acciones_rechaza_lo_que_no_es_del_contrato(
    cuerpo: dict[str, Any], entorno: _Entorno, cliente: TestClient
) -> None:
    r = cliente.post(f"{CUENTAS}/acciones", headers=entorno.h(Rol.ADMIN), json=cuerpo)
    assert r.status_code == 422, r.text
    assert entorno.funciones.llamadas == []


def test_clave_temporal(entorno: _Entorno, cliente: TestClient) -> None:
    r = cliente.post(f"{CUENTAS}/{ID}/clave-temporal", headers=entorno.h(Rol.ADMIN))
    assert r.status_code == 200
    assert r.json() == {"clave": "CaliSIMUsimu23", "mensaje": "Clave temporal (simulación)."}
    assert r.headers["Cache-Control"] == "no-store"
    assert entorno.funciones.llamadas[0][1] == {"accion": "clave_temporal", "id": ID}
    assert cliente.post(f"{CUENTAS}/no-es-uuid/clave-temporal", headers=entorno.h(Rol.ADMIN)).status_code == 422


def test_clave_temporal_funcion_vieja_y_sin_clave() -> None:
    e, gen = _con(ErrorApi(422, "Acción desconocida.", Codigo.DATOS_INVALIDOS))
    for c in gen:
        r = c.post(f"{CUENTAS}/{ID}/clave-temporal", headers=e.h(Rol.ADMIN))
        assert (r.status_code, r.json()["detail"]) == (422, MENSAJE_FUNCION_VIEJA)
    e, gen = _con({"ok": True})
    for c in gen:
        r = c.post(f"{CUENTAS}/{ID}/clave-temporal", headers=e.h(Rol.ADMIN))
        assert (r.status_code, r.json()["detail"]) == (502, MENSAJE_SIN_CLAVE)


def test_funciones_apagadas_por_defecto_503() -> None:
    perfiles = PerfilesSimulados()
    admin = cabecera(token_de(perfiles.agregar(Rol.ADMIN)))
    app = crear_app(config_de_prueba(), verificador=VerificadorSimulado(), perfiles=perfiles)
    with TestClient(app) as c:
        for metodo, ruta in [
            ("POST", f"{SISTEMA}/resumen/prueba"),
            ("GET", f"{SISTEMA}/avisos/vista-previa"),
            ("GET", f"{SISTEMA}/avisos-requerimientos/vista-previa"),
            ("POST", f"{SISTEMA}/respaldos"),
            ("POST", f"{CUENTAS}/{ID}/clave-temporal"),
        ]:
            r = c.request(metodo, ruta, headers=admin)
            assert (r.status_code, r.headers.get("Retry-After")) == (503, "5"), ruta


# --- Entradas que se rechazan antes de la base ---------------------------------------------------------------------


@pytest.mark.parametrize(
    ("cuerpo", "detalle"),
    [
        ({}, MENSAJE_SIN_CAMBIOS),
        ({"dias_rojo": 0}, MENSAJE_DIAS),
        ({"dias_rojo": 31}, MENSAJE_DIAS),
        ({"avisos_copia_correo": "x@gmail.com"}, MENSAJE_COPIA),
    ],
)
def test_configuracion_se_valida_antes_de_la_base(
    cuerpo: dict[str, Any], detalle: str, entorno: _Entorno, cliente: TestClient
) -> None:
    r = cliente.patch(f"{SISTEMA}/configuracion", headers=entorno.h(Rol.ADMIN), json=cuerpo)
    assert (r.status_code, r.json()["detail"]) == (422, detalle)


def test_configuracion_campos_de_mas_o_de_solo_lectura_422(entorno: _Entorno, cliente: TestClient) -> None:
    admin = entorno.h(Rol.ADMIN)
    for cuerpo in ({"respaldo_ultimo": "2026-12-07"}, {"id": 2}, {"dias_rojo": "cinco"}):
        assert cliente.patch(f"{SISTEMA}/configuracion", headers=admin, json=cuerpo).status_code == 422
    assert (
        cliente.patch(
            f"{SISTEMA}/configuracion", headers=entorno.h(Rol.CONTROL_INTERNO), json={"dias_rojo": 5}
        ).status_code
        == 403
    )


def test_errores_y_eventos_entradas_invalidas(entorno: _Entorno, cliente: TestClient) -> None:
    enlace = entorno.h(Rol.ENLACE)
    assert cliente.post(f"{SISTEMA}/errores", headers=enlace, json={"mensaje": "x" * 2001}).status_code == 422
    grande = {"mensaje": "x", "detalle": {"pila": "y" * 9000}}
    assert cliente.post(f"{SISTEMA}/errores", headers=enlace, json=grande).status_code == 422
    assert cliente.post(f"{SISTEMA}/errores", json={"mensaje": "x"}).status_code == 401
    admin = entorno.h(Rol.ADMIN)
    assert cliente.patch(f"{SISTEMA}/eventos/1", headers=admin, json={"revisado": False}).status_code == 422
    assert cliente.patch(f"{SISTEMA}/eventos/0", headers=admin, json={"revisado": True}).status_code == 422
    assert cliente.patch(f"{SISTEMA}/eventos/1", headers=enlace, json={"revisado": True}).status_code == 403


def test_patch_cuenta_entradas_invalidas(entorno: _Entorno, cliente: TestClient) -> None:
    admin = entorno.h(Rol.ADMIN)
    for cuerpo in (
        {"rol": "enlace", "activo": True},  # dependencia_id es obligatorio (puede ser null)
        {"rol": "dios", "dependencia_id": None, "activo": True},
        {"rol": "enlace", "dependencia_id": None, "activo": True, "email": "x@cali.gov.co"},
        {"rol": "enlace", "dependencia_id": 0, "activo": True},
    ):
        assert cliente.patch(f"{CUENTAS}/{ID}", headers=admin, json=cuerpo).status_code == 422, cuerpo


# --- Copias guardadas ------------------------------------------------------------------------------------------------


def test_respaldos_listado_y_enlace(monkeypatch: pytest.MonkeyPatch) -> None:
    registro = RegistroDescargasFalso()
    monkeypatch.setattr(rutas_sistema, "_descargas", lambda *_: registro)
    almacen = AlmacenEnMemoria()
    almacen.sembrar("respaldos", "respaldo_2026-11-29_2300.json.gz", b"a" * 2048, "application/gzip")
    almacen.sembrar("respaldos", "respaldo_2026-12-05_2300.json.gz", b"b" * 423_936, "application/gzip")
    almacen.sembrar("respaldos", "notas.txt", b"x", "application/json")
    almacen.sembrar("respaldos", "respaldo_vacio.json.gz", b"", "application/gzip")
    e = _Entorno(almacen=almacen)
    for c in e.cliente():
        admin = e.h(Rol.ADMIN)
        r = c.get(f"{SISTEMA}/respaldos", headers=admin)
        assert r.status_code == 200
        assert r.json() == [
            {"nombre": "respaldo_vacio.json.gz", "kb": None},
            {"nombre": "respaldo_2026-12-05_2300.json.gz", "kb": 414},
            {"nombre": "respaldo_2026-11-29_2300.json.gz", "kb": 2},
        ]
        r = c.get(f"{SISTEMA}/respaldos/respaldo_2026-12-05_2300.json.gz/enlace", headers=admin)
        assert r.status_code == 200
        assert r.json()["url"] == (
            "memoria://respaldos/respaldo_2026-12-05_2300.json.gz?vence_en=120"
            "&download=respaldo_2026-12-05_2300.json.gz"
        )
        assert r.headers["Cache-Control"] == "no-store"
        assert registro.registradas == [("respaldos", "respaldo_2026-12-05_2300.json.gz")]  # script 53
        for nombre in ("respaldo_2001-01-01_0000.json.gz", "notas.txt", "respaldo_..%2Fx.json.gz"):
            assert c.get(f"{SISTEMA}/respaldos/{nombre}/enlace", headers=admin).status_code == 404, nombre
        assert c.get(f"{SISTEMA}/respaldos", headers=e.h(Rol.CONTROL_INTERNO)).status_code == 403


def test_respaldos_sin_almacen_conectado_503() -> None:
    perfiles = PerfilesSimulados()
    admin = cabecera(token_de(perfiles.agregar(Rol.ADMIN)))
    app = crear_app(config_de_prueba(), verificador=VerificadorSimulado(), perfiles=perfiles)
    with TestClient(app) as c:
        assert c.get(f"{SISTEMA}/respaldos", headers=admin).status_code == 503
