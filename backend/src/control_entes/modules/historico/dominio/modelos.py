"""Tipos y reglas del módulo ``historico`` (sin web ni base).

* Lectura: copia de ``frontend/src/dominio/historico.ts`` (3.0; porte de ``histFromDb`` y ``aplicarCierre`` de la 2.x):
  ``desde_base_de_datos`` (``historico.ts:78-102``), ``fecha_de_corte`` (``:105-109``),
  ``llave_radicado`` (``:124-125``),
  ``aplicar_cierre`` (``:128-136``) y ``aplicar_cierres`` (``:139-150``). Paridad comprobada contra el TypeScript en
  ``tests/unit/test_historico.py``.
* Carga: lo que recibe ``cargar_historico(p jsonb)`` (``supabase/16_carga_excel.sql:34-126``); las columnas de cada fila
  son las de ``jsonb_to_recordset`` (``16:71-75``) y las del contrato ``FilaHistorico``
  (``frontend/src/dominio/excel-control/lectura.ts:397-419``). Las reglas de la carga (vigencia indicada, archivo con
  registros, filas de otra vigencia, solo el Super administrador) las decide la base; su mensaje llega tal cual.
"""

from __future__ import annotations

import hashlib
import json
import re
import unicodedata
from dataclasses import asdict, dataclass, replace
from datetime import date
from typing import Final, Protocol

from control_entes.modules.historico.dominio.dias_habiles import habiles_entre

# historico.ts:10-17: el número de cada estado es su posición.
NOMBRE_OPORTUNIDAD: Final = (
    "A tiempo",
    "Tardía",
    "Sin respuesta (vencida)",
    "Pendiente en término",
    "Respondida (sin fecha para medir)",
    "No requiere respuesta",
)
OPO_A_TIEMPO: Final = 0
OPO_TARDIA: Final = 1
OPO_SIN_RESPUESTA: Final = 2
OPO_PENDIENTE: Final = 3
OPO_SIN_FECHA: Final = 4

MENSAJES_DE_RESTRICCION: Final[dict[str, str]] = {
    # Restricciones check de 03_historico.sql:20-24 (nombres que PostgreSQL les da por defecto).
    "historico_requerimientos_respondio_check": "«Respondió» debe ser «Sí», «No» o «No aplica».",
    "historico_requerimientos_tardia_check": "«Tardía» debe ser «Sí», «No» o «No aplica».",
    "historico_requerimientos_oportunidad_check": "La oportunidad de un registro no es uno de los valores permitidos.",
}


@dataclass(frozen=True, slots=True)
class FilaHistoricoBd:
    """Una fila de ``public.historico_requerimientos`` con las columnas que lee la 3.0 (``index.ts:536-538``); las
    fechas en ``AAAA-MM-DD``."""

    vigencia: int
    radicacion_ente: str | None
    ente: str | None
    orfeo_entrada: str | None
    fecha_recibo: str | None
    organismo: str
    tipo_organismo: str | None
    asunto: str | None
    termino_dias_habiles: int | None
    fecha_maxima: str | None
    orfeo_respuesta: str | None
    fecha_respuesta: str | None
    respondio: str | None
    oportunidad: str
    retraso_dias_habiles: int | None
    dias_habiles_responder: int | None


@dataclass(frozen=True, slots=True)
class CierreApp:
    """Un requerimiento cerrado en la app que viene del histórico (``index.ts:545-550``)."""

    hist_key: str
    orfeo_salida: str
    fecha_cierre: str


@dataclass(frozen=True, slots=True)
class RadicadoHistorico:
    """``RadicadoHistorico`` de la 3.0 (``historico.ts:34-55``), con los mismos nombres cortos."""

    i: int
    v: int
    rad: str | None
    ente: str
    orfE: str | None
    rec: str | None
    org: str
    niv: str
    asu: str | None
    term: int | None
    fmax: str | None
    orfR: str | None
    fresp: str | None
    resp: int  # 1 sí, 0 no, 2 no aplica
    opo: int  # posición en NOMBRE_OPORTUNIDAD
    ret: int | None
    tiem: int | None
    cerradaApp: bool = False  # la 3.0 la omite cuando es falsa; aquí siempre va
    regApp: bool = False  # registrado a mano en la app (completar_historico); la 3.0 la omite cuando es falsa


