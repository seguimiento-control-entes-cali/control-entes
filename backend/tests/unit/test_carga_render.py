"""Parte «render» de la prueba de carga (docs/backend/PRUEBA_CARGA_B44.md §12): guardas de la dirección, cuentas solo
ficticias, TOTP, reparto de tokens, solo lecturas, comprobación previa (un 401 detiene todo) y el flujo de Actions.

Nada sale a la red: Supabase y Render se simulan con ``httpx2.MockTransport``.
"""

from __future__ import annotations

import argparse
import base64
import json
from collections import Counter
from typing import Any, cast

import httpx2
import pytest
import yaml

from tests.carga import ejecutar, render
from tests.carga.guardas import URL_RENDER_PRUEBA, CargaNoPermitida, validar_entorno_render, validar_url_render
from tests.conftest import RAIZ_REPOSITORIO
from tests.prueba_real.guardas import REF_PRODUCCION, REF_PRUEBA

CLAVE_PUB = "sb_publishable_ficticia_de_prueba_0123456789"
COMMIT = "9243dfd" + "0" * 33


def _token(iss: str, sub: str = "u1") -> str:
    def b64(d: dict[str, Any]) -> str:
        return base64.urlsafe_b64encode(json.dumps(d).encode()).decode().rstrip("=")

    return f"{b64({'alg': 'ES256'})}.{b64({'iss': iss, 'sub': sub, 'aal': 'aal1'})}.firma-ficticia"


TOKEN_PRUEBA = _token(render.EMISOR_PRUEBA)


# --- 1. la dirección de Render ----------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("url", "esperada"),
    [
        (URL_RENDER_PRUEBA, URL_RENDER_PRUEBA),
        (URL_RENDER_PRUEBA + "/", URL_RENDER_PRUEBA),
        ("  HTTPS://Control-Entes-Backend-Prueba.onrender.com  ", URL_RENDER_PRUEBA),
        ("https://control-entes-ensayos.onrender.com", "https://control-entes-ensayos.onrender.com"),
    ],
)
def test_la_direccion_de_prueba_se_acepta(url: str, esperada: str) -> None:
    assert validar_url_render(url) == esperada


@pytest.mark.parametrize(
    "url",
    [
        "",
        "http://control-entes-backend-prueba.onrender.com",  # sin cifrar
        f"https://{REF_PRODUCCION}-prueba.onrender.com",  # nombra producción
        "https://control-entes-%78nerfqmjgunqddpwpoep-prueba.onrender.com",  # producción codificada
        "https://control-entes-backend.onrender.com",  # no dice que sea de prueba
        "https://control-entes-backend-produccion-prueba.onrender.com",  # dice producción
        "https://control-entes-prod-ensayo.onrender.com",
        "https://usuario:clave@control-entes-backend-prueba.onrender.com",
        "https://control-entes-backend-prueba.onrender.com:8443",
        "https://control-entes-backend-prueba.onrender.com/api/v1",
        "https://control-entes-backend-prueba.onrender.com/?x=1",
        "https://control-entes-backend-prueba.onrender.com.otro.test",  # otro dominio
        "https://prueba.onrender.com.evil-prueba.test",
        "https://a.control-entes-prueba.onrender.com",  # subdominio
        "https://control-entes-prueba.otro-onrender.com",
        "https://control-entes-prueba",  # sin dominio: no es Render
        "https://localhost-prueba",
        "https://seguimiento-control-entes-cali.github.io/control-entes/v3/",
        f"https://{REF_PRUEBA}.supabase.co",
    ],
)
def test_cualquier_otra_direccion_se_rechaza(url: str) -> None:
    with pytest.raises(CargaNoPermitida):
        validar_url_render(url)


def test_el_entorno_que_nombra_produccion_detiene_la_parte_render() -> None:
    with pytest.raises(CargaNoPermitida, match="CE_ENTORNO"):
        validar_entorno_render({"CE_ENTORNO": "produccion"}, URL_RENDER_PRUEBA)
    with pytest.raises(CargaNoPermitida, match="CE_OTRA"):
        validar_entorno_render({"CE_OTRA": f"https://{REF_PRODUCCION.upper()}.supabase.co"}, URL_RENDER_PRUEBA)
    assert validar_entorno_render({"CE_ENTORNO": "prueba"}, URL_RENDER_PRUEBA) == URL_RENDER_PRUEBA


