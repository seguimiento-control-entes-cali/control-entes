"""B-26: la matriz endpoint × rol ESPERADA, escrita a mano (DISENO_BACKEND §5, punto 4 y §10).

Una fila por ruta de la API. Para cada ruta: la política declarada (como la describe
``core/permisos.describir_permisos``) y el código HTTP esperado para cada perfil de sesión. La usan dos pruebas:

* ``tests/permisos/test_matriz_endpoint_rol.py`` (sin base): la tabla cubre EXACTAMENTE las rutas registradas, con la
  política declarada, y el FILTRO del backend responde lo esperado; donde el filtro deja pasar y la ruta necesita la
  base, sin base responde 503 (prueba de que pasó el filtro y no hay respuesta inventada);
* ``tests/integracion/test_matriz_endpoint_rol_bd.py`` (con PostgreSQL de prueba): los mismos perfiles con cuentas
  reales de la base y los códigos FINALES (200/204/401/403).

Fuente de cada fila: las políticas y funciones de la base (DISENO §11): ``audit_read`` (``01_schema.sql:368-369``),
``acc_ins`` (``05_actividad_informes.sql:28``), ``verificar_cadena_auditoria`` (``01:257-259``) y ``profiles_read``
(``05:35-36``); B-30: ``entes_*``, ``deps_*`` y ``config_read`` (``01:338-345``) y las políticas del depósito
«plantillas» (``30_proyectar_respuesta.sql:25-36``); B-31: ``hist_read`` (``03_historico.sql:44-48``) y ``dir_*``
(``04_directorio_notificaciones.sql:36-40``); B-35: ``req_read`` y ``req_ins`` (``01_schema.sql:354-361``),
``cerrar_requerimiento`` (``22:99-101``), ``escalar_requerimiento`` (``44:137-139``) y ``soportes_read`` (``46:81-91``);
B-36 (parte 1, lectura): ``pm_planes_read`` y ``pm_hall_read`` (``28:196-224``), ``pm_acc_read`` y ``pm_av_read``
(``13:208-221``), ``pm_tras_read`` (``18:32-33``), ``pm_pror_read``, ``pm_inf_read`` y ``archivo_doc_leer``
(``20:103-104``, ``:240-241``, ``:193-194``) y ``archivo_doc_leer_dep`` (``29:124-125``); B-36 (parte 2, escrituras):
``pm_planes_ins/upd``, ``pm_hall_ins/del`` y ``pm_acc_del`` (``39:96-112``), ``pm_hall_upd`` y ``pm_acc_ins/upd``
(``28:226-256``), ``pm_tras_write`` (``18:35-37``) y ``pm_eliminar_plan`` (``19:151-166``);
B-36 (parte 4): ``pm_importar`` (``39:270-371``), ``pm_papelera`` y ``pm_restaurar`` (``20:300-375``),
``pm_pror_write`` y ``pm_inf_write`` (``20:106-108`` y ``:243-245``), ``pm_resolver_prorroga`` (``44:93-127``),
``pm_enviar_formulacion`` (``36:104-130``), ``pm_revisar_formulacion`` (``40:252-282``), ``pm_marcar_sia``
(``28:323-342``) y ``pm_buscar_informe`` (``39:251-267``);
B-37: ``config_*`` (``01:338-339``), ``profiles_*`` (``01:346-351``), ``hcargas_read`` (``16:26-27``),
``respaldos_leer``, ``eventos_*`` y ``registrar_error_app`` (``17:22-23``, ``:40-46`` y ``:50-63``) y la primera
barrera de cada Edge Function (admin activo con ``aal2``: ``supabase/functions/*/index.ts``);
B-36 (parte 3, avances y documentos): ``pm_reportar_avance`` (``47:161-221``), ``pm_revisar_avance``
(``40:285-321``), ``archivo_doc_*`` (``20:192-205`` y ``29:119-125``) y el depósito «archivo»
(``20:163-170`` y ``29:127-133``).
Agregar una ruta sin agregarla aquí hace fallar la prueba sin base.
"""

from __future__ import annotations

import json
from dataclasses import dataclass, field
from typing import Any, Final, Literal

from control_entes.core.datos_y_archivo import TIPO_DATOS_Y_ARCHIVO

# Perfiles de sesión. Los 5 roles con su código de dos pasos (aal2), sin sesión, un token inválido, el admin sin aal2
# (script 27), el alcalde sin aal2 CON factor verificado (27:35-38) y una cuenta inactiva.
Perfil = Literal[
    "sin_sesion",
    "token_invalido",
    "admin",
    "admin_sin_aal2",
    "alcalde",
    "alcalde_sin_aal2_con_factor",
    "secretario",
    "enlace",
    "control_interno",
    "inactivo",
]
PERFILES: Final[tuple[Perfil, ...]] = (
    "sin_sesion",
    "token_invalido",
    "admin",
    "admin_sin_aal2",
    "alcalde",
    "alcalde_sin_aal2_con_factor",
    "secretario",
    "enlace",
    "control_interno",
    "inactivo",
)
ROLES_ACTIVOS: Final[tuple[Perfil, ...]] = ("admin", "alcalde", "secretario", "enlace", "control_interno")
SIN_ROL: Final[tuple[Perfil, ...]] = ("admin_sin_aal2", "alcalde_sin_aal2_con_factor", "inactivo")


_SUBIDA: Final = {"Content-Type": TIPO_DATOS_Y_ARCHIVO}


def _subida(datos: dict[str, str], archivo: bytes = b"") -> bytes:
    return json.dumps(datos).encode() + b"\n" + archivo


@dataclass(frozen=True, slots=True)
class FilaMatriz:
    metodo: str
    ruta: str  # plantilla registrada (``/x/{id}``)
    politica: str  # texto de Politica.describir()
    usa_base: bool  # si la ruta necesita la base (o el almacén de archivos) después de pasar el filtro
    esperado: dict[Perfil, int]  # código final con base (y con el almacén simulado de core/almacen.py)
    # B-30: la petición concreta (ruta con valores y cuerpo VÁLIDO, para que el código dependa solo del perfil)
    peticion: str = ""  # vacío = ``ruta``
    json: Any = None
    contenido: bytes | None = None
    cabeceras: dict[str, str] = field(default_factory=dict)

    @property
    def url(self) -> str:
        return self.peticion or self.ruta

    def argumentos(self) -> dict[str, Any]:
        """``json``/``content``/``headers`` extra para ``request``; el token lo agrega cada prueba."""
        argumentos: dict[str, Any] = {}
        if self.json is not None:
            argumentos["json"] = self.json
        if self.contenido is not None:
            argumentos["content"] = self.contenido
        return argumentos


