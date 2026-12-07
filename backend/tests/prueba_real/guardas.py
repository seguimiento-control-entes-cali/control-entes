"""Guardas de las pruebas REALES contra ``control-entes-prueba`` (B-41/B-43).

La cadena de conexión llega SOLO por la variable ``CE_PRUEBA_BD_URL`` (secreto de GitHub Actions; nunca en el
repositorio). Antes de abrir cualquier conexión se comprueba que:

* NO contiene el identificador del proyecto de PRODUCCIÓN (``xnerfqmjgunqddpwpoep``): si aparece, se aborta todo;
* SÍ apunta al proyecto de prueba (``znyodmfsuqegjhaknggt``) con el usuario del pooler compartido para un rol propio,
  ``ce_app.<ref>`` (documentación de Supabase, «Connect to your database»: «If you connect as a custom role through the
  shared pooler, the username is [ROLE].[PROJECT-REF]»);
* usa el puerto 6543 (modo transacción del pooler compartido, el mismo modo que usará el backend; misma fuente);
* trae contraseña y no usa el usuario ``postgres``.

Los mensajes de error NUNCA muestran la cadena (llevaría la contraseña): solo dicen qué regla falló.
"""

from __future__ import annotations

from urllib.parse import unquote, urlsplit

REF_PRODUCCION = "xnerfqmjgunqddpwpoep"
REF_PRUEBA = "znyodmfsuqegjhaknggt"
USUARIO_ESPERADO = f"ce_app.{REF_PRUEBA}"
PUERTO_MODO_TRANSACCION = 6543
VAR_URL = "CE_PRUEBA_BD_URL"


class UrlNoPermitida(Exception):
    """La cadena de conexión no es la de ce_app en control-entes-prueba por el pooler en modo transacción."""


def validar_url_prueba_real(url: str) -> str:
    """Devuelve la URL si pasa todas las reglas; si no, ``UrlNoPermitida`` con un motivo que no revela la cadena."""
    texto = url.strip()
    if not texto:
        raise UrlNoPermitida(f"Falta {VAR_URL}.")
    if REF_PRODUCCION in texto.lower():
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
    if not (partes.hostname or "").endswith(".pooler.supabase.com"):
        raise UrlNoPermitida("El servidor debe ser el pooler compartido de Supabase (…pooler.supabase.com).")
    return texto
