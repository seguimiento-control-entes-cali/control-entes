"""Puerto del registro de descargas (script 53; B-51). Sin web ni base.

La 3.0 deja en la base quién descarga qué archivo ANTES de entregarlo (``registrarDescarga``,
``frontend/src/datos/supabase/index.ts:123-129``): la URL firmada de un soporte o de una copia, el contenido de un
documento y los archivos del ZIP. El backend hace lo mismo con ``core/descargas.py``; sin registro no hay descarga.
"""

from __future__ import annotations

from typing import Protocol


class RegistroDescargas(Protocol):
    async def registrar(self, deposito: str, ruta: str) -> bool:
        """``True`` si quedó registrada; ``False`` si el archivo no existe o la cuenta no lo puede ver."""
        ...
