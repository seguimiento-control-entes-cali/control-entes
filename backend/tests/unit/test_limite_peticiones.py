"""AD-36 (DISENO_BACKEND §26): tope general de peticiones por persona y, sin sesión, por dirección IP."""

from __future__ import annotations

import logging
import tracemalloc
from dataclasses import replace
from pathlib import Path
from typing import Any

import jwt
import pytest
from fastapi.testclient import TestClient
from starlette.types import Message, Scope

from control_entes.core import monitor_estado
from control_entes.core.config import Config, ConfigLimites, ConfigMonitor, ErrorConfiguracion
from control_entes.core.limite_peticiones import (
    MAXIMO_CLAVES,
    PESO_ARCHIVO,
    PESO_CARGA,
    PESOS,
    Reservas,
    direccion_del_cliente,
)
from control_entes.core.sesion import AutenticacionNoDisponible, Rol, Sesion
from control_entes.main import crear_app
from tests.ayudas import PerfilesSimulados, VerificadorSimulado, cabecera, firmar_token, token_de
from tests.conftest import config_de_prueba

pytestmark = pytest.mark.anyio
YO = "/api/v1/identidad/yo"
# Una por minuto: en un equipo lento la reserva no alcanza a recargarse a mitad de la prueba
POCOS = ConfigLimites(usuario_minuto=1, usuario_rafaga=3, ip_minuto=1, ip_rafaga=2)
FRASE = "Se hicieron demasiadas solicitudes en muy poco tiempo. Esta no se realizó: espere "


@pytest.fixture
def anyio_backend() -> str:
    return "asyncio"


class Reloj:
    def __init__(self) -> None:
        self.t = 1000.0

    def __call__(self) -> float:
        return self.t


def _app(limites: ConfigLimites, **config: Any) -> tuple[Any, dict[str, str], dict[str, str]]:
    perfiles = PerfilesSimulados()
    ana = cabecera(token_de(perfiles.agregar(Rol.ENLACE)))
    luis = cabecera(token_de(perfiles.agregar(Rol.ENLACE)))
    configurada = replace(config_de_prueba(), limites=limites, **config)
    app = crear_app(configurada, verificador=VerificadorSimulado(), perfiles=perfiles)
    return app, ana, luis


# --- la reserva -----------------------------------------------------------------------------------------------------


def test_la_reserva_se_gasta_y_se_recarga_sola() -> None:
    reloj = Reloj()
    r = Reservas(60, 3, reloj=reloj)  # una por segundo, tres seguidas
    assert [r.gastar("a") for _ in range(4)] == [0, 0, 0, 1]
    assert r.gastar("b") == 0  # otra persona no paga por la primera
    reloj.t += 1
    assert [r.gastar("a"), r.gastar("a")] == [0, 1]
    reloj.t += 60
    assert [r.gastar("a") for _ in range(4)] == [0, 0, 0, 1]  # nunca acumula más que la ráfaga


def test_lo_rechazado_no_alarga_la_espera() -> None:
    reloj = Reloj()
    r = Reservas(60, 3, reloj=reloj)
    for _ in range(3):
        r.gastar("a")
    assert {r.gastar("a") for _ in range(50)} == {1}
    assert r.gastar("a", 3) == 3


def test_memoria_acotada_con_claves_sin_fin() -> None:
    reloj = Reloj()
    r = Reservas(60, 1500, reloj=reloj)
    tracemalloc.start()
    try:
        for n in range(5 * MAXIMO_CLAVES):
            r.gastar(f"2001:db8:{n:x}::/64")
        usado = tracemalloc.get_traced_memory()[0]
    finally:
        tracemalloc.stop()
    assert len(r) == MAXIMO_CLAVES
    assert usado < 5 * 1024 * 1024
    reloj.t += 3600  # las que ya están llenas sobran: se van al llegar la siguiente
    r.gastar("otra")
    assert len(r) == 1


# --- de quién es la dirección -----------------------------------------------------------------------------------------


def _scope(par: str | None, *cadenas: str) -> Scope:
    return {
        "type": "http",
        "client": (par, 5000) if par else None,
        "headers": [(b"x-forwarded-for", c.encode()) for c in cadenas],
    }


