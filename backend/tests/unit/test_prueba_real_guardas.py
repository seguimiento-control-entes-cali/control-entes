"""Guardas de las pruebas reales (B-41/B-43): nunca producción, solo ce_app en control-entes-prueba por el pooler."""

from __future__ import annotations

import pytest

from tests.prueba_real.guardas import UrlNoPermitida, validar_url_prueba_real

HOST = "aws-0-us-east-1.pooler.supabase.com"  # forma del ejemplo de la documentación de Supabase (Postgres Roles)
BUENA = f"postgresql://ce_app.znyodmfsuqegjhaknggt:clave-ficticia@{HOST}:6543/postgres?sslmode=require"


def test_acepta_ce_app_en_prueba_por_el_pooler_en_modo_transaccion() -> None:
    assert validar_url_prueba_real(f"  {BUENA}\n") == BUENA


@pytest.mark.parametrize(
    ("url", "motivo"),
    [
        ("", "Falta"),
        (BUENA.replace("znyodmfsuqegjhaknggt", "xnerfqmjgunqddpwpoep"), "PRODUCCIÓN"),
        (BUENA.replace("postgres?", "postgres?x=") + "&xnerfqmjgunqddpwpoep", "PRODUCCIÓN"),
        (BUENA.replace("@aws-0", "@XNERFQMJGUNQDDPWPOEP.aws-0"), "PRODUCCIÓN"),  # también en mayúsculas
        (BUENA.replace("ce_app.", "postgres."), "usuario"),
        (BUENA.replace("ce_app.znyodmfsuqegjhaknggt", "ce_app"), "usuario"),
        (BUENA.replace(":clave-ficticia", ""), "contraseña"),
        (BUENA.replace(":6543", ":5432"), "puerto"),
        (BUENA.replace(HOST, "db.znyodmfsuqegjhaknggt.supabase.co"), "pooler"),
        (BUENA.replace("postgresql://", "http://"), "postgresql://"),
        (BUENA.replace(":6543", ":99999"), "formato"),
        # Validación del 7-dic-2026: cada caso de abajo PASABA la guarda anterior.
        (BUENA.replace("sslmode=require", "options=xnerfqmjgunqddpwpoe%70"), "PRODUCCIÓN"),  # ref codificado
        (BUENA.replace("@aws-0", "@otro.example.com,aws-0"), "UNO solo"),  # asyncpg probaría otro.example.com
        (BUENA.replace("@aws-0", "@otro.example.com%2Caws-0"), "UNO solo"),  # la misma coma, codificada
        (BUENA.replace("?sslmode=require", ""), "sslmode"),  # sin sslmode, asyncpg usa «prefer»
        (BUENA.replace("sslmode=require", "sslmode=disable"), "sslmode"),
        (BUENA.replace("sslmode=require", "sslmode=prefer"), "sslmode"),
        (BUENA + "&host=otro.example.com", "sslmode"),
        (BUENA.replace("/postgres?", "/otra?"), "/postgres"),
    ],
)
def test_rechaza_lo_que_no_es_la_prueba_por_el_pooler(url: str, motivo: str) -> None:
    with pytest.raises(UrlNoPermitida, match=motivo) as error:
        validar_url_prueba_real(url)
    assert "clave-ficticia" not in str(error.value)  # el mensaje nunca muestra la contraseña


@pytest.mark.parametrize("modo", ["require", "verify-ca", "verify-full"])
def test_acepta_los_modos_cifrados(modo: str) -> None:
    url = BUENA.replace("sslmode=require", f"sslmode={modo}")
    assert validar_url_prueba_real(url) == url