@dataclass(frozen=True, slots=True)
class Radicados:
    filas: list[RadicadoHistorico]
    corte: str
    hoy: str | None = None  # fecha (Colombia) a la que se calcularon los estados de los abiertos


def _indice_oportunidad(texto: str) -> int:
    """``Math.max(0, NOMBRE_OPORTUNIDAD.indexOf(...))``: un valor desconocido cuenta como 0 (``historico.ts:97``)."""
    return NOMBRE_OPORTUNIDAD.index(texto) if texto in NOMBRE_OPORTUNIDAD else 0


def _respondio(texto: str | None) -> int:
    return 1 if texto == "Sí" else 0 if texto == "No" else 2


def fecha_de_corte(filas: list[RadicadoHistorico]) -> str:
    """La fecha más reciente entre recibos y respuestas (``historico.ts:105-109``)."""
    corte = ""
    for r in filas:
        for d in (r.fresp, r.rec):
            if d and d > corte:
                corte = d
    return corte[:10]


def desde_base_de_datos(lista: list[FilaHistoricoBd]) -> Radicados:
    """``desdeBaseDeDatos`` (``historico.ts:78-102``)."""
    filas = [
        RadicadoHistorico(
            i=i,
            v=r.vigencia,
            rad=r.radicacion_ente,
            ente=r.ente or "—",
            orfE=r.orfeo_entrada,
            rec=r.fecha_recibo,
            org=r.organismo,
            niv=r.tipo_organismo or "",
            asu=r.asunto,
            term=r.termino_dias_habiles,
            fmax=r.fecha_maxima,
            orfR=r.orfeo_respuesta,
            fresp=r.fecha_respuesta,
            resp=_respondio(r.respondio),
            opo=_indice_oportunidad(r.oportunidad),
            ret=r.retraso_dias_habiles,
            tiem=r.dias_habiles_responder,
        )
        for i, r in enumerate(lista)
    ]
    return Radicados(filas=filas, corte=fecha_de_corte(filas))


def llave_radicado(r: RadicadoHistorico) -> str:
    """Llave que une un radicado con su cierre en la app (``historico.ts:124-125``; la misma ``hist_key`` de
    ``12_operativo_desde_historico.sql:65``)."""
    return "|".join((str(r.v), r.orfE or "", r.rad or "", r.org))


def aplicar_cierre(r: RadicadoHistorico, fecha: str, orfeo: str) -> RadicadoHistorico:
    """``aplicarCierre`` (``historico.ts:128-136``)."""
    opo = OPO_SIN_FECHA
    ret = r.ret
    if r.fmax:
        opo = OPO_A_TIEMPO if fecha <= r.fmax else OPO_TARDIA
        ret = habiles_entre(r.fmax, fecha) if opo == OPO_TARDIA else None
    tiem = habiles_entre(r.rec, fecha) if r.rec else r.tiem
    return replace(r, fresp=fecha, orfR=orfeo, resp=1, cerradaApp=True, opo=opo, ret=ret, tiem=tiem)


def aplicar_cierres(filas: list[RadicadoHistorico], cierres: list[CierreApp]) -> list[RadicadoHistorico]:
    """Solo a radicados sin respuesta o pendientes, como la 2.x (``historico.ts:139-150``). Con dos cierres de la misma
    llave gana el último (``new Map``); la base no lo permite (``requerimientos_hist_key_unq``, ``12:18-19``)."""
    por_llave = {c.hist_key: c for c in cierres}
    resultado: list[RadicadoHistorico] = []
    for r in filas:
        c = por_llave.get(llave_radicado(r))
        if c is not None and r.opo in (OPO_SIN_RESPUESTA, OPO_PENDIENTE):
            resultado.append(aplicar_cierre(r, str(c.fecha_cierre)[:10], c.orfeo_salida))
        else:
            resultado.append(r)
    return resultado


def radicados_con_cierres(lista: list[FilaHistoricoBd], cierres: list[CierreApp]) -> Radicados:
    """``radicados()`` de la 3.0 (``index.ts:530-560``): el histórico y, encima, los cierres hechos en la app."""
    base = desde_base_de_datos(lista)
    if not cierres:
        return base
    filas = aplicar_cierres(base.filas, cierres)
    return Radicados(filas=filas, corte=fecha_de_corte(filas))


