"""AD-34 (DISENO_BACKEND §26): los datos de una subida viajan con el archivo en el cuerpo, nunca en la dirección."""

from __future__ import annotations

import json
from typing import Annotated, Any

import pytest
from fastapi import Request
from fastapi.exceptions import RequestValidationError
from fastapi.testclient import TestClient
from pydantic import BaseModel, ConfigDict, Field
from starlette.requests import ClientDisconnect
from starlette.types import Message

from control_entes.core.datos_y_archivo import TIPO_DATOS_Y_ARCHIVO, TOPE_LINEA_DE_DATOS, leer_datos_y_archivo
from control_entes.core.errores import ErrorApi
from control_entes.core.monitor import _NO_ESCRIBEN
from control_entes.core.sesion import Rol
from control_entes.main import crear_app
from control_entes.modules.planes.aplicacion import avances_documentos, plan_firmado
from control_entes.modules.requerimientos.aplicacion import casos as casos_requerimientos
from tests.ayudas import PerfilesSimulados, VerificadorSimulado, cabecera, subida, token_de
from tests.conftest import config_de_prueba

pytestmark = pytest.mark.anyio
TOPE = 100


@pytest.fixture
def anyio_backend() -> str:
    return "asyncio"


class Datos(BaseModel):
    model_config = ConfigDict(extra="forbid")

    texto: Annotated[str, Field(max_length=30)] = ""


def _peticion(*trozos: bytes, tipo: str = TIPO_DATOS_Y_ARCHIVO) -> Request:
    pendientes = list(trozos)

    async def receive() -> Message:
        return {"type": "http.request", "body": pendientes.pop(0), "more_body": bool(pendientes)}

    return Request({"type": "http", "headers": [(b"content-type", tipo.encode())]}, receive)


async def _leer(*trozos: bytes, tipo: str = TIPO_DATOS_Y_ARCHIVO) -> tuple[str, bytes]:
    datos, archivo = await leer_datos_y_archivo(_peticion(*trozos, tipo=tipo), Datos, TOPE, "muy grande")
    return datos.texto, archivo


async def test_llega_igual_sin_importar_como_se_parta_en_trozos() -> None:
    archivo = b"\n%PDF-\n\x00\xff\r\n\n fin"
    cuerpo = json.dumps({"texto": "línea 1\nlínea 2 ñ"}, ensure_ascii=False).encode() + b"\n" + archivo
    for corte in range(len(cuerpo) + 1):
        assert await _leer(cuerpo[:corte], cuerpo[corte:]) == ("línea 1\nlínea 2 ñ", archivo)
    assert await _leer(*[bytes([b]) for b in cuerpo]) == ("línea 1\nlínea 2 ñ", archivo)


async def test_sin_archivo_y_con_parametros_en_el_tipo() -> None:
    assert await _leer(b"{}\n", tipo=TIPO_DATOS_Y_ARCHIVO.upper() + "; v=1") == ("", b"")


@pytest.mark.parametrize(
    ("cuerpo", "tipo"),
    [
        (b"{}\n%PDF-", "application/pdf"),  # la forma anterior: datos en la dirección y el PDF solo
        (b"{}\n", ""),
        (b"{}", TIPO_DATOS_Y_ARCHIVO),  # sin el salto de línea
        (b"", TIPO_DATOS_Y_ARCHIVO),
        (b"no es json\n", TIPO_DATOS_Y_ARCHIVO),
        (b'{"texto": "a", "otro": 1}\n', TIPO_DATOS_Y_ARCHIVO),
        (b'{"texto": "' + b"a" * 31 + b'"}\n', TIPO_DATOS_Y_ARCHIVO),
        (b'{"texto": "' + b"a" * TOPE_LINEA_DE_DATOS + b'"}\n', TIPO_DATOS_Y_ARCHIVO),
    ],
)
async def test_lo_mal_formado_es_422_de_validacion(cuerpo: bytes, tipo: str) -> None:
    with pytest.raises(RequestValidationError) as error:
        await _leer(cuerpo, tipo=tipo)
    assert all(set(e) == {"loc", "type"} for e in error.value.errors())  # sin lo que escribió la persona


