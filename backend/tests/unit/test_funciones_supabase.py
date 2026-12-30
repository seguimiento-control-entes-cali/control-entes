"""B-37: adaptador REAL de las Edge Functions (``core/funciones_supabase.py``) sin Supabase.

1. **Paridad con la 3.0 real**: ``paridad_funciones.json`` lo genera ``generar_paridad_funciones.mjs`` ejecutando el
   adaptador de la 3.0 (``frontend/src/datos/supabase/index.ts``) con supabase-js 2.118.0 y un fetch que graba. Aquí, el
   backend debe mandar la MISMA petición (método, dirección, cuerpo byte a byte y las cabeceras ``apikey``,
   ``Authorization`` y ``Content-Type``) y dar el MISMO resultado. Diferencias a propósito, probadas una por una: sin
   ``X-Client-Info``; con un error de ``resumen-semanal`` o ``respaldo`` la 3.0 muestra «Edge Function returned a
   non-2xx status code» y el backend el texto de la función; la vista previa lleva solo los campos del contrato.
2. **Traducción de respuestas** (por verificar contra Supabase real en B-43).
3. **Transporte real** contra un servidor HTTP falso en 127.0.0.1: sin redirecciones, con topes.
4. **Configuración** (``CE_FUNCIONES_MODO``) y el token de punta a punta. El token nunca va al registro.
"""

from __future__ import annotations

import asyncio
import json
import logging
import threading
import time
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from datetime import UTC, datetime, timedelta
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from control_entes.core import funciones_supabase
from control_entes.core.almacen_supabase import ErrorDeRed, PeticionHttp, RespuestaHttp
from control_entes.core.config import Config, ErrorConfiguracion
from control_entes.core.errores import Codigo, ErrorApi
from control_entes.core.funciones import (
    FUNCIONES_PERMITIDAS,
    FuncionesNoConectadas,
    UsuarioFunciones,
    usuario_funciones,
)
from control_entes.core.funciones_supabase import FuncionesSupabase, traducir_respuesta
from control_entes.core.permisos import ContextoAcceso
from control_entes.core.sesion import Rol, Sesion
from control_entes.main import crear_app
from control_entes.modules.cuentas.infraestructura.gestion_cuentas import GestionCuentasServidor
from control_entes.modules.sistema.infraestructura.servidor import FuncionesSistemaServidor
from tests.ayudas import PerfilesSimulados, VerificadorSimulado, cabecera, token_de
from tests.ayudas_funciones import TransporteFuncionesFalso
from tests.conftest import RAIZ_REPOSITORIO, config_de_prueba

PARIDAD: dict[str, Any] = json.loads(Path(__file__).with_name("paridad_funciones.json").read_text(encoding="utf-8"))
URL = PARIDAD["url_proyecto"]
CLAVE = PARIDAD["clave"]
TOKEN = PARIDAD["token"]
BASE = URL + "/functions/v1"
ADAPTADOR_3_0 = RAIZ_REPOSITORIO / "frontend" / "src" / "datos" / "supabase" / "index.ts"


def _usuario(rol: Rol | None = Rol.ADMIN, token: str = TOKEN) -> UsuarioFunciones:
    sesion = Sesion(
        sub="00000000-0000-4000-8000-000000000001", aal="aal2", vence=datetime.now(UTC) + timedelta(hours=1)
    )
    return UsuarioFunciones(sesion, rol, token)


def _funciones(*respuestas: RespuestaHttp) -> tuple[FuncionesSupabase, TransporteFuncionesFalso]:
    t = TransporteFuncionesFalso(*respuestas)
    return FuncionesSupabase(BASE, CLAVE, transporte=t), t


# --- 1. Paridad con la 3.0 real ------------------------------------------------------------------------------------


def _partes_del_adaptador(texto: str) -> str:
    """Igual que ``partes()`` de ``generar_paridad_funciones.mjs``."""
    t = texto.replace("\r\n", "\n")

    def corte(desde: str, hasta: str) -> str:
        i = t.index(desde)
        j = t.index(hasta, i)
        return t[i : j + len(hasta)]

    return corte("async function funcion(", "async function perfilDe(") + corte(
        "    sistema: {", "async guardar({ id, ...c })"
    )


