"""B-37: dobles de prueba de las funciones del servidor (``core/funciones.py``).

* ``TransporteFuncionesFalso``: transporte HTTP que anota cada petición y responde lo programado (para comparar con lo
  que envía la 3.0 sin red).
* ``FuncionesSimuladas``: SIMULACIÓN de las cuatro Edge Functions para las pruebas de rutas y la matriz endpoint × rol
  con base. Imita SOLO la primera barrera de cada función (``supabase/functions/*/index.ts``: admin activo con ``aal2``
  → aquí, rol efectivo ``admin``, que ya exige las dos cosas, ``core/sesion.rol_efectivo``) y responde un resultado fijo
  con la forma de la función real. No envía correos ni crea copias. Anota cada llamada (nombre, cuerpo y token) para
  comprobar que el token que llega es el de la petición.
"""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass, field
from typing import Any

from control_entes.core.almacen_supabase import PeticionHttp, RespuestaHttp
from control_entes.core.errores import Codigo, ErrorApi
from control_entes.core.funciones import FUNCIONES_PERMITIDAS, UsuarioFunciones
from control_entes.core.sesion import Rol


class TransporteFuncionesFalso:
    def __init__(self, *respuestas: RespuestaHttp) -> None:
        self.respuestas = list(respuestas) or [RespuestaHttp(200, b"{}")]
        self.pedidas: list[tuple[PeticionHttp, float, int]] = []

    async def __call__(self, peticion: PeticionHttp, timeout_s: float, max_bytes: int) -> RespuestaHttp:
        self.pedidas.append((peticion, timeout_s, max_bytes))
        return self.respuestas.pop(0) if len(self.respuestas) > 1 else self.respuestas[0]


# Respuestas con la forma de cada función (resumen-semanal/index.ts:275; avisos-planes/index.ts:105-106;
# avisos-requerimientos/index.ts (vista previa, script 66); respaldo/index.ts:155;
# gestion-cuentas/index.ts:259 y :290-294).
RESPUESTAS_SIMULADAS: dict[str, dict[str, Any]] = {
    "resumen-semanal": {"ok": True, "prueba": True, "enviados": 1, "sinCorreo": [], "errores": []},
    "avisos-planes": {
        "ok": True,
        "vista_previa": True,
        "hoy": "2026-12-07",
        "dia_habil": True,
        "activo": False,
        "copia": "",
        "dependencias": [],
        "sin_dependencia": 0,
    },
    "avisos-requerimientos": {
        "ok": True,
        "vista_previa": True,
        "hoy": "2026-12-07",
        "dia_habil": True,
        "activo": False,
        "copia_ci": "",
        "copia_ci_requerimientos": 0,
        "administradores": [],
        "dependencias": [],
        "sin_dependencia": 0,
    },
    "respaldo": {"ok": True, "archivo": "respaldo_2026-12-07_1030.json.gz", "formato": 3, "registros": 10, "kb": 1},
}


@dataclass
class FuncionesSimuladas:
    llamadas: list[tuple[str, dict[str, Any], str]] = field(default_factory=list)

    async def invocar(self, usuario: UsuarioFunciones, nombre: str, cuerpo: Mapping[str, Any]) -> dict[str, Any]:
        assert nombre in FUNCIONES_PERMITIDAS
        self.llamadas.append((nombre, dict(cuerpo), usuario.token))
        if usuario.rol is not Rol.ADMIN:
            raise ErrorApi(403, "Solo el Super administrador puede hacer esto (simulación).", Codigo.SIN_PERMISO)
        if nombre == "gestion-cuentas":
            if cuerpo.get("accion") == "clave_temporal":
                return {"ok": True, "clave": "CaliSIMUsimu23", "mensaje": "Clave temporal (simulación)."}
            return {"ok": True, "mensaje": f"Acción {cuerpo.get('accion')} hecha (simulación)."}
        return dict(RESPUESTAS_SIMULADAS[nombre])