# --- 2. cuentas: solo ficticias, sin mostrar la clave -----------------------------------------------------------------


def _env_e2e(**extra: str) -> dict[str, str]:
    env = {
        "CE_PRUEBA_CLAVE_PUBLICABLE": CLAVE_PUB,
        "CE_E2E_CLAVE_SECRETARIO": "clave-s",
        "CE_E2E_CLAVE_ENLACE": "clave-e",
        "CE_E2E_CLAVE_CI": "clave-c",
        "CE_E2E_CLAVE_ALCALDE": "clave-a",
    }
    env.update(extra)
    return env


def test_las_cuentas_son_las_del_robot_y_las_extra_ficticias() -> None:
    extra = json.dumps(
        [{"correo": "carga.1@ficticio.test", "clave": "x1"}, {"correo": "carga.2@ficticio.test", "clave": "x2"}]
    )
    creds = render.credenciales_de(_env_e2e(CE_CARGA_RENDER_CUENTAS=extra))
    assert [c.nombre for c in creds] == ["secretario", "enlace", "control_interno", "alcalde", "extra-1", "extra-2"]
    assert all(c.correo.endswith("@ficticio.test") for c in creds)
    assert "clave-s" not in repr(creds)  # la contraseña nunca aparece al imprimir
    con_admin = render.credenciales_de(_env_e2e(CE_E2E_CLAVE_ADMIN="ca", CE_E2E_TOTP_ADMIN=" JBSWY3DPEHPK3PXP "))
    assert con_admin[-1].nombre == "admin"
    assert con_admin[-1].totp == "JBSWY3DPEHPK3PXP"
    assert "JBSWY3DP" not in repr(con_admin)


@pytest.mark.parametrize(
    "extra",
    [
        json.dumps([{"correo": "persona@cali.gov.co", "clave": "x"}]),  # cuenta real: jamás
        json.dumps([{"correo": "e2e.secretario@ficticio.test", "clave": "x"}]),  # repetida
        json.dumps([{"correo": "@ficticio.test", "clave": "x"}]),
        json.dumps([{"correo": "a@b@ficticio.test", "clave": "x"}]),
        json.dumps({"correo": "a@ficticio.test", "clave": "x"}),
        json.dumps([{"correo": "a@ficticio.test"}]),
    ],
)
def test_cuentas_extra_no_validas_detienen(extra: str) -> None:
    with pytest.raises(CargaNoPermitida):
        render.credenciales_de(_env_e2e(CE_CARGA_RENDER_CUENTAS=extra))


def test_json_roto_no_muestra_su_contenido() -> None:
    with pytest.raises(CargaNoPermitida) as e:
        render.credenciales_de(_env_e2e(CE_CARGA_RENDER_CUENTAS='[{"correo": "a@ficticio.test", "clave": "SECRETA'))
    assert "SECRETA" not in str(e.value)
    assert e.value.__cause__ is None


def test_la_clave_debe_ser_la_publicable() -> None:
    assert render.clave_publicable({"CE_PRUEBA_CLAVE_PUBLICABLE": CLAVE_PUB}) == CLAVE_PUB
    # La clave secreta de ejemplo se arma por partes para que el buscador de secretos del paquete no la confunda.
    for mala in ("", "sb_" + "secret_" + "ficticia" * 3, "eyJhbGciOi.service_role"):
        with pytest.raises(CargaNoPermitida, match="PUBLICABLE"):
            render.clave_publicable({"CE_PRUEBA_CLAVE_PUBLICABLE": mala})


# --- 3. TOTP (vectores del RFC 6238, apéndice B, SHA-1) ---------------------------------------------------------------


@pytest.mark.parametrize(("t", "codigo"), [(59, "94287082"), (1111111109, "07081804"), (2000000000, "69279037")])
def test_totp_vectores_del_rfc(t: int, codigo: str) -> None:
    assert render.codigo_totp(b"12345678901234567890", t, digitos=8) == codigo


def test_totp_en_base32_y_seis_digitos() -> None:
    secreto = base64.b32encode(b"12345678901234567890").decode()
    assert render.codigo_totp(secreto, 59) == "287082"
    with pytest.raises(ValueError, match="base32"):
        render.codigo_totp("no-es-base32!", 59)


