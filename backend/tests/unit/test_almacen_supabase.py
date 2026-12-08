"""B-34: adaptador REAL de Storage (``core/almacen_supabase.py``) sin Supabase.

Tres niveles, ninguno toca Supabase ni datos reales:

1. **Contrato con storage-js** (transporte falso que anota cada petición): método, dirección, cabeceras y cuerpo de
   cada operación son los de ``@supabase/storage-js`` 2.118.0 (``frontend/node_modules/@supabase/storage-js/dist/
   index.mjs``, citas en el docstring del adaptador) y van con la clave publicable y el token VERIFICADO del usuario.
2. **Clasificación de errores** (por verificar contra el Storage real en B-43).
3. **Transporte real** (biblioteca estándar) contra un servidor HTTP falso en 127.0.0.1: el cuerpo llega entero, no se
   siguen redirecciones (llevarían el token a otro sitio), hay tope de tamaño y de tiempo.

Además: el token pasa de la cabecera de la petición al almacén por ``ContextoAcceso`` (prueba de punta a punta con la
ruta de plantillas) y nunca aparece en un ``repr``.
"""

from __future__ import annotations

import asyncio
import json
import threading
import time
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from datetime import UTC, datetime, timedelta
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any

import pytest
from fastapi.testclient import TestClient

from control_entes.core.almacen import (
    DEPOSITOS_SIMULADOS,
    AlmacenEnMemoria,
    AlmacenNoConectado,
    AlmacenNoDisponible,
    AlmacenSinPermiso,
    ArchivoDemasiadoGrande,
    ArchivoNoEncontrado,
    ArchivoYaExiste,
    TipoNoPermitido,
    UsuarioAlmacen,
    ruta_valida,
    usuario_almacen,
)
from control_entes.core.almacen_supabase import (
    AlmacenSupabase,
    ErrorDeRed,
    PeticionHttp,
    RespuestaHttp,
    clasificar_error,
    pedir_http,
)
from control_entes.core.config import Config, ErrorConfiguracion
from control_entes.core.permisos import ContextoAcceso
from control_entes.core.sesion import Rol, Sesion
from control_entes.main import crear_app
from tests.ayudas import PerfilesSimulados, VerificadorSimulado, cabecera, token_de
from tests.conftest import config_de_prueba

BASE = "https://abcdefghijklmnopqrst.supabase.co/storage/v1"
CLAVE = "sb_publishable_ABCDEFGHIJ_1234"
TOKEN = "eyJ.token-ficticio-del-usuario.firma"
PDF = b"%PDF-1.4\n% ficticio\n"
TIPO_DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
SUB = "00000000-0000-4000-8000-000000000001"


def _usuario(rol: Rol | None = Rol.ENLACE, token: str = TOKEN, sub: str = SUB) -> UsuarioAlmacen:
    sesion = Sesion(sub=sub, aal="aal2", vence=datetime.now(UTC) + timedelta(hours=1))
    return UsuarioAlmacen(sesion, rol, token)


class TransporteFalso:
    """Anota cada petición y responde lo que se le programe (una respuesta por llamada, o la última repetida)."""

    def __init__(self, *respuestas: RespuestaHttp) -> None:
        self.respuestas = list(respuestas) or [RespuestaHttp(200, b"{}")]
        self.pedidas: list[tuple[PeticionHttp, float, int]] = []

    async def __call__(self, peticion: PeticionHttp, timeout_s: float, max_bytes: int) -> RespuestaHttp:
        self.pedidas.append((peticion, timeout_s, max_bytes))
        return self.respuestas.pop(0) if len(self.respuestas) > 1 else self.respuestas[0]


def _almacen(*respuestas: RespuestaHttp) -> tuple[AlmacenSupabase, TransporteFalso]:
    t = TransporteFalso(*respuestas)
    return AlmacenSupabase(BASE, CLAVE, transporte=t), t


def _json(datos: Any, estado: int = 200) -> RespuestaHttp:
    return RespuestaHttp(estado, json.dumps(datos).encode())


# --- 1. Contrato con storage-js -----------------------------------------------------------------------------------


