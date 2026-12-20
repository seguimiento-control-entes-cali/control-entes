"""B-44: la prueba de carga no puede tocar producción, sus sesiones de prueba funcionan solo con su propia llave, las
cuentas de percentiles son correctas, la parte 1 no escribe y el flujo de Actions cumple lo prometido.

Nada de esto abre conexiones a una base ni toca Supabase: el JWKS de prueba se sirve en 127.0.0.1.
"""

from __future__ import annotations

import re
from typing import Any, cast

import httpx2
import pytest
import yaml

from control_entes.core.auth_config import ConfigAuth
from control_entes.core.config import Config, ErrorConfiguracion
from control_entes.core.destino_bd import REF_PROYECTO_PRODUCCION
from control_entes.core.sesion import TokenInvalido
from control_entes.core.supabase_auth import crear_verificador
from tests.carga import ejecutar, escenario, servidor_local
from tests.carga.guardas import CargaNoPermitida, validar_entorno
from tests.carga.medicion import Muestra, cumple, percentil, resumir
from tests.carga.sesiones import FirmanteDePrueba, ServidorJwks
from tests.conftest import RAIZ_BACKEND, RAIZ_REPOSITORIO
from tests.prueba_real.guardas import REF_PRUEBA

URL_PRUEBA = f"https://{REF_PRUEBA}.supabase.co"
URL_PROD = f"https://{REF_PROYECTO_PRODUCCION}.supabase.co"
JWKS_LOCAL = "http://127.0.0.1:8790/jwks.json"
BACKEND = "http://127.0.0.1:8765"
URL_REAL_VALIDA = (
    f"postgresql://ce_app.{REF_PRUEBA}:clave-ficticia@aws-0-us-east-1.pooler.supabase.com:6543/postgres?sslmode=require"
)
UUID_FICTICIO = "00000000-0000-4000-8000-0000000000c1"


def _auth(**env: str) -> ConfigAuth:
    base = {"CE_ENTORNO": "prueba", "CE_ORIGENES_PERMITIDOS": "http://localhost", "CE_AUTH_MODO": "jwks"}
    base.update(env)
    return ConfigAuth.desde_entorno(base, Config.desde_entorno(base))


# --- 1. el backend se niega a usar un JWKS local con producción -------------------------------------------------------


def test_jwks_local_se_acepta_con_el_proyecto_de_prueba() -> None:
    c = _auth(CE_SUPABASE_URL=URL_PRUEBA, CE_AUTH_JWKS_URL=JWKS_LOCAL)
    assert (c.modo, c.jwks_url, c.emisor) == ("jwks", JWKS_LOCAL, f"{URL_PRUEBA}/auth/v1")


@pytest.mark.parametrize(
    "env",
    [
        {"CE_SUPABASE_URL": URL_PROD},
        {
            "CE_SUPABASE_URL": URL_PRUEBA,
            "CE_BD_URL": f"postgresql://ce_app.{REF_PROYECTO_PRODUCCION}:x@h:6543/postgres",
        },
        # el identificador escrito con %-codificación (%78 = x) también se detecta
        {"CE_SUPABASE_URL": URL_PRUEBA, "CE_BD_URL": "postgresql://ce_app.%78nerfqmjgunqddpwpoep:x@h:6543/postgres"},
        # validación B-44: también en MAYÚSCULAS (un nombre de servidor no distingue: db.XNERF… es producción)
        {
            "CE_SUPABASE_URL": URL_PRUEBA,
            "CE_BD_URL": "postgresql://postgres:x@db.XNERFQMJGUNQDDPWPOEP.supabase.co:5432/postgres",
        },
        {"CE_SUPABASE_URL": URL_PRUEBA, "CE_BD_URL": "postgresql://ce_app.%58NERFQMJGUNQDDPWPOEP:x@h:6543/postgres"},
        {
            "CE_SUPABASE_URL": URL_PRUEBA,
            "CE_ENTORNO": "produccion",
            "CE_ORIGENES_PERMITIDOS": "https://app.ejemplo.test",
        },
    ],
)
def test_jwks_local_con_produccion_no_arranca(env: dict[str, str]) -> None:
    with pytest.raises(ErrorConfiguracion):  # desde el entorno, el cruce de proyectos ya detiene el arranque (H-3)
        _auth(CE_AUTH_JWKS_URL=JWKS_LOCAL, **env)
    # y esta segunda guarda sigue puesta, para una Config armada a mano
    config = Config(
        entorno="produccion" if env.get("CE_ENTORNO") == "produccion" else "prueba",
        origenes_permitidos=(),
        supabase_url=env["CE_SUPABASE_URL"],
        bd_url=env.get("CE_BD_URL", ""),
    )
    with pytest.raises(ErrorConfiguracion, match="CE_AUTH_JWKS_URL"):
        ConfigAuth.desde_entorno({"CE_AUTH_MODO": "jwks", "CE_AUTH_JWKS_URL": JWKS_LOCAL}, config)