@pytest.mark.parametrize(
    ("proxies", "par", "cadenas", "esperada"),
    [
        (0, "10.0.0.1", ("1.2.3.4",), "10.0.0.1"),  # por defecto no se le cree a la cabecera
        (1, "10.0.0.1", ("1.2.3.4",), "1.2.3.4"),
        (1, "10.0.0.1", ("9.9.9.9, 1.2.3.4",), "1.2.3.4"),  # lo que escribió el cliente va antes y no cuenta
        (1, "10.0.0.1", ("9.9.9.9", "1.2.3.4"), "1.2.3.4"),  # también en otra cabecera igual
        (2, "10.0.0.1", ("9.9.9.9, 1.2.3.4, 10.0.0.2",), "1.2.3.4"),
        (2, "10.0.0.1", ("1.2.3.4",), "10.0.0.1"),  # no pasó por los dos: no se le cree
        (1, "10.0.0.1", (), "10.0.0.1"),
        (1, "10.0.0.1", ("basura",), "10.0.0.1"),
        (1, "10.0.0.1", ("1.2.3.4:4433",), "1.2.3.4"),
        (1, "10.0.0.1", ("[2001:db8:1:2:3::9]:443",), "2001:db8:1:2::/64"),
        (0, "2001:db8:1:2:ffff::1", (), "2001:db8:1:2::/64"),  # una casa tiene millones de direcciones IPv6
        (0, "::ffff:10.1.2.3", (), "10.1.2.3"),
        (0, None, (), "desconocida"),
    ],
)
def test_direccion_del_cliente(proxies: int, par: str | None, cadenas: tuple[str, ...], esperada: str) -> None:
    assert direccion_del_cliente(_scope(par, *cadenas), proxies) == esperada


# --- en la aplicación -------------------------------------------------------------------------------------------------


def test_429_claro_con_retry_after_cors_e_id_y_cada_persona_por_separado(caplog: pytest.LogCaptureFixture) -> None:
    app, ana, luis = _app(POCOS)
    origen = {"Origin": "https://app.ejemplo.test"}
    caplog.set_level(logging.INFO, logger="control_entes")
    with TestClient(app) as c:
        assert [c.get(YO, headers=ana).status_code for _ in range(3)] == [503] * 3  # sin base en esta prueba
        r = c.get(YO, headers={**ana, **origen})
        assert (r.status_code, r.headers["content-type"]) == (429, "application/problem+json")
        assert r.json()["codigo"] == "demasiadas_solicitudes"
        espera = r.headers["retry-after"]
        assert 1 <= int(espera) <= 60
        assert r.json()["detail"] == f"{FRASE}{espera} segundos y vuelva a intentarlo."
        assert r.headers["x-request-id"] == r.json()["id_peticion"]
        assert "access-control-allow-origin" in r.headers
        assert c.get(YO, headers=luis).status_code == 503  # otra persona desde la misma dirección
        assert c.get(YO).status_code == 401  # ni gasta la reserva de quien no tiene sesión
        # Salud, interruptor y el permiso previo del navegador (CORS) nunca se frenan
        for _ in range(10):
            assert c.get("/salud").status_code == 200
            assert c.get("/salud/lista").status_code == 200
            assert c.get("/api/v1/interruptor").status_code == 200
            previo = {**origen, "Access-Control-Request-Method": "GET"}
            assert c.options(YO, headers=previo).status_code == 200
    frenada = next(r for r in caplog.records if getattr(r, "datos", {}).get("estado") == 429)
    assert frenada.__dict__["datos"]["ruta"] == YO


def test_sin_sesion_valida_cuenta_la_direccion_y_no_la_persona_que_diga_el_token() -> None:
    app, ana, _ = _app(POCOS)
    sub = jwt.decode(ana["Authorization"].split()[1], options={"verify_signature": False})["sub"]
    falso = cabecera(firmar_token(b"x" * 32, sub=sub))
    with TestClient(app) as c:
        assert [c.get(YO, headers=falso).status_code for _ in range(4)] == [401, 401, 429, 429]
        assert c.get(YO).status_code == 429
        assert [c.get(YO, headers=ana).status_code for _ in range(3)] == [503] * 3  # la reserva de Ana está intacta


def test_la_direccion_detras_de_un_proxy_confiable() -> None:
    app, _, _ = _app(replace(POCOS, proxies=1))
    with TestClient(app) as c:
        inventadas = [c.get(YO, headers={"X-Forwarded-For": f"9.9.9.{n}, 1.2.3.4"}).status_code for n in range(3)]
        assert inventadas == [401, 401, 429]  # cambiar lo que va antes no da otra reserva
        assert c.get(YO, headers={"X-Forwarded-For": "1.2.3.5"}).status_code == 401