def _todos(codigo: int) -> dict[Perfil, int]:
    return dict.fromkeys(PERFILES, codigo)


def _con_sesion(ok: int) -> dict[Perfil, int]:
    """Política ``sesion``: todo token válido entra (también sin rol); sin token o token falso, 401."""
    return {**_todos(ok), "sin_sesion": 401, "token_invalido": 401}


def _con_rol(ok: int, roles: tuple[Perfil, ...]) -> dict[Perfil, int]:
    """Políticas ``cualquier_rol`` y ``roles``: 401 sin token; 403 sin rol o con otro rol; ``ok`` con uno de
    ``roles``."""
    esperado = {**_todos(403), "sin_sesion": 401, "token_invalido": 401}
    esperado.update(dict.fromkeys(roles, ok))
    return esperado


SUPERVISION: Final[tuple[Perfil, ...]] = ("admin", "alcalde", "control_interno")
SOLO_ADMIN: Final[tuple[Perfil, ...]] = ("admin",)
ADMIN_Y_ALCALDE: Final[tuple[Perfil, ...]] = ("admin", "alcalde")

# B-30 y B-31: cuerpos válidos. Los ids 999999999 no existen: el admin pasa el filtro y la base responde 404 (no se
# cambia ningún dato compartido de la base de prueba). Las creaciones usan nombres propios de la matriz.
ID_INEXISTENTE: Final = 999999999
TIPO_DOCX: Final = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
DOCX_MINIMO: Final = b"PK\x03\x04 ficticio [Content_Types].xml word/document.xml"
_ENTE = {"nombre": "Ente ficticio de la matriz B-26", "sigla": "EFM", "tipo": "Otro", "activo": True}
_DEPENDENCIA = {
    "nombre": "Dependencia ficticia de la matriz B-26",
    "secretarioNombre": "",
    "correo": "",
    "telefono": "",
    "activo": True,
}
# «Secretaría de Cultura» es una dependencia de supabase/02_seed.sql que no es la A ni la B de preparar_bd.
_RESPONSABLE = {
    "organismo": "Secretaría de Cultura",
    "cargo": "Cargo ficticio de la matriz B-26",
    "nombre": "Persona Ficticia Matriz",
    "telefono": "",
    "correo": "",
}

# B-32 y B-33: cuerpos válidos. La carga usa una vigencia FICTICIA propia (2001) con un solo registro «A tiempo»: no
# siembra casos abiertos y no toca las vigencias de las otras pruebas (cargar_historico solo reemplaza las vigencias
# que recibe, 16_carga_excel.sql:63).
_NOTIFICACION = {"org": "Secretaría de Cultura", "n": 1, "nombre": "Persona Ficticia Matriz", "mensaje": "PRUEBA B-26"}
_INFORME = {"alcance": "Todas las dependencias", "vigencias": "2026", "corte": "", "n": 0, "huella": "matriz-b26"}
_TEMA = {"llave": "2001|matriz|B-26|Organismo ficticio de la matriz B-26", "tema": "fiscal"}
_REVISION = {"clave": "MATRIZ|B-26", "estado": "descartado", "nota": ""}
_FILA_CARGA = {
    "vigencia": 2001,
    "hoja_excel": "CONTROL",
    "radicacion_ente": "MATRIZ-B26",
    "ente": "Ente ficticio",
    "orfeo_entrada": None,
    "fecha_recibo": "2001-03-01",
    "organismo": "Organismo ficticio de la matriz B-26",
    "tipo_organismo": "Otro",
    "asunto": "PRUEBA · matriz B-26",
    "termino_dias_habiles": 15,
    "fecha_maxima": "2001-03-22",
    "orfeo_respuesta": None,
    "fecha_respuesta": "2001-03-05",
    "respondio": "Sí",
    "tardia": "No",
    "oportunidad": "A tiempo",
    "retraso_dias_habiles": None,
    "dias_habiles_responder": 2,
    "estado_excel": None,
    "observaciones": None,
    "fila_excel": 2,
}
_CARGA = {"vigencias": [2001], "archivos": ["matriz_b26.xlsx"], "corte": "2001-12-31", "filas": [_FILA_CARGA]}

# B-35: peticiones que NO cambian datos de la base compartida: un requerimiento con la fecha límite antes de la
# radicación (422 de la regla de la pantalla, después del filtro), un id que no existe (cierre: 404; escalar: 422 con el
# texto de escalar_requerimiento) y un PDF que no está en el depósito (404).
ADMIN_Y_ENLACE: Final[tuple[Perfil, ...]] = ("admin", "enlace")
CIERRAN: Final[tuple[Perfil, ...]] = ("admin", "secretario", "enlace")
ESCALAN: Final[tuple[Perfil, ...]] = ("admin", "alcalde", "control_interno", "enlace")
UUID_INEXISTENTE: Final = "00000000-0000-4000-8000-00000000ffff"

