"""B-30 sin base: reglas del dominio de ``catalogos``, casos de uso con repositorios en memoria, el almacén simulado
(``core/almacen.py``) y la traducción de errores de escritura (``core/errores_bd.py``)."""

from __future__ import annotations

import asyncio
import re
from datetime import UTC, datetime, timedelta

import asyncpg
import pytest
from fastapi.testclient import TestClient

from control_entes.core.almacen import (
    DEPOSITOS_SIMULADOS,
    TIPO_DOCX,
    AlmacenEnMemoria,
    AlmacenNoConectado,
    AlmacenNoDisponible,
    AlmacenSinPermiso,
    ArchivoDemasiadoGrande,
    ArchivoYaExiste,
    TipoNoPermitido,
    UsuarioAlmacen,
)
from control_entes.core.errores_bd import MENSAJE_DUPLICADO, MENSAJE_RESTRICCION, errores_de_escritura
from control_entes.core.sesion import Rol, Sesion
from control_entes.main import crear_app
from control_entes.modules.catalogos.aplicacion import casos
from control_entes.modules.catalogos.dominio.modelos import (
    MENSAJE_NO_ES_DOCX,
    MENSAJE_PLANTILLA_GRANDE,
    TAMANO_MAXIMO_PLANTILLA,
    Configuracion,
    DatosDependencia,
    DatosEnte,
    Dependencia,
    Ente,
    dias_rojo,
    ids_con_plantilla,
    parece_docx,
    ruta_plantilla,
)
from control_entes.shared.errores import Conflicto, DatosRechazados, NoEncontrado
from tests.ayudas import PerfilesSimulados, VerificadorSimulado, cabecera, token_de
from tests.conftest import config_de_prueba

DOCX = b"PK\x03\x04 [Content_Types].xml word/document.xml"


def _usuario(rol: Rol | None) -> UsuarioAlmacen:
    sesion = Sesion(sub="00000000-0000-4000-8000-000000000001", aal="aal2", vence=datetime.now(UTC) + timedelta(1))
    return UsuarioAlmacen(sesion, rol)


# --- Dominio --------------------------------------------------------------------------------------------------


def test_ruta_y_lista_de_plantillas_como_la_3_0() -> None:
    assert ruta_plantilla(7) == "oficio/dep-7.docx"
    assert ids_con_plantilla(["dep-3.docx", "dep-12.docx", "otro.docx", "dep-x.docx", "dep-4.docx.bak"]) == [3, 12]


@pytest.mark.parametrize(
    ("contenido", "esperado"),
    [
        (DOCX, True),
        (b"PK\x03\x04", False),  # 4 bytes: la 3.0 exige más de 4
        (b"PKxx word/document.xml", True),
        (b"MZ word/document.xml", False),
        (b"PK sin el documento", False),
        (b"", False),
    ],
)
def test_parece_docx_igual_que_la_pantalla(contenido: bytes, esperado: bool) -> None:
    assert parece_docx(contenido) is esperado


@pytest.mark.parametrize(("valor", "esperado"), [(None, 5), (0, 5), (1, 1), (12, 12)])
def test_dias_rojo_con_el_valor_por_defecto_de_la_3_0(valor: int | None, esperado: int) -> None:
    assert dias_rojo(valor) == esperado


# --- Casos de uso con repositorios en memoria ---------------------------------------------------------------


class RepoEnMemoria:
    def __init__(self, config: Configuracion | None) -> None:
        self.config = config
        self.existe = False

    async def entes(self) -> list[Ente]:
        return []

    async def dependencias(self) -> list[Dependencia]:
        return []

    async def configuracion(self) -> Configuracion | None:
        return self.config

    async def crear_ente(self, datos: DatosEnte) -> int:
        return 1

    async def actualizar_ente(self, ente_id: int, datos: DatosEnte) -> bool:
        return self.existe

    async def crear_dependencia(self, datos: DatosDependencia) -> int:
        return 1

    async def actualizar_dependencia(self, dependencia_id: int, datos: DatosDependencia) -> bool:
        return self.existe


class PlantillasEnMemoria:
    def __init__(self) -> None:
        self.subidas: dict[str, bytes] = {}

    async def descargar(self, ruta: str) -> bytes | None:
        return self.subidas.get(ruta)

    async def subir(self, ruta: str, contenido: bytes) -> None:
        self.subidas[ruta] = contenido

    async def listar(self, carpeta: str) -> list[str]:
        return [r.removeprefix(carpeta + "/") for r in self.subidas]