# --- 4. tokens: emisor, duración y ocultamiento -----------------------------------------------------------------------


def test_solo_tokens_de_control_entes_prueba() -> None:
    render.revisar_emisor(TOKEN_PRUEBA)
    with pytest.raises(CargaNoPermitida, match="PRODUCCIÓN"):
        render.revisar_emisor(_token(f"https://{REF_PRODUCCION}.supabase.co/auth/v1"))
    for otro in (_token("https://otro.supabase.co/auth/v1"), "no-es-un-token", ""):
        with pytest.raises(CargaNoPermitida, match="control-entes-prueba"):
            render.revisar_emisor(otro)


def test_la_prueba_debe_terminar_antes_de_que_venza_el_token() -> None:
    segundos = render.segundos_de_la_prueba(rampa=60, duracion=300, calibrar=3)
    render.revisar_duracion_del_token(3600, segundos)
    with pytest.raises(CargaNoPermitida, match="vence"):
        render.revisar_duracion_del_token(3600, render.segundos_de_la_prueba(rampa=60, duracion=3300, calibrar=0))
    with pytest.raises(CargaNoPermitida, match="expires_in"):
        render.revisar_duracion_del_token(0, segundos)


def test_ocultar_solo_en_actions(capsys: pytest.CaptureFixture[str]) -> None:
    render.ocultar_en_registro("valor-1", {"GITHUB_ACTIONS": "true"})
    render.ocultar_en_registro("valor-2", {})
    render.ocultar_en_registro("", {"GITHUB_ACTIONS": "true"})
    assert capsys.readouterr().out == "::add-mask::valor-1\n"


# --- 5. reparto de tokens y carga por cuenta --------------------------------------------------------------------------


@pytest.mark.parametrize(("usuarios", "cuentas"), [(240, 4), (150, 4), (80, 5), (7, 3), (2, 5), (1, 1)])
def test_reparto_parejo_y_mezclado(usuarios: int, cuentas: int) -> None:
    nombres = [f"c{i}" for i in range(cuentas)]
    reparto = render.repartir(usuarios, nombres)
    assert len(reparto) == usuarios
    conteo = Counter(reparto)
    assert max(conteo.values()) - min(conteo.values()) <= 1
    assert set(conteo) == set(nombres[: min(usuarios, cuentas)])
    assert reparto[: min(usuarios, cuentas)] == nombres[: min(usuarios, cuentas)]  # la rampa mezcla los roles


def test_reparto_sin_cuentas_o_sin_usuarios() -> None:
    with pytest.raises(CargaNoPermitida):
        render.repartir(10, [])
    with pytest.raises(ValueError, match="usuarios"):
        render.repartir(0, ["c"])


def test_carga_estimada_por_cuenta_frente_al_tope() -> None:
    # 240 usuarios en 4 cuentas, pausa media 5 s, 1,5 peticiones por pantalla: 60 × 12 × 1,5 = 1080 por minuto.
    assert render.peticiones_por_minuto_por_cuenta(240, 4, 3, 7, 1.5) == pytest.approx(1080)
    assert render.peticiones_por_minuto_por_cuenta(80, 4, 3, 7, 1.5) == pytest.approx(360)
    assert render.TOPE_USUARIO_MINUTO == 600  # core/config.py, ConfigLimites.usuario_minuto
    assert 1.4 < ejecutar.peticiones_por_pantalla("enlace") < 1.6
    assert 1.4 < ejecutar.peticiones_por_pantalla("control_interno") < 1.6


# --- 6. simulación completa: Supabase + Render falsos -----------------------------------------------------------------