def test_produccion_con_su_propio_jwks_sigue_funcionando() -> None:
    """La guarda nueva no rompe la configuración normal de producción (JWKS https de su propio proyecto)."""
    c = _auth(CE_SUPABASE_URL=URL_PROD, CE_ENTORNO="produccion", CE_ORIGENES_PERMITIDOS="https://app.ejemplo.test")
    assert c.jwks_url == f"{URL_PROD}/auth/v1/.well-known/jwks.json"


# --- 2. la herramienta se detiene antes de empezar --------------------------------------------------------------------


def test_guardas_rechazan_produccion_en_cualquier_variable() -> None:
    with pytest.raises(CargaNoPermitida, match="producción"):
        validar_entorno("local", {"CE_ENTORNO": "produccion", "CE_PG_ADMIN_URL": "postgresql://p@127.0.0.1/x"}, BACKEND)
    # validación B-44: CE_ENTORNO con mayúsculas o espacios también se detiene
    for entorno in ("PRODUCCION", " Produccion "):
        with pytest.raises(CargaNoPermitida, match="producción"):
            validar_entorno("local", {"CE_ENTORNO": entorno, "CE_PG_ADMIN_URL": "postgresql://p@127.0.0.1/x"}, BACKEND)
    for valor in (
        URL_PROD,
        "postgresql://u:c@h/%78nerfqmjgunqddpwpoep",
        "postgresql://u:c@db.XNERFQMJGUNQDDPWPOEP.supabase.co/postgres",
        "postgresql://u:c@h/%58NERFQMJGUNQDDPWPOEP",
    ):
        with pytest.raises(CargaNoPermitida, match="PRODUCCIÓN"):
            validar_entorno("local", {"CE_OTRA": valor, "CE_PG_ADMIN_URL": "postgresql://p@127.0.0.1/x"}, BACKEND)


def test_guarda_real_exige_la_cadena_de_prueba_y_no_la_muestra() -> None:
    assert validar_entorno("real", {"CE_PRUEBA_BD_URL": URL_REAL_VALIDA}, BACKEND) == URL_REAL_VALIDA
    otra = URL_REAL_VALIDA.replace(REF_PRUEBA, "abcdefghijklmnopqrst")
    with pytest.raises(CargaNoPermitida) as exc:
        validar_entorno("real", {"CE_PRUEBA_BD_URL": otra}, BACKEND)
    assert "clave-ficticia" not in str(exc.value)
    with pytest.raises(CargaNoPermitida):
        validar_entorno("real", {}, BACKEND)


