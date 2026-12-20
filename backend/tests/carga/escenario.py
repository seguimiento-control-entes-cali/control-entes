"""Mezcla de pantallas de la prueba de carga (B-44): qué pide cada pantalla de la 3.0 al backend y con qué frecuencia.

Una PANTALLA es un grupo de peticiones que se lanzan a la vez (como la 3.0 al abrirla); su tiempo es el de la más lenta.
El criterio de éxito de B-00b se mide por pantalla: p95 < 2 s y 0 % de respuestas 5xx
(docs/backend/PRUEBA_CARGA_B44.md §6).

Los PESOS son una estimación (por verificar con el uso real, que hoy no se mide por pantalla): los enlaces y secretarios
viven en Requerimientos y Planes; Control Interno, el Alcalde y el administrador miran además auditoría y actividad.
Solo rutas que van a la BASE: las de archivos (Storage) y las del sistema (Edge Functions) quedan fuera de la parte 1
porque en el runner están apagadas (503) y su costo es de Supabase, no del backend (§7).

Escrituras (SOLO parte 2, base desechable): registrar acceso, crear y cerrar un requerimiento (con PDF), reportar un
avance con radicado ORFEO. La parte 1 es de SOLO LECTURA: ``pantallas(..., escrituras=False)`` no devuelve ninguna.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Final, Literal

Metodo = Literal["GET", "POST"]
API: Final = "/api/v1"
SUPERVISION: Final = frozenset({"admin", "alcalde", "control_interno"})
TODOS: Final = frozenset({"admin", "alcalde", "control_interno", "secretario", "enlace"})
QUIEN_CREA_REQUERIMIENTOS: Final = frozenset({"admin", "enlace"})  # requerimientos/api/rutas.py:170-173
QUIEN_REPORTA_AVANCES: Final = frozenset({"secretario", "enlace"})  # rutas_avances_documentos.py:168


@dataclass(frozen=True, slots=True)
class Peticion:
    nombre: str
    metodo: Metodo
    ruta: str  # puede llevar {vigencia}, {plan_id}


@dataclass(frozen=True, slots=True)
class Pantalla:
    nombre: str
    peso: int
    roles: frozenset[str]
    peticiones: tuple[Peticion, ...]
    escritura: bool = False


def _g(nombre: str, ruta: str) -> Peticion:
    return Peticion(nombre, "GET", API + ruta)


INICIO: Final = Pantalla(
    "inicio",
    10,
    TODOS,
    (
        _g("identidad/yo", "/identidad/yo"),
        _g("catalogos/entes", "/catalogos/entes"),
        _g("catalogos/dependencias", "/catalogos/dependencias"),
        _g("catalogos/configuracion", "/catalogos/configuracion"),
    ),
)
LECTURAS: Final[tuple[Pantalla, ...]] = (
    INICIO,
    Pantalla("requerimientos", 30, TODOS, (_g("requerimientos", "/requerimientos?vigencia={vigencia}"),)),
    Pantalla("planes", 20, TODOS, (_g("planes/datos", "/planes/datos"),)),
    Pantalla("plan_detalle", 6, TODOS, (_g("planes/{id}", "/planes/{plan_id}"),)),
    Pantalla(
        "directorio",
        8,
        TODOS,
        (
            _g("directorio/organismos", "/directorio/organismos"),
            _g("directorio/responsables", "/directorio/responsables"),
        ),
    ),
    Pantalla("historico", 10, TODOS, (_g("historico/radicados", "/historico/radicados"),)),
    Pantalla(
        "actividad",
        5,
        TODOS,
        (_g("actividad/notificaciones", "/actividad/notificaciones"), _g("actividad/informes", "/actividad/informes")),
    ),
    Pantalla(
        "supervision",
        4,
        SUPERVISION,
        (_g("actividad/accesos", "/actividad/accesos"), _g("actividad/perfiles", "/actividad/perfiles")),
    ),
    Pantalla("auditoria", 4, SUPERVISION, (_g("auditoria/eventos", "/auditoria/eventos"),)),
    Pantalla("cruces", 3, TODOS, (_g("cruces/temas", "/cruces/temas"), _g("cruces/revisiones", "/cruces/revisiones"))),
)
# Las escrituras las arma ejecutar.py (necesitan datos de la cuenta); aquí van su nombre, peso y quién las hace.
ESCRITURAS: Final[tuple[Pantalla, ...]] = (
    Pantalla("registrar_acceso", 3, TODOS, (Peticion("identidad/acceso", "POST", API + "/identidad/acceso"),), True),
    Pantalla("crear_y_cerrar_requerimiento", 4, QUIEN_CREA_REQUERIMIENTOS, (), True),
    Pantalla("reportar_avance", 3, QUIEN_REPORTA_AVANCES, (), True),
)


# Histórico POR VIGENCIA (docs/backend/RENDIMIENTO_X100.md §5): la misma pantalla «historico», pero supervisión pide
# solo la vigencia en curso (``?vigencia=``, una parte exacta de la lista completa). Con ×100 una vigencia son ~61 000
# filas: cabe en una sola página (``LIMITE_MAXIMO`` = 100 000, ``modules/historico/api/rutas.py``). Las dependencias
# siguen pidiendo su lista completa (4 MB con ×100). Se elige con ``--historico por-vigencia``; por defecto, como antes.
HISTORICO_POR_VIGENCIA: Final = Pantalla(
    "historico",
    10,
    SUPERVISION,
    (_g("historico/radicados?vigencia", "/historico/radicados?vigencia={vigencia}"),),
)
# «condicional» (§6): la lista completa como la pide la 3.0 por el backend: la primera vez llega entera y luego cada
# usuario virtual manda la etiqueta que recibió (``If-None-Match``) y el servidor responde 304 si nada cambió. Es más
# exigente que la 3.0 real, que además reutiliza la lista 5 minutos sin preguntar (``staleTime``).
MODOS_HISTORICO: Final = ("completo", "por-vigencia", "condicional")


def pantallas(rol: str, *, escrituras: bool, historico: str = "completo") -> list[Pantalla]:
    """Las pantallas que puede abrir ese rol (las de escritura solo si se piden). Con ``historico="por-vigencia"``,
    supervisión abre el histórico por vigencia."""
    if historico not in MODOS_HISTORICO:
        raise ValueError(f"historico debe ser uno de {MODOS_HISTORICO}")
    candidatas = LECTURAS + (ESCRITURAS if escrituras else ())
    if historico == "por-vigencia" and rol in HISTORICO_POR_VIGENCIA.roles:
        candidatas = tuple(HISTORICO_POR_VIGENCIA if p.nombre == "historico" else p for p in candidatas)
    return [p for p in candidatas if rol in p.roles]