def test_desde_proyecto_usa_la_ruta_storage_v1_como_supabase_js() -> None:
    t = TransporteFalso(RespuestaHttp(200, PDF))
    a = AlmacenSupabase.desde_proyecto("https://abcdefghijklmnopqrst.supabase.co/", CLAVE)
    a._transporte = t  # solo para ver la dirección armada
    assert asyncio.run(a.descargar(_usuario(), "soportes", "2026/X_1.pdf")) == PDF
    assert t.pedidas[0][0].url == BASE + "/object/soportes/2026/X_1.pdf"


def test_subir_es_post_a_object_con_x_upsert_tipo_y_cache_como_upload() -> None:
    a, t = _almacen(_json({"Key": "soportes/2026/X_1.pdf"}))
    asyncio.run(a.subir(_usuario(), "soportes", "2026/X_1.pdf", PDF, "application/pdf", reemplazar=False))
    peticion, timeout_s, _ = t.pedidas[0]
    assert (peticion.metodo, peticion.url, peticion.cuerpo) == ("POST", BASE + "/object/soportes/2026/X_1.pdf", PDF)
    assert dict(peticion.cabeceras) == {
        "apikey": CLAVE,
        "Authorization": f"Bearer {TOKEN}",
        "content-type": "application/pdf",
        "x-upsert": "false",
        "cache-control": "max-age=3600",
    }
    assert timeout_s == 60.0
    asyncio.run(a.subir(_usuario(Rol.ADMIN), "plantillas", "oficio/dep-1.docx", b"PK", TIPO_DOCX, reemplazar=True))
    assert t.pedidas[1][0].cabeceras["x-upsert"] == "true"


def test_descargar_es_get_a_object_con_tope_del_deposito() -> None:
    a, t = _almacen(RespuestaHttp(200, PDF))
    assert asyncio.run(a.descargar(_usuario(), "soportes", "2026/X_1.pdf")) == PDF
    peticion, _, tope = t.pedidas[0]
    assert (peticion.metodo, peticion.cuerpo) == ("GET", None)
    assert dict(peticion.cabeceras) == {"apikey": CLAVE, "Authorization": f"Bearer {TOKEN}"}
    assert tope == 10485760 + 1024 * 1024  # 01_schema.sql:390 más el margen
    asyncio.run(a.descargar(_usuario(), "plantillas", "oficio/dep-1.docx"))
    assert t.pedidas[1][2] == 5242880 + 1024 * 1024  # 30_proyectar_respuesta.sql:20


def test_listar_es_post_a_object_list_con_las_opciones_de_la_3_0() -> None:
    a, t = _almacen(_json([{"name": "dep-1.docx", "id": "x"}, {"name": "sub", "id": None}, {"otro": 1}]))
    assert asyncio.run(a.listar(_usuario(), "plantillas", "oficio")) == ["dep-1.docx", "sub"]
    peticion = t.pedidas[0][0]
    assert (peticion.metodo, peticion.url) == ("POST", BASE + "/object/list/plantillas")
    assert peticion.cuerpo is not None
    assert json.loads(peticion.cuerpo) == {
        "prefix": "oficio",
        "limit": 1000,
        "offset": 0,
        "sortBy": {"column": "name", "order": "asc"},
    }
    assert peticion.cabeceras["content-type"] == "application/json"


def test_borrar_es_delete_a_object_con_prefixes_y_dice_si_borro() -> None:
    a, t = _almacen(_json([{"name": "2026/X_1.pdf"}]), _json([]))
    assert asyncio.run(a.borrar(_usuario(), "soportes", "2026/X_1.pdf")) is True
    peticion = t.pedidas[0][0]
    assert (peticion.metodo, peticion.url) == ("DELETE", BASE + "/object/soportes")
    assert peticion.cuerpo is not None
    assert json.loads(peticion.cuerpo) == {"prefixes": ["2026/X_1.pdf"]}
    # Lista vacía: nada se borró (sin política de borrado, o no existía): False, sin error
    assert asyncio.run(a.borrar(_usuario(), "soportes", "2026/X_1.pdf")) is False


