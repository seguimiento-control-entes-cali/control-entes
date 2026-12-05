"""Lista blanca del SQL que el código de la aplicación puede mandar a la base (B-22b, ronda 2 del 2-dic-2026).

Por qué existe. El rol ``ce_app`` no puede nada por sí mismo; el backend actúa como el usuario con ``set local role``
(``core/contexto_bd.py``). La ronda 1 vigilaba el SQL con una LISTA NEGRA (palabras prohibidas) y el segundo
validador la rompió con funciones que ejecutan SQL dentro de otra consulta (``query_to_xml``, ``ts_stat``), con
``alter role ... set``, con ``commit and chain``, con funciones y tipos temporales... Una lista negra siempre deja una
forma sin nombrar. Esta lista es BLANCA: todo lo que no esté permitido expresamente se rechaza.

Las cinco reglas (se aplican por texto SQL ya partido en componentes; ver ``tokenizar``):

1. Una sola sentencia por consulta: ningún ``;`` salvo uno final opcional.
2. La primera palabra (sin comentarios) es ``select``, ``insert``, ``update``, ``delete`` o ``with``. Nada de ``set``,
   ``reset``, ``create``, ``alter``, ``do``, ``begin``, ``commit``, ``end``, ``abort``, ``discard``, ``prepare``,
   ``listen``, ``copy``, ``call``, ``savepoint``... Además ``into`` solo después de ``insert`` (``select ... into`` crea
   una tabla) y ``merge`` no se usa.
3. Toda llamada ``nombre(`` (con o sin esquema) debe estar en ``FUNCIONES_PERMITIDAS`` (funciones inocuas de
   PostgreSQL), ``FUNCIONES_PUBLIC`` (funciones de ``public`` que la app llama, según ``docs/backend/INVENTARIO.md``)
   o ``FUNCIONES_CON_ESQUEMA`` (solo ``auth.uid``, que únicamente lee el usuario de la transacción).
   Las formas de la sintaxis SQL que llevan paréntesis se dividen en dos (ronda 5, observación O-1):
   ``PALABRAS_CON_PARENTESIS`` son palabras que PostgreSQL no admite como nombre de función (``in (``, ``values (``,
   ``from (``...; reservadas o de nombre de columna, comprobado contra ``pg_get_keywords()``) y valen en cualquier
   lugar. ``PALABRAS_CON_PARENTESIS_EN_CONTEXTO`` (``like``, ``ilike``, ``join``, ``over``, ``filter``, ``overlaps``,
   ``by``, ``conflict``, ``materialized``, ``set``) SÍ pueden ser una función (``select like('a', 'a')`` la llama; una
   función propia o de una extensión con ese nombre también) y solo se aceptan en su lugar de la sintaxis
   (``CONTEXTOS_DE_SINTAXIS``). Se aceptan además el nombre de un alias o de un tipo justo después de ``as`` o ``::``,
   la lista de columnas de un ``insert into tabla (...)`` y la de una CTE ``with c(a, b) as (...)`` (que declara ``c``,
   no la llama; ver ``_es_cte_con_columnas``).
4. Sin identificadores entre comillas dobles ni cadenas ``U&``, ``E'...'`` (sus escapes cambian lo que dice el texto);
   ninguna palabra que empiece por ``pg_`` ni ``information_schema``; y ninguna mención (ni dentro de cadenas) de
   ``pg_temp``, ``set_config``, ``request.jwt``, ``pm.interno`` ni ``role``.
5. (La regla 5, «las cadenas SQL son literales», la vigila el candado de código ``tests/unit/test_candados_sql.py``
   sobre el árbol sintáctico de Python; este módulo solo revisa el texto que le llega.)

6. (Ronda 3) Dos cadenas de texto seguidas, separadas solo por espacios o comentarios, se rechazan: PostgreSQL las une
   en una sola cuando hay un salto de línea entre ellas (``'p'`` + salto + ``'g_authid'`` es ``'pg_authid'``) y las
   menciones prohibidas (regla 4) se buscan en cada cadena por separado.
7. (Ronda 3 y 4) NOTACIÓN DE ATRIBUTO, por lista blanca. En PostgreSQL ``x.nombre`` llama a la función ``nombre(x)``
   cuando ``x`` no tiene una columna con ese nombre, SIN paréntesis y para CUALQUIER función de un solo argumento
   (``t.row_to_json``, ``(expr).ts_stat``, ``$1.ts_stat``, ``(array[t])[1].to_json``, ``(0::oid).lo_create``...):
   se salta la regla 3, y ``ts_stat(text)`` ejecuta el SQL que recibe. La ronda 3 la cerró con una lista negra de 17
   funciones y el validador la rompió el mismo día con ``(expr).ts_stat``. Ahora cada ``.`` debe cumplir TODO esto:

   * lo anterior es una palabra (alias o esquema): un ``.`` tras ``)``, ``]``, un parámetro ``$n``, una cadena o un
     número se rechaza (así la notación de atributo no puede aplicarse a una expresión). La única excepción es ``.*``;
   * lo que sigue al punto es una palabra (o ``*``);
   * si esa palabra va seguida de ``(`` es una llamada ``esquema.función(...)`` y la decide la regla 3;
   * si no, la palabra debe ser el nombre de una COLUMNA conocida (``COLUMNAS_CONOCIDAS``, que sale de
     ``core/esquema_conocido.py``, generado de ``supabase/huella_esquema.json``) o, cuando lo anterior es ``public``,
     el nombre de una tabla o vista conocida (``RELACIONES``). Con esa lista, ``algo.nombre`` solo puede llegar a una
     función si una columna se llama igual que ella Y el alias no tiene esa columna (si la tiene, PostgreSQL usa la
     columna; verificado con ``select t.to_json from (select 1 as to_json) t``). Ese riesgo restante lo vigila una
     prueba contra PostgreSQL (``tests/integracion/test_esquema_conocido_en_bd.py``): toda función de un argumento
     que se llame como una columna conocida debe ser INMUTABLE, no ``security definer`` y estar en la lista explícita
     de coincidencias revisadas (hoy solo ``path`` y ``sha256``). Funciones de extensiones de Supabase (pgTAP trae
     ``ok`` e ``is``; ``ok`` es una columna conocida) y su ``search_path``: POR VERIFICAR (P-20 en
     ``docs/backend/PREGUNTAS_ABIERTAS.md``).

   LÍMITE (a propósito): no se admiten columnas de subconsultas, CTE ni alias que no existan en el esquema
   (``select t.total from (select count(*) as total ...) t`` se rechaza) ni la selección de un campo de una expresión
   (``(f(x)).campo``).

   CÓMO ESCRIBIR LAS COLUMNAS CALCULADAS (ronda 5, observación O-5): NO se califican. Un nombre sin alias delante
   (``total``) nunca es una llamada a función: o es una columna o es un error. Se les da un nombre propio con ``as``
   y se usan sin el alias de la subconsulta o CTE:

   * ``select cuantos from (select count(*) as cuantos from public.entes) x`` (no ``x.cuantos``);
   * ``with c(ente, n) as (select ente_id, count(*) from public.requerimientos group by 1) select ente, n from c``;
   * ``select vencidos from (select count(*) filter (where r.dias_restantes < 0) as vencidos from ...) s``;
   * si dos subconsultas calculan algo parecido, nombres distintos (``n_a``, ``n_b``) en lugar de ``a.n`` y ``b.n``;
   * las columnas del esquema (``e.nombre``) y las de una función de ``public`` en el ``from`` (``s.ok``) sí se
     califican. Si de verdad hace falta calificar un nombre calculado, se agrega a ``COLUMNAS_ADICIONALES`` con revisión
     y prueba.

Alcance y límites (modelo de amenaza, ``docs/backend/DISENO_BACKEND.md`` sección 13): el usuario final NUNCA controla
texto SQL (siempre va por parámetros ``$1``, ``$2``...). Estas reglas protegen contra ERRORES y descuidos del propio
código del backend (una consulta armada con texto, una función que se cuela por un camino que nadie revisó). NO
protegen contra código malicioso: quien ejecuta Python dentro del backend con la credencial de ``ce_app`` puede
suplantar a cualquier usuario sin pasar por aquí. Contra código malicioso valen la revisión de cada PR, las
dependencias fijadas por huella (``uv.lock``), los permisos mínimos de ``ce_app`` (``supabase/37_rol_aplicacion.sql``) y
la RLS. Un analizador de texto no sustituye a PostgreSQL: por eso se rechaza ante la duda (una cadena con barra
invertida, un ``$`` raro, un comentario sin cerrar...) y la barrera real sigue siendo la base (rol sin permisos, RLS,
verificación de identidad al empezar y antes de confirmar, ``DISCARD ALL`` al devolver la conexión). Si un módulo
necesita algo que esta lista rechaza, se agrega aquí con revisión y su prueba; no se esquiva.

Consultas recursivas costosas: una CTE ``with recursive`` sin fin o que duplica texto PASA la lista blanca (es SQL
válido y no cambia la identidad). La barrera es ``statement_timeout`` (``TIMEOUT_SENTENCIA_MS`` en
``core/contexto_bd.py``, 8 segundos por defecto, local a cada transacción): el validador comprobó que corta una CTE sin
fin a los 3 segundos pedidos. La memoria de una sola sentencia la limita PostgreSQL, no este módulo.
"""