# --- Estados a hoy y lo registrado en la app (decisión de Erika, 27-dic-2026; historico.ts, completarHistorico) -------


@dataclass(frozen=True, slots=True)
class RequerimientoManual:
    """``RequerimientoManual`` de la 3.0: un requerimiento registrado a mano (``requerimientos`` con ``hist_key`` nulo),
    con los nombres del ente y la dependencia; fechas en ``AAAA-MM-DD``."""

    radicado: str
    vigencia: int
    ente: str | None
    dependencia: str | None
    asunto: str
    fecha_radicacion: str
    fecha_limite: str
    estado: str  # abierto | cerrado
    fecha_cierre: str | None
    orfeo_salida: str | None


@dataclass(frozen=True, slots=True)
class DatosApp:
    """Lo que la lectura del histórico necesita de la app: lo registrado a mano y la fecha de hoy en Colombia
    (``public.hoy_colombia()``). Para la lectura armada en la base, además, lo que el camino fila por fila saca de las
    filas: los radicados (comparables) del Excel que coinciden con alguno registrado en la app y, por organismo, su
    nivel y el ``id`` de su primera fila."""

    manuales: list[RequerimientoManual]
    hoy: str
    en_excel: frozenset[str] = frozenset()
    organismos: tuple[tuple[str, str, int], ...] = ()


_DIACRITICOS: Final = re.compile("[\u0300-\u036f]")
_PARENTESIS: Final = re.compile(r"\(.*?\)")
_NO_ALFANUMERICO: Final = re.compile(r"[^a-z0-9 ]")
_ESPACIOS: Final = re.compile(r"\s+")


def clave_organismo(s: str | None) -> str:
    """``claveOrganismo`` de la 3.0 (``frontend/src/dominio/directorio.ts``): sin tildes, en minúsculas, sin lo que va
    entre paréntesis ni símbolos y con un solo espacio."""
    t = _DIACRITICOS.sub("", unicodedata.normalize("NFD", s or "")).lower()
    t = _NO_ALFANUMERICO.sub(" ", _PARENTESIS.sub(" ", t))
    return _ESPACIOS.sub(" ", t).strip()


# Los MISMOS espacios que ``\s`` de JavaScript (``radicadoComparable`` usa ``/\s+/g``). ``\s`` de Python no es igual:
# incluye \x1c-\x1f y \x85, y no incluye \ufeff (marca de orden de bytes); con él, un radicado con esos caracteres
# se unía distinto en la 3.0 y en el backend (validador del PR #265).
_ESPACIOS_JS: Final = re.compile("[\t\n\v\f\r \u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+")


def radicado_comparable(s: str | None) -> str:
    """``radicadoComparable`` de la 3.0: sin espacios (los de JavaScript, ``_ESPACIOS_JS``) y en mayúsculas."""
    return _ESPACIOS_JS.sub("", s or "").upper()


def al_dia_de_hoy(r: RadicadoHistorico, hoy: str) -> RadicadoHistorico:
    """``alDiaDeHoy`` de la 3.0: un abierto (sin respuesta o pendiente) con fecha máxima, a la fecha de hoy."""
    if r.cerradaApp or not r.fmax or r.opo not in (OPO_SIN_RESPUESTA, OPO_PENDIENTE):
        return r
    opo = OPO_SIN_RESPUESTA if r.fmax < hoy else OPO_PENDIENTE
    ret = habiles_entre(r.fmax, hoy) if opo == OPO_SIN_RESPUESTA else None
    return r if (opo, ret) == (r.opo, r.ret) else replace(r, opo=opo, ret=ret)


def _con_lo_de_la_app(
    r: RadicadoHistorico, por_radicado: dict[str, RequerimientoManual], hoy: str
) -> RadicadoHistorico:
    """Una fila del Excel: el cierre hecho en la app al mismo radicado (si el Excel la tiene abierta) y su estado a
    hoy."""
    for k in (radicado_comparable(r.orfE), radicado_comparable(r.rad)):
        m = por_radicado.get(k) if k else None
        if (
            m is not None
            and m.estado == "cerrado"
            and m.fecha_cierre
            and not r.cerradaApp
            and r.opo in (OPO_SIN_RESPUESTA, OPO_PENDIENTE)
        ):
            r = aplicar_cierre(r, m.fecha_cierre, m.orfeo_salida or "")
    return al_dia_de_hoy(r, hoy)


