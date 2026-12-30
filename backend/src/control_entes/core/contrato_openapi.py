"""Errores y autenticación en el contrato OpenAPI publicado (AD-32; DISENO_BACKEND §24).

Antes, ``openapi.json`` no declaraba 401/403/404/409/413/503 ni la autenticación Bearer, y documentaba el 422 como
``HTTPValidationError`` en ``application/json``, cuando la API responde ``application/problem+json`` (RFC 9457) con
``errores: [{campo, tipo}]`` (``core/errores.py``). Este módulo SOLO completa el contrato: no cambia ninguna respuesta.

Qué declara cada operación:

* toda ruta con sesión (política ``sesion``, ``cualquier_rol`` o ``roles``; ``core/permisos.py``): el esquema de
  seguridad ``bearerAuth`` (HTTP Bearer, JWT) y 401 (falta el token, venció o no es válido: ``permisos.py``,
  ``Politica.__call__``), 403 (sin perfil, inactiva, sin segundo paso, rol no autorizado; o la base negó:
  ``core/bd.py``), 429 (tope general de peticiones, ``core/limite_peticiones.py``, AD-36) y 503 (autenticación, base,
  almacén o funciones no disponibles). Las públicas (``/salud`` y
  ``/salud/lista``) no llevan nada de esto;
* 413 en toda operación que recibe cuerpo (``requestBody``) o declara su propio tope (``x-tope-cuerpo-bytes``): el
  intermedio ``core/tope_cuerpo.py`` los aplica a todas las rutas. Un ``GET`` con cuerpo enorme también recibe 413, pero
  no se declara porque esas operaciones no admiten cuerpo;
* 422 donde FastAPI valida parámetros o cuerpo (lo declaraba con su propio esquema: se reemplaza por ``Problema``) y
  donde el código de la ruta lo da por sí mismo;
* 404, 409, 422, 429 y 502 según ``ERRORES_DE_LA_RUTA``: tabla DEDUCIDA DEL CÓDIGO el 8-dic-2026 recorriendo, desde
  cada función de ruta, las funciones de su módulo que llama y buscando lo que se traduce a cada estado:
  ``NoEncontrado``/``ArchivoNoEncontrado`` → 404; ``Conflicto``/``ArchivoYaExiste``/``errores_de_escritura``
  (restricción única) → 409; ``DatosRechazados``/``errores_de_escritura`` (``raise exception``, ``check``) → 422;
  límite de frecuencia → 429; ``ErrorApi(n, ...)`` → n; subir un archivo SIN reemplazar → 409, 413 y 422
  (``core/almacen.py``, ``_ESTADOS``); enlace temporal → 404; las Edge Functions → 404, 409, 422, 502 y 504
  (``core/funciones_supabase.traducir_respuesta``). Es una COTA SUPERIOR: un estado se declara si el camino de la ruta
  lo puede producir, aunque en la práctica sea raro (p. ej. un 409 por restricción única en un ``DELETE`` de planes,
  porque esas escrituras van envueltas en ``errores_de_planes``). Una ruta con sesión que falte en la tabla recibe solo
  los errores generales (la generación no falla, para no romper ``/openapi.json``); la prueba
  ``tests/contrato/test_contrato_errores.py`` falla hasta que se agregue.

El 500 (error inesperado, ``core/registro.py``) no se declara en cada operación: puede darse en todas.
"""

from __future__ import annotations

import copy
import json
from collections.abc import Callable, Mapping
from typing import Any, Final

from fastapi import FastAPI
from fastapi.routing import APIRoute, iter_route_contexts

from control_entes.core.errores import TIPO_CONTENIDO, Codigo
from control_entes.core.permisos import politicas_de_ruta
from control_entes.core.tope_cuerpo import LLAVE_BYTES

ESQUEMA_SEGURIDAD: Final = "bearerAuth"
NOMBRE_PROBLEMA: Final = "Problema"
NOMBRE_ERROR_DE_CAMPO: Final = "ErrorDeCampo"
_REF_PROBLEMA: Final = f"#/components/schemas/{NOMBRE_PROBLEMA}"
# Los esquemas propios de FastAPI para su 422, que la API NO devuelve: se quitan si nadie más los usa.
_ESQUEMAS_DE_FASTAPI: Final = ("HTTPValidationError", "ValidationError")