from __future__ import annotations

import re
from collections.abc import Callable
from dataclasses import dataclass
from typing import Final

from control_entes.core.esquema_conocido import COLUMNAS_CONOCIDAS, RELACIONES

# --- Qué se permite -------------------------------------------------------------------------------------------------
PRIMERAS_PALABRAS: Final = frozenset({"select", "insert", "update", "delete", "with"})

# Funciones de public que la app llama (INVENTARIO §3.1 y §3.2). Se aceptan sin esquema y como ``public.nombre``.
# No están: ``respaldo_lote`` (solo service_role), ``auth.*`` (el usuario lo fija core/contexto_bd.py), ``pm_interno``
# ni las funciones de disparador. Una prueba comprueba que cada nombre existe en ``supabase/*.sql``.
FUNCIONES_PUBLIC: Final = frozenset(
    {
        "current_rol",
        "current_dep",
        "current_dep_name",
        "org_oficial",
        "org_key",
        "hoy_colombia",
        "fecha_colombia",
        "cerrar_requerimiento",
        "escalar_requerimiento",
        "verificar_cadena_auditoria",
        "cargar_historico",
        "sembrar_desde_historico",
        "registrar_error_app",
        "pm_reportar_avance",
        "pm_revisar_avance",
        "pm_importar",
        "pm_eliminar_plan",
        "pm_resolver_prorroga",
        "pm_papelera",
        "pm_restaurar",
        "pm_enviar_formulacion",
        "pm_revisar_formulacion",
        "pm_marcar_sia",
        "pm_buscar_informe",
    }
)

