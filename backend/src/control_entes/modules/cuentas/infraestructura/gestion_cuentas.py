"""La Edge Function ``gestion-cuentas`` en nombre del usuario de la petición (B-37; ``core/funciones.py``).

Cuerpo: el mismo de la 3.0, ``{ accion, ...datos }`` (``frontend/src/datos/supabase/index.ts:967``) y
``{ accion: 'clave_temporal', id }`` (``:987-989``). La acción la pone SIEMPRE el backend y se quita de los datos: el
cliente no puede colar otra (los datos ya llegan validados por la ruta, sin el campo ``accion``).

La respuesta de ``clave_temporal`` trae una CONTRASEÑA (``gestion-cuentas/index.ts:290-294``): no se guarda ni se
registra en ningún lado; solo se devuelve a quien la pidió (la ruta responde con ``Cache-Control: no-store``).
"""

from __future__ import annotations

import re
from typing import Any, Final

from control_entes.core.errores import Codigo, ErrorApi
from control_entes.core.funciones import FuncionesServidor, UsuarioFunciones
from control_entes.modules.cuentas.dominio.modelos import (
    ACCION_CLAVE_TEMPORAL,
    FUNCION_CUENTAS,
    MENSAJE_FUNCION_VIEJA,
    MENSAJE_SIN_CLAVE,
    AccionCuenta,
    clave_de,
    mensaje_de_gestion,
)

# La 3.0 cambia el texto «Acción desconocida» de la función por el de «falta actualizarla» (index.ts:998-1000).
_ACCION_DESCONOCIDA: Final = re.compile(r"Acción desconocida", re.IGNORECASE)


class GestionCuentasServidor:
    def __init__(self, funciones: FuncionesServidor, usuario: UsuarioFunciones) -> None:
        self._funciones = funciones
        self._usuario = usuario

    async def gestionar(self, accion: AccionCuenta, datos: dict[str, Any]) -> str:
        # Mismo orden que la 3.0 ({ accion, ...datos }); «accion» se quita de los datos para que nadie la reemplace.
        cuerpo = {"accion": accion, **{k: v for k, v in datos.items() if k != "accion"}}
        return mensaje_de_gestion(await self._funciones.invocar(self._usuario, FUNCION_CUENTAS, cuerpo))

    async def clave_temporal(self, cuenta_id: str) -> tuple[str, str]:
        try:
            datos = await self._funciones.invocar(
                self._usuario, FUNCION_CUENTAS, {"accion": ACCION_CLAVE_TEMPORAL, "id": cuenta_id}
            )
        except ErrorApi as exc:
            if _ACCION_DESCONOCIDA.search(exc.detalle):
                raise ErrorApi(exc.estado, MENSAJE_FUNCION_VIEJA, exc.codigo, exc.cabeceras) from exc
            raise
        resultado = clave_de(datos)
        if resultado is None:
            raise ErrorApi(502, MENSAJE_SIN_CLAVE, Codigo.OTRO)
        return resultado