async def test_el_429_se_da_sin_leer_el_cuerpo() -> None:
    app, _, _ = _app(POCOS)
    leidos = 0
    estados: list[int] = []

    async def receive() -> Message:
        nonlocal leidos
        leidos += 1
        return {"type": "http.request", "body": b"{}", "more_body": False}

    async def send(mensaje: Message) -> None:
        if mensaje["type"] == "http.response.start":
            estados.append(mensaje["status"])

    for _ in range(3):
        leidos = 0
        scope: Scope = {
            "type": "http",
            "asgi": {"version": "3.0"},
            "http_version": "1.1",
            "method": "POST",
            "scheme": "http",
            "path": "/api/v1/planes/importaciones",
            "raw_path": b"/api/v1/planes/importaciones",
            "root_path": "",
            "query_string": b"",
            "headers": [(b"content-type", b"application/json")],
            "server": ("backend.prueba", 80),
            "client": ("127.0.0.1", 1234),
        }
        await app(scope, receive, send)
    # la importación pesa 20 y la reserva de esta prueba es de 2: ni la primera cabe
    assert (estados, leidos) == ([429, 429, 429], 0)


class VerificadorQueCuenta(VerificadorSimulado):
    veces = 0

    async def verificar(self, token: str) -> Sesion:
        self.veces += 1
        return await super().verificar(token)


def test_el_token_se_verifica_una_sola_vez_por_peticion() -> None:
    perfiles = PerfilesSimulados()
    ana = cabecera(token_de(perfiles.agregar(Rol.ENLACE)))
    verificador = VerificadorQueCuenta()
    with TestClient(crear_app(config_de_prueba(), verificador=verificador, perfiles=perfiles)) as c:
        c.get(YO, headers=ana)
        c.get(YO, headers=cabecera("no-es-un-token"))
    assert verificador.veces == 2


def test_las_429_no_cuentan_como_fallas_del_grupo(tmp_path: Path) -> None:
    """Dos 503 (sin base en esta prueba) y 28 rechazos: si un 429 contara, al tercero el monitor apagaría el grupo."""
    monitor_estado.encender(tmp_path, "lectura", "prueba")
    monitor = ConfigMonitor(directorio=tmp_path, errores=3, muestra_minima=3)
    dos = replace(POCOS, usuario_rafaga=2)
    app, ana, _ = _app(dos, monitor=monitor, grupos_api=(("lectura", "completo"),))
    with TestClient(app) as c:
        codigos = [c.get("/api/v1/catalogos/entes", headers=ana).status_code for _ in range(30)]
        assert codigos == [503, 503] + [429] * 28
        assert app.state.monitor.activo("lectura")


# --- el uso normal NUNCA lo alcanza ---------------------------------------------------------------------------------


def test_los_pesos_son_de_rutas_que_existen() -> None:
    rutas = crear_app(config_de_prueba()).openapi()["paths"]
    for metodo, ruta in PESOS:
        assert metodo.lower() in rutas[ruta], ruta


def test_el_uso_normal_no_llega_al_tope() -> None:
    """Las cuentas de DISENO_BACKEND §26.3, en el peor caso: todo en el mismo instante y con un solo proceso."""
    persona = ConfigLimites()
    sin_reloj = Reservas(persona.usuario_minuto, persona.usuario_rafaga, reloj=lambda: 0.0)
    recorrer_todo = 100  # las 15 pantallas, una tras otra, sin nada en memoria
    recargar = 3 * 12  # tres pestañas abiertas a la vez en la pantalla más cargada
    assert sin_reloj.gastar("a", recorrer_todo + recargar + PESO_CARGA + 10 * PESO_ARCHIVO + 6) == 0

    # Escalar los 204 requerimientos de hoy o evaluar un plan de 500 hallazgos: uno tras otro, a 0,12 s cada uno
    reloj = Reloj()
    seguidas = Reservas(persona.usuario_minuto, persona.usuario_rafaga, reloj=reloj)
    for _ in range(501):
        assert seguidas.gastar("a") == 0
        reloj.t += 0.12

    # Toda la oficina sale por una sola dirección y a 240 personas se les vence la sesión a la vez, con 6 peticiones
    oficina = Reservas(persona.ip_minuto, persona.ip_rafaga, reloj=lambda: 0.0)
    assert all(oficina.gastar("alcaldia") == 0 for _ in range(240 * 6))


# --- configuración ----------------------------------------------------------------------------------------------------