# Funciones de otros esquemas (``esquema.nombre``) que se permiten. ``auth.uid()`` solo LEE el usuario de la
# transacción (el que fijó core/contexto_bd.py); no hay ninguna otra función de ``auth`` en la lista.
FUNCIONES_CON_ESQUEMA: Final = frozenset({"auth.uid"})

# Conjunto mínimo de funciones de PostgreSQL sin efectos (agregados, texto, fechas, JSON). Se agrega UNA por UNA cuando
# un módulo la necesita. Quedan fuera a propósito: set_config, current_setting, query_to_xml, ts_stat, lo_*, pg_*,
# nextval, generate_series (consumo de recursos) y cualquier función que ejecute SQL, lea archivos o cambie la sesión.
FUNCIONES_PERMITIDAS: Final = frozenset(
    {
        "count",
        "sum",
        "min",
        "max",
        "avg",
        "bool_and",
        "bool_or",
        "array_agg",
        "string_agg",
        "jsonb_agg",
        "jsonb_build_object",
        "to_jsonb",
        "coalesce",
        "nullif",
        "greatest",
        "least",
        "lower",
        "upper",
        "length",
        "char_length",
        "trim",
        "btrim",
        "ltrim",
        "rtrim",
        "substr",
        "substring",
        "position",
        "overlay",
        "replace",
        "split_part",
        "left",
        "right",
        "concat",
        "concat_ws",
        "abs",
        "round",
        "trunc",
        "ceil",
        "floor",
        "now",
        "date_trunc",
        "extract",
        "make_date",
        "age",
        "to_char",
        "cast",
        "unnest",
        "array_length",
        "cardinality",
        "row_number",
        "rank",
        "dense_rank",
        "gen_random_uuid",
    }
)

# Palabras de la sintaxis SQL que van seguidas de «(» y que PostgreSQL NO admite como nombre de función: son palabras
# «reservadas» o «de nombre de columna» (``pg_get_keywords()``: ``catcode`` R o C; sin comillas, que se prohíben, no
# hay forma de nombrar una función así). Valen en cualquier lugar. Una prueba contra PostgreSQL comprueba que cada una
# es R o C y que, aunque exista una función con su nombre, ``select palabra(1)`` no la llama.
# «for» entra por ``collation for (x)``, ``substring(x from 1 for (n))`` y ``overlay(... for (n))``.
PALABRAS_CON_PARENTESIS: Final = frozenset(
    {
        "select",
        "from",
        "where",
        "and",
        "or",
        "not",
        "in",
        "exists",
        "any",
        "all",
        "some",
        "values",
        "on",
        "using",
        "group",
        "having",
        "returning",
        "lateral",
        "case",
        "when",
        "then",
        "else",
        "between",
        "distinct",
        "union",
        "intersect",
        "except",
        "limit",
        "offset",
        "with",
        "array",
        "row",
        "order",
        "as",
        "for",
    }
)

# Palabras con forma de sintaxis ``palabra (`` que PostgreSQL SÍ admite como nombre de función (``catcode`` U, no
# reservada, o T, «reservada pero puede ser función»): ``select like('a', 'a')`` la llama, y también lo haría una
# función propia o de una extensión con ese nombre (``is`` de pgTAP, por verificar en Supabase). Cada una solo se acepta
# en su lugar de la sintaxis (``CONTEXTOS_DE_SINTAXIS``, más abajo): ``over``/``filter``/``overlaps`` tras «)»; ``by``
# tras ``group``/``order``/``partition``; ``conflict`` tras ``on``; ``materialized`` tras ``as``/``not``; ``join`` tras
# una palabra de unión, un nombre o «)»; ``like``/``ilike`` tras una expresión (operador) y ``set`` en un
# ``update ... set (a, b) = ...``. ``partition`` e ``is`` ya no se aceptan en ningún lugar: no hay forma de sintaxis
# permitida que los lleve seguidos de «(». (Ronda 5, observación O-1 del validador de la ronda 4.)