def test_enlace_temporal_es_post_a_object_sign_y_arma_la_direccion_como_encode_uri() -> None:
    firmado = "/object/sign/soportes/2026/X_1.pdf?token=abc.def-ghi_jkl"
    a, t = _almacen(_json({"signedURL": firmado}))
    url = asyncio.run(a.enlace_temporal(_usuario(), "soportes", "2026/X_1.pdf", 300))
    assert url == BASE + firmado
    peticion = t.pedidas[0][0]
    assert (peticion.metodo, peticion.url) == ("POST", BASE + "/object/sign/soportes/2026/X_1.pdf")
    assert peticion.cuerpo is not None
    assert json.loads(peticion.cuerpo) == {"expiresIn": 300}
    # encodeURI escapa los corchetes (y todo lo que no sea separador de la dirección) y deja ? = /
    a2, _ = _almacen(_json({"signedURL": "/object/sign/soportes/a[1].pdf?token=x"}))
    url2 = asyncio.run(a2.enlace_temporal(_usuario(), "soportes", "2026/X_1.pdf", 300))
    assert url2.endswith("/a%5B1%5D.pdf?token=x")


FORMAS_RARAS = [_json({}), _json({"signedURL": "https://otro.sitio/x"}), RespuestaHttp(200, b"x")]


@pytest.mark.parametrize("respuesta", FORMAS_RARAS)
def test_un_enlace_firmado_con_otra_forma_no_se_entrega(respuesta: RespuestaHttp) -> None:
    a, _ = _almacen(respuesta)
    with pytest.raises(AlmacenNoDisponible):
        asyncio.run(a.enlace_temporal(_usuario(), "soportes", "2026/X_1.pdf", 300))


def test_sin_token_o_sin_rol_no_se_pide_nada_a_storage() -> None:
    a, t = _almacen()
    for usuario in (_usuario(token=""), _usuario(rol=None)):
        with pytest.raises(AlmacenSinPermiso):
            asyncio.run(a.descargar(usuario, "soportes", "2026/X_1.pdf"))
        with pytest.raises(AlmacenSinPermiso):
            asyncio.run(a.subir(usuario, "soportes", "2026/X_1.pdf", PDF, "application/pdf", reemplazar=False))
        with pytest.raises(AlmacenSinPermiso):
            asyncio.run(a.enlace_temporal(usuario, "soportes", "2026/X_1.pdf", 300))
    assert t.pedidas == []


@pytest.mark.parametrize(
    "ruta",
    ["", "../x.pdf", "2026/../x.pdf", "2026/./x.pdf", "/2026/x.pdf", "2026//x.pdf", "2026/x.pdf?y=1", "2026/x%2e.pdf",
     "2026/x y.pdf", "2026/año.pdf", "2026/x.pdf#a", "a" * 1025],
)  # fmt: skip
def test_rutas_raras_no_llegan_a_storage(ruta: str) -> None:
    assert not ruta_valida(ruta)
    a, t = _almacen()
    assert asyncio.run(a.descargar(_usuario(), "soportes", ruta)) is None
    assert asyncio.run(a.borrar(_usuario(), "soportes", ruta)) is False
    with pytest.raises(ArchivoNoEncontrado):
        asyncio.run(a.enlace_temporal(_usuario(), "soportes", ruta, 300))
    assert t.pedidas == []


@pytest.mark.parametrize("ruta", ["2026/2026EE004812_1765000000000.pdf", "pm/a-b/c_1.pdf", "oficio/dep-7.docx"])
def test_las_rutas_de_la_app_son_validas(ruta: str) -> None:
    assert ruta_valida(ruta)


def test_un_deposito_con_otro_nombre_se_niega_sin_pedir() -> None:
    a, t = _almacen()
    with pytest.raises(AlmacenSinPermiso):
        asyncio.run(a.listar(_usuario(), "../auth", "x"))
    assert t.pedidas == []


def test_la_base_de_storage_se_valida() -> None:
    for mala in ("http://abc.supabase.co/storage/v1", "https://abc.supabase.co", "https://abc.supabase.co/otra/v1"):
        with pytest.raises(ValueError, match="storage/v1"):
            AlmacenSupabase(mala, CLAVE)
    with pytest.raises(ValueError, match="clave publicable"):
        AlmacenSupabase(BASE, "")
    AlmacenSupabase("http://127.0.0.1:9/storage/v1", CLAVE)  # solo en el propio equipo (pruebas)


# --- 2. Clasificación de errores (por verificar contra el Storage real en B-43) --------------------------------------