def test_la_paridad_se_genero_con_el_adaptador_y_la_version_que_usa_hoy_la_3_0() -> None:
    import hashlib

    huella = hashlib.sha256(_partes_del_adaptador(ADAPTADOR_3_0.read_text(encoding="utf-8")).encode()).hexdigest()
    assert huella == PARIDAD["huella_index_ts"], "cambió index.ts de la 3.0: regenere paridad_funciones.json y revise"
    paquete = json.loads((RAIZ_REPOSITORIO / "frontend" / "package.json").read_text(encoding="utf-8"))
    assert paquete["dependencies"]["@supabase/supabase-js"] == PARIDAD["supabase_js"] == "2.118.0"
    assert PARIDAD["functions_js"] == "2.118.0"
    assert len(PARIDAD["casos"]) == 17


def _llamar_backend(nombre_caso: str, funciones: FuncionesSupabase) -> Any:
    """La misma operación de la 3.0, con las piezas del backend (infraestructura de cada módulo)."""
    usuario = _usuario()
    sistema = FuncionesSistemaServidor(funciones, usuario)
    cuentas = GestionCuentasServidor(funciones, usuario)
    id_ficticio = "00000000-0000-4000-8000-0000000000b1"
    operaciones: dict[str, Callable[[], Any]] = {
        "resumen_ok": sistema.probar_resumen,
        "resumen_error_de_correo": sistema.probar_resumen,
        "resumen_faltan_secretos": sistema.probar_resumen,
        "avisos_vista_previa": sistema.vista_previa_avisos,
        "avisos_requerimientos_vista_previa": sistema.vista_previa_avisos_requerimientos,
        "avisos_requerimientos_vista_previa_68": sistema.vista_previa_avisos_requerimientos,
        "avisos_requerimientos_vista_previa_72": sistema.vista_previa_avisos_requerimientos,
        "respaldo_ok": sistema.crear_respaldo,
        "respaldo_sin_aal2": sistema.crear_respaldo,
        "cuentas_invitar": lambda: cuentas.gestionar(
            "invitar",
            {
                "correo": "persona.ficticia@cali.gov.co",
                "nombre": "Persona Ficticia Añez",
                "rol": "enlace",
                "dependencia": "Secretaría Ficticia de Cultura",
            },
        ),
        "cuentas_cambiar_correo": lambda: cuentas.gestionar(
            "cambiar_correo",
            {"id": id_ficticio, "correo": "nuevo.titular@cali.gov.co", "nombre": "Nuevo Titular Ficticio"},
        ),
        "cuentas_activar_sin_mensaje": lambda: cuentas.gestionar("activar", {"id": id_ficticio}),
        "cuentas_preparar_ya_activa": lambda: cuentas.gestionar(
            "preparar",
            {
                "correo": "persona.ficticia@cali.gov.co",
                "nombre": "Persona Ficticia",
                "rol": "secretario",
                "dependencia": "Secretaría Ficticia",
            },
        ),
        "cuentas_enlace_correo_invalido": lambda: cuentas.gestionar(
            "enlace_clave", {"correo": "no-institucional@ejemplo.com"}
        ),
        "cuentas_clave_temporal": lambda: cuentas.clave_temporal(id_ficticio),
        "cuentas_clave_funcion_vieja": lambda: cuentas.clave_temporal(id_ficticio),
        "cuentas_clave_sin_clave": lambda: cuentas.clave_temporal(id_ficticio),
    }
    try:
        return {"ok": asyncio.run(operaciones[nombre_caso]())}
    except ErrorApi as exc:
        return {"error": exc.detalle, "estado": exc.estado, "codigo": exc.codigo.value}