async def test_una_linea_sin_fin_se_corta_al_pasar_su_tope() -> None:
    """Sin leer el resto: el último trozo, que no cabe en la prueba, nunca se pide."""
    with pytest.raises(RequestValidationError) as error:
        await _leer(b"a" * TOPE_LINEA_DE_DATOS, b"a", b"\n")
    assert error.value.errors() == [{"loc": ("body", "datos"), "type": "demasiado_largos"}]


async def test_el_archivo_tiene_su_tope_exacto() -> None:
    assert len((await _leer(b"{}\n" + b"x" * TOPE))[1]) == TOPE
    with pytest.raises(ErrorApi) as error:
        await _leer(b"{}\n" + b"x" * TOPE, b"x")
    assert (error.value.estado, error.value.detalle) == (413, "muy grande")


def _parametros() -> list[tuple[str, str, dict[str, Any]]]:
    rutas = crear_app(config_de_prueba()).openapi()["paths"]
    return [
        (f"{metodo.upper()} {ruta}", p["name"], p["schema"])
        for ruta, operaciones in rutas.items()
        for metodo, op in operaciones.items()
        for p in op.get("parameters", [])
        if p["in"] != "header"
    ]


def test_ninguna_ruta_recibe_texto_libre_en_la_direccion() -> None:
    """Candado: en la dirección solo van identificadores, números y fechas. Un texto libre (búsqueda, nombre de archivo,
    radicado) va en el cuerpo: la dirección completa queda escrita en los servidores intermedios."""
    texto_libre = [
        (operacion, nombre)
        for operacion, nombre, esquema in _parametros()
        if any(
            e.get("type") == "string" and not {"format", "enum", "const", "pattern"} & set(e)
            for e in esquema.get("anyOf", [esquema])
        )
    ]
    # La excepción: el nombre de una copia de seguridad es una fecha, no un dato de una persona
    assert texto_libre == [("GET /api/v1/sistema/respaldos/{nombre}/enlace", "nombre")]


def test_la_forma_anterior_responde_el_422_que_la_3_0_sabe_que_no_guardo_nada() -> None:
    perfiles = PerfilesSimulados()
    enlace = cabecera(token_de(perfiles.agregar(Rol.ENLACE)))
    app = crear_app(config_de_prueba(), verificador=VerificadorSimulado(), perfiles=perfiles)
    ruta = "/api/v1/requerimientos/00000000-0000-4000-8000-00000000ffff/cierre"
    with TestClient(app) as c:
        vieja = c.post(
            f"{ruta}?orfeo=2026&fecha=2026-10-05",
            content=b"%PDF-1.4",
            headers={**enlace, "Content-Type": "application/pdf"},
        )
        assert (vieja.status_code, vieja.json()["codigo"]) == (422, "datos_invalidos")
        assert vieja.json()["errores"] == [{"campo": "body.formato", "tipo": "datos_y_archivo"}]
        nueva = c.post(ruta, **subida({"orfeo": "2026", "fecha": "2026-10-05"}, b"%PDF-1.4", enlace))
        assert "errores" not in nueva.json()  # pasó el formato: lo que falta en esta prueba es la base


# --- validación del PR #194 -------------------------------------------------------------------------------------------


async def test_un_cuerpo_cortado_a_la_mitad_no_se_toma_por_completo() -> None:
    """Si la conexión se cae durante la subida, los bytes que alcanzaron a llegar no pueden pasar por el archivo."""
    mensajes: list[Message] = [
        {"type": "http.request", "body": b"{}\n%PDF-a medi", "more_body": True},
        {"type": "http.disconnect"},
    ]

    async def receive() -> Message:
        return mensajes.pop(0)

    peticion = Request({"type": "http", "headers": [(b"content-type", TIPO_DATOS_Y_ARCHIVO.encode())]}, receive)
    with pytest.raises(ClientDisconnect):
        await leer_datos_y_archivo(peticion, Datos, TOPE, "muy grande")