ESTADOS_DE_LA_TABLA: Final = frozenset({404, 409, 413, 422, 429, 502, 504})
_SUBIR_SIN_REEMPLAZAR: Final = frozenset({409, 413, 422})
_FUNCIONES: Final = frozenset({404, 409, 422, 502, 504})

# «MÉTODO ruta» → estados propios del código de la ruta (además de los generales de arriba). Vacío = solo los
# generales. Fuente de cada fila: la función de la ruta y lo que llama dentro de su módulo (ver el inicio).
ERRORES_DE_LA_RUTA: Final[Mapping[str, frozenset[int]]] = {
    # identidad
    "GET /api/v1/identidad/yo": frozenset(),
    "POST /api/v1/identidad/acceso": frozenset(),
    # auditoria (límite de frecuencia, auditoria/api/rutas.py)
    "GET /api/v1/auditoria/eventos": frozenset(),
    "POST /api/v1/auditoria/verificar": frozenset({429}),
    # catalogos (casos.py: NoEncontrado; repositorio_bd.py: errores_de_escritura; plantillas: almacén con reemplazo)
    "GET /api/v1/catalogos/entes": frozenset(),
    "POST /api/v1/catalogos/entes": frozenset({409, 422}),
    "PUT /api/v1/catalogos/entes/{ente_id}": frozenset({404, 409, 422}),
    "GET /api/v1/catalogos/dependencias": frozenset(),
    "POST /api/v1/catalogos/dependencias": frozenset({409, 422}),
    "PUT /api/v1/catalogos/dependencias/{dependencia_id}": frozenset({404, 409, 422}),
    "GET /api/v1/catalogos/configuracion": frozenset(),
    "GET /api/v1/catalogos/dependencias/{dependencia_id}/plantilla": frozenset(),  # sin plantilla: 204
    "PUT /api/v1/catalogos/dependencias/{dependencia_id}/plantilla": frozenset({413, 422}),
    "GET /api/v1/catalogos/plantillas": frozenset(),
    # directorio
    "GET /api/v1/directorio/organismos": frozenset(),
    "GET /api/v1/directorio/responsables": frozenset(),
    "PUT /api/v1/directorio/responsables": frozenset({409, 422}),
    # actividad y cruces
    "GET /api/v1/actividad/perfiles": frozenset(),
    "GET /api/v1/actividad/accesos": frozenset(),
    "GET /api/v1/actividad/notificaciones": frozenset(),
    "POST /api/v1/actividad/notificaciones": frozenset({409, 422}),
    "GET /api/v1/actividad/informes": frozenset(),
    "POST /api/v1/actividad/informes": frozenset({409, 422}),
    "GET /api/v1/cruces/temas": frozenset(),
    "PUT /api/v1/cruces/temas": frozenset({409, 422}),
    "GET /api/v1/cruces/revisiones": frozenset(),
    "PUT /api/v1/cruces/revisiones": frozenset({409, 422}),
    # historico (409: restricción única o la carga en curso en otra copia, AD-35; 429: límite por copia)
    "GET /api/v1/historico/radicados": frozenset(),
    "POST /api/v1/historico/cargas": frozenset({409, 422, 429}),
    # requerimientos (cierre: sube el PDF sin reemplazar)
    "GET /api/v1/requerimientos": frozenset(),
    "GET /api/v1/requerimientos/orfeo/solicitudes/ultima": frozenset(),
    "POST /api/v1/requerimientos": frozenset({409, 422}),
    "POST /api/v1/requerimientos/{requerimiento_id}/cierre": frozenset({404}) | _SUBIR_SIN_REEMPLAZAR,
    "POST /api/v1/requerimientos/{requerimiento_id}/escalamientos": frozenset({409, 422}),
    # corrección (script 62): no existe o no la ve (404), radicado repetido (409), datos o reglas (422)
    "POST /api/v1/requerimientos/{requerimiento_id}/correccion": frozenset({404, 409, 422}),
    # reapertura (script 63): no existe o no la ve (404), motivo o no está cerrado (422)
    "POST /api/v1/requerimientos/{requerimiento_id}/reapertura": frozenset({404, 422}),
    # cierre con ORFEO (script 70): datos o reglas (422); ORFEO de salida repetido al confirmar (409)
    "POST /api/v1/requerimientos/cierre-orfeo/revision": frozenset({422}),
    "POST /api/v1/requerimientos/cierre-orfeo": frozenset({409, 422}),
    "POST /api/v1/requerimientos/orfeo/solicitudes": frozenset({422}),
    "POST /api/v1/requerimientos/soportes/enlace": frozenset({404, 422}),
    # sistema (Edge Functions; límite de frecuencia en resumen y respaldos)
    "GET /api/v1/sistema/configuracion": frozenset(),
    "PATCH /api/v1/sistema/configuracion": frozenset({409, 422}),
    "POST /api/v1/sistema/errores": frozenset(),
    "POST /api/v1/sistema/resumen/prueba": _FUNCIONES | {429},
    "GET /api/v1/sistema/avisos/vista-previa": _FUNCIONES,
    "GET /api/v1/sistema/avisos-requerimientos/vista-previa": _FUNCIONES,  # script 66
    "GET /api/v1/sistema/respaldos": frozenset(),
    "POST /api/v1/sistema/respaldos": _FUNCIONES | {429},
    "GET /api/v1/sistema/respaldos/{nombre}/enlace": frozenset({404}),
    "GET /api/v1/sistema/eventos": frozenset(),
    "PATCH /api/v1/sistema/eventos/{evento_id}": frozenset({404}),
    "GET /api/v1/sistema/cargas": frozenset(),
    # cuentas (gestion-cuentas por Edge Function; la edición directa, por la base)
    "GET /api/v1/cuentas": frozenset(),
    "POST /api/v1/cuentas/acciones": _FUNCIONES,
    "POST /api/v1/cuentas/{cuenta_id}/clave-temporal": _FUNCIONES,
    "PATCH /api/v1/cuentas/{cuenta_id}": frozenset({404, 409, 422}),
    # planes, lectura
    "GET /api/v1/planes/datos": frozenset(),
    "GET /api/v1/planes": frozenset(),
    "GET /api/v1/planes/{plan_id}": frozenset({404}),
    # planes, escrituras (errores_de_planes: única → 409; raise/check/llave/número → 422; fila que no ve → 404)
    "DELETE /api/v1/planes/{plan_id}": frozenset({404, 409, 422}),
    "POST /api/v1/planes": frozenset({409, 422}),
    "PUT /api/v1/planes/{plan_id}": frozenset({404, 409, 422}),
    "POST /api/v1/planes/hallazgos": frozenset({409, 422}),
    "PUT /api/v1/planes/hallazgos/{hallazgo_id}": frozenset({404, 409, 422}),
    "DELETE /api/v1/planes/hallazgos/{hallazgo_id}": frozenset({404, 409, 422}),
    "POST /api/v1/planes/acciones": frozenset({409, 422}),
    "PUT /api/v1/planes/acciones/{accion_id}": frozenset({404, 409, 422}),
    "DELETE /api/v1/planes/acciones/{accion_id}": frozenset({404, 409, 422}),
    "POST /api/v1/planes/traslados": frozenset({409, 422}),
    "PUT /api/v1/planes/traslados/{traslado_id}": frozenset({404, 409, 422}),
    "DELETE /api/v1/planes/traslados/{traslado_id}": frozenset({404, 409, 422}),
    # planes, eliminar con motivo (script 60; errores_de_planes; «No se eliminó» de la base → 403)
    "POST /api/v1/planes/{plan_id}/eliminacion": frozenset({404, 409, 422}),
    "POST /api/v1/planes/hallazgos/{hallazgo_id}/eliminacion": frozenset({404, 409, 422}),
    "POST /api/v1/planes/acciones/{accion_id}/eliminacion": frozenset({404, 409, 422}),
    # planes, avances y documentos (suben el PDF sin reemplazar)
    "POST /api/v1/planes/acciones/{accion_id}/avances": frozenset({404}) | _SUBIR_SIN_REEMPLAZAR,
    "POST /api/v1/planes/{plan_id}/plan-firmado": frozenset({404}) | _SUBIR_SIN_REEMPLAZAR,
    "POST /api/v1/planes/avances/{avance_id}/revision": frozenset({404, 409, 422}),
    "POST /api/v1/planes/documentos": frozenset({404}) | _SUBIR_SIN_REEMPLAZAR,
    "GET /api/v1/planes/documentos/{documento_id}/contenido": frozenset({404}),
    "PATCH /api/v1/planes/documentos/{documento_id}": frozenset({404, 409, 422}),
    "DELETE /api/v1/planes/documentos/{documento_id}": frozenset({404, 409, 422}),
    "GET /api/v1/planes/archivos/inventario": frozenset(),
    "POST /api/v1/planes/archivos/contenido": frozenset({404, 422}),
    # planes, parte 4
    "POST /api/v1/planes/importaciones": frozenset({409, 422}),
    "GET /api/v1/planes/papelera": frozenset(),
    "POST /api/v1/planes/papelera/{audit_id}/restauracion": frozenset({409, 422}),
    "POST /api/v1/planes/prorrogas": frozenset({409, 422}),
    "PUT /api/v1/planes/prorrogas/{prorroga_id}": frozenset({404, 409, 422}),
    "POST /api/v1/planes/prorrogas/{prorroga_id}/resolucion": frozenset({409, 422}),
    "POST /api/v1/planes/informes": frozenset({409, 422}),
    "POST /api/v1/planes/informes/buscar": frozenset(),
    "PUT /api/v1/planes/informes/{informe_id}": frozenset({404, 409, 422}),
    "POST /api/v1/planes/hallazgos/{hallazgo_id}/envio": frozenset({409, 422}),
    "POST /api/v1/planes/hallazgos/{hallazgo_id}/revision": frozenset({409, 422}),
    "POST /api/v1/planes/{plan_id}/sia": frozenset({409, 422}),
}