def _como_3_0(nombre_caso: str, valor: Any) -> Any:
    """El resultado del backend con la forma que devuelve la 3.0 (dataclass → objeto; tupla de la clave → objeto)."""
    if nombre_caso.startswith("resumen"):
        return {"enviados": valor.enviados} if valor.error_correo is None else None
    if nombre_caso.startswith("respaldo"):
        return {"registros": valor.registros, "kb": valor.kb}
    if nombre_caso == "avisos_vista_previa":
        return {
            "hoy": valor.hoy,
            "dia_habil": valor.dia_habil,
            "activo": valor.activo,
            "copia": valor.copia,
            "sin_dependencia": valor.sin_dependencia,
            "dependencias": [
                {"dependencia": d.dependencia, "previo": d.previo, "atraso": d.atraso, "correo": d.correo}
                for d in valor.dependencias
            ],
        }
    if nombre_caso.startswith("avisos_requerimientos_vista_previa"):
        del_68 = {
            k: x
            for k, x in (
                ("a_dependencias", valor.a_dependencias),
                ("columna_68", valor.columna_68),
                # Scripts 69 y 72 (resumen cada 5 días a Control Interno)
                ("copia_ci_vencidos", valor.copia_ci_vencidos),
                ("copia_ci_respondidos", valor.copia_ci_respondidos),
                ("dia_resumen", valor.dia_resumen),
                ("proximo_resumen", valor.proximo_resumen),
                ("ultimo_resumen", valor.ultimo_resumen),
                ("columna_72", valor.columna_72),
            )
            if x is not None
        }
        return {
            **del_68,
            "hoy": valor.hoy,
            "dia_habil": valor.dia_habil,
            "activo": valor.activo,
            "copia_ci": valor.copia_ci,
            "copia_ci_requerimientos": valor.copia_ci_requerimientos,
            "administradores": valor.administradores,
            "sin_dependencia": valor.sin_dependencia,
            "dependencias": [
                {"dependencia": d.dependencia, "previo": d.previo, "vencido": d.vencido, "correo": d.correo}
                for d in valor.dependencias
            ],
        }
    if nombre_caso.startswith("cuentas_clave"):
        return {"clave": valor[0], "mensaje": valor[1]}
    return {"mensaje": valor}


# La 3.0 pierde el texto de la función en sus errores HTTP de resumen y respaldo (funcion(), index.ts:136-141: con un
# estado distinto de 2xx «data» es null y se muestra el texto de supabase-js). El backend muestra el de la función.
DIFERENCIAS_A_PROPOSITO: dict[str, dict[str, Any]] = {
    "resumen_faltan_secretos": {
        "error": "Faltan los secretos SMTP_USER y SMTP_PASS de la función.",
        "estado": 502,
        "codigo": "otro",
    },
    "respaldo_sin_aal2": {
        "error": "Ingrese con su código de verificación en dos pasos.",
        "estado": 403,
        "codigo": "sin_permiso",
    },
}


@pytest.mark.parametrize("caso", PARIDAD["casos"], ids=lambda c: c["nombre"])
def test_el_backend_manda_la_misma_peticion_que_la_3_0(caso: dict[str, Any]) -> None:
    respuesta = RespuestaHttp(caso["respuesta"]["estado"], caso["respuesta"]["cuerpo"].encode("utf-8"))
    funciones, transporte = _funciones(respuesta)
    _llamar_backend(caso["nombre"], funciones)
    (peticion, _, tope) = transporte.pedidas[0]
    esperada = caso["peticion"]
    assert (peticion.metodo, peticion.url) == (esperada["metodo"], esperada["url"])
    assert peticion.cuerpo == esperada["cuerpo"].encode("utf-8")  # byte a byte (JSON.stringify)
    cabeceras = {k.lower(): v for k, v in peticion.cabeceras.items()}
    assert cabeceras == {k: esperada["cabeceras"][k] for k in ("apikey", "authorization", "content-type")}
    assert esperada["cabeceras"]["x-client-info"] == "supabase-js/2.118.0"  # la única que no se manda
    assert "x-cron-clave" not in cabeceras
    assert tope == 1024 * 1024


@pytest.mark.parametrize("caso", PARIDAD["casos"], ids=lambda c: c["nombre"])
def test_el_backend_da_el_mismo_resultado_que_la_3_0(caso: dict[str, Any]) -> None:
    respuesta = RespuestaHttp(caso["respuesta"]["estado"], caso["respuesta"]["cuerpo"].encode("utf-8"))
    funciones, _ = _funciones(respuesta)
    obtenido = _llamar_backend(caso["nombre"], funciones)
    esperado = caso["resultado_3_0"]
    if caso["nombre"] in DIFERENCIAS_A_PROPOSITO:
        assert esperado == {"error": "Edge Function returned a non-2xx status code"}
        assert obtenido == DIFERENCIAS_A_PROPOSITO[caso["nombre"]]
        return
    if caso["nombre"] == "resumen_error_de_correo":
        # La infraestructura lo devuelve como dato (la ruta responde 502 con ese texto): mismo texto que la 3.0.
        assert obtenido["ok"].error_correo == esperado["error"]
        return
    if "error" in esperado:
        assert obtenido.get("error") == esperado["error"], obtenido
        return
    if caso["nombre"] in (
        "avisos_vista_previa",
        "avisos_requerimientos_vista_previa",
        "avisos_requerimientos_vista_previa_68",
        "avisos_requerimientos_vista_previa_72",
    ):
        # la 3.0 pasa el objeto entero; el backend solo el contrato
        contrato = {k: v for k, v in esperado["ok"].items() if k not in ("ok", "vista_previa")}
        contrato["dependencias"] = [{k: v for k, v in d.items() if k != "activa"} for d in contrato["dependencias"]]
        assert _como_3_0(caso["nombre"], obtenido["ok"]) == contrato
        return
    assert _como_3_0(caso["nombre"], obtenido["ok"]) == esperado["ok"]