def test_guarda_local_exige_servidor_y_backend_locales() -> None:
    ok = {"CE_PG_ADMIN_URL": "postgresql://postgres:x@127.0.0.1:5432/postgres"}
    assert validar_entorno("local", ok, BACKEND) == ok["CE_PG_ADMIN_URL"]
    with pytest.raises(CargaNoPermitida, match="local"):
        validar_entorno("local", {"CE_PG_ADMIN_URL": "postgresql://postgres:x@db.ejemplo.test:5432/postgres"}, BACKEND)
    with pytest.raises(CargaNoPermitida, match=r"127\.0\.0\.1"):
        validar_entorno("local", ok, "http://backend.ejemplo.test:8765")
    with pytest.raises(CargaNoPermitida, match="Parte"):
        validar_entorno("produccion", ok, BACKEND)


def test_la_fabrica_de_la_parte_2_se_niega_con_produccion(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("CE_ENTORNO", "produccion")
    monkeypatch.setenv("CE_PG_ADMIN_URL", "postgresql://postgres@127.0.0.1:5432/postgres")
    with pytest.raises(CargaNoPermitida):
        servidor_local.app_carga_local()


# --- 3. sesiones de prueba: el verificador REAL las acepta solo con su llave ------------------------------------------


@pytest.mark.anyio
async def test_el_verificador_real_acepta_el_token_de_prueba_y_rechaza_otra_llave() -> None:
    emisor = f"{URL_PRUEBA}/auth/v1"
    firmante = FirmanteDePrueba(emisor)
    with ServidorJwks(firmante.jwks) as jwks:
        verificador = crear_verificador(ConfigAuth(modo="jwks", emisor=emisor, jwks_url=jwks.url))
        try:
            sesion = await verificador.verificar(firmante.token(UUID_FICTICIO))
            assert (sesion.sub, sesion.aal) == (UUID_FICTICIO, "aal2")
            with pytest.raises(TokenInvalido):  # otra llave (otro kid): nadie la publicó
                await verificador.verificar(FirmanteDePrueba(emisor).token(UUID_FICTICIO))
            with pytest.raises(TokenInvalido):  # mismo token pero otro emisor: no pasa la revisión de iss
                await verificador.verificar(FirmanteDePrueba("https://otro.ejemplo.test/auth/v1").token(UUID_FICTICIO))
        finally:
            await verificador.cerrar()


def test_el_firmante_no_muestra_la_llave_privada() -> None:
    texto = repr(FirmanteDePrueba(f"{URL_PRUEBA}/auth/v1"))
    assert "PRIVATE" not in texto
    assert "privada" not in texto
    jwk = FirmanteDePrueba("x").jwks["keys"][0]
    assert "d" not in jwk  # el JWKS publicado lleva solo la parte pública (sin el componente privado «d»)


@pytest.fixture
def anyio_backend() -> str:
    return "asyncio"


# --- 4. medición ------------------------------------------------------------------------------------------------------


def test_percentil_por_rango_mas_cercano() -> None:
    valores = [float(v) for v in range(1, 101)]
    assert (percentil(valores, 50), percentil(valores, 95), percentil(valores, 99)) == (50.0, 95.0, 99.0)
    assert percentil([3.0], 99) == 3.0
    assert percentil([], 50) is None


def test_resumen_y_criterio() -> None:
    muestras = [Muestra("a", 200, 0.1, 1.0)] * 19 + [Muestra("a", 503, 2.5, 1.0)]
    fila = resumir(muestras, 10.0)["a"]
    assert (fila["n"], fila["errores_5xx_o_red"], fila["p95_s"], fila["max_s"], fila["por_segundo"]) == (
        20,
        1,
        0.1,
        2.5,
        2.0,
    )
    ok, motivos = cumple({"a": fila})
    assert not ok
    assert any("5xx" in m for m in motivos)
    lento = resumir([Muestra("b", 200, 2.0, 0.0)], 1.0)
    assert cumple(lento) == (False, ["b: p95 2.0 s ≥ 2.0 s"])
    assert cumple(resumir([Muestra("c", 404, 0.2, 0.0)], 1.0))[0]  # un 4xx no es falla del servidor


# --- 5. la parte 1 es de SOLO LECTURA ---------------------------------------------------------------------------------


@pytest.mark.parametrize("rol", sorted(escenario.TODOS))
def test_sin_escrituras_solo_hay_lecturas_get(rol: str) -> None:
    pantallas = escenario.pantallas(rol, escrituras=False)
    assert pantallas
    for p in pantallas:
        assert not p.escritura
        assert p.peticiones
        assert all(q.metodo == "GET" for q in p.peticiones)


@pytest.mark.parametrize("rol", sorted(escenario.TODOS))
def test_historico_por_vigencia_solo_cambia_el_historico_de_supervision(rol: str) -> None:
    """RENDIMIENTO_X100.md §5: con ``por-vigencia`` supervisión pide ``?vigencia={vigencia}`` en la MISMA pantalla
    «historico» (mismo nombre y peso, para comparar corridas); las dependencias y las demás pantallas no cambian."""
    for escrituras in (False, True):
        antes = escenario.pantallas(rol, escrituras=escrituras)
        assert antes == escenario.pantallas(rol, escrituras=escrituras, historico="completo")
        despues = escenario.pantallas(rol, escrituras=escrituras, historico="por-vigencia")
        assert [(p.nombre, p.peso) for p in antes] == [(p.nombre, p.peso) for p in despues]
        for a, d in zip(antes, despues, strict=True):
            if a.nombre == "historico" and rol in escenario.SUPERVISION:
                assert [q.ruta for q in d.peticiones] == ["/api/v1/historico/radicados?vigencia={vigencia}"]
            else:
                assert a == d
    with pytest.raises(ValueError, match="historico"):
        escenario.pantallas(rol, escrituras=False, historico="otro")


def test_el_flujo_pasa_el_modo_del_historico_a_las_dos_partes() -> None:
    entrada = DISPARADORES["workflow_dispatch"]["inputs"]["historico"]
    assert entrada["options"] == list(escenario.MODOS_HISTORICO)
    assert entrada["default"] == "completo"
    assert TEXTO.count('--historico "$HISTORICO"') == 3  # local, real y render


def test_el_volumen_ficticio_tiene_su_guarda_y_no_usa_palabras_que_el_conector_rechaza() -> None:
    for nombre in ("volumen_ficticio.sql", "cuentas_carga_prueba.sql"):
        sql = (RAIZ_BACKEND / "tests" / "carga" / "sql" / nombre).read_text(encoding="utf-8")
        assert "drop" not in sql.lower(), nombre
        assert "not like 'PRUEBA%'" in sql, nombre
        assert "No se cambió nada" in sql, nombre


def test_el_volumen_de_produccion_en_prueba_tiene_guarda_de_produccion_y_borra_solo_lo_marcado() -> None:
    """Parte 3 (§12.1): la carga y la limpieza solo corren si la bóveda nombra control-entes-prueba.

    El comportamiento completo (conteos, limpieza, guardas y mutaciones) lo prueba
    tests/volumen-produccion-prueba.test.mjs en PGlite; aquí, lo que el texto debe traer siempre.
    """
    for nombre in ("volumen_produccion_prueba.sql", "limpiar_volumen_produccion_prueba.sql"):
        sql = (RAIZ_BACKEND / "tests" / "carga" / "sql" / nombre).read_text(encoding="utf-8")
        assert "drop" not in sql.lower(), nombre
        assert "truncate" not in sql.lower(), nombre
        assert "position('xnerfqmjgunqddpwpoep' in v_url) > 0" in sql, nombre
        assert "position('znyodmfsuqegjhaknggt' in v_url) = 0" in sql, nombre
        assert "No se cambió nada" in sql, nombre
        borrados = [linea for linea in sql.splitlines() if linea.lstrip().lower().startswith("delete from")]
        siguientes = sql.lower().split("delete from")[1:]
        assert all("[carga b-44 ficticio]" in trozo.split(";")[0] for trozo in siguientes), nombre
        assert ("limpiar" in nombre) == bool(borrados), nombre


# --- 6. el flujo de Actions -------------------------------------------------------------------------------------------

TEXTO = (RAIZ_REPOSITORIO / ".github" / "workflows" / "backend-carga.yml").read_text(encoding="utf-8")
FLUJO = cast(dict[Any, Any], yaml.safe_load(TEXTO))
DISPARADORES = cast(dict[str, Any], FLUJO.get("on", FLUJO.get(True)))


def test_flujo_solo_a_mano_o_con_etiqueta_y_permisos_minimos() -> None:
    assert set(DISPARADORES) == {"workflow_dispatch", "pull_request"}
    assert DISPARADORES["pull_request"] == {"types": ["labeled"]}
    assert FLUJO["permissions"] == {"contents": "read"}
    assert "push" not in DISPARADORES


def test_la_parte_real_nunca_corre_en_pull_request_y_es_la_unica_con_el_secreto() -> None:
    real, local = FLUJO["jobs"]["real"], FLUJO["jobs"]["local"]
    assert (
        real["if"] == "github.event_name == 'workflow_dispatch' && (inputs.parte == 'real' || inputs.parte == 'ambas')"
    )
    assert "CE_PRUEBA_BD_URL" not in yaml.safe_dump(FLUJO["jobs"]["render"])  # la parte render no abre la base
    assert "secrets." not in yaml.safe_dump(local)
    assert "prueba-carga" in local["if"]
    usos = [p for p in real["steps"] if "uses" in p]
    for paso in usos:  # el secreto nunca llega a acciones de terceros
        assert "env" not in paso
        assert "secrets." not in str(paso.get("with", ""))
    nombres = [p.get("name", "") for p in real["steps"]]
    assert nombres.index("Comprobar que NO es producción (sin mostrar la cadena)") < nombres.index(
        "Carga de SOLO LECTURA contra control-entes-prueba"
    )


def test_acciones_fijadas_por_huella_y_sin_credenciales_persistentes() -> None:
    for trabajo in FLUJO["jobs"].values():
        for paso in trabajo["steps"]:
            if "uses" in paso:
                assert re.search(r"@[0-9a-f]{40}$", paso["uses"]), paso["uses"]
            if str(paso.get("uses", "")).startswith("actions/checkout@"):
                assert paso["with"]["persist-credentials"] is False


def test_las_entradas_de_texto_no_se_pegan_en_los_comandos() -> None:
    """Las entradas (cuentas, duración…) llegan por variables de entorno, nunca escritas dentro de ``run``."""
    for trabajo in FLUJO["jobs"].values():
        for paso in trabajo["steps"]:
            assert "${{" not in str(paso.get("run", "")), paso.get("name")


@pytest.mark.anyio
async def test_historico_condicional_manda_la_etiqueta_que_recibio_ese_usuario_virtual() -> None:
    """RENDIMIENTO_X100.md §6: como la 3.0, la primera vez pide la lista entera y después manda su ETag."""
    recibidas: list[str | None] = []

    def servidor(peticion: httpx2.Request) -> httpx2.Response:
        recibidas.append(peticion.headers.get("if-none-match"))
        return httpx2.Response(304 if recibidas[-1] else 200, headers={"ETag": '"abc"'})

    cuenta = ejecutar.CuentaViva("x", "admin", None, "token")
    pantalla = next(
        p for p in escenario.pantallas("admin", escrituras=False, historico="condicional") if p.nombre == "historico"
    )
    async with httpx2.AsyncClient(transport=httpx2.MockTransport(servidor), base_url="http://prueba") as cliente:
        ctx = ejecutar.Contexto(cliente, [cuenta], False, 2026, [], None, {}, 0.0)
        etiquetas: dict[str, str] = {}
        for _ in range(2):
            await ejecutar._abrir(ctx, pantalla, cuenta, etiquetas)
        await ejecutar._abrir(ctx, pantalla, cuenta)  # sin «condicional» nunca se manda
    assert recibidas == [None, '"abc"', None]
    assert [m.estado for m in ctx.muestras_peticiones] == [200, 304, 200]
