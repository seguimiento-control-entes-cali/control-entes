"""Guardas de las pruebas REALES contra ``control-entes-prueba`` (B-41/B-43).

La cadena de conexión llega SOLO por la variable ``CE_PRUEBA_BD_URL`` (secreto de GitHub Actions; nunca en el
repositorio). Antes de abrir cualquier conexión se comprueba que:

* NO contiene el identificador del proyecto de PRODUCCIÓN (``xnerfqmjgunqddpwpoep``): si aparece, se aborta todo;
* SÍ apunta al proyecto de prueba (``znyodmfsuqegjhaknggt``) con el usuario del pooler compartido para un rol propio,
  ``ce_app.<ref>`` (documentación de Supabase, «Connect to your database»: «If you connect as a custom role through the
  shared pooler, the username is [ROLE].[PROJECT-REF]»);
* usa el puerto 6543 (modo transacción del pooler compartido, el mismo modo que usará el backend; misma fuente);
* trae contraseña y no usa el usuario ``postgres``;
* (validación del 7-dic-2026) el servidor es UNO solo y es un nombre del pooler (sin comas ni ``%``: asyncpg acepta
  varias direcciones separadas por comas y decodifica ``%2C``, así que ``otro.servidor,…pooler.supabase.com``
  enviaría la contraseña a ``otro.servidor`` primero); la base es ``/postgres``; y la única opción permitida es
  ``sslmode`` con ``require``, ``verify-ca`` o ``verify-full`` (sin ella asyncpg usa ``prefer``, que acepta una
  conexión SIN cifrar).
  El identificador de producción se busca también en la cadena decodificada (``%70`` = ``p``).

Los mensajes de error NUNCA muestran la cadena (llevaría la contraseña): solo dicen qué regla falló.
"""

from __future__ import annotations

import re
from urllib.parse import parse_qsl, unquote, urlsplit

REF_PRODUCCION = "xnerfqmjgunqddpwpoep"
REF_PRUEBA = "znyodmfsuqegjhaknggt"
USUARIO_ESPERADO = f"ce_app.{REF_PRUEBA}"
PUERTO_MODO_TRANSACCION = 6543
VAR_URL = "CE_PRUEBA_BD_URL"
SSLMODES_CIFRADOS = ("require", "verify-ca", "verify-full")
_RE_HOST_POOLER = re.compile(r"^[a-z0-9-]+(\.[a-z0-9-]+)*\.pooler\.supabase\.com$")


class UrlNoPermitida(Exception):
    """La cadena de conexión no es la de ce_app en control-entes-prueba por el pooler en modo transacción."""


def validar_url_prueba_real(url: str) -> str:
    """Devuelve la URL si pasa todas las reglas; si no, ``UrlNoPermitida`` con un motivo que no revela la cadena."""
    texto = url.strip()
    if not texto:
        raise UrlNoPermitida(f"Falta {VAR_URL}.")
    if REF_PRODUCCION in texto.lower() or REF_PRODUCCION in unquote(texto).lower():
        raise UrlNoPermitida(
            "La cadena apunta a PRODUCCIÓN: las pruebas reales solo corren contra control-entes-prueba."
        )
    try:
        partes = urlsplit(texto)
        puerto = partes.port
    except ValueError as exc:
        raise UrlNoPermitida("La cadena de conexión no tiene un formato válido.") from exc
    if partes.scheme not in ("postgresql", "postgres"):
        raise UrlNoPermitida("La cadena debe empezar por postgresql://.")
    if unquote(partes.username or "") != USUARIO_ESPERADO:
        raise UrlNoPermitida(f"El usuario debe ser {USUARIO_ESPERADO} (rol ce_app por el pooler compartido).")
    if not partes.password:
        raise UrlNoPermitida("La cadena no trae la contraseña de ce_app.")
    if puerto != PUERTO_MODO_TRANSACCION:
        raise UrlNoPermitida(f"El puerto debe ser {PUERTO_MODO_TRANSACCION} (pooler en modo transacción).")
    servidor = partes.netloc.rpartition("@")[2]
    if "," in servidor or "%" in servidor or not _RE_HOST_POOLER.match(partes.hostname or ""):
        raise UrlNoPermitida("El servidor debe ser UNO solo: el pooler compartido de Supabase (…pooler.supabase.com).")
    if partes.path != "/postgres" or partes.fragment:
        raise UrlNoPermitida("La base debe ser /postgres.")
    try:
        opciones = parse_qsl(partes.query, keep_blank_values=True, strict_parsing=bool(partes.query))
    except ValueError as exc:
        raise UrlNoPermitida("Las opciones de la cadena no tienen un formato válido.") from exc
    if [k for k, _ in opciones] != ["sslmode"] or opciones[0][1] not in SSLMODES_CIFRADOS:
        raise UrlNoPermitida("La única opción permitida es sslmode=require (conexión cifrada obligatoria).")
    return texto