# Palabras tras las cuales NO termina una expresión: las reservadas, «tipo-función» y de nombre de columna de PostgreSQL
# 17 (``pg_get_keywords()``, catcode R, T o C) que no son un valor (``null``, ``current_user``...) ni un tipo
# (``varchar``...), más ``PALABRAS_DE_CLAUSULA_NO_RESERVADAS``. Sirven para saber si ``like (`` o ``join (`` vienen
# tras una expresión o un nombre (forma de operador o de unión) o tras algo que pide una expresión (llamada a
# función). Una prueba contra ``pg_get_keywords()`` comprueba la lista; ante la duda se RECHAZA (una falsa alarma no
# abre nada).
PALABRAS_DE_CLAUSULA_NO_RESERVADAS: Final = frozenset(
    {
        "by",
        "conflict",
        "escape",
        "filter",
        "groups",
        "materialized",
        "nothing",
        "ordinality",
        "over",
        "partition",
        "range",
        "recursive",
        "rows",
        "set",
        "share",
        "update",
        "within",
        "zone",
    }
)
PALABRAS_QUE_NO_TERMINAN_UNA_EXPRESION: Final = (
    frozenset(
        {
            "all",
            "analyse",
            "analyze",
            "and",
            "any",
            "array",
            "as",
            "asc",
            "asymmetric",
            "authorization",
            "between",
            "binary",
            "both",
            "case",
            "cast",
            "check",
            "coalesce",
            "collate",
            "collation",
            "column",
            "concurrently",
            "constraint",
            "create",
            "cross",
            "default",
            "deferrable",
            "desc",
            "distinct",
            "do",
            "else",
            "except",
            "exists",
            "extract",
            "fetch",
            "for",
            "foreign",
            "freeze",
            "from",
            "full",
            "grant",
            "greatest",
            "group",
            "grouping",
            "having",
            "ilike",
            "in",
            "initially",
            "inner",
            "inout",
            "intersect",
            "into",
            "is",
            "isnull",
            "join",
            "json_array",
            "json_arrayagg",
            "json_exists",
            "json_object",
            "json_objectagg",
            "json_query",
            "json_scalar",
            "json_serialize",
            "json_table",
            "json_value",
            "lateral",
            "leading",
            "least",
            "left",
            "like",
            "limit",
            "merge_action",
            "natural",
            "none",
            "normalize",
            "not",
            "notnull",
            "nullif",
            "offset",
            "on",
            "only",
            "or",
            "order",
            "out",
            "outer",
            "overlaps",
            "overlay",
            "placing",
            "position",
            "primary",
            "references",
            "returning",
            "right",
            "row",
            "select",
            "setof",
            "similar",
            "some",
            "substring",
            "symmetric",
            "table",
            "tablesample",
            "then",
            "to",
            "trailing",
            "treat",
            "trim",
            "union",
            "unique",
            "using",
            "values",
            "variadic",
            "verbose",
            "when",
            "where",
            "window",
            "with",
            "xmlattributes",
            "xmlconcat",
            "xmlelement",
            "xmlexists",
            "xmlforest",
            "xmlnamespaces",
            "xmlparse",
            "xmlpi",
            "xmlroot",
            "xmlserialize",
            "xmltable",
        }
    )
    | PALABRAS_DE_CLAUSULA_NO_RESERVADAS
)

# Nombres que pueden ir tras un punto (``alias.nombre``) además de las columnas del esquema (regla 7): columnas de
# subconsultas o CTE que el código de un módulo defina con ``as``. VACÍO a propósito. Agregar uno exige revisión y pasa
# por ``tests/integracion/test_esquema_conocido_en_bd.py``, que comprueba que ninguna función de PostgreSQL de un solo
# argumento con ese nombre tenga efectos (volátil o ``security definer``).
COLUMNAS_ADICIONALES: Final[frozenset[str]] = frozenset()
_NOMBRES_TRAS_UN_PUNTO: Final = COLUMNAS_CONOCIDAS | COLUMNAS_ADICIONALES

# Menciones prohibidas, también dentro de cadenas de texto (regla 4).
MENCIONES_PROHIBIDAS: Final = re.compile(
    r"pg_temp|set_config|request\s*\.\s*jwt|pm\s*\.\s*interno|\brole\b|information_schema|\bpg_[a-z0-9_]*",
    re.IGNORECASE,
)

_LETRA_INICIAL = "A-Za-z_\u0080-\U0010ffff"
_LETRA = "A-Za-z0-9_$\u0080-\U0010ffff"
_PALABRA = re.compile(f"[{_LETRA_INICIAL}][{_LETRA}]*")
_NUMERO = re.compile(r"(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?")
_PARAMETRO = re.compile(r"\$\d+")
_ETIQUETA_DOLAR = re.compile(f"\\$(?:[{_LETRA_INICIAL}][A-Za-z0-9_\u0080-\U0010ffff]*)?\\$")
_PREFIJOS_DE_CADENA = frozenset({"b", "x", "n"})
# Los únicos espacios que PostgreSQL reconoce. Los demás (p. ej. U+00A0) son letras de identificador para PostgreSQL: si
# Python los tomara por espacios, el analizador leería un texto distinto del que ejecuta la base.
_ESPACIOS = frozenset(" \t\n\r\f\v")


class SqlNoAnalizable(Exception):
    """El texto tiene algo que este analizador no sabe leer con seguridad (comentario o cadena sin cerrar...)."""


@dataclass(frozen=True, slots=True)
class Token:
    """Un componente del SQL: ``palabra``, ``texto`` (cadena), ``numero``, ``parametro`` o ``simbolo``."""

    tipo: str
    valor: str