def _filas_de_la_app(
    app: DatosApp, en_excel: set[str] | frozenset[str], organismos: dict[str, tuple[str, str]], desde: int
) -> list[RadicadoHistorico]:
    """Las filas de lo registrado en la app que no llegaron en el Excel, con ``i`` desde ``desde``."""
    filas: list[RadicadoHistorico] = []
    for m in app.manuales:
        if radicado_comparable(m.radicado) in en_excel:
            continue
        dep = m.dependencia or ""
        org, niv = organismos.get(clave_organismo(dep), (dep, ""))
        cerrado = m.estado == "cerrado" and bool(m.fecha_cierre)
        fila = RadicadoHistorico(
            i=desde + len(filas),
            v=m.vigencia,
            rad=None,
            ente=m.ente or "—",
            orfE=m.radicado,
            rec=m.fecha_radicacion,
            org=org,
            niv=niv,
            asu=m.asunto,
            term=None,
            fmax=m.fecha_limite,
            orfR=m.orfeo_salida if cerrado else None,
            fresp=m.fecha_cierre if cerrado else None,
            resp=1 if cerrado else 0,
            opo=OPO_PENDIENTE,
            ret=None,
            tiem=None,
            cerradaApp=cerrado,
            regApp=True,
        )
        filas.append(
            aplicar_cierre(fila, m.fecha_cierre or "", m.orfeo_salida or "")
            if cerrado
            else al_dia_de_hoy(fila, app.hoy)
        )
    return filas


def completar_historico(base: Radicados, app: DatosApp) -> Radicados:
    """``completarHistorico`` de la 3.0 (misma regla de unión por radicado, mismo orden): las filas del Excel con el
    cierre de la app al mismo radicado y su estado a hoy; después, lo registrado en la app que no llegó en el Excel. El
    corte sigue siendo el del Excel."""
    por_radicado = {radicado_comparable(m.radicado): m for m in app.manuales}
    filas = [_con_lo_de_la_app(r, por_radicado, app.hoy) for r in base.filas]
    corte = fecha_de_corte(filas)
    en_excel = {k for r in base.filas for k in (radicado_comparable(r.orfE), radicado_comparable(r.rad)) if k}
    organismos: dict[str, tuple[str, str]] = {}
    for r in base.filas:
        organismos.setdefault(clave_organismo(r.org), (r.org, r.niv))
    return Radicados(filas=filas + _filas_de_la_app(app, en_excel, organismos, len(filas)), corte=corte, hoy=app.hoy)


# --- Lectura armada en la base (rendimiento ×100, docs/backend/RENDIMIENTO_X100.md) ---------------------------------
# Con 365 100 filas (volumen ×100 de B-44) armar ``RadicadoHistorico`` y el modelo de la respuesta fila por fila en
# Python costaba 6,7 s por petición de supervisión, con el bucle de eventos bloqueado: toda la copia del backend se
# detenía. Ahora la base entrega la lista YA en JSON en un solo texto, con ``desde_base_de_datos`` hecho en SQL
# (``infraestructura/repositorio_bd.py``); en el lugar de cada fila con un cierre de la app que aplica va una MARCA, y
# esas filas llegan aparte para que aquí se les aplique ``aplicar_cierre`` (días hábiles). El resultado es el MISMO
# ``{filas, corte}`` (lo comprueba ``tests/integracion/test_historico_api.py`` contra el camino fila por fila).

# Marca de una fila con cierre dentro del texto: U+0001 nunca aparece suelto en un JSON (``to_jsonb`` lo escribe
# ``\u0001`` dentro de las cadenas y fuera de ellas solo hay sintaxis JSON).
MARCA_DE_CIERRE: Final = "\x01"