def test_el_resumen_con_error_de_correo_da_el_texto_de_la_3_0() -> None:
    (caso,) = [c for c in PARIDAD["casos"] if c["nombre"] == "resumen_error_de_correo"]
    funciones, _ = _funciones(RespuestaHttp(200, caso["respuesta"]["cuerpo"].encode("utf-8")))
    resultado = asyncio.run(FuncionesSistemaServidor(funciones, _usuario()).probar_resumen())
    assert resultado.error_correo == caso["resultado_3_0"]["error"]


# --- 2. Traducción de respuestas --------------------------------------------------------------------------------------


def _error(estado: int, cuerpo: Any) -> ErrorApi:
    datos = cuerpo if isinstance(cuerpo, bytes) else json.dumps(cuerpo).encode()
    with pytest.raises(ErrorApi) as exc:
        traducir_respuesta("gestion-cuentas", RespuestaHttp(estado, datos))
    return exc.value


_SIN_RESPUESTA = (504, "red", "La función del servidor no respondió; intente de nuevo en unos minutos.")
_SESION = "Sesión no válida. Vuelve a ingresar."
_SOLO_ADMIN = "Solo el Super administrador puede gestionar cuentas."
_NO_DESPLEGADA = "La función gestion-cuentas no está desplegada en Supabase (ver docs/DESPLIEGUE.md)."
_CORREO_REPETIDO = "Ese correo ya pertenece a otra cuenta."


@pytest.mark.parametrize(
    ("estado", "cuerpo", "esperado"),
    [
        (400, {"error": "Falta la dependencia."}, (422, "datos_invalidos", "Falta la dependencia.")),
        (401, {"error": _SESION}, (401, "credenciales", _SESION)),
        (401, b"", (401, "credenciales", _SESION)),
        (403, {"error": _SOLO_ADMIN}, (403, "sin_permiso", _SOLO_ADMIN)),
        (403, b"<html>", (403, "sin_permiso", "No tiene permiso para esta operación.")),
        (404, {"error": "La cuenta no existe."}, (404, "no_encontrado", "La cuenta no existe.")),
        (404, {"code": "NOT_FOUND", "message": "Requested function was not found"}, (503, "red", _NO_DESPLEGADA)),
        (409, {"error": _CORREO_REPETIDO}, (409, "conflicto", _CORREO_REPETIDO)),
        (500, {"error": "No se pudo crear la dependencia: x"}, (502, "otro", "No se pudo crear la dependencia: x")),
        (500, b"Internal Server Error", _SIN_RESPUESTA),
        (502, {"error": "relevo"}, _SIN_RESPUESTA),
        (405, {"error": "Método no permitido"}, _SIN_RESPUESTA),
        (302, b"", _SIN_RESPUESTA),
        (200, b"[1,2]", _SIN_RESPUESTA),
        (200, b"no es json", _SIN_RESPUESTA),
        (200, {"error": "Acción desconocida."}, (422, "datos_invalidos", "Acción desconocida.")),
    ],
)
def test_cada_respuesta_de_la_funcion_se_traduce_como_dice_la_tabla(
    estado: int, cuerpo: Any, esperado: tuple[int, str, str]
) -> None:
    error = _error(estado, cuerpo)
    assert (error.estado, error.codigo.value, error.detalle) == esperado
    if error.estado == 503:
        assert error.cabeceras == {"Retry-After": "5"}