# B-36, parte 2 (escrituras de planes). Cuerpos VÁLIDOS que la base rechaza sin cambiar datos: el plan nace «en
# ejecución» (H1, 40:398-400 → 422), el hallazgo y el traslado cuelgan de un plan que no existe (llave foránea → 422) y
# la acción de un hallazgo que no existe (pm_acciones_guard, 13:128-130 → 422). Actualizar o borrar un id que no existe:
# 404.
SUPERVISA_PLANES: Final[tuple[Perfil, ...]] = ("admin", "control_interno")
FORMULAN_PLANES: Final[tuple[Perfil, ...]] = ("admin", "control_interno", "secretario", "enlace")
BORRAN_ACCIONES: Final[tuple[Perfil, ...]] = ("admin", "secretario", "enlace")
# B-36, parte 3: reportan avances solo secretario y enlace (pm_reportar_avance, 47:175-177).
REPORTAN_AVANCES: Final[tuple[Perfil, ...]] = ("secretario", "enlace")
# Script 51: el plan firmado lo carga la dependencia del plan o el Super administrador (respaldo); Control Interno no
CARGAN_PLAN_FIRMADO: Final[tuple[Perfil, ...]] = ("admin", "secretario", "enlace")
_PLAN_EN_EJECUCION = {
    "formato": "PM_01_CGSC",
    "contraloria": "Contraloría ficticia de la matriz B-26",
    "ejercicio": "PRUEBA matriz B-26",
    "tipo_ejercicio": "",
    "fecha_suscripcion": "2026-01-15",
    "vigencia_pvcft": "",
    "periodo_auditado": "",
    "modalidad": "",
    "nit": "",
    "numero_informe": "",
    "fecha_informe": None,
    "radicado_orfeo": "",
    "estado": "en_ejecucion",
    "resolucion": "",
    "fecha_radicacion_informe": None,
    "direccion_tecnica": "",
    "requerimiento_id": None,
    "entidad": "Distrito Especial de Santiago de Cali",
    "representante_legal": "",
    "ordenador_gasto": "",
    "observaciones": "",
}
_HALLAZGO_SIN_PLAN = {
    "plan_id": UUID_INEXISTENTE,
    "numero": "1",
    "descripcion": "Hallazgo ficticio de la matriz B-26",
    "causa": "",
    "efecto": "",
    "connotaciones": ["administrativa"],
    "cuantia": None,
    "macroproceso": "",
    "dependencia_id": None,
    "orden": 1,
}
_ACCION_SIN_HALLAZGO = {
    "plan_id": UUID_INEXISTENTE,
    "hallazgo_id": UUID_INEXISTENTE,
    "accion": "Acción ficticia de la matriz B-26",
    "proposito": "",
    "actividad": "",
    "meta": "",
    "unidad_medida": "Porcentaje",
    "cantidad": 100,
    "fecha_inicio": "2026-01-15",
    "fecha_fin": "2026-06-30",
    "dependencia_id": None,
    "responsable": "",
    "fuente_verificacion": "",
    "lugar_verificacion": "",
    "orden": 1,
}
_TRASLADO_SIN_PLAN = {
    "plan_id": UUID_INEXISTENTE,
    "hallazgo_id": UUID_INEXISTENTE,
    "tipo": "fiscal",
    "estado": "trasladado",
    "destino": "Destino ficticio de la matriz B-26",
    "radicado": "",
    "fecha": None,
    "observaciones": "",
}
# B-36, parte 4. Peticiones VÁLIDAS que la base rechaza sin cambiar datos: importar sin hallazgos («El archivo no trae
# hallazgos», 39:288-290 → 422), prórroga e informe de un plan que no existe (llave foránea → 422), ids que no existen
# (restaurar: «No es un elemento de la papelera», 20:345-347; resolver: «La prórroga no existe», 44:105; enviar y
# revisar: «Hallazgo no encontrado», 36:112 y 40:264; SIA: «No hay hallazgos validados…», 28:340 → 422; actualizar:
# 404). La papelera y la búsqueda solo leen (200).
EDITAN_PLANES: Final[tuple[Perfil, ...]] = ("admin", "control_interno", "secretario", "enlace")
ENVIAN_FORMULACION: Final[tuple[Perfil, ...]] = ("admin", "secretario", "enlace")
_CARGA_SIN_HALLAZGOS = {
    "archivo": "matriz_b26.xlsx",
    "plan": {
        "formato": "PM_01_CGSC",
        "contraloria": "Contraloría ficticia de la matriz B-26",
        "entidad": "Distrito Especial de Santiago de Cali",
        "nit": "",
        "representante_legal": "",
        "ordenador_gasto": "",
        "ejercicio": "PRUEBA matriz B-26",
        "tipo_ejercicio": "",
        "modalidad": "",
        "vigencia_pvcft": "",
        "periodo_auditado": "",
        "numero_informe": "MATRIZ-B26",
        "radicado_orfeo": "",
        "fecha_informe": None,
        "fecha_suscripcion": "2026-01-15",
        "estado": "formulacion",
        "observaciones": "",
        "ente_id": None,
    },
    "hallazgos": [],
}
_PRORROGA_SIN_PLAN = {
    "plan_id": UUID_INEXISTENTE,
    "accion_id": None,
    "tipo": "presentacion",
    "corte": None,
    "fecha_solicitud": "2026-01-02",
    "radicado_solicitud": "",
    "fecha_vencimiento_anterior": "2026-01-30",
    "fecha_nueva": "2026-02-15",
    "estado": "solicitada",
    "observaciones": "",
}
_INFORME_SIN_PLAN = {
    "plan_id": UUID_INEXISTENTE,
    "corte": "2026-06-30",
    "fecha_envio": "2026-07-15",
    "radicado_orfeo": "",
    "documento_id": None,
    "observaciones": "",
}
_NUEVO_REQ = {
    "radicado": "2026EE00999001",
    "vigencia": 2026,
    "ente_id": 1,
    "dependencia_id": 1,
    "asunto": "PRUEBA · matriz B-26",
    "fecha_radicacion": "2026-10-10",
    "fecha_limite": "2026-10-01",
}
PDF_MINIMO: Final = b"%PDF-1.4 ficticio de la matriz B-26"