class Simulacion:
    """Supabase Auth de prueba y el servidor de Render, en memoria. Registra cada petición."""

    def __init__(self, *, yo_estado: int = 200, commit: str = COMMIT, limitar: bool = False, admin_totp: bool = False):
        self.yo_estado = yo_estado
        self.commit = commit
        self.limitar = limitar
        self.admin_totp = admin_totp
        self.peticiones: list[tuple[str, str]] = []
        self.render_vistas = 0

    def __call__(self, req: httpx2.Request) -> httpx2.Response:
        url = str(req.url)
        self.peticiones.append((req.method, url))
        if url.startswith(render.SUPABASE_PRUEBA):
            return self._supabase(req, url)
        assert url.startswith(URL_RENDER_PRUEBA), url
        assert req.method == "GET"
        ruta = req.url.path
        if ruta == "/salud":
            return httpx2.Response(200, json={"estado": "ok", "version": "3.0", "commit": self.commit})
        if ruta == "/salud/lista":
            return httpx2.Response(200, json={"estado": "lista", "base": "ok"})
        assert req.headers["Authorization"] == f"Bearer {TOKEN_PRUEBA}"
        if ruta == "/api/v1/identidad/yo":
            if self.yo_estado != 200:
                return httpx2.Response(self.yo_estado, json={"detail": "x"})
            return httpx2.Response(200, json={"id": "u1", "activo": True, "rol": "enlace", "dependenciaId": 3})
        self.render_vistas += 1
        if self.limitar and self.render_vistas % 2 == 0:
            return httpx2.Response(429, json={"detail": "espere"})
        if ruta == "/api/v1/planes/datos":
            return httpx2.Response(200, json={"planes": [], "acciones": []})
        return httpx2.Response(200, json=[])

    def _supabase(self, req: httpx2.Request, url: str) -> httpx2.Response:
        assert req.headers["apikey"] == CLAVE_PUB
        if "grant_type=password" in url:
            cuerpo = json.loads(req.content)
            assert cuerpo["email"].endswith("@ficticio.test")
            factores = [{"id": "f1", "factor_type": "totp", "status": "verified"}] if self.admin_totp else []
            return httpx2.Response(
                200, json={"access_token": TOKEN_PRUEBA, "expires_in": 3600, "user": {"factors": factores}}
            )
        if url.endswith("/challenge"):
            return httpx2.Response(200, json={"id": "c1"})
        if url.endswith("/verify"):
            assert len(json.loads(req.content)["code"]) == 6
            return httpx2.Response(200, json={"access_token": TOKEN_PRUEBA, "expires_in": 3600})
        if "/logout" in url:
            return httpx2.Response(204)
        raise AssertionError(url)


def _simular(monkeypatch: pytest.MonkeyPatch, sim: Simulacion, env: dict[str, str]) -> None:
    original = httpx2.AsyncClient

    def fabrica(*a: Any, **kw: Any) -> httpx2.AsyncClient:
        kw.pop("limits", None)
        return original(*a, transport=httpx2.MockTransport(sim), **kw)

    monkeypatch.setattr(httpx2, "AsyncClient", fabrica)
    monkeypatch.delenv("GITHUB_ACTIONS", raising=False)  # en Actions vale «true»: cada prueba fija el suyo
    for k in list(__import__("os").environ):
        if k.startswith("CE_"):
            monkeypatch.delenv(k)
    for k, v in env.items():
        monkeypatch.setenv(k, v)


def _args(**kw: Any) -> argparse.Namespace:
    base = ["--parte", "render", "--usuarios", "6", "--duracion", "1", "--rampa", "0"]
    base += ["--pausa-min", "0", "--pausa-max", "0", "--calibrar", "0"]
    args = ejecutar._argumentos(base)
    for k, v in kw.items():
        setattr(args, k, v)
    return args