def test_un_texto_de_error_muy_largo_se_corta_a_500() -> None:
    assert len(_error(400, {"error": "x" * 5000}).detalle) == 500


def test_una_respuesta_correcta_se_devuelve_tal_cual() -> None:
    datos = {"ok": True, "mensaje": "Listo", "anidado": {"a": [1, 2]}}
    assert traducir_respuesta("respaldo", RespuestaHttp(200, json.dumps(datos).encode())) == datos


# --- 2b. Falla cerrada y registro sin token ---------------------------------------------------------------------------


def test_solo_llama_a_las_cinco_funciones_del_repositorio() -> None:
    assert {p.name for p in (RAIZ_REPOSITORIO / "supabase" / "functions").iterdir() if p.is_dir()} == set(
        FUNCIONES_PERMITIDAS
    )
    funciones, transporte = _funciones()
    with pytest.raises(ErrorApi) as exc:
        asyncio.run(funciones.invocar(_usuario(), "otra-funcion", {}))
    assert exc.value.estado == 403
    assert transporte.pedidas == []


@pytest.mark.parametrize(("rol", "token"), [(None, TOKEN), (Rol.ADMIN, "")])
def test_sin_token_o_sin_rol_no_se_llama_a_nadie(rol: Rol | None, token: str) -> None:
    funciones, transporte = _funciones()
    with pytest.raises(ErrorApi) as exc:
        asyncio.run(funciones.invocar(_usuario(rol, token), "respaldo", {}))
    assert (exc.value.estado, exc.value.codigo) == (403, Codigo.SIN_PERMISO)
    assert transporte.pedidas == []


def test_cada_funcion_tiene_su_tope_de_tiempo() -> None:
    for nombre, segundos in (
        ("gestion-cuentas", 30.0),
        ("resumen-semanal", 60.0),
        ("avisos-planes", 30.0),
        ("avisos-requerimientos", 30.0),
        ("respaldo", 120.0),
    ):
        funciones, transporte = _funciones(RespuestaHttp(200, b"{}"))
        asyncio.run(funciones.invocar(_usuario(), nombre, {}))
        assert transporte.pedidas[0][1] == segundos
        assert transporte.pedidas[0][0].url == f"{BASE}/{nombre}"


def test_el_token_y_la_clave_temporal_nunca_van_al_registro(caplog: pytest.LogCaptureFixture) -> None:
    caplog.set_level(logging.DEBUG)
    secreto = b'{"error":"fallo con CaliSECRETOclave99"}'
    for respuesta in (RespuestaHttp(500, secreto), RespuestaHttp(502, b"x"), RespuestaHttp(404, b"{}")):
        funciones, _ = _funciones(respuesta)
        with pytest.raises(ErrorApi):
            asyncio.run(funciones.invocar(_usuario(), "gestion-cuentas", {"accion": "clave_temporal", "id": "x"}))

    class Caido:
        async def __call__(self, peticion: PeticionHttp, timeout_s: float, max_bytes: int) -> RespuestaHttp:
            raise ErrorDeRed("tiempo agotado")

    with pytest.raises(ErrorApi):
        asyncio.run(FuncionesSupabase(BASE, CLAVE, transporte=Caido()).invocar(_usuario(), "respaldo", {}))
    todo = caplog.text + "".join(str(getattr(r, "datos", "")) for r in caplog.records)
    assert caplog.records, "se esperaban líneas en el registro técnico"
    assert TOKEN not in todo
    assert "CaliSECRETOclave99" not in todo
    assert "clave_temporal" not in todo


def test_el_token_no_aparece_en_ningun_repr() -> None:
    usuario = _usuario()
    contexto = ContextoAcceso(usuario.sesion, Rol.ADMIN, TOKEN)
    assert TOKEN not in repr(usuario)
    assert usuario_funciones(contexto).token == TOKEN


def test_direcciones_no_validas_se_rechazan_al_crear() -> None:
    for base in ("http://ejemplo.com/functions/v1", "https://x.supabase.co/otra", "ftp://x/functions/v1"):
        with pytest.raises(ValueError, match="functions/v1"):
            FuncionesSupabase(base, CLAVE)
    with pytest.raises(ValueError, match="clave publicable"):
        FuncionesSupabase(BASE, "")
    assert FuncionesSupabase.desde_proyecto(URL + "/", CLAVE)._base == BASE