MATRIZ: Final[tuple[FilaMatriz, ...]] = (
    FilaMatriz("GET", "/salud", "publico", usa_base=False, esperado=_todos(200)),
    # AD-31: sin base configurada responde 200 «no_configurada»; con base, 200 si responde (503 si no)
    FilaMatriz("GET", "/salud/lista", "publico", usa_base=False, esperado=_todos(200)),
    # B-50 (P-22): interruptor de la 3.0; público, sin base y sin datos (todo apagado por defecto)
    FilaMatriz("GET", "/api/v1/interruptor", "publico", usa_base=False, esperado=_todos(200)),
    FilaMatriz("GET", "/api/v1/identidad/yo", "sesion", usa_base=True, esperado=_con_sesion(200)),
    FilaMatriz(
        "POST", "/api/v1/identidad/acceso", "cualquier_rol", usa_base=True, esperado=_con_rol(204, ROLES_ACTIVOS)
    ),
    FilaMatriz(
        "GET",
        "/api/v1/auditoria/eventos",
        "roles: admin, alcalde, control_interno",
        usa_base=True,
        esperado=_con_rol(200, SUPERVISION),
    ),
    FilaMatriz(
        "POST", "/api/v1/auditoria/verificar", "cualquier_rol", usa_base=True, esperado=_con_rol(200, ROLES_ACTIVOS)
    ),
    # B-30 · catalogos (01_schema.sql:338-345; 30_proyectar_respuesta.sql:25-36)
    FilaMatriz("GET", "/api/v1/catalogos/entes", "cualquier_rol", usa_base=True, esperado=_con_rol(200, ROLES_ACTIVOS)),
    FilaMatriz(
        "POST", "/api/v1/catalogos/entes", "roles: admin", usa_base=True, esperado=_con_rol(201, SOLO_ADMIN), json=_ENTE
    ),
    FilaMatriz(
        "PUT",
        "/api/v1/catalogos/entes/{ente_id}",
        "roles: admin",
        usa_base=True,
        esperado=_con_rol(404, SOLO_ADMIN),
        peticion=f"/api/v1/catalogos/entes/{ID_INEXISTENTE}",
        json=_ENTE,
    ),
    FilaMatriz(
        "GET", "/api/v1/catalogos/dependencias", "cualquier_rol", usa_base=True, esperado=_con_rol(200, ROLES_ACTIVOS)
    ),
    FilaMatriz(
        "POST",
        "/api/v1/catalogos/dependencias",
        "roles: admin",
        usa_base=True,
        esperado=_con_rol(201, SOLO_ADMIN),
        json=_DEPENDENCIA,
    ),
    FilaMatriz(
        "PUT",
        "/api/v1/catalogos/dependencias/{dependencia_id}",
        "roles: admin",
        usa_base=True,
        esperado=_con_rol(404, SOLO_ADMIN),
        peticion=f"/api/v1/catalogos/dependencias/{ID_INEXISTENTE}",
        json=_DEPENDENCIA,
    ),
    FilaMatriz(
        "GET", "/api/v1/catalogos/configuracion", "cualquier_rol", usa_base=True, esperado=_con_rol(200, ROLES_ACTIVOS)
    ),
    FilaMatriz(
        "GET",
        "/api/v1/catalogos/dependencias/{dependencia_id}/plantilla",
        "cualquier_rol",
        usa_base=True,
        esperado=_con_rol(204, ROLES_ACTIVOS),  # sin plantilla subida: 204
        peticion="/api/v1/catalogos/dependencias/1/plantilla",
    ),
    FilaMatriz(
        "PUT",
        "/api/v1/catalogos/dependencias/{dependencia_id}/plantilla",
        "roles: admin",
        usa_base=True,
        esperado=_con_rol(204, SOLO_ADMIN),
        peticion="/api/v1/catalogos/dependencias/1/plantilla",
        contenido=DOCX_MINIMO,
        cabeceras={"Content-Type": TIPO_DOCX},
    ),
    FilaMatriz(
        "GET", "/api/v1/catalogos/plantillas", "cualquier_rol", usa_base=True, esperado=_con_rol(200, ROLES_ACTIVOS)
    ),
    # B-31 · directorio (03_historico.sql:44-48; 04_directorio_notificaciones.sql:36-40)
    FilaMatriz(
        "GET", "/api/v1/directorio/organismos", "cualquier_rol", usa_base=True, esperado=_con_rol(200, ROLES_ACTIVOS)
    ),
    FilaMatriz(
        "GET", "/api/v1/directorio/responsables", "cualquier_rol", usa_base=True, esperado=_con_rol(200, ROLES_ACTIVOS)
    ),
    FilaMatriz(
        "PUT",
        "/api/v1/directorio/responsables",
        "roles: admin, alcalde",
        usa_base=True,
        esperado=_con_rol(204, ADMIN_Y_ALCALDE),
        json=_RESPONSABLE,
    ),
    # B-33 · actividad (05_actividad_informes.sql:28-36; 04_directorio_notificaciones.sql:43-46)
    FilaMatriz(
        "GET",
        "/api/v1/actividad/perfiles",
        "roles: admin, alcalde, control_interno",
        usa_base=True,
        esperado=_con_rol(200, SUPERVISION),
    ),
    FilaMatriz(
        "GET",
        "/api/v1/actividad/accesos",
        "roles: admin, alcalde, control_interno",
        usa_base=True,
        esperado=_con_rol(200, SUPERVISION),
    ),
    FilaMatriz(
        "GET", "/api/v1/actividad/notificaciones", "cualquier_rol", usa_base=True, esperado=_con_rol(200, ROLES_ACTIVOS)
    ),
    FilaMatriz(
        "GET", "/api/v1/actividad/informes", "cualquier_rol", usa_base=True, esperado=_con_rol(200, ROLES_ACTIVOS)
    ),
    FilaMatriz(
        "POST",
        "/api/v1/actividad/notificaciones",
        "roles: admin, alcalde, control_interno",
        usa_base=True,
        esperado=_con_rol(204, SUPERVISION),
        json=_NOTIFICACION,
    ),
    FilaMatriz(
        "POST",
        "/api/v1/actividad/informes",
        "cualquier_rol",
        usa_base=True,
        esperado=_con_rol(204, ROLES_ACTIVOS),
        json=_INFORME,
    ),
    # B-33 · cruces (08_cruces_temas.sql:58-61)
    FilaMatriz("GET", "/api/v1/cruces/temas", "cualquier_rol", usa_base=True, esperado=_con_rol(200, ROLES_ACTIVOS)),
    FilaMatriz(
        "GET", "/api/v1/cruces/revisiones", "cualquier_rol", usa_base=True, esperado=_con_rol(200, ROLES_ACTIVOS)
    ),
    FilaMatriz(
        "PUT",
        "/api/v1/cruces/temas",
        "roles: admin, alcalde, control_interno",
        usa_base=True,
        esperado=_con_rol(204, SUPERVISION),
        json=_TEMA,
    ),
    FilaMatriz(
        "PUT",
        "/api/v1/cruces/revisiones",
        "roles: admin, alcalde, control_interno",
        usa_base=True,
        esperado=_con_rol(204, SUPERVISION),
        json=_REVISION,
    ),
    # B-32 · historico (03_historico.sql:44-48; 16_carga_excel.sql:49-51)
    FilaMatriz(
        "GET", "/api/v1/historico/radicados", "cualquier_rol", usa_base=True, esperado=_con_rol(200, ROLES_ACTIVOS)
    ),
    FilaMatriz(
        "POST",
        "/api/v1/historico/cargas",
        "roles: admin",
        usa_base=True,
        esperado=_con_rol(200, SOLO_ADMIN),
        json=_CARGA,
    ),
    # B-35 · requerimientos (01_schema.sql:354-361; 22:99-101; 44:137-139; 46:81-91)
    FilaMatriz(
        "GET",
        "/api/v1/requerimientos",
        "cualquier_rol",
        usa_base=True,
        esperado=_con_rol(200, ROLES_ACTIVOS),
        peticion="/api/v1/requerimientos?vigencia=2026",
    ),
    FilaMatriz(
        "POST",
        "/api/v1/requerimientos",
        "roles: admin, enlace",
        usa_base=True,
        esperado=_con_rol(422, ADMIN_Y_ENLACE),
        json=_NUEVO_REQ,
    ),
    FilaMatriz(
        "POST",
        "/api/v1/requerimientos/{requerimiento_id}/cierre",
        "roles: admin, enlace, secretario",
        usa_base=True,
        esperado=_con_rol(404, CIERRAN),
        peticion=f"/api/v1/requerimientos/{UUID_INEXISTENTE}/cierre",
        contenido=_subida(
            {"orfeo": "2026111000000999", "fecha": "2026-10-05", "tipo_archivo": "application/pdf"}, PDF_MINIMO
        ),
        cabeceras=_SUBIDA,
    ),
    FilaMatriz(
        "POST",
        "/api/v1/requerimientos/{requerimiento_id}/escalamientos",
        "roles: admin, alcalde, control_interno, enlace",
        usa_base=True,
        esperado=_con_rol(422, ESCALAN),
        peticion=f"/api/v1/requerimientos/{UUID_INEXISTENTE}/escalamientos",
        json={"canal": "registro"},
    ),
    # Script 62: «Corregir» es solo del Super administrador; el requerimiento no existe → 404 sin cambiar nada.
    FilaMatriz(
        "POST",
        "/api/v1/requerimientos/{requerimiento_id}/correccion",
        "roles: admin",
        usa_base=True,
        esperado=_con_rol(404, SOLO_ADMIN),
        peticion=f"/api/v1/requerimientos/{UUID_INEXISTENTE}/correccion",
        json={
            "radicado": "2026EE004812",
            "ente_id": 1,
            "dependencia_id": 1,
            "asunto": "Asunto ficticio",
            "fecha_radicacion": "2026-10-01",
            "fecha_limite": "2026-10-20",
            "motivo": "Motivo ficticio de la matriz",
        },
    ),
    # Script 63: «Reabrir» es solo del Super administrador; el requerimiento no existe → 404 sin cambiar nada.
    FilaMatriz(
        "POST",
        "/api/v1/requerimientos/{requerimiento_id}/reapertura",
        "roles: admin",
        usa_base=True,
        esperado=_con_rol(404, SOLO_ADMIN),
        peticion=f"/api/v1/requerimientos/{UUID_INEXISTENTE}/reapertura",
        json={"motivo": "Motivo ficticio de la matriz"},
    ),
    # Script 70 y 71: «Cerrar con ORFEO» es del Super administrador y de Control Interno. La revisión de un ORFEO que no
    # existe responde 200
    # (la línea dice «no_encontrado»); cerrarlo, 422 sin cambiar nada (todo o nada).
    FilaMatriz(
        "POST",
        "/api/v1/requerimientos/cierre-orfeo/revision",
        "roles: admin, control_interno",
        usa_base=True,
        esperado=_con_rol(200, SUPERVISA_PLANES),
        json={"lineas": [{"entrada": "900000000000000999", "salida": "910000000000000999"}]},
    ),
    FilaMatriz(
        "POST",
        "/api/v1/requerimientos/cierre-orfeo",
        "roles: admin, control_interno",
        usa_base=True,
        esperado=_con_rol(422, SUPERVISA_PLANES),
        json={
            "lineas": [{"entrada": "900000000000000999", "salida": "910000000000000999"}],
            "motivo": "Motivo ficticio de la matriz",
        },
    ),
    # Script 71: «Conectar con ORFEO» (Super administrador y Control Interno). Pedir deja una solicitud en cola, o
    # devuelve la que ya hay (200, nunca dos activas); leer la última responde 200.
    FilaMatriz(
        "POST",
        "/api/v1/requerimientos/orfeo/solicitudes",
        "roles: admin, control_interno",
        usa_base=True,
        esperado=_con_rol(200, SUPERVISA_PLANES),
        json={},
    ),
    FilaMatriz(
        "GET",
        "/api/v1/requerimientos/orfeo/solicitudes/ultima",
        "roles: admin, control_interno",
        usa_base=True,
        esperado=_con_rol(200, SUPERVISA_PLANES),
    ),
    FilaMatriz(
        "POST",
        "/api/v1/requerimientos/soportes/enlace",
        "cualquier_rol",
        usa_base=True,
        esperado=_con_rol(404, ROLES_ACTIVOS),
        json={"path": "2026/inexistente_1765000000000.pdf"},
    ),
    # B-37 · sistema (01_schema.sql:338-339; 16_carga_excel.sql:26-27; 17_respaldos_y_monitoreo.sql:22-23, :40-46 y
    # :50-63) y las funciones resumen-semanal, avisos-planes y respaldo (simuladas en la integración:
    # tests/ayudas_funciones.py; sin funciones conectadas, 503). Nada cambia datos compartidos: la configuración se
    # guarda con su valor por defecto (dias_rojo 5, 01:18), el evento y la cuenta no existen (404) y la copia pedida
    # no está en el depósito (404).
    FilaMatriz(
        "GET", "/api/v1/sistema/configuracion", "cualquier_rol", usa_base=True, esperado=_con_rol(200, ROLES_ACTIVOS)
    ),
    FilaMatriz(
        "PATCH",
        "/api/v1/sistema/configuracion",
        "roles: admin",
        usa_base=True,
        esperado=_con_rol(204, SOLO_ADMIN),
        json={"dias_rojo": 5},
    ),
    FilaMatriz(
        "POST",
        "/api/v1/sistema/errores",
        "sesion",
        usa_base=True,
        esperado=_con_sesion(204),
        json={"mensaje": "PRUEBA · matriz B-26", "detalle": {"origen": "matriz"}},
    ),
    FilaMatriz(
        "POST", "/api/v1/sistema/resumen/prueba", "roles: admin", usa_base=True, esperado=_con_rol(200, SOLO_ADMIN)
    ),
    FilaMatriz(
        "GET", "/api/v1/sistema/avisos/vista-previa", "roles: admin", usa_base=True, esperado=_con_rol(200, SOLO_ADMIN)
    ),
    FilaMatriz(
        "GET",
        "/api/v1/sistema/avisos-requerimientos/vista-previa",
        "roles: admin",
        usa_base=True,
        esperado=_con_rol(200, SOLO_ADMIN),
    ),
    FilaMatriz("GET", "/api/v1/sistema/respaldos", "roles: admin", usa_base=True, esperado=_con_rol(200, SOLO_ADMIN)),
    FilaMatriz("POST", "/api/v1/sistema/respaldos", "roles: admin", usa_base=True, esperado=_con_rol(200, SOLO_ADMIN)),
    FilaMatriz(
        "GET",
        "/api/v1/sistema/respaldos/{nombre}/enlace",
        "roles: admin",
        usa_base=True,
        esperado=_con_rol(404, SOLO_ADMIN),
        peticion="/api/v1/sistema/respaldos/respaldo_2001-01-01_0000.json.gz/enlace",
    ),
    FilaMatriz("GET", "/api/v1/sistema/eventos", "roles: admin", usa_base=True, esperado=_con_rol(200, SOLO_ADMIN)),
    FilaMatriz(
        "PATCH",
        "/api/v1/sistema/eventos/{evento_id}",
        "roles: admin",
        usa_base=True,
        esperado=_con_rol(404, SOLO_ADMIN),
        peticion=f"/api/v1/sistema/eventos/{ID_INEXISTENTE}",
        json={"revisado": True},
    ),
    FilaMatriz(
        "GET",
        "/api/v1/sistema/cargas",
        "roles: admin, alcalde, control_interno",
        usa_base=True,
        esperado=_con_rol(200, SUPERVISION),
    ),
    # B-37 · cuentas (profiles_read y profiles_upd, 01_schema.sql:346-351; gestion-cuentas, simulada en la integración)
    FilaMatriz("GET", "/api/v1/cuentas", "roles: admin", usa_base=True, esperado=_con_rol(200, SOLO_ADMIN)),
    FilaMatriz(
        "POST",
        "/api/v1/cuentas/acciones",
        "roles: admin",
        usa_base=True,
        esperado=_con_rol(200, SOLO_ADMIN),
        json={"accion": "enlace_clave", "correo": "persona.ficticia@cali.gov.co"},
    ),
    FilaMatriz(
        "POST",
        "/api/v1/cuentas/{cuenta_id}/clave-temporal",
        "roles: admin",
        usa_base=True,
        esperado=_con_rol(200, SOLO_ADMIN),
        peticion=f"/api/v1/cuentas/{UUID_INEXISTENTE}/clave-temporal",
    ),
    FilaMatriz(
        "PATCH",
        "/api/v1/cuentas/{cuenta_id}",
        "roles: admin",
        usa_base=True,
        esperado=_con_rol(404, SOLO_ADMIN),
        peticion=f"/api/v1/cuentas/{UUID_INEXISTENTE}",
        json={"rol": "enlace", "dependencia_id": None, "activo": False},
    ),
    # B-36 · planes, parte 1 (lectura; las políticas recortan las filas, no el acceso a la ruta). El plan de la ruta de
    # detalle no existe: todo rol activo pasa el filtro y la base responde «no existe» (404).
    FilaMatriz("GET", "/api/v1/planes/datos", "cualquier_rol", usa_base=True, esperado=_con_rol(200, ROLES_ACTIVOS)),
    FilaMatriz("GET", "/api/v1/planes", "cualquier_rol", usa_base=True, esperado=_con_rol(200, ROLES_ACTIVOS)),
    FilaMatriz(
        "GET",
        "/api/v1/planes/{plan_id}",
        "cualquier_rol",
        usa_base=True,
        esperado=_con_rol(404, ROLES_ACTIVOS),
        peticion=f"/api/v1/planes/{UUID_INEXISTENTE}",
    ),
    # B-36 · planes, parte 2 (escrituras; 39:96-112, 28:226-256, 18:35-37, 19:151-166)
    FilaMatriz(
        "POST",
        "/api/v1/planes",
        "roles: admin, control_interno",
        usa_base=True,
        esperado=_con_rol(422, SUPERVISA_PLANES),
        json=_PLAN_EN_EJECUCION,
    ),
    FilaMatriz(
        "PUT",
        "/api/v1/planes/{plan_id}",
        "roles: admin, control_interno",
        usa_base=True,
        esperado=_con_rol(404, SUPERVISA_PLANES),
        peticion=f"/api/v1/planes/{UUID_INEXISTENTE}",
        json={"observaciones": "matriz"},
    ),
    FilaMatriz(
        "DELETE",
        "/api/v1/planes/{plan_id}",
        "roles: admin, control_interno",
        usa_base=True,
        esperado=_con_rol(404, SUPERVISA_PLANES),
        peticion=f"/api/v1/planes/{UUID_INEXISTENTE}",
    ),
    FilaMatriz(
        "POST",
        "/api/v1/planes/hallazgos",
        "roles: admin, control_interno",
        usa_base=True,
        esperado=_con_rol(422, SUPERVISA_PLANES),
        json=_HALLAZGO_SIN_PLAN,
    ),
    FilaMatriz(
        "PUT",
        "/api/v1/planes/hallazgos/{hallazgo_id}",
        "roles: admin, control_interno, enlace, secretario",
        usa_base=True,
        esperado=_con_rol(404, FORMULAN_PLANES),
        peticion=f"/api/v1/planes/hallazgos/{UUID_INEXISTENTE}",
        json={"macroproceso": "matriz"},
    ),
    FilaMatriz(
        "DELETE",
        "/api/v1/planes/hallazgos/{hallazgo_id}",
        "roles: admin, control_interno",
        usa_base=True,
        esperado=_con_rol(404, SUPERVISA_PLANES),
        peticion=f"/api/v1/planes/hallazgos/{UUID_INEXISTENTE}",
    ),
    FilaMatriz(
        "POST",
        "/api/v1/planes/acciones",
        "roles: admin, control_interno, enlace, secretario",
        usa_base=True,
        esperado=_con_rol(422, FORMULAN_PLANES),
        json=_ACCION_SIN_HALLAZGO,
    ),
    FilaMatriz(
        "PUT",
        "/api/v1/planes/acciones/{accion_id}",
        "roles: admin, control_interno, enlace, secretario",
        usa_base=True,
        esperado=_con_rol(404, FORMULAN_PLANES),
        peticion=f"/api/v1/planes/acciones/{UUID_INEXISTENTE}",
        json={"obs_ci": "matriz"},
    ),
    FilaMatriz(
        "DELETE",
        "/api/v1/planes/acciones/{accion_id}",
        "roles: admin, enlace, secretario",
        usa_base=True,
        esperado=_con_rol(404, BORRAN_ACCIONES),
        peticion=f"/api/v1/planes/acciones/{UUID_INEXISTENTE}",
    ),
    # Script 60: eliminar con motivo, los mismos roles que el DELETE de cada uno
    FilaMatriz(
        "POST",
        "/api/v1/planes/{plan_id}/eliminacion",
        "roles: admin, control_interno",
        usa_base=True,
        esperado=_con_rol(404, SUPERVISA_PLANES),
        peticion=f"/api/v1/planes/{UUID_INEXISTENTE}/eliminacion",
        json={"motivo": "Registro ficticio de la matriz"},
    ),
    FilaMatriz(
        "POST",
        "/api/v1/planes/hallazgos/{hallazgo_id}/eliminacion",
        "roles: admin, control_interno",
        usa_base=True,
        esperado=_con_rol(404, SUPERVISA_PLANES),
        peticion=f"/api/v1/planes/hallazgos/{UUID_INEXISTENTE}/eliminacion",
        json={"motivo": "Registro ficticio de la matriz"},
    ),
    FilaMatriz(
        "POST",
        "/api/v1/planes/acciones/{accion_id}/eliminacion",
        "roles: admin, enlace, secretario",
        usa_base=True,
        esperado=_con_rol(404, BORRAN_ACCIONES),
        peticion=f"/api/v1/planes/acciones/{UUID_INEXISTENTE}/eliminacion",
        json={"motivo": "Registro ficticio de la matriz"},
    ),
    FilaMatriz(
        "POST",
        "/api/v1/planes/traslados",
        "roles: admin, control_interno",
        usa_base=True,
        esperado=_con_rol(422, SUPERVISA_PLANES),
        json=_TRASLADO_SIN_PLAN,
    ),
    FilaMatriz(
        "PUT",
        "/api/v1/planes/traslados/{traslado_id}",
        "roles: admin, control_interno",
        usa_base=True,
        esperado=_con_rol(404, SUPERVISA_PLANES),
        peticion=f"/api/v1/planes/traslados/{UUID_INEXISTENTE}",
        json={"radicado": "matriz"},
    ),
    FilaMatriz(
        "DELETE",
        "/api/v1/planes/traslados/{traslado_id}",
        "roles: admin, control_interno",
        usa_base=True,
        esperado=_con_rol(404, SUPERVISA_PLANES),
        peticion=f"/api/v1/planes/traslados/{UUID_INEXISTENTE}",
    ),
    # B-36 · planes, parte 3 (avances y documentos; 47:161-221, 40:285-321, 20:154-205, 29:119-133). Ninguna petición
    # cambia datos: la acción, el avance, el plan y el documento no existen (404) y el archivo no está en el depósito.
    FilaMatriz(
        "POST",
        "/api/v1/planes/acciones/{accion_id}/avances",
        "roles: enlace, secretario",
        usa_base=True,
        esperado=_con_rol(404, REPORTAN_AVANCES),
        peticion=f"/api/v1/planes/acciones/{UUID_INEXISTENTE}/avances",
        contenido=_subida(
            {
                "fecha_corte": "2026-10-05",
                "cantidad": "1",
                "descripcion": "Avance ficticio de la matriz",
                "radicado_orfeo": "2026111000000999",
            }
        ),
        cabeceras=_SUBIDA,
    ),
    FilaMatriz(
        "POST",
        "/api/v1/planes/{plan_id}/plan-firmado",
        "roles: admin, enlace, secretario",
        usa_base=True,
        esperado=_con_rol(404, CARGAN_PLAN_FIRMADO),
        peticion=f"/api/v1/planes/{UUID_INEXISTENTE}/plan-firmado",
        contenido=_subida({"ordenador_gasto": "Ordenador ficticio", "tipo_archivo": "application/pdf"}, PDF_MINIMO),
        cabeceras=_SUBIDA,
    ),
    FilaMatriz(
        "POST",
        "/api/v1/planes/avances/{avance_id}/revision",
        "roles: admin, control_interno",
        usa_base=True,
        esperado=_con_rol(404, SUPERVISA_PLANES),
        peticion=f"/api/v1/planes/avances/{UUID_INEXISTENTE}/revision",
        json={"estado": "validado", "observacion": ""},
    ),
    FilaMatriz(
        "POST",
        "/api/v1/planes/documentos",
        "roles: admin, control_interno, enlace, secretario",
        usa_base=True,
        esperado=_con_rol(404, FORMULAN_PLANES),
        contenido=_subida({"nombre": "matriz.pdf", "tipo": "otro", "plan_id": UUID_INEXISTENTE}, PDF_MINIMO),
        cabeceras=_SUBIDA,
    ),
    FilaMatriz(
        "GET",
        "/api/v1/planes/documentos/{documento_id}/contenido",
        "cualquier_rol",
        usa_base=True,
        esperado=_con_rol(404, ROLES_ACTIVOS),
        peticion=f"/api/v1/planes/documentos/{UUID_INEXISTENTE}/contenido",
    ),
    FilaMatriz(
        "PATCH",
        "/api/v1/planes/documentos/{documento_id}",
        "roles: admin, control_interno",
        usa_base=True,
        esperado=_con_rol(404, SUPERVISA_PLANES),
        peticion=f"/api/v1/planes/documentos/{UUID_INEXISTENTE}",
        json={"papelera": True},
    ),
    FilaMatriz(
        "DELETE",
        "/api/v1/planes/documentos/{documento_id}",
        "roles: admin",
        usa_base=True,
        esperado=_con_rol(404, SOLO_ADMIN),
        peticion=f"/api/v1/planes/documentos/{UUID_INEXISTENTE}",
    ),
    FilaMatriz(
        "GET",
        "/api/v1/planes/archivos/inventario",
        "cualquier_rol",
        usa_base=True,
        esperado=_con_rol(200, ROLES_ACTIVOS),
    ),
    FilaMatriz(
        "POST",
        "/api/v1/planes/archivos/contenido",
        "cualquier_rol",
        usa_base=True,
        esperado=_con_rol(404, ROLES_ACTIVOS),
        json={"deposito": "archivo", "path": "general/2026/x-inexistente-matriz.pdf"},
    ),
    # B-36 · planes, parte 4 (39:281-283, 20:317 y :341-343, 20:106-108, 44:100-102, 20:243-245, 39:263, 36:113-115,
    # 40:259-261, 28:329-331)
    FilaMatriz(
        "POST",
        "/api/v1/planes/importaciones",
        "roles: admin, control_interno, enlace, secretario",
        usa_base=True,
        esperado=_con_rol(422, EDITAN_PLANES),
        json=_CARGA_SIN_HALLAZGOS,
    ),
    FilaMatriz(
        "GET",
        "/api/v1/planes/papelera",
        "roles: admin, control_interno",
        usa_base=True,
        esperado=_con_rol(200, SUPERVISA_PLANES),
    ),
    FilaMatriz(
        "POST",
        "/api/v1/planes/papelera/{audit_id}/restauracion",
        "roles: admin, control_interno",
        usa_base=True,
        esperado=_con_rol(422, SUPERVISA_PLANES),
        peticion=f"/api/v1/planes/papelera/{ID_INEXISTENTE}/restauracion",
    ),
    FilaMatriz(
        "POST",
        "/api/v1/planes/prorrogas",
        "roles: admin, control_interno",
        usa_base=True,
        esperado=_con_rol(422, SUPERVISA_PLANES),
        json=_PRORROGA_SIN_PLAN,
    ),
    FilaMatriz(
        "PUT",
        "/api/v1/planes/prorrogas/{prorroga_id}",
        "roles: admin, control_interno",
        usa_base=True,
        esperado=_con_rol(404, SUPERVISA_PLANES),
        peticion=f"/api/v1/planes/prorrogas/{UUID_INEXISTENTE}",
        json={"observaciones": "matriz"},
    ),
    FilaMatriz(
        "POST",
        "/api/v1/planes/prorrogas/{prorroga_id}/resolucion",
        "roles: admin, control_interno",
        usa_base=True,
        esperado=_con_rol(422, SUPERVISA_PLANES),
        peticion=f"/api/v1/planes/prorrogas/{UUID_INEXISTENTE}/resolucion",
        json={"estado": "negada", "radicado": "", "fecha": "2026-01-15"},
    ),
    FilaMatriz(
        "POST",
        "/api/v1/planes/informes",
        "roles: admin, control_interno",
        usa_base=True,
        esperado=_con_rol(422, SUPERVISA_PLANES),
        json=_INFORME_SIN_PLAN,
    ),
    FilaMatriz(
        "POST",
        "/api/v1/planes/informes/buscar",
        "cualquier_rol",
        usa_base=True,
        esperado=_con_rol(200, ROLES_ACTIVOS),
        json={"contraloria": "Contraloria ficticia", "numero": "MATRIZ-B26"},
    ),
    FilaMatriz(
        "PUT",
        "/api/v1/planes/informes/{informe_id}",
        "roles: admin, control_interno",
        usa_base=True,
        esperado=_con_rol(404, SUPERVISA_PLANES),
        peticion=f"/api/v1/planes/informes/{UUID_INEXISTENTE}",
        json={"observaciones": "matriz"},
    ),
    FilaMatriz(
        "POST",
        "/api/v1/planes/hallazgos/{hallazgo_id}/envio",
        "roles: admin, enlace, secretario",
        usa_base=True,
        esperado=_con_rol(422, ENVIAN_FORMULACION),
        peticion=f"/api/v1/planes/hallazgos/{UUID_INEXISTENTE}/envio",
    ),
    FilaMatriz(
        "POST",
        "/api/v1/planes/hallazgos/{hallazgo_id}/revision",
        "roles: admin, control_interno",
        usa_base=True,
        esperado=_con_rol(422, SUPERVISA_PLANES),
        peticion=f"/api/v1/planes/hallazgos/{UUID_INEXISTENTE}/revision",
        json={"estado": "validado", "observacion": ""},
    ),
    FilaMatriz(
        "POST",
        "/api/v1/planes/{plan_id}/sia",
        "roles: admin, control_interno, enlace, secretario",
        usa_base=True,
        esperado=_con_rol(422, EDITAN_PLANES),
        peticion=f"/api/v1/planes/{UUID_INEXISTENTE}/sia",
        json={"fecha": "2026-01-15"},
    ),
)