UUID_X = "00000000-0000-4000-8000-00000000ffff"
UUID_Y = "00000000-0000-4000-8000-00000000eeee"
PLANES = "/api/v1/planes"
PDF = b"%PDF-x\n"
TIPO_PDF = "application/pdf"


@pytest.mark.parametrize(
    ("ruta", "modulo", "funcion", "datos", "esperados"),
    [
        (
            f"{PLANES}/documentos",
            avances_documentos,
            "subir_documento",
            {
                "nombre": "n.pdf",
                "tipo": "informe_final",
                "plan_id": UUID_X,
                "requerimiento_id": UUID_Y,
                "radicado_orfeo": "123",
                "observaciones": "obs\nlínea 2",
            },
            [PDF, "n.pdf", "informe_final", UUID_X, UUID_Y, "123", "obs\nlínea 2"],
        ),
        (
            f"{PLANES}/acciones/{UUID_X}/avances",
            avances_documentos,
            "reportar",
            {
                "fecha_corte": "2026-06-30",
                "cantidad": "2",
                "descripcion": "d\nlínea 2",
                "radicado_orfeo": "12 3",
                "tipo_archivo": TIPO_PDF,
            },
            [UUID_X, "2026-06-30", "d\nlínea 2", "123"],
        ),
        (
            f"{PLANES}/{UUID_X}/plan-firmado",
            plan_firmado,
            "cargar_plan_firmado",
            {"ordenador_gasto": "Ana Pérez", "tipo_archivo": TIPO_PDF},
            [UUID_X, "Ana Pérez"],
        ),
        (
            f"/api/v1/requerimientos/{UUID_X}/cierre",
            casos_requerimientos,
            "cerrar",
            {"orfeo": " 2026 ", "fecha": "2026-10-05", "tipo_archivo": TIPO_PDF},
            [UUID_X, "2026", "2026-10-05"],
        ),
    ],
)
def test_cada_dato_llega_a_su_campo(
    monkeypatch: pytest.MonkeyPatch, ruta: str, modulo: Any, funcion: str, datos: dict[str, str], esperados: list[Any]
) -> None:
    recibidos: list[Any] = []

    async def anotar(*args: Any) -> Any:
        for a in args:
            recibidos.extend([a.fecha_corte, a.descripcion, a.radicado_orfeo] if hasattr(a, "fecha_corte") else [a])
        return (UUID_X, None) if funcion == "reportar" else UUID_X

    monkeypatch.setattr(modulo, funcion, anotar)
    perfiles = PerfilesSimulados()
    quien = cabecera(token_de(perfiles.agregar(Rol.ENLACE if funcion == "reportar" else Rol.ADMIN)))
    sin_usar: Any = object()  # la ruta exige que haya base; esta prueba no llega a ella
    app = crear_app(config_de_prueba(), verificador=VerificadorSimulado(), perfiles=perfiles, pool=sin_usar)
    r = TestClient(app).post(ruta, **subida(datos, PDF, quien))
    assert r.is_success, r.text
    assert [a for a in recibidos if isinstance(a, str | bytes)] == esperados
    archivos = [(a.contenido, a.tipo) for a in recibidos if hasattr(a, "contenido")]
    assert archivos == ([(PDF, TIPO_PDF)] if "tipo_archivo" in datos else [])