_RETRY_AFTER: Final = {
    "Retry-After": {"description": "Segundos que conviene esperar antes de reintentar", "schema": {"type": "string"}}
}
_DESCRIPCIONES: Final[Mapping[int, str]] = {
    401: "Sin sesión válida: falta el token (Authorization: Bearer), venció o no es válido",
    403: "Sin permiso: cuenta sin perfil o inactiva, sin verificación en dos pasos, rol no autorizado o la base negó",
    404: "No existe, o el usuario no lo puede ver (no se distingue)",
    409: "Conflicto: un dato que debe ser único ya existe, o la misma operación está en curso",
    413: "Contenido demasiado grande (cuerpo o archivo por encima del tope de la ruta)",
    422: "Datos inválidos: no cumplen el esquema, o la regla de negocio o la base los rechazó",
    429: "Demasiadas solicitudes de la misma persona o dirección, o de esta operación; NO se ejecutó",
    502: "La función del servidor se ejecutó y falló",
    503: "Servicio no disponible: autenticación, base de datos, almacén o funciones; la operación NO se ejecutó",
    504: "La función del servidor no respondió como se espera; no se sabe si alcanzó a ejecutarse",
}
# Cada error se describe UNA vez en ``components.responses`` y las operaciones lo citan con ``$ref``.
NOMBRES_DE_RESPUESTA: Final[Mapping[int, str]] = {
    401: "NoAutenticado",
    403: "SinPermiso",
    404: "NoEncontrado",
    409: "Conflicto",
    413: "DemasiadoGrande",
    422: "DatosInvalidos",
    429: "DemasiadasSolicitudes",
    502: "FuncionFallo",
    503: "NoDisponible",
    504: "FuncionSinRespuesta",
}
_CABECERAS: Final[Mapping[int, Mapping[str, Any]]] = {
    401: {"WWW-Authenticate": {"description": "Siempre «Bearer»", "schema": {"type": "string"}}},
    429: _RETRY_AFTER,
    503: _RETRY_AFTER,
}