@dataclass(frozen=True, slots=True)
class ListaJson:
    """Lo que entrega la base: ``texto`` = las filas en JSON separadas por comas (sin corchetes; ``None`` si no hay
    filas), con ``MARCA_DE_CIERRE`` en lugar de cada fila ABIERTA («Sin respuesta (vencida)» o «Pendiente en término»:
    puede tener un cierre de la app y su estado se calcula a hoy); ``con_cierre`` = esas filas en JSON (con
    ``cerradaApp`` falso) y ``llaves`` = su ``llave_radicado``, en el mismo orden; las fechas más recientes de recibo
    (de todas) y de respuesta (de las filas no marcadas), en ``AAAA-MM-DD`` o ``None``; ``total`` = cuántas filas."""

    texto: str | None
    con_cierre: list[str]
    llaves: list[str]
    max_recibo: str | None
    max_respuesta: str | None
    total: int = 0


def radicados_en_json(lista: ListaJson, cierres: list[CierreApp], app: DatosApp, con_manuales: bool = True) -> bytes:
    """``{"filas": [...], "corte": "...", "hoy": "..."}`` en UTF-8, igual a
    ``completar_historico(radicados_con_cierres(...))`` serializado. Con dos cierres de la misma llave gana el último,
    como ``aplicar_cierres``. ``con_manuales`` falso (una
    PARTE de la lista): sin las filas registradas en la app, que van solo en la lista completa."""
    por_llave = {c.hist_key: c for c in cierres}
    por_radicado = {radicado_comparable(m.radicado): m for m in app.manuales}
    fechas = [d for d in (lista.max_recibo, lista.max_respuesta) if d]
    texto = lista.texto or ""
    if lista.con_cierre:
        tramos = texto.split(MARCA_DE_CIERRE)
        if len(tramos) != len(lista.con_cierre) + 1 or len(lista.llaves) != len(lista.con_cierre):
            raise ValueError("La lista del histórico armada en la base no cuadra con sus filas con cierre.")
        partes = [tramos[0]]
        for fila, llave, tramo in zip(lista.con_cierre, lista.llaves, tramos[1:], strict=True):
            r = RadicadoHistorico(**json.loads(fila))
            c = por_llave.get(llave)
            if c is not None and r.opo in (OPO_SIN_RESPUESTA, OPO_PENDIENTE):
                r = aplicar_cierre(r, str(c.fecha_cierre)[:10], c.orfeo_salida)
            r = _con_lo_de_la_app(r, por_radicado, app.hoy)
            partes += [json.dumps(asdict(r), ensure_ascii=False, separators=(",", ":")), tramo]
            fechas += [d for d in (r.fresp, r.rec) if d]
        texto = "".join(partes)
    corte = max(fechas, default="")[:10]
    if con_manuales and app.manuales:
        organismos: dict[str, tuple[str, str]] = {}
        for org, niv, _ in sorted(app.organismos, key=lambda o: o[2]):
            organismos.setdefault(clave_organismo(org), (org, niv))
        extra = ",".join(
            json.dumps(asdict(r), ensure_ascii=False, separators=(",", ":"))
            for r in _filas_de_la_app(app, app.en_excel, organismos, lista.total)
        )
        if extra:
            texto = f"{texto},{extra}" if texto else extra
    return b"".join(
        (
            b'{"filas":[',
            texto.encode("utf-8"),
            b'],"corte":',
            json.dumps(corte, ensure_ascii=False).encode("utf-8"),
            b',"hoy":',
            json.dumps(app.hoy, ensure_ascii=False).encode("utf-8"),
            b"}",
        )
    )


# --- Lectura condicional (ETag / 304; docs/backend/RENDIMIENTO_X100.md §6) -------------------------------------------
# Todas las pantallas de la 3.0 que usan el histórico necesitan todas las vigencias, así que el ahorro no está en pedir
# una parte sino en no volver a armar ni bajar lo que no cambió. La ETIQUETA identifica la lista completa que ve ESE
# usuario: ``<huella de las filas>-<huella de los cierres>``. La de las filas la calcula la base con la RLS del usuario
# (qué filas ve y en qué versión); la de los cierres, aquí, sobre todo lo demás que decide la respuesta: los cierres de
# la app, la consulta que arma las filas y la versión de ``aplicar_cierre``. Presentar la etiqueta de otra persona no
# revela ni confunde nada: solo coincide si las dos ven exactamente las mismas filas y cierres.