@pytest.mark.parametrize(
    ("estado", "cuerpo", "esperado"),
    [
        (401, {}, AlmacenSinPermiso),
        (403, {"statusCode": "403", "error": "Unauthorized"}, AlmacenSinPermiso),
        (400, {"statusCode": "403", "message": "new row violates row-level security policy"}, AlmacenSinPermiso),
        (404, {}, ArchivoNoEncontrado),
        (400, {"statusCode": "404", "error": "not_found", "message": "Object not found"}, ArchivoNoEncontrado),
        (409, {}, ArchivoYaExiste),
        (400, {"statusCode": "409", "error": "Duplicate", "message": "The resource already exists"}, ArchivoYaExiste),
        (413, {}, ArchivoDemasiadoGrande),
        (400, {"statusCode": "413", "message": "The object exceeded the maximum allowed size"}, ArchivoDemasiadoGrande),
        (415, {}, TipoNoPermitido),
        (400, {"statusCode": "415", "error": "invalid_mime_type"}, TipoNoPermitido),
        (500, {}, AlmacenNoDisponible),
        (302, {}, AlmacenNoDisponible),
        (400, {"statusCode": "400", "message": "otra cosa"}, AlmacenNoDisponible),
    ],
)
def test_clasificacion_de_errores_de_storage(estado: int, cuerpo: dict[str, str], esperado: type[Exception]) -> None:
    assert isinstance(clasificar_error("prueba", _json(cuerpo, estado)), esperado)


def test_un_cuerpo_de_error_que_no_es_json_no_rompe_la_clasificacion() -> None:
    assert isinstance(clasificar_error("prueba", RespuestaHttp(503, b"<html>")), AlmacenNoDisponible)
    assert isinstance(clasificar_error("prueba", RespuestaHttp(403, b"\xff")), AlmacenSinPermiso)


def test_descargar_algo_que_no_existe_o_no_se_deja_ver_es_none() -> None:
    a, _ = _almacen(_json({"statusCode": "404", "error": "not_found"}, 400))
    assert asyncio.run(a.descargar(_usuario(), "soportes", "2026/X_1.pdf")) is None


def test_subir_un_archivo_que_ya_existe_es_conflicto_y_sin_permiso_es_403() -> None:
    a, _ = _almacen(_json({"statusCode": "409", "error": "Duplicate"}, 400), _json({"statusCode": "403"}, 400))
    with pytest.raises(ArchivoYaExiste):
        asyncio.run(a.subir(_usuario(), "soportes", "2026/X_1.pdf", PDF, "application/pdf", reemplazar=False))
    with pytest.raises(AlmacenSinPermiso):
        asyncio.run(a.subir(_usuario(), "soportes", "2026/X_1.pdf", PDF, "application/pdf", reemplazar=False))


def test_borrar_sin_permiso_o_inexistente_es_false_y_una_caida_es_503() -> None:
    a, _ = _almacen(_json({"statusCode": "403"}, 400), _json({}, 404), _json({}, 500))
    assert asyncio.run(a.borrar(_usuario(), "soportes", "2026/X_1.pdf")) is False
    assert asyncio.run(a.borrar(_usuario(), "soportes", "2026/X_1.pdf")) is False
    with pytest.raises(AlmacenNoDisponible):
        asyncio.run(a.borrar(_usuario(), "soportes", "2026/X_1.pdf"))


def test_una_lista_con_otra_forma_es_503() -> None:
    a, _ = _almacen(_json({"no": "es lista"}))
    with pytest.raises(AlmacenNoDisponible):
        asyncio.run(a.listar(_usuario(), "plantillas", "oficio"))


def test_una_falla_de_red_es_503_y_no_registra_el_token(caplog: pytest.LogCaptureFixture) -> None:
    async def cae(peticion: PeticionHttp, timeout_s: float, max_bytes: int) -> RespuestaHttp:
        raise ErrorDeRed("ConnectionRefusedError")

    a = AlmacenSupabase(BASE, CLAVE, transporte=cae)
    with pytest.raises(AlmacenNoDisponible):
        asyncio.run(a.descargar(_usuario(), "soportes", "2026/X_1.pdf"))
    assert TOKEN not in caplog.text
    assert "2026/X_1.pdf" not in caplog.text


