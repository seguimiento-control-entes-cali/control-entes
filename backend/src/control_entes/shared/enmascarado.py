"""Enmascarado en el servidor (B-38; Ley 1581; DISENO_BACKEND §7 y §21). Funciones puras: sin web, sin base.

1. CELULAR (decisión C0 de Erika, 5-dic-2026; ``docs/PLAN_EJECUCION_HOJA_DE_RUTA.md``, bloque C, C0): el número completo
   lo ven alcalde y control interno (envían las notificaciones) y el Super administrador como respaldo; secretario y
   enlace, solo los últimos 4 dígitos. El formato es EL MISMO que ya guarda la auditoría desde el script 41
   (``public.ocultar_celular``, ``supabase/41_auditoria_oculta_celular.sql:78-83``): un ``*`` por cada carácter menos
   los 4 últimos (``573001112233`` → ``********2233``); vacío → vacío; nulo → nulo. Un rol desconocido o ausente ve el
   número oculto (negar por defecto). Cuando exista el script 42 (cifrado con pgcrypto y la clave en Vault, C1-C3), la
   FUENTE del número cambiará (columna cifrada o función ``telefono_de``), pero la regla de quién ve qué es la misma.

2. ASUNTO: ``ocultar_datos_personales`` es copia fiel de ``ocultarDatosPersonales`` de la 3.0
   (``frontend/src/dominio/historico.ts:201-254``), que a su vez es ``maskPII`` de la 2.x
   (``src/js/10-historico-y-directorio-datos.js:395``). La paridad la prueba ``tests/unit/test_enmascarado.py`` con
   ``paridad_enmascarado.json``, que genera ``tests/unit/generar_paridad_enmascarado.mjs`` ejecutando las dos funciones
   reales. Las expresiones de JavaScript (sin la bandera ``u``) se tradujeron así para que den lo mismo en Python:
   ``\\s`` → ``_ESPACIO`` (la lista de espacios de JavaScript), ``\\d`` → ``[0-9]``, ``\\b`` y la bandera ``i`` con
   ``re.ASCII`` (en JavaScript sin ``u`` una letra no ASCII nunca se iguala con una ASCII), y las letras no ASCII con
   mayúscula se escriben con sus dos formas (``[eéÉ]``, ``[ñÑn]``); ``$`` → ``\\Z``.

3. POLÍTICA DEL ASUNTO por rol y por ruta: P-09 (¿quién ve el asunto completo?) NO está decidido por Erika
   (``docs/backend/PREGUNTAS_ABIERTAS.md``, P-09). La política vigente es ``POLITICA_PARIDAD_HOY``: el servidor no
   enmascara el asunto en ninguna de las respuestas que hoy llevan el dato completo al navegador (la 3.0 lo oculta
   ella misma al mostrar o exportar el histórico). ``POLITICA_P09_RECOMENDADA`` (la opción recomendada de P-09) queda
   escrita y probada, pero APAGADA. Una ruta que no esté en la política recibe el asunto OCULTO (negar por defecto).
"""

from __future__ import annotations

import re
from collections.abc import Mapping
from dataclasses import dataclass
from enum import StrEnum
from typing import Final

# --- Roles (los mismos textos de ``core/sesion.Rol``; ``shared`` no importa ``core``) -------------------------------

SUPERVISION: Final[frozenset[str]] = frozenset({"admin", "alcalde", "control_interno"})
DEPENDENCIA: Final[frozenset[str]] = frozenset({"secretario", "enlace"})
TODOS_LOS_ROLES: Final[frozenset[str]] = SUPERVISION | DEPENDENCIA

# --- 1. Celular -----------------------------------------------------------------------------------------------------

# Decisión C0 de Erika (5-dic-2026): admin, alcalde y control interno ven el número completo.
ROLES_CELULAR_COMPLETO: Final[frozenset[str]] = frozenset({"admin", "alcalde", "control_interno"})


def ocultar_celular(valor: str | None) -> str | None:
    """Igual que ``public.ocultar_celular`` (``supabase/41_auditoria_oculta_celular.sql:78-83``):
    ``repeat('*', greatest(length(p) - 4, 0)) || right(p, 4)``; nulo → nulo; vacío → vacío."""
    if valor is None:
        return None
    if valor == "":
        return ""
    return "*" * max(len(valor) - 4, 0) + valor[-4:]