def tokenizar(sql: str) -> list[Token]:
    """Parte el SQL en componentes quitando comentarios y espacios (un comentario separa palabras igual que un espacio).

    Entiende: comentarios ``--`` y ``/* */`` (anidados, como PostgreSQL), cadenas ``'...'`` (con ``''``), cadenas entre
    dólares ``$$...$$`` y ``$etiqueta$...$etiqueta$``, parámetros ``$1`` y palabras (con letras no ASCII y ``$``
    dentro). Lo que no se permite en absoluto (identificadores entre comillas dobles, ``U&``, ``E'...'`` y barras
    invertidas en una cadena) se devuelve como un token de tipo ``prohibido`` para que ``revisar_sql`` informe el
    motivo.
    """
    tokens: list[Token] = []
    i, n = 0, len(sql)
    while i < n:
        c = sql[i]
        if c in _ESPACIOS:
            i += 1
        elif sql.startswith("--", i):
            fin = i
            while fin < n and sql[fin] not in "\r\n":
                fin += 1
            i = fin
        elif sql.startswith("/*", i):
            i = _fin_de_comentario(sql, i)
        elif c == "'":
            i = _leer_cadena(sql, i, tokens)
        elif c == '"':
            tokens.append(Token("prohibido", 'identificador entre comillas dobles ("...")'))
            return tokens  # no se sigue: el resto ya no se puede leer con seguridad
        elif c == "$":
            i = _leer_dolar(sql, i, tokens)
        elif (palabra := _PALABRA.match(sql, i)) is not None:
            texto = palabra.group()
            i = palabra.end()
            sigue = sql[i : i + 2]
            if texto.lower() == "u" and sigue in ("&'", '&"'):
                tokens.append(Token("prohibido", "cadena o identificador U&"))
                return tokens
            if texto.lower() == "e" and sigue[:1] == "'":
                tokens.append(Token("prohibido", "cadena E'...' (sus escapes cambian el texto)"))
                return tokens
            if texto.lower() in _PREFIJOS_DE_CADENA and sigue[:1] == "'":
                continue  # B'0101', X'1F', N'texto': el prefijo no es una palabra; sigue la cadena
            tokens.append(Token("palabra", texto))
        elif (numero := _NUMERO.match(sql, i)) is not None:
            tokens.append(Token("numero", numero.group()))
            i = numero.end()
        elif sql.startswith("::", i):
            tokens.append(Token("simbolo", "::"))
            i += 2
        else:
            tokens.append(Token("simbolo", c))
            i += 1
    return tokens


def _fin_de_comentario(sql: str, i: int) -> int:
    profundidad = 0
    n = len(sql)
    while i < n:
        if sql.startswith("/*", i):
            profundidad += 1
            i += 2
        elif sql.startswith("*/", i):
            profundidad -= 1
            i += 2
            if profundidad == 0:
                return i
        else:
            i += 1
    raise SqlNoAnalizable("comentario /* sin cerrar")


def _leer_cadena(sql: str, i: int, tokens: list[Token]) -> int:
    n = len(sql)
    partes: list[str] = []
    i += 1
    while i < n:
        if sql[i] == "'":
            if sql[i : i + 2] == "''":
                partes.append("'")
                i += 2
                continue
            texto = "".join(partes)
            if "\\" in texto:
                # con standard_conforming_strings apagado la barra invertida sería un escape: se rechaza siempre
                tokens.append(Token("prohibido", "barra invertida dentro de una cadena (use parámetros)"))
            else:
                tokens.append(Token("texto", texto))
            return i + 1
        partes.append(sql[i])
        i += 1
    raise SqlNoAnalizable("cadena sin cerrar")


def _leer_dolar(sql: str, i: int, tokens: list[Token]) -> int:
    parametro = _PARAMETRO.match(sql, i)
    if parametro is not None:
        tokens.append(Token("parametro", parametro.group()))
        return parametro.end()
    etiqueta = _ETIQUETA_DOLAR.match(sql, i)
    if etiqueta is None:
        raise SqlNoAnalizable("«$» que no es un parámetro ni una cadena entre dólares")
    marca = etiqueta.group()
    fin = sql.find(marca, etiqueta.end())
    if fin < 0:
        raise SqlNoAnalizable("cadena entre dólares sin cerrar")
    tokens.append(Token("texto", sql[etiqueta.end() : fin]))
    return fin + len(marca)


def _cadena_calificada_hacia_atras(tokens: list[Token], i: int) -> tuple[int, str | None]:
    """Para el token ``palabra`` en ``i`` devuelve (índice de inicio, esquema) si va como ``esquema.nombre``."""
    if i >= 2 and tokens[i - 1].valor == "." and tokens[i - 1].tipo == "simbolo" and tokens[i - 2].tipo == "palabra":
        if i >= 4 and tokens[i - 3].valor == "." and tokens[i - 3].tipo == "simbolo":
            return i - 4, "?"  # tres partes: no se admite
        return i - 2, tokens[i - 2].valor.lower()
    return i, None