def test_el_token_no_aparece_en_ningun_repr() -> None:
    usuario = _usuario()
    contexto = ContextoAcceso(usuario.sesion, Rol.ENLACE, TOKEN)
    peticion = PeticionHttp("GET", BASE, {"Authorization": f"Bearer {TOKEN}"})
    for objeto in (usuario, contexto, peticion):
        assert TOKEN not in repr(objeto)
    assert usuario_almacen(contexto).token == TOKEN


# --- 3. Transporte real contra un servidor falso en 127.0.0.1 ------------------------------------------------------

Manejador = Callable[[BaseHTTPRequestHandler], None]


@contextmanager
def servidor(manejador: Manejador) -> Iterator[tuple[str, list[dict[str, Any]]]]:
    recibidas: list[dict[str, Any]] = []

    class Atiende(BaseHTTPRequestHandler):
        def _atender(self) -> None:
            largo = int(self.headers.get("Content-Length") or 0)
            recibidas.append(
                {
                    "metodo": self.command,
                    "ruta": self.path,
                    "cabeceras": {k.lower(): v for k, v in self.headers.items()},
                    "cuerpo": self.rfile.read(largo) if largo else b"",
                }
            )
            manejador(self)

        do_GET = do_POST = do_DELETE = _atender

        def log_message(self, format: str, *args: Any) -> None:  # silencio
            return

    http = ThreadingHTTPServer(("127.0.0.1", 0), Atiende)
    hilo = threading.Thread(target=http.serve_forever, daemon=True)
    hilo.start()
    try:
        yield f"http://127.0.0.1:{http.server_address[1]}/storage/v1", recibidas
    finally:
        http.shutdown()
        http.server_close()


def responder(h: BaseHTTPRequestHandler, estado: int, cuerpo: bytes, cabeceras: dict[str, str] | None = None) -> None:
    h.send_response(estado)
    for k, v in (cabeceras or {}).items():
        h.send_header(k, v)
    h.send_header("Content-Length", str(len(cuerpo)))
    h.end_headers()
    h.wfile.write(cuerpo)


def test_con_servidor_local_sube_el_pdf_entero_con_las_cabeceras() -> None:
    with servidor(lambda h: responder(h, 200, b'{"Key":"soportes/2026/X_1.pdf"}')) as (base, recibidas):
        a = AlmacenSupabase(base, CLAVE)
        asyncio.run(a.subir(_usuario(), "soportes", "2026/X_1.pdf", PDF * 1000, "application/pdf", reemplazar=False))
    (r,) = recibidas
    assert (r["metodo"], r["ruta"], r["cuerpo"]) == ("POST", "/storage/v1/object/soportes/2026/X_1.pdf", PDF * 1000)
    assert r["cabeceras"]["authorization"] == f"Bearer {TOKEN}"
    assert r["cabeceras"]["apikey"] == CLAVE
    assert r["cabeceras"]["x-upsert"] == "false"
    assert r["cabeceras"]["content-type"] == "application/pdf"


def test_con_servidor_local_un_error_trae_su_cuerpo_para_clasificarlo() -> None:
    cuerpo = b'{"statusCode":"404","error":"not_found","message":"Object not found"}'
    with servidor(lambda h: responder(h, 400, cuerpo)) as (base, _):
        a = AlmacenSupabase(base, CLAVE)
        assert asyncio.run(a.descargar(_usuario(), "soportes", "2026/X_1.pdf")) is None
        with pytest.raises(ArchivoNoEncontrado):
            asyncio.run(a.enlace_temporal(_usuario(), "soportes", "2026/X_1.pdf", 300))


@pytest.mark.parametrize("estado", [301, 302, 303, 307, 308])
def test_con_servidor_local_no_sigue_redirecciones(estado: int) -> None:
    """La redirección apunta al MISMO servidor (validador B-37): si el transporte la siguiera, el servidor anotaría una
    segunda petición con el token. Antes apuntaba a un puerto cerrado (127.0.0.1:9) y la mutación «seguir
    redirecciones» pasaba sin ser detectada: la conexión rechazada daba el mismo error que no seguirla."""

    def atiende(h: BaseHTTPRequestHandler) -> None:
        if h.path.endswith("/robado"):
            responder(h, 200, b"[]")
        else:
            responder(h, estado, b"", {"Location": "/storage/v1/robado"})

    with servidor(atiende) as (base, recibidas):
        a = AlmacenSupabase(base, CLAVE)
        with pytest.raises(AlmacenNoDisponible):
            asyncio.run(a.listar(_usuario(), "plantillas", "oficio"))
    assert [r["ruta"] for r in recibidas] == ["/storage/v1/object/list/plantillas"]  # el token no viajó a otro sitio