FORMA_ANTERIOR: list[tuple[str, str, Any]] = [
    # Las rutas que AD-40 renombró
    ("POST", f"{PLANES}/plan", {}),
    ("PUT", f"{PLANES}/plan/{UUID_X}", {}),
    *(("POST", f"{PLANES}/{r}", {}) for r in ("hall", "acc", "tras")),
    *((m, f"{PLANES}/{r}/{UUID_X}", {}) for r in ("hall", "acc", "tras") for m in ("PUT", "DELETE")),
    # Las lecturas que AD-34 pasó a POST
    ("GET", f"{PLANES}/informes/buscar?contraloria=x&numero=1", None),
    ("GET", f"{PLANES}/archivos/contenido?deposito=soportes&path=a.pdf", None),
    ("GET", "/api/v1/requerimientos/soportes/enlace?path=2026/a.pdf", None),
    # Las cuatro subidas, y el avance sin archivo (sin cuerpo ni tipo)
    ("POST", f"/api/v1/requerimientos/{UUID_X}/cierre?orfeo=2026&fecha=2026-10-05", PDF),
    ("POST", f"{PLANES}/acciones/{UUID_X}/avances?fecha_corte=2026-10-05&cantidad=1&descripcion=x", PDF),
    ("POST", f"{PLANES}/acciones/{UUID_X}/avances?fecha_corte=2026-10-05&cantidad=1&radicado_orfeo=1", b""),
    ("POST", f"{PLANES}/{UUID_X}/plan-firmado?ordenador_gasto=x", PDF),
    ("POST", f"{PLANES}/documentos?nombre=x.pdf&tipo=otro", PDF),
]


def test_la_3_0_anterior_sabe_que_nada_se_guardo_en_todas_las_formas_viejas() -> None:
    """Con un grupo encendido por error, la 3.0 anterior repite en Supabase solo ante estas tres respuestas
    (``clasificar``, frontend/src/datos/api/cliente.ts). Otra sería un error en pantalla o un doble registro."""
    perfiles = PerfilesSimulados()
    roles = {r: cabecera(token_de(perfiles.agregar(r))) for r in (Rol.ADMIN, Rol.ENLACE)}
    app = crear_app(config_de_prueba(), verificador=VerificadorSimulado(), perfiles=perfiles)
    with TestClient(app) as c:
        for metodo, ruta, cuerpo in FORMA_ANTERIOR:
            quien = roles[Rol.ENLACE if "/avances" in ruta else Rol.ADMIN]
            if isinstance(cuerpo, bytes):
                tipo = {"Content-Type": TIPO_PDF} if cuerpo else {}
                r = c.request(metodo, ruta, content=cuerpo, headers={**quien, **tipo})
            else:
                r = c.request(metodo, ruta, json=cuerpo, headers=quien)
            problema = r.json()
            sin_ruta = r.status_code == 404 and problema["detail"] == "La dirección solicitada no existe."
            validacion = r.status_code == 422 and isinstance(problema.get("errores"), list)
            assert sin_ruta or r.status_code == 405 or validacion, (metodo, ruta, r.status_code, problema)


def test_el_archivo_pedido_en_el_cuerpo_conserva_sus_dos_candados() -> None:
    """Sin base: 503 es haber pasado los candados. La integración prueba lo mismo con la base y el almacén."""
    perfiles = PerfilesSimulados()
    roles = {r: cabecera(token_de(perfiles.agregar(r))) for r in Rol}
    app = crear_app(config_de_prueba(), verificador=VerificadorSimulado(), perfiles=perfiles)
    with TestClient(app) as c:

        def pedir(rol: Rol, **cambios: str) -> int:
            cuerpo = {"deposito": "soportes", "path": "2026/a.pdf", **cambios}
            return c.post(f"{PLANES}/archivos/contenido", json=cuerpo, headers=roles[rol]).status_code

        assert pedir(Rol.ADMIN, path="../a.pdf") == 422
        assert {r: pedir(r, uso="verificacion") for r in Rol} == {r: 503 if r is Rol.ADMIN else 403 for r in Rol}
        assert {pedir(r) for r in Rol} == {503}


def test_el_monitor_cuenta_como_lectura_los_post_que_solo_leen() -> None:
    """Contarlos como escritura les daría 120 s en vez de 15 y mandaría a revisar la cadena sin motivo."""
    assert {
        f"{PLANES}/informes/buscar",
        f"{PLANES}/archivos/contenido",
        "/api/v1/requerimientos/soportes/enlace",
        "/api/v1/auditoria/verificar",
    } == _NO_ESCRIBEN