def revisar_sql(sql: str, *, solo_una_sentencia: bool = False) -> list[str]:
    """Devuelve los motivos por los que el texto NO pasa la lista blanca (lista vacía = pasa).

    ``solo_una_sentencia=True`` aplica únicamente la regla 1 (y que el texto se pueda leer): es lo que se exige a
    ``core/bd.py`` y ``core/contexto_bd.py``, que por diseño ejecutan SQL propio (``set_config``, ``discard all``...).
    """
    try:
        tokens = tokenizar(sql)
    except SqlNoAnalizable as exc:
        return [f"no se puede analizar el SQL: {exc}"]
    problemas: list[str] = []
    prohibido = next((t for t in tokens if t.tipo == "prohibido"), None)
    if prohibido is not None:
        return [f"prohibido: {prohibido.valor}"]
    if not tokens:
        return ["consulta vacía"]

    # Regla 1: una sola sentencia
    for k, t in enumerate(tokens):
        if t.tipo == "simbolo" and t.valor == ";" and k != len(tokens) - 1:
            problemas.append("más de una sentencia (un «;» antes del final)")
            break
    if solo_una_sentencia:
        return problemas
    cuerpo = tokens[:-1] if tokens[-1].valor == ";" and tokens[-1].tipo == "simbolo" else tokens

    # Regla 2: primera palabra
    primero = cuerpo[0] if cuerpo else tokens[0]
    if primero.tipo != "palabra" or primero.valor.lower() not in PRIMERAS_PALABRAS:
        problemas.append(
            f"la sentencia debe empezar por select, insert, update, delete o with (empieza por «{primero.valor}»)"
        )
    for k, t in enumerate(cuerpo):
        if t.tipo != "palabra":
            continue
        palabra = t.valor.lower()
        if palabra == "into" and not (
            k > 0 and cuerpo[k - 1].tipo == "palabra" and cuerpo[k - 1].valor.lower() == "insert"
        ):
            problemas.append("«into» solo se admite después de «insert» (select ... into crea una tabla)")
        elif palabra == "merge":
            problemas.append("«merge» no está permitido")

    # Regla 4: menciones, comillas y esquemas del sistema (en palabras y dentro de cadenas)
    for t in cuerpo:
        if t.tipo in ("palabra", "texto"):
            hallada = MENCIONES_PROHIBIDAS.search(t.valor)
            if hallada is not None:
                problemas.append(f"mención prohibida: «{hallada.group().strip()}»")

    for k in range(len(cuerpo) - 2):
        a, punto, b = cuerpo[k], cuerpo[k + 1], cuerpo[k + 2]
        nombre_compuesto = (a.valor.lower(), b.valor.lower())
        if (
            punto.tipo == "simbolo"
            and punto.valor == "."
            and a.tipo == b.tipo == "palabra"
            and nombre_compuesto in {("request", "jwt"), ("pm", "interno")}
        ):
            problemas.append(f"mención prohibida: «{a.valor}.{b.valor}»")

    # Regla 6: dos cadenas seguidas (PostgreSQL las une si hay un salto de línea entre ellas)
    for k in range(len(cuerpo) - 1):
        if cuerpo[k].tipo == "texto" and cuerpo[k + 1].tipo == "texto":
            problemas.append("dos cadenas de texto seguidas (PostgreSQL las une en una sola)")
            break

    # Regla 7: notación de atributo (``x.nombre`` puede ser una llamada ``nombre(x)``): lista blanca de columnas
    problemas += _problemas_de_notacion_de_atributo(cuerpo)

    # Regla 3: llamadas a función
    for k, t in enumerate(cuerpo):
        if t.tipo != "palabra" or k + 1 >= len(cuerpo) or cuerpo[k + 1].valor != "(" or cuerpo[k + 1].tipo != "simbolo":
            continue
        problema = _problema_de_llamada(cuerpo, k)
        if problema is not None:
            problemas.append(problema)
    return sorted(set(problemas))


def _es_simbolo(token: Token | None, valor: str) -> bool:
    return token is not None and token.tipo == "simbolo" and token.valor == valor


def _es_palabra(token: Token | None, *valores: str) -> bool:
    return token is not None and token.tipo == "palabra" and token.valor.lower() in valores


def _termina_una_expresion(token: Token | None) -> bool:
    """¿Puede ``token`` ser el último componente de una expresión o de un nombre (columna, alias, tabla, tipo)?

    Cierto para un parámetro, una cadena, un número, «)», «]» y una palabra que no está en
    ``PALABRAS_QUE_NO_TERMINAN_UNA_EXPRESION``. Tras algo que termina una expresión, ``like (`` es el operador y
    ``join (`` es una unión; tras algo que NO la termina (``select``, ``where``, «,», «(», un operador...) la misma
    palabra con paréntesis es una llamada a función."""
    if token is None:
        return False
    if token.tipo in ("parametro", "texto", "numero"):
        return True
    if token.tipo == "simbolo":
        return token.valor in (")", "]")
    return token.tipo == "palabra" and token.valor.lower() not in PALABRAS_QUE_NO_TERMINAN_UNA_EXPRESION


def _anterior(tokens: list[Token], k: int, atras: int = 1) -> Token | None:
    return tokens[k - atras] if k - atras >= 0 else None


def _contexto_tras_parentesis(tokens: list[Token], k: int) -> bool:
    """``count(*) over (...)``, ``count(*) filter (where ...)``, ``(a, b) overlaps (c, d)``: la palabra va tras «)»."""
    return _es_simbolo(_anterior(tokens, k), ")")