def celular_para_rol(valor: str | None, rol: str | None) -> str | None:
    """El celular tal como lo debe recibir ``rol``: completo para admin, alcalde y control interno; los 4 últimos
    dígitos para los demás (secretario, enlace y cualquier rol desconocido o ausente)."""
    if rol is not None and rol in ROLES_CELULAR_COMPLETO:
        return valor
    return ocultar_celular(valor)


def celular_texto_para_rol(valor: str, rol: str | None) -> str:
    """Igual que ``celular_para_rol`` para columnas ``not null`` (el resultado nunca es nulo si la entrada no lo es)."""
    resultado = celular_para_rol(valor, rol)
    return "" if resultado is None else resultado


# --- 2. Asunto: copia fiel de ocultarDatosPersonales (3.0) / maskPII (2.x) ------------------------------------------

# ``\s`` de JavaScript: WhiteSpace y LineTerminator de ECMAScript (no es igual al ``\s`` de Python).
_ESPACIOS_JS: Final = (
    "\t\n\v\f\r   "
    + "".join(chr(c) for c in range(0x2000, 0x200B))  # U+2000 a U+200A
    + "    　﻿"
)
_ESPACIO: Final = "[" + re.escape(_ESPACIOS_JS) + "]"
_ASCII_I: Final = re.ASCII | re.IGNORECASE

_DOCUMENTO: Final = re.compile(
    r"\b(?:C\.?"
    + _ESPACIO
    + r"?C\.?|c[eéÉ]dula|PPT|T\.?"
    + _ESPACIO
    + r"?I\.?|NUIP)"
    + _ESPACIO
    + r"*[:.]?"
    + _ESPACIO
    + r"*(?:No\.?|N[°º.]|#)?"
    + _ESPACIO
    + r"*[:.]?"
    + _ESPACIO
    + r"*[0-9.\-]{5,}",
    _ASCII_I,
)
_TRIG: Final = re.compile(
    r"^(favor|peticionari[oa]|se[ñÑn]or[a]?|sr[a]?|estudiantes?|joven|ni[ñÑn][oa]|menor|ciudadan[oa]|accionante"
    r"|solicitante|quejos[oa]|denunciante|usuari[oa]|paciente|se[ñÑn]or\(a\))\Z",
    _ASCII_I,
)
_NAME: Final = re.compile(r"^[A-ZÁÉÍÓÚÑ][A-Za-zÁÉÍÓÚÑáéíóúñ'.\-]+\Z")
_CONN: Final = re.compile(r"^(de|del|la|las|los|y|e)\Z", _ASCII_I)
_FAVOR: Final = re.compile(r"^favor\Z", _ASCII_I)
_CARGO: Final = re.compile(r"^(Contralor|Personer|Procurad|Defensor|Alcald|Secretar)", _ASCII_I)
_SEPARAR: Final = re.compile("(" + _ESPACIO + "+)")
_PUNTUACION: Final = re.compile(r"[:.,;()]")
_FINAL_PUNTUACION: Final = re.compile(r"[,;:]\Z")
_FINAL_CORTE: Final = re.compile(r"[,;]\Z")
_NUMERO_TRAS_NOMBRE: Final = re.compile(r"(\[nombre reservado\])" + _ESPACIO + r"*[0-9.\-]{6,}\.*")


def _vacio_js(texto: str) -> bool:
    """``!texto.trim()`` de JavaScript."""
    return not texto.strip(_ESPACIOS_JS)


def ocultar_datos_personales(s0: str | None) -> str:
    """Oculta cédulas y nombres de particulares en el asunto. Copia línea a línea de
    ``frontend/src/dominio/historico.ts:202-254`` (las líneas de la 3.0 van en los comentarios)."""
    s = "" if s0 is None else str(s0)
    s = _DOCUMENTO.sub("[documento reservado]", s)
    parts = _SEPARAR.split(s)
    out: list[str] = []
    i = 0
    while i < len(parts):
        w = parts[i]
        bare = _PUNTUACION.sub("", w)
        out.append(w)
        i += 1
        if not _vacio_js(w) and _TRIG.search(bare):
            j = i
            names = 0
            last = -1
            while j < len(parts):
                t = parts[j]
                if _vacio_js(t):
                    j += 1
                    continue
                tb = _FINAL_PUNTUACION.sub("", t, count=1)
                if names == 0 and _CONN.search(tb) and _FAVOR.search(bare):
                    j += 1
                    continue
                if _NAME.search(tb) and not _CARGO.search(tb):
                    names += 1
                    last = j
                    j += 1
                    if names >= 6 or _FINAL_CORTE.search(t):
                        break
                    continue
                if names > 0 and _CONN.search(tb) and j + 1 < len(parts):
                    j += 1
                    continue
                break
            if names > 0:
                out.append(" [nombre reservado]")
                i = last + 1
    return _NUMERO_TRAS_NOMBRE.sub(r"\1", "".join(out))


