"""B-36 parte 3: el contrato de avances y documentos coincide con la 3.0 y con los scripts (leídos en cada corrida).

* ``ArchivoInventarioRespuesta`` = la interfaz ``ArchivoInventario`` (``frontend/src/dominio/respaldo-archivos.ts``);
* ``TipoDocumento`` = las claves de ``TIPOS_DOCUMENTO`` (``planes-memoria.ts``) = el ``check`` de
  ``archivo_documentos.tipo`` (``supabase/20_norma_cgsc_y_memoria.sql``);
* ``MIME_DOCUMENTO`` = el de la 3.0 = ``allowed_mime_types`` del depósito «archivo» (20);
* ``EstadoRevision`` = el de ``revisar`` del contrato y el de ``pm_revisar_avance`` (40);
* los topes de tamaño = los del depósito (``file_size_limit``) y los de la pantalla;
* las 8 rutas están en ``openapi.json``.
"""

from __future__ import annotations

import json
import re
from typing import get_args

from control_entes.modules.planes.api.rutas_avances_documentos import ArchivoInventarioRespuesta
from control_entes.modules.planes.dominio.avances_documentos import (
    MIME_DOCUMENTO,
    TAMANO_MAXIMO_DOCUMENTO,
    TAMANO_MAXIMO_SOPORTE,
    Deposito,
    EstadoRevision,
    TipoDocumento,
)
from tests.conftest import RAIZ_BACKEND, RAIZ_REPOSITORIO
from tests.contrato.test_contratos_catalogos_directorio import campos_de_interfaz

FRONT = RAIZ_REPOSITORIO / "frontend" / "src"
SCRIPT_20 = (RAIZ_REPOSITORIO / "supabase" / "20_norma_cgsc_y_memoria.sql").read_text(encoding="utf-8")
SCRIPT_01 = (RAIZ_REPOSITORIO / "supabase" / "01_schema.sql").read_text(encoding="utf-8")
SCRIPT_40 = (RAIZ_REPOSITORIO / "supabase" / "40_suscribir_y_autovalidacion.sql").read_text(encoding="utf-8")
MEMORIA = (FRONT / "dominio" / "planes-memoria.ts").read_text(encoding="utf-8")


def test_inventario_tiene_los_campos_de_la_3_0() -> None:
    ts = (FRONT / "dominio" / "respaldo-archivos.ts").read_text(encoding="utf-8")
    assert set(campos_de_interfaz(ts, "ArchivoInventario")) == set(ArchivoInventarioRespuesta.model_fields)
    assert "deposito: 'soportes' | 'archivo';" in ts
    assert set(get_args(Deposito)) == {"soportes", "archivo"}


def test_tipos_de_documento_iguales_a_la_3_0_y_al_check_del_script_20() -> None:
    bloque = re.search(r"TIPOS_DOCUMENTO[^{]*\{(.*?)\};", MEMORIA, re.S)
    assert bloque
    claves_ts = set(re.findall(r"^\s*(\w+):", bloque.group(1), re.M))
    check = re.search(r"tipo\s+text not null check \(tipo in \(('informe_final'[^)]*)\)\)", SCRIPT_20)
    assert check
    claves_sql = set(re.findall(r"'(\w+)'", check.group(1)))
    assert set(get_args(TipoDocumento)) == claves_ts == claves_sql


def test_mime_igual_a_la_3_0_y_al_deposito_archivo() -> None:
    bloque = re.search(r"MIME_DOCUMENTO[^{]*\{(.*?)\};", MEMORIA, re.S)
    assert bloque
    ts = dict(re.findall(r"(\w+): '([^']+)'", bloque.group(1)))
    assert ts == MIME_DOCUMENTO
    deposito = re.search(r"values \('archivo', 'archivo', false, (\d+), array\[(.*?)\]\)", SCRIPT_20, re.S)
    assert deposito
    assert int(deposito.group(1)) == TAMANO_MAXIMO_DOCUMENTO
    assert set(re.findall(r"'([^']+)'", deposito.group(2))) == set(MIME_DOCUMENTO.values())
    assert "export const MAX_DOCUMENTO = 50 * 1024 * 1024;" in MEMORIA


def test_tope_del_pdf_igual_al_deposito_soportes_y_a_la_pantalla() -> None:
    assert "values ('soportes', 'soportes', false, 10485760, array['application/pdf'])" in SCRIPT_01
    assert TAMANO_MAXIMO_SOPORTE == 10485760
    planes = (FRONT / "dominio" / "planes.ts").read_text(encoding="utf-8")
    assert "archivo.tamano > 10 * 1024 * 1024) return 'El PDF supera 10 MB'" in planes


def test_estados_de_revision_iguales_al_contrato_y_a_la_base() -> None:
    contrato = (FRONT / "datos" / "contratos" / "index.ts").read_text(encoding="utf-8")
    assert "revisar(id: string, estado: 'validado' | 'devuelto', observacion: string): Promise<void>;" in contrato
    assert "if p_estado not in ('validado','devuelto') then raise exception 'Estado de revisión no válido'" in SCRIPT_40
    assert set(get_args(EstadoRevision)) == {"validado", "devuelto"}


def test_las_rutas_estan_en_openapi() -> None:
    rutas = json.loads((RAIZ_BACKEND / "openapi.json").read_text(encoding="utf-8"))["paths"]
    esperadas = {
        "/api/v1/planes/acciones/{accion_id}/avances": {"post"},
        "/api/v1/planes/avances/{avance_id}/revision": {"post"},
        "/api/v1/planes/documentos": {"post"},
        "/api/v1/planes/documentos/{documento_id}/contenido": {"get"},
        "/api/v1/planes/documentos/{documento_id}": {"patch", "delete"},
        "/api/v1/planes/archivos/inventario": {"get"},
        "/api/v1/planes/archivos/contenido": {"post"},
    }
    for ruta, metodos in esperadas.items():
        assert set(rutas[ruta]) == metodos, ruta


def test_ningun_esquema_choca_de_nombre_con_otro_modulo() -> None:
    """Dos modelos con el mismo nombre (p. ej. ``RevisionEntrada`` de cruces) hacen que FastAPI los renombre con la ruta
    del módulo y rompen los contratos de los otros módulos (hallado al unir con main el 8-dic-2026)."""
    esquemas = json.loads((RAIZ_BACKEND / "openapi.json").read_text(encoding="utf-8"))["components"]["schemas"]
    assert [nombre for nombre in esquemas if nombre.startswith("control_entes__")] == []