# Súbala si cambia el resultado de ``aplicar_cierre`` (o los días hábiles) con los MISMOS datos: las etiquetas viejas
# dejan de valer. 2 = estados a hoy y lo registrado en la app (27-dic-2026): la etiqueta incluye además la fecha de
# hoy y todo lo que la app agrega (los requerimientos registrados a mano, con qué radicados del Excel coinciden y la
# forma de escribir cada organismo).
VERSION_DE_LOS_CIERRES: Final = 2


def huella_de_cierres(cierres: list[CierreApp], consulta: str, app: DatosApp) -> str:
    datos = [
        VERSION_DE_LOS_CIERRES,
        consulta,
        [[c.hist_key, c.orfeo_salida, c.fecha_cierre] for c in cierres],
        app.hoy,
        [list(asdict(m).values()) for m in app.manuales],
        sorted(app.en_excel),
        [list(o) for o in app.organismos],
    ]
    return hashlib.sha256(json.dumps(datos, ensure_ascii=False).encode("utf-8")).hexdigest()[:32]


@dataclass(frozen=True, slots=True)
class LecturaCondicional:
    """``cuerpo`` es ``None`` cuando el cliente ya tiene exactamente esta lista (``etiqueta`` igual a la suya)."""

    etiqueta: str
    cuerpo: bytes | None


# --- Lectura por partes (por vigencia y por páginas; docs/backend/RENDIMIENTO_X100.md §5) ----------------------------
# Con ×100 la lista completa de supervisión mide 117,7 MB y sube el proceso a ~390 MB (H-2 de VALIDACION_PR_226.md).
# Una PARTE es un trozo EXACTO de la lista completa del mismo rol: las mismas filas, con el MISMO ``i`` (la posición en
# la lista completa, que la 3.0 usa como llave: cruces.ts:81-122, ``key={r.i}``) y los mismos bytes. Así:
#
# * pedir por páginas (``desde`` = la ``i`` de la siguiente fila, ``limite`` filas) y unir las páginas en orden da la
#   lista completa; la página está incompleta (hay más) cuando trae ``limite`` filas: la siguiente empieza en la última
#   ``i`` + 1;
# * pedir una ``vigencia`` da exactamente las filas de la lista completa con ``v`` = esa vigencia (también por páginas);
# * el ``corte`` de una parte es el de SUS filas (``fecha_de_corte``): el de la lista completa es el mayor de los cortes
#   de las partes que la cubren.
#
# El cursor es la posición ``i`` sobre un orden total y estable (``id`` del histórico). Vale mientras el histórico no
# cambie entre una página y la siguiente: solo cambia con una carga del Excel del Super administrador (que reemplaza
# vigencias); si ocurre a mitad de la lectura, hay que volver a empezar (como hoy, al recargar la pantalla).


@dataclass(frozen=True, slots=True)
class Parte:
    """Qué trozo de la lista completa se pide: filas con ``i >= desde`` (y ``v == vigencia`` si se indica), las primeras
    ``limite``."""

    vigencia: int | None
    desde: int
    limite: int


def recortar(radicados: Radicados, parte: Parte) -> Radicados:
    """La parte de la lista completa (camino fila por fila; referencia de ``radicados_en_json`` con una parte)."""
    filas = [
        r
        for r in radicados.filas
        if not r.regApp and r.i >= parte.desde and (parte.vigencia is None or r.v == parte.vigencia)
    ]
    filas = filas[: parte.limite]
    return Radicados(filas=filas, corte=fecha_de_corte(filas), hoy=radicados.hoy)


# --- Carga del Excel de control ---------------------------------------------------------------------------------------


@dataclass(frozen=True, slots=True)
class FilaCarga:
    """Una fila que se envía a ``cargar_historico`` (``16:71-75``; ``FilaHistorico``, ``lectura.ts:397-419``)."""

    vigencia: int
    hoja_excel: str
    radicacion_ente: str | None
    ente: str | None
    orfeo_entrada: str | None
    fecha_recibo: date | None
    organismo: str
    tipo_organismo: str
    asunto: str | None
    termino_dias_habiles: int | None
    fecha_maxima: date | None
    orfeo_respuesta: str | None
    fecha_respuesta: date | None
    respondio: str
    tardia: str
    oportunidad: str
    retraso_dias_habiles: int | None
    dias_habiles_responder: int | None
    estado_excel: str | None
    observaciones: str | None
    fila_excel: int