def _contexto_by(tokens: list[Token], k: int) -> bool:
    """``group by (...)``, ``order by (...)`` y ``partition by (...)``."""
    return _es_palabra(_anterior(tokens, k), "group", "order", "partition")


def _contexto_conflict(tokens: list[Token], k: int) -> bool:
    """``insert ... on conflict (columnas)``."""
    return _es_palabra(_anterior(tokens, k), "on")


def _contexto_materialized(tokens: list[Token], k: int) -> bool:
    """``with c as materialized (...)`` y ``with c as not materialized (...)``; ``select not materialized(1)`` es una
    llamada."""
    anterior = _anterior(tokens, k)
    if _es_palabra(anterior, "not"):
        return _es_palabra(_anterior(tokens, k, 2), "as")
    return _es_palabra(anterior, "as")


PALABRAS_DE_UNION: Final = frozenset({"inner", "left", "right", "full", "outer", "cross", "natural"})


def _contexto_join(tokens: list[Token], k: int) -> bool:
    """``left join (select ...) x``, ``from t x join (...)``, ``from (select ...) q join (...)``: tras una palabra de
    unión o tras un nombre, un alias o «)». Con ``select``, ``where``, «,», un operador... delante es una llamada."""
    anterior = _anterior(tokens, k)
    return _es_palabra(anterior, *PALABRAS_DE_UNION) or _termina_una_expresion(anterior)


def _contexto_like(tokens: list[Token], k: int) -> bool:
    """``x like ($1)``, ``x not like ($1)``, ``x ilike (...)``: la palabra va tras una expresión (operador). ``not``
    solo vale si ANTES de él hay una expresión: ``select not like('a','a')`` es una llamada."""
    anterior = _anterior(tokens, k)
    if _es_palabra(anterior, "not"):
        anterior = _anterior(tokens, k, 2)
    return _termina_una_expresion(anterior)


def _contexto_set(tokens: list[Token], k: int) -> bool:
    """``update [only] tabla [[as] alias] set (a, b) = (...)`` y ``... on conflict ... do update set (a, b) = ...``.

    Se mira la estructura: desde el ``update`` más cercano hasta la palabra solo puede haber el nombre de la tabla
    (con esquema) y un alias. Cualquier otra cosa (``select set(1)``, ``update t set a = 1, set(2)``...) es una
    llamada."""
    if _es_palabra(_anterior(tokens, k), "update") and _es_palabra(_anterior(tokens, k, 2), "do"):
        return True
    inicio = next((i for i in range(k - 1, -1, -1) if _es_palabra(tokens[i], "update")), None)
    if inicio is None:
        return False
    resto = tokens[inicio + 1 : k]
    i = 1 if resto and _es_palabra(resto[0], "only") else 0

    def es_nombre(j: int) -> bool:
        return j < len(resto) and resto[j].tipo == "palabra" and _termina_una_expresion(resto[j])

    if not es_nombre(i):
        return False
    i += 1
    if i < len(resto) and _es_simbolo(resto[i], "."):
        if not es_nombre(i + 1):
            return False
        i += 2
    if i < len(resto) and _es_palabra(resto[i], "as"):
        if not es_nombre(i + 1):
            return False
        i += 2
    elif es_nombre(i):
        i += 1
    return i == len(resto)


# Palabra -> función que decide si ``palabra (`` está en su lugar de la sintaxis (ver ``PALABRAS_CON_PARENTESIS``).
# ``overlaps`` existe como función de ``pg_catalog`` (inmutable o estable, sin ``security definer``: lo comprueba una
# prueba contra PostgreSQL), pero se acepta solo como operador de filas: ``(a, b) overlaps (c, d)``.
CONTEXTOS_DE_SINTAXIS: Final[dict[str, Callable[[list[Token], int], bool]]] = {
    "over": _contexto_tras_parentesis,
    "filter": _contexto_tras_parentesis,
    "overlaps": _contexto_tras_parentesis,
    "by": _contexto_by,
    "conflict": _contexto_conflict,
    "materialized": _contexto_materialized,
    "join": _contexto_join,
    "like": _contexto_like,
    "ilike": _contexto_like,
    "set": _contexto_set,
}
PALABRAS_CON_PARENTESIS_EN_CONTEXTO: Final = frozenset(CONTEXTOS_DE_SINTAXIS)

_SENTENCIAS_PRINCIPALES: Final = frozenset({"select", "insert", "update", "delete", "values", "table", "from"})