# --- 3. Transporte real contra un servidor falso en 127.0.0.1 ------------------------------------------------------

Manejador = Callable[[BaseHTTPRequestHandler], None]


@contextmanager
def servidor(manejador: Manejador) -> Iterator[tuple[str, list[dict[str, Any]]]]:
    recibidas: list[dict[str, Any]] = []

    class Atiende(BaseHTTPRequestHandler):
        def do_POST(self) -> None:
            largo = int(self.headers.get("Content-Length") or 0)
            recibidas.append(
                {
                    "ruta": self.path,
                    "cabeceras": {k.lower(): v for k, v in self.headers.items()},
                    "cuerpo": self.rfile.read(largo) if largo else b"",
                }
            )
            manejador(self)

        def do_GET(self) -> None:  # validador B-37: una redirección seguida (302/303 → GET) también queda anotada
            recibidas.append({"ruta": self.path, "cabeceras": {k.lower(): v for k, v in self.headers.items()}})
            manejador(self)

        def log_message(self, format: str, *args: Any) -> None:  # silencio
            return

    http = ThreadingHTTPServer(("127.0.0.1", 0), Atiende)
    hilo = threading.Thread(target=http.serve_forever, daemon=True)
    hilo.start()
    try:
        yield f"http://127.0.0.1:{http.server_address[1]}/functions/v1", recibidas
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


def test_con_servidor_local_llega_la_peticion_entera_con_sus_cabeceras() -> None:
    with servidor(lambda h: responder(h, 200, b'{"ok":true,"mensaje":"Hecho"}')) as (base, recibidas):
        f = FuncionesSupabase(base, CLAVE)
        datos = asyncio.run(f.invocar(_usuario(), "gestion-cuentas", {"accion": "activar", "id": "ñ"}))
    assert datos == {"ok": True, "mensaje": "Hecho"}
    (r,) = recibidas
    assert r["ruta"] == "/functions/v1/gestion-cuentas"
    assert r["cuerpo"] == '{"accion":"activar","id":"ñ"}'.encode()
    assert r["cabeceras"]["authorization"] == f"Bearer {TOKEN}"
    assert r["cabeceras"]["apikey"] == CLAVE
    assert r["cabeceras"]["content-type"] == "application/json"
    assert "x-cron-clave" not in r["cabeceras"]


def test_con_servidor_local_un_error_trae_el_texto_de_la_funcion() -> None:
    with (
        servidor(lambda h: responder(h, 403, b'{"error":"Solo el Super administrador."}')) as (base, _),
        pytest.raises(ErrorApi) as exc,
    ):
        asyncio.run(FuncionesSupabase(base, CLAVE).invocar(_usuario(), "respaldo", {}))
    assert (exc.value.estado, exc.value.detalle) == (403, "Solo el Super administrador.")


@pytest.mark.parametrize("estado", [301, 302, 303, 307, 308])
def test_con_servidor_local_no_sigue_redirecciones(estado: int) -> None:
    """La redirección apunta al MISMO servidor (validador B-37): si el transporte la siguiera, el servidor anotaría una
    segunda petición con el token. Antes apuntaba a un puerto cerrado con 307 y no detectaba la mutación «seguir
    redirecciones» (urllib no sigue un 307 de POST y el puerto cerrado da el mismo 504)."""

    def atiende(h: BaseHTTPRequestHandler) -> None:
        if h.path.endswith("/robado"):
            responder(h, 200, b'{"ok":true}')
        else:
            responder(h, estado, b"", {"Location": "/functions/v1/robado"})

    with (
        servidor(atiende) as (base, recibidas),
        pytest.raises(ErrorApi) as exc,
    ):
        asyncio.run(FuncionesSupabase(base, CLAVE).invocar(_usuario(), "respaldo", {}))
    assert exc.value.estado == 504
    assert [r["ruta"] for r in recibidas] == ["/functions/v1/respaldo"]  # el token no viajó a ninguna otra dirección


def test_con_servidor_local_una_respuesta_enorme_se_corta() -> None:
    with (
        servidor(lambda h: responder(h, 200, b"{" + b" " * (1024 * 1024 + 10) + b"}")) as (base, _),
        pytest.raises(ErrorApi) as exc,
    ):
        asyncio.run(FuncionesSupabase(base, CLAVE).invocar(_usuario(), "avisos-planes", {}))
    assert exc.value.estado == 504