def test_configuracion_sin_fila_da_los_valores_por_defecto() -> None:
    c = asyncio.run(casos.configuracion(RepoEnMemoria(None)))
    assert c == Configuracion(dias_rojo=5, correo_disciplinario="")
    c = asyncio.run(casos.configuracion(RepoEnMemoria(Configuracion(9, "disciplinario@cali.gov.co"))))
    assert c == Configuracion(dias_rojo=9, correo_disciplinario="disciplinario@cali.gov.co")


def test_actualizar_algo_que_no_existe_es_no_encontrado() -> None:
    repo = RepoEnMemoria(None)
    datos_ente = DatosEnte(nombre="x", sigla="", tipo="Otro", activo=True)
    datos_dep = DatosDependencia(nombre="x", secretario_nombre="", correo="", telefono="", activo=True)
    with pytest.raises(NoEncontrado):
        asyncio.run(casos.actualizar_ente(repo, 1, datos_ente))
    with pytest.raises(NoEncontrado):
        asyncio.run(casos.actualizar_dependencia(repo, 1, datos_dep))
    repo.existe = True
    asyncio.run(casos.actualizar_ente(repo, 1, datos_ente))
    asyncio.run(casos.actualizar_dependencia(repo, 1, datos_dep))


def test_subir_plantilla_repite_las_revisiones_de_la_pantalla() -> None:
    almacen = PlantillasEnMemoria()
    with pytest.raises(DatosRechazados, match=re.escape(MENSAJE_NO_ES_DOCX)):
        asyncio.run(casos.subir_plantilla(almacen, 3, b"no es docx"))
    with pytest.raises(DatosRechazados, match=re.escape(MENSAJE_PLANTILLA_GRANDE)):
        asyncio.run(casos.subir_plantilla(almacen, 3, DOCX + b"0" * TAMANO_MAXIMO_PLANTILLA))
    assert almacen.subidas == {}
    asyncio.run(casos.subir_plantilla(almacen, 3, DOCX))
    assert asyncio.run(casos.plantilla(almacen, 3)) == DOCX
    assert asyncio.run(casos.plantilla(almacen, 4)) is None
    assert asyncio.run(casos.dependencias_con_plantilla(almacen)) == [3]


# --- Almacén simulado (core/almacen.py) ---------------------------------------------------------------------


def test_el_deposito_plantillas_copia_el_script_30() -> None:
    """``supabase/30_proyectar_respuesta.sql:19-36``: 5242880 bytes, solo .docx, leen todos los roles, escribe admin."""
    reglas = DEPOSITOS_SIMULADOS["plantillas"]
    assert reglas.tamano_maximo == 5242880
    assert reglas.tipos_admitidos == {TIPO_DOCX}
    assert reglas.leen == set(Rol)
    assert reglas.escriben == {Rol.ADMIN}


@pytest.mark.parametrize("rol", [Rol.ALCALDE, Rol.SECRETARIO, Rol.ENLACE, Rol.CONTROL_INTERNO, None])
def test_en_memoria_solo_el_admin_escribe_y_sin_rol_nadie_lee(rol: Rol | None) -> None:
    almacen = AlmacenEnMemoria()
    with pytest.raises(AlmacenSinPermiso):
        asyncio.run(almacen.subir(_usuario(rol), "plantillas", "oficio/dep-1.docx", DOCX, TIPO_DOCX, reemplazar=True))
    asyncio.run(almacen.subir(_usuario(Rol.ADMIN), "plantillas", "oficio/dep-1.docx", DOCX, TIPO_DOCX, reemplazar=True))
    if rol is None:
        with pytest.raises(AlmacenSinPermiso):
            asyncio.run(almacen.descargar(_usuario(rol), "plantillas", "oficio/dep-1.docx"))
    else:
        assert asyncio.run(almacen.descargar(_usuario(rol), "plantillas", "oficio/dep-1.docx")) == DOCX
        assert asyncio.run(almacen.listar(_usuario(rol), "plantillas", "oficio")) == ["dep-1.docx"]