BASE = {"CE_ENTORNO": "prueba", "CE_ORIGENES_PERMITIDOS": "http://localhost:5173"}


def test_configuracion_por_defecto_y_por_entorno() -> None:
    assert Config.desde_entorno(BASE).limites == ConfigLimites()
    cambiada = Config.desde_entorno(
        {
            **BASE,
            "CE_LIMITE_USUARIO_MINUTO": "900",
            "CE_LIMITE_USUARIO_RAFAGA": "450",
            "CE_LIMITE_IP_MINUTO": "1200",
            "CE_LIMITE_IP_RAFAGA": "2400",
            "CE_PROXIES_CONFIABLES": "2",
        }
    )
    assert cambiada.limites == ConfigLimites(900, 450, 1200, 2400, 2)


@pytest.mark.parametrize(
    ("variable", "valor"),
    [
        ("CE_LIMITE_USUARIO_MINUTO", "10"),
        ("CE_LIMITE_USUARIO_RAFAGA", "5"),
        ("CE_LIMITE_IP_MINUTO", "0"),
        ("CE_LIMITE_IP_RAFAGA", "muchas"),
        ("CE_PROXIES_CONFIABLES", "-1"),
        ("CE_PROXIES_CONFIABLES", "6"),
    ],
)
def test_un_tope_que_estorbaria_no_deja_arrancar(variable: str, valor: str) -> None:
    with pytest.raises(ErrorConfiguracion) as error:
        Config.desde_entorno({**BASE, variable: valor})
    assert any(variable in p for p in error.value.problemas)


# --- validación del PR #194 -------------------------------------------------------------------------------------------


class AutenticacionCaida:
    async def verificar(self, token: str) -> Sesion:
        raise AutenticacionNoDisponible("prueba")


def test_con_la_autenticacion_caida_la_oficina_recibe_503_y_no_429() -> None:
    """Con un 429 la 3.0 muestra un error; con el 503 «red» vuelve a Supabase. Quien no trae token sigue con su 429."""
    app = crear_app(replace(config_de_prueba(), limites=POCOS), verificador=AutenticacionCaida())
    with TestClient(app) as c:
        respuestas = [c.get(YO, headers=cabecera("un-token")) for _ in range(5)]
        assert [(r.status_code, r.json()["codigo"]) for r in respuestas] == [(503, "red")] * 5
        assert len({r.json()["detail"] for r in respuestas}) == 1  # el mismo aviso antes y después del tope
        assert respuestas[-1].headers["retry-after"] == "5"
        assert c.get(YO).status_code == 429


def test_una_persona_no_pierde_su_cuenta_por_las_que_lleguen_despues() -> None:
    """Llenar la tabla no sirve para recuperar la propia reserva mientras se siga pidiendo."""
    reloj = Reloj()
    r = Reservas(60, 3, max_claves=10, reloj=reloj)
    r.gastar("a")
    for n in range(8):
        r.gastar(f"vieja-{n}")
    for _ in range(2):
        r.gastar("a")
    for n in range(9):
        r.gastar(f"nueva-{n}")
    assert r.gastar("a") > 0
    assert len(r) == 10


def test_los_rodeos_de_la_direccion_no_esquivan_el_tope() -> None:
    """Barra final, mayúsculas en «Bearer», método distinto o una ruta que no existe: todo gasta la misma reserva."""
    app, ana, _ = _app(POCOS)
    token = ana["Authorization"].split()[1]
    with TestClient(app, follow_redirects=False) as c:
        c.get(YO + "/", headers=ana)
        c.delete("/api/v1/no-existe", headers={"authorization": f"bEARER {token}"})
        c.head("/api/v1/planes", headers=ana)
        assert c.get(YO, headers=ana).status_code == 429


def test_un_grupo_apagado_responde_su_503_aunque_la_persona_haya_agotado_su_reserva(tmp_path: Path) -> None:
    """Con un 429 la persona vería un error; con el 503 del grupo apagado, la 3.0 sigue por Supabase."""
    app, ana, _ = _app(
        POCOS, monitor=ConfigMonitor(directorio=tmp_path), grupos_api=(("lectura", "completo"),)
    )  # nadie encendió el grupo
    with TestClient(app) as c:
        assert [c.get(YO, headers=ana).status_code for _ in range(4)][-1] == 429
        r = c.get("/api/v1/catalogos/entes", headers=ana)
        assert (r.status_code, r.json()["codigo"]) == (503, "red")