def test_con_servidor_local_una_respuesta_enorme_se_corta() -> None:
    with servidor(lambda h: responder(h, 200, b"x" * 5000)) as (base, _), pytest.raises(ErrorDeRed, match="grande"):
        asyncio.run(pedir_http(PeticionHttp("GET", base + "/object/soportes/x.pdf", {}), 5.0, 1000))


def test_con_servidor_local_el_tiempo_agotado_no_cuelga() -> None:
    def lento(h: BaseHTTPRequestHandler) -> None:
        time.sleep(2.5)
        responder(h, 200, b"{}")

    with servidor(lento) as (base, _), pytest.raises(ErrorDeRed):
        asyncio.run(pedir_http(PeticionHttp("GET", base + "/object/soportes/x.pdf", {}), 0.5, 1000))


def test_con_el_puerto_cerrado_es_error_de_red() -> None:
    with servidor(lambda h: responder(h, 200, b"{}")) as (base, _):
        pass  # el servidor ya se apagó
    with pytest.raises(ErrorDeRed):
        asyncio.run(pedir_http(PeticionHttp("GET", base + "/object/soportes/x.pdf", {}), 2.0, 1000))


# --- 4. Configuración y armado de la aplicación --------------------------------------------------------------------

ENV = {"CE_ENTORNO": "desarrollo", "CE_ORIGENES_PERMITIDOS": "http://localhost:5173"}
PROYECTO = {"CE_SUPABASE_URL": "https://abcdefghijklmnopqrst.supabase.co", "CE_SUPABASE_CLAVE_PUBLICABLE": CLAVE}


def test_el_almacen_esta_apagado_por_defecto() -> None:
    assert Config.desde_entorno(ENV).almacen_modo == "apagado"
    app = crear_app(Config.desde_entorno({**ENV, **PROYECTO}))
    assert isinstance(app.state.almacen, AlmacenNoConectado)


def test_con_modo_supabase_se_instala_el_adaptador_real() -> None:
    cfg = Config.desde_entorno({**ENV, **PROYECTO, "CE_ALMACEN_MODO": "supabase"})
    assert cfg.almacen_modo == "supabase"
    app = crear_app(cfg)
    assert isinstance(app.state.almacen, AlmacenSupabase)


@pytest.mark.parametrize(
    ("extra", "texto"),
    [
        ({"CE_ALMACEN_MODO": "memoria"}, "CE_ALMACEN_MODO debe ser uno de: apagado, supabase"),
        ({"CE_ALMACEN_MODO": "supabase"}, "hacen falta CE_SUPABASE_URL y CE_SUPABASE_CLAVE_PUBLICABLE"),
    ],
)
def test_modos_de_almacen_invalidos_no_arrancan(extra: dict[str, str], texto: str) -> None:
    with pytest.raises(ErrorConfiguracion, match=texto):
        Config.desde_entorno({**ENV, **extra})


def test_una_config_armada_a_mano_sin_proyecto_no_arranca_en_modo_supabase() -> None:
    with pytest.raises(RuntimeError, match="CE_ALMACEN_MODO=supabase"):
        crear_app(Config(entorno="desarrollo", origenes_permitidos=(), almacen_modo="supabase"))


def test_de_punta_a_punta_la_ruta_reenvia_el_token_verificado_de_la_peticion() -> None:
    """La plantilla de catálogos con el adaptador real (transporte falso): Storage recibe EXACTAMENTE el token de la
    cabecera ``Authorization`` que verificó ``core/permisos.py``, nunca otro."""
    perfiles = PerfilesSimulados()
    token = token_de(perfiles.agregar(Rol.SECRETARIO))
    transporte = TransporteFalso(RespuestaHttp(200, b"PK\x03\x04"))
    almacen = AlmacenSupabase(BASE, CLAVE, transporte=transporte)
    app = crear_app(config_de_prueba(), verificador=VerificadorSimulado(), perfiles=perfiles, almacen=almacen)
    with TestClient(app) as cliente:
        r = cliente.get("/api/v1/catalogos/dependencias/3/plantilla", headers=cabecera(token))
    assert (r.status_code, r.content) == (200, b"PK\x03\x04")
    (peticion, _, _) = transporte.pedidas[0]
    assert peticion.url == BASE + "/object/plantillas/oficio/dep-3.docx"
    assert peticion.cabeceras["Authorization"] == f"Bearer {token}"