def _es_cte_con_columnas(tokens: list[Token], k: int) -> bool:
    """¿``tokens[k]`` es el nombre de una CTE con lista de columnas, ``with c(a, b) as (...)``?

    Eso NO es una llamada: ``c`` se declara ahí y ``a`` y ``b`` son nombres de columna. Para no confundirla con una
    función (``from f(x) as (a int)``, ``select f(x) as t``) se exige TODO esto: la sentencia empieza por ``with``;
    antes de la palabra, a profundidad 0, solo hay palabras, comas y grupos entre paréntesis (la lista de CTE, sin
    ``select``/``insert``/``update``/``delete`` de la consulta principal) y la anterior es ``with``, ``recursive`` o una
    coma; entre los paréntesis solo hay nombres separados por comas; y tras el «)» viene ``as``."""
    if k < 1 or not _es_palabra(tokens[0], "with"):
        return False
    if not (_es_palabra(tokens[k - 1], "with", "recursive") or _es_simbolo(tokens[k - 1], ",")):
        return False
    profundidad = 0
    for t in tokens[1:k]:
        if _es_simbolo(t, "("):
            profundidad += 1
        elif _es_simbolo(t, ")"):
            profundidad -= 1
            if profundidad < 0:
                return False
        elif profundidad == 0:
            if t.tipo == "palabra":
                if t.valor.lower() in _SENTENCIAS_PRINCIPALES:
                    return False
            elif not _es_simbolo(t, ","):
                return False
    if profundidad != 0:
        return False
    j = k + 2  # primer componente tras «(»
    esperando_nombre = True
    while j < len(tokens) and not _es_simbolo(tokens[j], ")"):
        if esperando_nombre != (tokens[j].tipo == "palabra"):
            return False
        if not esperando_nombre and not _es_simbolo(tokens[j], ","):
            return False
        esperando_nombre = not esperando_nombre
        j += 1
    return j > k + 2 and not esperando_nombre and _es_palabra(tokens[j + 1] if j + 1 < len(tokens) else None, "as")


def _problemas_de_notacion_de_atributo(cuerpo: list[Token]) -> list[str]:
    """Regla 7: cada «.» debe ir entre dos palabras y la segunda debe ser una columna o tabla conocida (ver el texto
    inicial del módulo)."""
    problemas: list[str] = []
    for k, t in enumerate(cuerpo):
        if not _es_simbolo(t, "."):
            continue
        antes = cuerpo[k - 1] if k > 0 else None
        despues = cuerpo[k + 1] if k + 1 < len(cuerpo) else None
        if _es_simbolo(despues, "*"):
            continue  # ``t.*`` o ``(f(x)).*``: expande las columnas de una fila, no llama a ninguna función
        if antes is None or antes.tipo != "palabra":
            problemas.append(
                "notación de atributo sobre una expresión (un «)», «]», parámetro, cadena o número antes del"
                " «.»): llama a cualquier función de un argumento sin paréntesis; use un alias de FROM"
            )
            continue
        if despues is None or despues.tipo != "palabra":
            problemas.append(f"un «.» después de «{antes.valor}» que no va seguido de un nombre")
            continue
        if _es_simbolo(cuerpo[k + 2] if k + 2 < len(cuerpo) else None, "("):
            continue  # esquema.función(...): la decide la regla 3
        nombre = despues.valor.lower()
        if nombre in _NOMBRES_TRAS_UN_PUNTO or (antes.valor.lower() == "public" and nombre in RELACIONES):
            continue
        problemas.append(
            f"«{antes.valor}.{despues.valor}»: tras el punto debe ir una columna o tabla conocida del esquema"
            " (si no lo es, PostgreSQL lo toma por una llamada a la función de ese nombre)"
        )
    return problemas


def _problema_de_llamada(tokens: list[Token], k: int) -> str | None:
    nombre = tokens[k].valor.lower()
    inicio, esquema = _cadena_calificada_hacia_atras(tokens, k)
    anterior = tokens[inicio - 1] if inicio > 0 else None
    if esquema is None:
        if nombre in PALABRAS_CON_PARENTESIS:
            return None
        if nombre in CONTEXTOS_DE_SINTAXIS and CONTEXTOS_DE_SINTAXIS[nombre](tokens, k):
            return None  # la palabra está en su lugar de la sintaxis (``count(*) over (...)``, ``x like (...)``...)
        if _es_cte_con_columnas(tokens, k):
            return None  # with c(a, b) as (...): ``c`` se declara, no se llama
        if anterior is not None and anterior.tipo == "simbolo" and anterior.valor == "::":
            return None  # modificador de tipo: x::numeric(10,2)
        if anterior is not None and anterior.tipo == "palabra" and anterior.valor.lower() == "as":
            return None  # alias con columnas (as t(a, b)) o tipo en cast(x as numeric(10,2))
        if anterior is not None and anterior.tipo == "palabra" and anterior.valor.lower() == "into":
            return None  # insert into tabla (columnas)
        if nombre in FUNCIONES_PERMITIDAS or nombre in FUNCIONES_PUBLIC:
            return None
        if nombre in CONTEXTOS_DE_SINTAXIS:
            return (
                f"«{tokens[k].valor}(» fuera de su lugar en la sintaxis SQL: PostgreSQL lo toma por una llamada a la"
                f" función «{nombre}»"
            )
        return f"función no permitida: {tokens[k].valor}("
    # con esquema
    if esquema == "?":
        return f"nombre de función con tres partes: {tokens[k].valor}("
    if anterior is not None and anterior.tipo == "palabra" and anterior.valor.lower() == "into":
        return None  # insert into public.tabla (columnas)
    if (esquema == "public" and nombre in FUNCIONES_PUBLIC) or f"{esquema}.{nombre}" in FUNCIONES_CON_ESQUEMA:
        return None
    return f"función no permitida: {esquema}.{tokens[k].valor}("