@dataclass(frozen=True, slots=True)
class Carga:
    """Lo que recibe ``cargar_historico`` (``contratos/index.ts:165-170``)."""

    vigencias: list[int]
    archivos: list[str]
    corte: str
    filas: list[FilaCarga]


@dataclass(frozen=True, slots=True)
class ResultadoCarga:
    """Lo que devuelve ``cargar_historico`` (``16:117-120``); ``ResultadoCargaExcel`` de la 3.0 (``contratos:173-180``)
    más el conteo por oportunidad antes y después que la base también devuelve."""

    registros: int
    abiertos_nuevos: int
    abiertos_retirados: int
    abiertos_conservados_con_escalamiento: int
    respuestas_app_sin_caso: int
    antes: dict[str, int]
    despues: dict[str, int]


def carga_como_json(carga: Carga) -> dict[str, object]:
    """El parámetro ``p`` de ``cargar_historico``: las fechas en ``AAAA-MM-DD`` (``16:71-75`` las lee como ``date``)."""

    def fecha(d: date | None) -> str | None:
        return d.isoformat() if d is not None else None

    return {
        "vigencias": list(carga.vigencias),
        "archivos": list(carga.archivos),
        "corte": carga.corte,
        "filas": [
            {
                "vigencia": f.vigencia,
                "hoja_excel": f.hoja_excel,
                "radicacion_ente": f.radicacion_ente,
                "ente": f.ente,
                "orfeo_entrada": f.orfeo_entrada,
                "fecha_recibo": fecha(f.fecha_recibo),
                "organismo": f.organismo,
                "tipo_organismo": f.tipo_organismo,
                "asunto": f.asunto,
                "termino_dias_habiles": f.termino_dias_habiles,
                "fecha_maxima": fecha(f.fecha_maxima),
                "orfeo_respuesta": f.orfeo_respuesta,
                "fecha_respuesta": fecha(f.fecha_respuesta),
                "respondio": f.respondio,
                "tardia": f.tardia,
                "oportunidad": f.oportunidad,
                "retraso_dias_habiles": f.retraso_dias_habiles,
                "dias_habiles_responder": f.dias_habiles_responder,
                "estado_excel": f.estado_excel,
                "observaciones": f.observaciones,
                "fila_excel": f.fila_excel,
            }
            for f in carga.filas
        ],
    }


def _entero(valor: object) -> int:
    return valor if isinstance(valor, int) else 0


def resultado_desde_json(datos: dict[str, object]) -> ResultadoCarga:
    """Lee el ``jsonb`` que devuelve ``cargar_historico`` (``16:117-120``)."""

    def conteo(clave: str) -> dict[str, int]:
        valor = datos.get(clave)
        return {str(k): _entero(v) for k, v in valor.items()} if isinstance(valor, dict) else {}

    return ResultadoCarga(
        registros=_entero(datos.get("registros")),
        abiertos_nuevos=_entero(datos.get("abiertos_nuevos")),
        abiertos_retirados=_entero(datos.get("abiertos_retirados")),
        abiertos_conservados_con_escalamiento=_entero(datos.get("abiertos_conservados_con_escalamiento")),
        respuestas_app_sin_caso=_entero(datos.get("respuestas_app_sin_caso")),
        antes=conteo("antes"),
        despues=conteo("despues"),
    )


class RepositorioHistorico(Protocol):
    """Lo que el caso de uso necesita de la base; la implementación actúa SIEMPRE como el usuario de la sesión."""

    async def leer(self) -> tuple[list[FilaHistoricoBd], list[CierreApp], DatosApp]: ...

    async def leer_json(self, conocida: str | None) -> tuple[ListaJson | None, list[CierreApp], DatosApp, str]: ...

    async def leer_json_parte(self, parte: Parte) -> tuple[ListaJson, list[CierreApp], DatosApp]: ...

    async def cargar(self, carga: Carga) -> ResultadoCarga: ...