def esquema_problema() -> dict[str, Any]:
    """JSON Schema del cuerpo de error (``core/errores.cuerpo_problema``)."""
    return {
        "title": NOMBRE_PROBLEMA,
        "description": "Error en formato RFC 9457 (application/problem+json) con un código estable (core/errores.py).",
        "type": "object",
        "required": ["type", "title", "status", "detail", "instance", "codigo", "id_peticion"],
        "properties": {
            "type": {
                "type": "string",
                "title": "Tipo",
                "description": "Identificador del tipo de error (no se consulta)",
            },
            "title": {"type": "string", "title": "Título"},
            "status": {"type": "integer", "title": "Estado HTTP"},
            "detail": {"type": "string", "title": "Detalle para el usuario"},
            "instance": {"type": "string", "title": "Ruta pedida"},
            "codigo": {"type": "string", "enum": [c.value for c in Codigo], "title": "Código estable"},
            "id_peticion": {"type": "string", "title": "Id de la petición (cabecera X-Request-ID)"},
            "errores": {
                "type": "array",
                "title": "Campos inválidos (solo en el 422 de validación; nunca trae el valor recibido)",
                "items": {"$ref": f"#/components/schemas/{NOMBRE_ERROR_DE_CAMPO}"},
            },
        },
    }


def esquema_error_de_campo() -> dict[str, Any]:
    return {
        "title": NOMBRE_ERROR_DE_CAMPO,
        "type": "object",
        "required": ["campo", "tipo"],
        "properties": {
            "campo": {"type": "string", "title": "Ubicación del campo (p. ej. body.filas.0.vigencia)"},
            "tipo": {"type": "string", "title": "Tipo de fallo de validación"},
        },
    }