# --- 3. Política del asunto por rol y por ruta ----------------------------------------------------------------------


class RutaAsunto(StrEnum):
    """Respuestas del backend que llevan el ``asunto`` (búsqueda en ``modules/``, 7-dic-2026)."""

    HISTORICO_RADICADOS = "historico.radicados"  # GET /api/v1/historico/radicados, campo ``asu``
    REQUERIMIENTOS_LISTA = "requerimientos.lista"  # GET /api/v1/requerimientos?vigencia=, campo ``asunto``


@dataclass(frozen=True, slots=True)
class PoliticaAsunto:
    """Para cada ruta, los roles que reciben el asunto COMPLETO; los demás lo reciben con
    ``ocultar_datos_personales``. Una ruta que no aparezca aquí lo entrega oculto a todos (negar por defecto)."""

    nombre: str
    completo: Mapping[str, frozenset[str]]

    def asunto_para(self, ruta: RutaAsunto, rol: str | None, valor: str | None) -> str | None:
        if valor is None:
            return None
        if rol is not None and rol in self.completo.get(ruta.value, frozenset()):
            return valor
        return ocultar_datos_personales(valor)

    def entrega_completo(self, ruta: RutaAsunto, rol: str | None) -> bool:
        """``True`` si ese rol recibe el asunto SIN cambios en esa ruta (``asunto_para`` sería la identidad). Lo usan
        las rutas que arman su respuesta en la base (rendimiento ×100, docs/backend/RENDIMIENTO_X100.md): solo cuando
        no hay nada que ocultar pueden saltarse el paso fila por fila."""
        return rol is not None and rol in self.completo.get(ruta.value, frozenset())

    def asunto_texto_para(self, ruta: RutaAsunto, rol: str | None, valor: str) -> str:
        """Igual que ``asunto_para`` para columnas ``not null``."""
        resultado = self.asunto_para(ruta, rol, valor)
        return "" if resultado is None else resultado


# Comportamiento de HOY (paridad con la 3.0 y la 2.x): todos los roles reciben el asunto completo de las filas que la
# base les deja ver (``hist_read``, ``03_historico.sql:44-48``; ``req_read``, ``01_schema.sql:354-357``); el navegador
# lo oculta al mostrar y exportar el histórico (``PantallaHistorico.tsx:228``, ``PantallaCruces.tsx:159`` y ``:470``,
# ``PantallaExpediente.tsx:380``, ``historico.ts:284``, ``cruces.ts:303``, ``expediente.ts:212``).
POLITICA_PARIDAD_HOY: Final = PoliticaAsunto(
    nombre="paridad_hoy",
    completo={ruta.value: TODOS_LOS_ROLES for ruta in RutaAsunto},
)

# Opción RECOMENDADA de P-09 (PREGUNTAS_ABIERTAS.md): «Supervisión y la dependencia dueña ven completo; informes y
# exportaciones, enmascarados como hoy». Secretario y enlace solo reciben filas de SU dependencia en estas dos rutas
# (``hist_read`` y ``req_read``): en ellas son la dependencia dueña. Por eso, con la RLS de hoy, esta opción entrega lo
# mismo que la paridad en las rutas actuales; su efecto real está en informes y exportaciones, que hoy genera el
# navegador (y la 3.0 ya las oculta siempre). APAGADA: no se usa mientras Erika (con Jurídica) no decida P-09.
POLITICA_P09_RECOMENDADA: Final = PoliticaAsunto(
    nombre="p09_recomendada",
    completo={
        RutaAsunto.HISTORICO_RADICADOS.value: SUPERVISION | DEPENDENCIA,
        RutaAsunto.REQUERIMIENTOS_LISTA.value: SUPERVISION | DEPENDENCIA,
    },
)

# La que usan las rutas. Cambiarla exige la decisión de Erika sobre P-09 y un PR propio (no es una variable de entorno:
# así nadie la cambia en el servidor sin dejar rastro en el repositorio).
POLITICA_ASUNTO_VIGENTE: Final = POLITICA_PARIDAD_HOY