@pytest.mark.anyio
async def test_corrida_simulada_solo_lee_reparte_y_cierra_sus_sesiones(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    sim = Simulacion()
    _simular(monkeypatch, sim, _env_e2e())
    resultado = ejecutar._resultado_inicial(_args())
    codigo = await ejecutar._correr_render(_args(), resultado)
    assert codigo == 0, capsys.readouterr().err
    a_render = [(m, u) for m, u in sim.peticiones if u.startswith(URL_RENDER_PRUEBA)]
    assert a_render
    assert all(m == "GET" for m, _ in a_render)
    assert a_render[0][1].endswith("/salud")
    assert a_render[1][1].endswith("/salud/lista")
    assert any("/api/v1/requerimientos" in u for _, u in a_render)  # hubo carga
    ingresos = [u for _, u in sim.peticiones if "grant_type=password" in u]
    salidas = [u for _, u in sim.peticiones if "/logout" in u]
    assert len(ingresos) == 4
    assert len(salidas) == 4
    assert all(u.endswith("?scope=local") for u in salidas)  # nunca las del robot E2E
    assert resultado["render"]["commit"] == COMMIT
    assert resultado["cuentas"]["usables"] == 4
    assert resultado["parametros"]["workers"] is None
    assert TOKEN_PRUEBA not in capsys.readouterr().out  # fuera de Actions no se imprime ni para ocultarlo


@pytest.mark.anyio
async def test_un_401_detiene_antes_de_la_carga(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    sim = Simulacion(yo_estado=401)
    _simular(monkeypatch, sim, _env_e2e())
    codigo = await ejecutar._correr_render(_args(), ejecutar._resultado_inicial(_args()))
    assert codigo == 1
    assert "no acepta los tokens" in capsys.readouterr().err
    assert not any("/requerimientos" in u or "/planes" in u for _, u in sim.peticiones)
    assert sum(1 for _, u in sim.peticiones if "/logout" in u) == 4  # aun así cierra sus sesiones


@pytest.mark.parametrize("commit", ["", "desconocido"])
@pytest.mark.anyio
async def test_sin_commit_en_salud_no_hay_carga(monkeypatch: pytest.MonkeyPatch, commit: str) -> None:
    sim = Simulacion(commit=commit)
    _simular(monkeypatch, sim, _env_e2e())
    assert await ejecutar._correr_render(_args(), ejecutar._resultado_inicial(_args())) == 1
    assert not any("/api/v1/" in u for _, u in sim.peticiones)


@pytest.mark.anyio
async def test_respuestas_429_invalidan_la_corrida(monkeypatch: pytest.MonkeyPatch) -> None:
    sim = Simulacion(limitar=True)
    _simular(monkeypatch, sim, _env_e2e())
    resultado = ejecutar._resultado_inicial(_args())
    assert await ejecutar._correr_render(_args(), resultado) == 0
    assert resultado["render"]["respuestas_429"] > 0
    assert resultado["cumple"] is False
    assert any("429" in m for m in resultado["motivos"])


@pytest.mark.anyio
async def test_admin_con_segundo_paso_totp(monkeypatch: pytest.MonkeyPatch) -> None:
    sim = Simulacion(admin_totp=True)
    env = _env_e2e(CE_E2E_CLAVE_ADMIN="ca", CE_E2E_TOTP_ADMIN=base64.b32encode(b"12345678901234567890").decode())
    _simular(monkeypatch, sim, env)
    resultado = ejecutar._resultado_inicial(_args())
    assert await ejecutar._correr_render(_args(), resultado) == 0
    assert any(u.endswith("/factors/f1/verify") for _, u in sim.peticiones)
    assert resultado["cuentas"]["pedidas"] == 5


@pytest.mark.anyio
async def test_guardas_antes_de_cualquier_peticion(monkeypatch: pytest.MonkeyPatch) -> None:
    sim = Simulacion()
    _simular(monkeypatch, sim, _env_e2e())
    malo = _args(url_render="https://control-entes-backend.onrender.com")
    assert await ejecutar._correr_render(malo, ejecutar._resultado_inicial(malo)) == 2
    _simular(monkeypatch, sim, {"CE_PRUEBA_CLAVE_PUBLICABLE": CLAVE_PUB})  # sin contraseñas
    assert await ejecutar._correr_render(_args(), ejecutar._resultado_inicial(_args())) == 2
    assert sim.peticiones == []


@pytest.mark.anyio
async def test_el_cliente_de_render_rechaza_escrituras() -> None:
    enviadas: list[str] = []

    def manejador(req: httpx2.Request) -> httpx2.Response:
        enviadas.append(req.method)
        return httpx2.Response(200)

    async with httpx2.AsyncClient(
        base_url=URL_RENDER_PRUEBA,
        transport=httpx2.MockTransport(manejador),
        event_hooks={"request": [render.solo_lecturas]},
    ) as c:
        assert (await c.get("/salud")).status_code == 200
        for metodo in ("POST", "PUT", "PATCH", "DELETE"):
            with pytest.raises(CargaNoPermitida, match="SOLO LECTURA"):
                await c.request(metodo, "/api/v1/requerimientos")
    assert enviadas == ["GET"]


# --- 7. el flujo de Actions -------------------------------------------------------------------------------------------

FLUJO = cast(
    dict[Any, Any],
    yaml.safe_load((RAIZ_REPOSITORIO / ".github" / "workflows" / "backend-carga.yml").read_text(encoding="utf-8")),
)
ENTRADAS = cast(dict[str, Any], FLUJO.get("on", FLUJO.get(True)))["workflow_dispatch"]["inputs"]


def test_flujo_parte_render_aparte_y_sin_cambiar_las_otras() -> None:
    assert ENTRADAS["parte"]["options"] == ["local", "real", "ambas", "render"]
    assert ENTRADAS["parte"]["default"] == "local"
    assert ENTRADAS["url_render"]["default"] == URL_RENDER_PRUEBA
    trabajos = FLUJO["jobs"]
    assert trabajos["render"]["if"] == "github.event_name == 'workflow_dispatch' && inputs.parte == 'render'"
    assert "inputs.parte == 'render'" not in trabajos["local"]["if"]
    assert "'local' || inputs.parte == 'ambas'" in trabajos["local"]["if"]
    assert trabajos["real"]["if"].endswith("(inputs.parte == 'real' || inputs.parte == 'ambas')")


def test_flujo_render_sin_la_cadena_de_la_base_y_en_la_cola_del_robot() -> None:
    trabajo = FLUJO["jobs"]["render"]
    texto = yaml.safe_dump(trabajo)
    assert "CE_PRUEBA_BD_URL" not in texto  # no abre la base
    assert trabajo["concurrency"] == {"group": "e2e-app-real", "cancel-in-progress": False}
    paso = next(p for p in trabajo["steps"] if p.get("name", "").startswith("Carga de SOLO LECTURA"))
    assert "--parte render" in paso["run"]
    assert '--url-render "$URL_RENDER"' in paso["run"]
    for p in trabajo["steps"]:  # los secretos nunca llegan a acciones de terceros
        if "uses" in p:
            assert "env" not in p
            assert "secrets." not in str(p.get("with", ""))


@pytest.mark.anyio
async def test_el_cliente_que_usa_la_corrida_tambien_rechaza_escrituras(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """Si algún día el escenario intentara escribir, el cliente de la corrida lo bloquea antes de enviarlo a Render."""
    sim = Simulacion()
    _simular(monkeypatch, sim, _env_e2e())

    async def escribe(cliente: httpx2.AsyncClient, cuentas: list[Any]) -> Any:
        await cliente.post("/api/v1/identidad/acceso")
        raise AssertionError("no debió llegar aquí")

    monkeypatch.setattr(ejecutar, "_datos_de_apoyo", escribe)
    assert await ejecutar._correr_render(_args(), ejecutar._resultado_inicial(_args())) == 1
    assert "SOLO LECTURA" in capsys.readouterr().err
    assert not any(m != "GET" for m, u in sim.peticiones if u.startswith(URL_RENDER_PRUEBA))


@pytest.mark.anyio
async def test_solo_el_admin_y_su_ingreso_falla(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    sim = Simulacion(admin_totp=False)  # el admin no tiene el segundo paso inscrito
    env = {"CE_PRUEBA_CLAVE_PUBLICABLE": CLAVE_PUB, "CE_E2E_CLAVE_ADMIN": "ca", "CE_E2E_TOTP_ADMIN": "JBSWY3DPEHPK3PXP"}
    _simular(monkeypatch, sim, env)
    assert await ejecutar._correr_render(_args(), ejecutar._resultado_inicial(_args())) == 2
    assert "Ninguna cuenta pudo iniciar sesión" in capsys.readouterr().err
    assert not any(u.startswith(URL_RENDER_PRUEBA) for _, u in sim.peticiones)


@pytest.mark.anyio
async def test_en_actions_el_token_solo_aparece_en_la_orden_de_ocultarlo(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    sim = Simulacion()
    _simular(monkeypatch, sim, _env_e2e())
    monkeypatch.setenv("GITHUB_ACTIONS", "true")
    assert await ejecutar._correr_render(_args(), ejecutar._resultado_inicial(_args())) == 0
    salida = capsys.readouterr()
    con_token = [linea for linea in (salida.out + salida.err).splitlines() if TOKEN_PRUEBA in linea]
    assert con_token
    assert all(linea == f"::add-mask::{TOKEN_PRUEBA}" for linea in con_token)
    primera_mascara = salida.out.index("::add-mask::")
    assert primera_mascara < salida.out.index("Servidor de Render")  # se oculta antes de hablar con Render