# --- 5. Simulación en memoria: el depósito «soportes» -------------------------------------------------------------


def test_el_deposito_soportes_copia_los_scripts_01_39_y_46() -> None:
    reglas = DEPOSITOS_SIMULADOS["soportes"]
    assert reglas.tamano_maximo == 10485760  # 01_schema.sql:390
    assert reglas.tipos_admitidos == {"application/pdf"}
    assert reglas.escriben == {Rol.ADMIN, Rol.SECRETARIO, Rol.ENLACE}  # 01:395-396; 39:117-118 cierra la de CI
    assert reglas.borran == frozenset()  # ningún script crea una política de borrado para soportes
    assert reglas.leen == {Rol.ADMIN}
    assert reglas.dueno_lee  # 46:81-91 (owner = auth.uid())


def test_en_memoria_soportes_lo_ve_el_dueno_y_el_admin_y_nadie_lo_borra() -> None:
    almacen = AlmacenEnMemoria()
    enlace = _usuario(Rol.ENLACE)
    otro = _usuario(Rol.SECRETARIO, sub="00000000-0000-4000-8000-000000000002")
    admin = _usuario(Rol.ADMIN, sub="00000000-0000-4000-8000-000000000003")
    asyncio.run(almacen.subir(enlace, "soportes", "2026/X_1.pdf", PDF, "application/pdf", reemplazar=False))
    assert asyncio.run(almacen.descargar(enlace, "soportes", "2026/X_1.pdf")) == PDF
    assert asyncio.run(almacen.descargar(admin, "soportes", "2026/X_1.pdf")) == PDF
    assert asyncio.run(almacen.descargar(otro, "soportes", "2026/X_1.pdf")) is None
    with pytest.raises(ArchivoNoEncontrado):
        asyncio.run(almacen.enlace_temporal(otro, "soportes", "2026/X_1.pdf", 300))
    assert asyncio.run(almacen.enlace_temporal(enlace, "soportes", "2026/X_1.pdf", 300)).startswith("memoria://")
    for quien in (enlace, otro, admin):
        assert asyncio.run(almacen.borrar(quien, "soportes", "2026/X_1.pdf")) is False
    assert almacen.contiene("soportes", "2026/X_1.pdf")
    with pytest.raises(AlmacenSinPermiso):
        asyncio.run(almacen.subir(_usuario(Rol.CONTROL_INTERNO), "soportes", "pm/a/b_1.pdf", PDF, "application/pdf",
                                  reemplazar=False))  # fmt: skip
    with pytest.raises(TipoNoPermitido):
        asyncio.run(almacen.subir(enlace, "soportes", "2026/Y_1.pdf", b"PK", TIPO_DOCX, reemplazar=False))


def test_en_memoria_plantillas_las_borra_solo_el_admin() -> None:
    almacen = AlmacenEnMemoria()
    admin = _usuario(Rol.ADMIN)
    asyncio.run(almacen.subir(admin, "plantillas", "oficio/dep-1.docx", b"PK", TIPO_DOCX, reemplazar=True))
    assert asyncio.run(almacen.borrar(_usuario(Rol.SECRETARIO), "plantillas", "oficio/dep-1.docx")) is False
    assert asyncio.run(almacen.borrar(admin, "plantillas", "oficio/dep-1.docx")) is True
    assert not almacen.contiene("plantillas", "oficio/dep-1.docx")


def test_sin_almacen_conectado_borrar_y_enlace_tambien_son_503() -> None:
    almacen = AlmacenNoConectado()
    with pytest.raises(AlmacenNoDisponible):
        asyncio.run(almacen.borrar(_usuario(), "soportes", "2026/X_1.pdf"))
    with pytest.raises(AlmacenNoDisponible):
        asyncio.run(almacen.enlace_temporal(_usuario(), "soportes", "2026/X_1.pdf", 300))