def respuesta_de_error(estado: int) -> dict[str, Any]:
    respuesta: dict[str, Any] = {
        "description": _DESCRIPCIONES[estado],
        "content": {TIPO_CONTENIDO: {"schema": {"$ref": _REF_PROBLEMA}}},
    }
    if estado in _CABECERAS:
        respuesta["headers"] = copy.deepcopy(dict(_CABECERAS[estado]))
    return respuesta


def clave_de_operacion(metodo: str, ruta: str) -> str:
    return f"{metodo.upper()} {ruta}"


def completar_contrato(app: FastAPI, contrato: dict[str, Any]) -> None:
    """Agrega al contrato ya generado por FastAPI el esquema ``Problema``, ``bearerAuth`` y los errores de cada
    operación (ver el inicio)."""
    componentes = contrato.setdefault("components", {})
    esquemas = componentes.setdefault("schemas", {})
    esquemas[NOMBRE_PROBLEMA] = esquema_problema()
    esquemas[NOMBRE_ERROR_DE_CAMPO] = esquema_error_de_campo()
    componentes["responses"] = {
        nombre: respuesta_de_error(estado) for estado, nombre in sorted(NOMBRES_DE_RESPUESTA.items())
    }
    componentes.setdefault("securitySchemes", {})[ESQUEMA_SEGURIDAD] = {
        "type": "http",
        "scheme": "bearer",
        "bearerFormat": "JWT",
        "description": "Token de acceso de Supabase Auth del usuario (Authorization: Bearer <token>)",
    }
    for contexto in iter_route_contexts(app.routes):
        original = contexto.original_route
        if not isinstance(original, APIRoute) or not original.include_in_schema:
            continue
        ruta = contexto.path or ""
        con_sesion = any(p.tipo != "publico" for p in politicas_de_ruta(original))
        for metodo in sorted(contexto.methods or []):
            operacion = contrato.get("paths", {}).get(ruta, {}).get(metodo.lower())
            if operacion is None:
                continue
            respuestas: dict[str, Any] = operacion.setdefault("responses", {})
            estados: set[int] = set()
            if "422" in respuestas:  # el de validación de FastAPI (parámetros o cuerpo)
                estados.add(422)
            if "requestBody" in operacion or LLAVE_BYTES in operacion:
                estados.add(413)
            if con_sesion:
                operacion["security"] = [{ESQUEMA_SEGURIDAD: []}]
                estados |= {401, 403, 429, 503}
                estados |= ERRORES_DE_LA_RUTA.get(clave_de_operacion(metodo, ruta), frozenset())
            for estado in sorted(estados):
                respuestas[str(estado)] = {"$ref": f"#/components/responses/{NOMBRES_DE_RESPUESTA[estado]}"}
    for nombre in _ESQUEMAS_DE_FASTAPI:  # en orden: HTTPValidationError es el único que usa ValidationError
        if f'"#/components/schemas/{nombre}"' not in json.dumps(contrato):
            esquemas.pop(nombre, None)


def instalar_contrato(app: FastAPI) -> None:
    """Reemplaza ``app.openapi`` para que el contrato (``/openapi.json`` en desarrollo y ``backend/openapi.json``)
    lleve los errores y la autenticación. Se genera una sola vez, como hace FastAPI."""
    generar: Callable[[], dict[str, Any]] = app.openapi

    def openapi() -> dict[str, Any]:
        if app.openapi_schema:
            return app.openapi_schema
        contrato = generar()
        completar_contrato(app, contrato)
        app.openapi_schema = contrato
        return contrato

    app.openapi = openapi  # type: ignore[method-assign]