def test_con_servidor_local_el_tiempo_agotado_no_cuelga(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(funciones_supabase, "TIEMPO_POR_FUNCION_S", {"respaldo": 0.5})

    def lento(h: BaseHTTPRequestHandler) -> None:
        time.sleep(2.5)
        responder(h, 200, b"{}")

    with servidor(lento) as (base, _):
        inicio = time.monotonic()
        with pytest.raises(ErrorApi) as exc:
            asyncio.run(FuncionesSupabase(base, CLAVE).invocar(_usuario(), "respaldo", {}))
        # Medido ANTES de cerrar el servidor (que espera a que el manejador lento termine).
        assert time.monotonic() - inicio < 2.4
    assert exc.value.estado == 504


# --- 4. Configuración y de punta a punta -----------------------------------------------------------------------------

ENV = {"CE_ENTORNO": "desarrollo", "CE_ORIGENES_PERMITIDOS": "http://localhost:5173"}
PROYECTO = {"CE_SUPABASE_URL": "https://abcdefghijklmnopqrst.supabase.co", "CE_SUPABASE_CLAVE_PUBLICABLE": CLAVE}


def test_las_funciones_estan_apagadas_por_defecto_y_responden_503() -> None:
    assert Config.desde_entorno(ENV).funciones_modo == "apagado"
    app = crear_app(Config.desde_entorno({**ENV, **PROYECTO}))
    assert isinstance(app.state.funciones, FuncionesNoConectadas)
    with pytest.raises(ErrorApi) as exc:
        asyncio.run(FuncionesNoConectadas().invocar(_usuario(), "respaldo", {}))
    assert (exc.value.estado, exc.value.codigo) == (503, Codigo.RED)


def test_con_modo_supabase_se_instala_el_adaptador_real() -> None:
    cfg = Config.desde_entorno({**ENV, **PROYECTO, "CE_FUNCIONES_MODO": "supabase"})
    app = crear_app(cfg)
    assert isinstance(app.state.funciones, FuncionesSupabase)
    assert app.state.funciones._base == "https://abcdefghijklmnopqrst.supabase.co/functions/v1"


@pytest.mark.parametrize(
    ("extra", "texto"),
    [
        ({"CE_FUNCIONES_MODO": "directo"}, "CE_FUNCIONES_MODO debe ser uno de: apagado, supabase"),
        ({"CE_FUNCIONES_MODO": "supabase"}, "hacen falta CE_SUPABASE_URL y CE_SUPABASE_CLAVE_PUBLICABLE"),
    ],
)
def test_modos_de_funciones_invalidos_no_arrancan(extra: dict[str, str], texto: str) -> None:
    with pytest.raises(ErrorConfiguracion, match=texto):
        Config.desde_entorno({**ENV, **extra})


def test_una_config_armada_a_mano_sin_proyecto_no_arranca_en_modo_supabase() -> None:
    with pytest.raises(RuntimeError, match="CE_FUNCIONES_MODO=supabase"):
        crear_app(Config(entorno="desarrollo", origenes_permitidos=(), funciones_modo="supabase"))


def test_de_punta_a_punta_la_funcion_recibe_el_token_verificado_de_la_peticion() -> None:
    perfiles = PerfilesSimulados()
    token = token_de(perfiles.agregar(Rol.ADMIN))
    transporte = TransporteFuncionesFalso(RespuestaHttp(200, b'{"ok":true,"registros":7,"kb":2}'))
    funciones = FuncionesSupabase(BASE, CLAVE, transporte=transporte)
    app = crear_app(config_de_prueba(), verificador=VerificadorSimulado(), perfiles=perfiles, funciones=funciones)
    with TestClient(app) as cliente:
        r = cliente.post(
            "/api/v1/sistema/respaldos", headers={**cabecera(token), "x-cron-clave": "intento-del-cliente"}
        )
    assert (r.status_code, r.json()) == (200, {"registros": 7, "kb": 2})
    (peticion, _, _) = transporte.pedidas[0]
    assert peticion.url == BASE + "/respaldo"
    assert peticion.cabeceras["Authorization"] == f"Bearer {token}"
    assert "x-cron-clave" not in {k.lower() for k in peticion.cabeceras}  # lo del cliente no se reenvía
    assert peticion.cuerpo == b"{}"