def test_en_memoria_revisa_tipo_tamano_reemplazo_y_depositos_desconocidos() -> None:
    almacen = AlmacenEnMemoria()
    admin = _usuario(Rol.ADMIN)
    with pytest.raises(TipoNoPermitido):
        asyncio.run(almacen.subir(admin, "plantillas", "oficio/dep-1.docx", DOCX, "application/pdf", reemplazar=True))
    with pytest.raises(ArchivoDemasiadoGrande):
        asyncio.run(almacen.subir(admin, "plantillas", "oficio/a.docx", b"0" * 5242881, TIPO_DOCX, reemplazar=True))
    asyncio.run(almacen.subir(admin, "plantillas", "oficio/dep-1.docx", DOCX, TIPO_DOCX, reemplazar=False))
    with pytest.raises(ArchivoYaExiste):
        asyncio.run(almacen.subir(admin, "plantillas", "oficio/dep-1.docx", DOCX, TIPO_DOCX, reemplazar=False))
    with pytest.raises(AlmacenSinPermiso):
        asyncio.run(almacen.descargar(admin, "desconocido", "x.json.gz"))  # depósito que la simulación no conoce
    asyncio.run(almacen.subir(admin, "plantillas", "oficio/sub/dep-9.docx", DOCX, TIPO_DOCX, reemplazar=True))
    assert asyncio.run(almacen.listar(admin, "plantillas", "oficio")) == ["dep-1.docx"]  # solo lo de esa carpeta


def test_sin_almacen_conectado_todo_es_no_disponible() -> None:
    almacen = AlmacenNoConectado()
    admin = _usuario(Rol.ADMIN)
    with pytest.raises(AlmacenNoDisponible):
        asyncio.run(almacen.descargar(admin, "plantillas", "oficio/dep-1.docx"))
    with pytest.raises(AlmacenNoDisponible):
        asyncio.run(almacen.subir(admin, "plantillas", "oficio/dep-1.docx", DOCX, TIPO_DOCX, reemplazar=True))
    with pytest.raises(AlmacenNoDisponible):
        asyncio.run(almacen.listar(admin, "plantillas", "oficio"))


def test_la_app_sin_almacen_responde_503_y_no_inventa_plantillas() -> None:
    """``main.crear_app`` sin almacén inyectado usa ``AlmacenNoConectado`` (B-34 pendiente)."""
    perfiles = PerfilesSimulados()
    admin = cabecera(token_de(perfiles.agregar(Rol.ADMIN)))
    app = crear_app(config_de_prueba(), verificador=VerificadorSimulado(), perfiles=perfiles)
    with TestClient(app) as cliente:
        r = cliente.get("/api/v1/catalogos/plantillas", headers=admin)
        assert (r.status_code, r.json()["codigo"], r.headers["retry-after"]) == (503, "red", "5")
        r = cliente.put(
            "/api/v1/catalogos/dependencias/1/plantilla", headers={**admin, "Content-Type": TIPO_DOCX}, content=DOCX
        )
        assert r.status_code == 503


# --- Traducción de errores de escritura (core/errores_bd.py) ------------------------------------------------


def _con_restriccion[E: Exception](tipo: type[E], restriccion: str | None) -> E:
    error = tipo("texto de PostgreSQL en inglés")
    error.constraint_name = restriccion  # type: ignore[attr-defined]
    return error


def test_restriccion_unica_con_mensaje_propio_o_generico() -> None:
    mensajes = {"entes_nombre_key": "Ya existe un ente de control con ese nombre."}
    with (
        pytest.raises(Conflicto, match=r"Ya existe un ente de control con ese nombre."),
        errores_de_escritura(mensajes),
    ):
        raise _con_restriccion(asyncpg.UniqueViolationError, "entes_nombre_key")
    with pytest.raises(Conflicto, match=re.escape(MENSAJE_DUPLICADO)), errores_de_escritura(mensajes):
        raise _con_restriccion(asyncpg.UniqueViolationError, "otra")


def test_raise_exception_pasa_el_texto_de_la_base_y_check_un_texto_propio() -> None:
    error = asyncpg.RaiseError("El celular debe tener 10 dígitos e iniciar en 3.")
    error.message = "El celular debe tener 10 dígitos e iniciar en 3."
    with pytest.raises(DatosRechazados, match="El celular debe tener 10 dígitos"), errores_de_escritura():
        raise error
    with pytest.raises(DatosRechazados, match=re.escape(MENSAJE_RESTRICCION)), errores_de_escritura():
        raise _con_restriccion(asyncpg.CheckViolationError, "directorio_telefono_check")


def test_otros_errores_de_la_base_no_se_tocan() -> None:
    with pytest.raises(asyncpg.InsufficientPrivilegeError), errores_de_escritura():
        raise asyncpg.InsufficientPrivilegeError("permiso negado")
