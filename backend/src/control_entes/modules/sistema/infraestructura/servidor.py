"""Lo que ``sistema`` pide FUERA de la base, siempre en nombre del usuario de la petición (B-37):

* ``FuncionesSistemaServidor``: reenvía a las funciones ``resumen-semanal``, ``avisos-planes``,
  ``avisos-requerimientos`` (script 66) y ``respaldo`` con el
  token del usuario (``core/funciones.py``) el mismo cuerpo que la 3.0 (``frontend/src/datos/supabase/index.ts:899``,
  ``:907`` y ``:921``) y traduce la respuesta con las reglas del dominio. Nunca se manda ``x-cron-clave``: sin ella,
  cada función solo atiende a una persona con sesión y en su modo para personas (prueba, vista previa, copia manual);
* ``RespaldosEnAlmacen``: las copias del depósito «respaldos» con el token del usuario (``core/almacen.py``).
"""

from __future__ import annotations

import logging
import urllib.parse
from typing import Final

from control_entes.core.almacen import (
    MENSAJE_NO_CONECTADO,
    AlmacenArchivos,
    AlmacenNoDisponible,
    ArchivoNoEncontrado,
    ListadoConTamano,
    UsuarioAlmacen,
)
from control_entes.core.errores import Codigo, ErrorApi
from control_entes.core.funciones import MENSAJE_SIN_RESPUESTA, FuncionesServidor, UsuarioFunciones
from control_entes.core.registro import registrar
from control_entes.modules.sistema.dominio.modelos import (
    CUERPO_AVISOS,
    CUERPO_AVISOS_REQ,
    CUERPO_RESPALDO,
    CUERPO_RESUMEN,
    DEPOSITO_RESPALDOS,
    FUNCION_AVISOS,
    FUNCION_AVISOS_REQ,
    FUNCION_RESPALDO,
    FUNCION_RESUMEN,
    MENSAJE_RESPALDO_NO_EXISTE,
    SEGUNDOS_ENLACE_RESPALDO,
    ObjetoRespaldo,
    RespaldoCreado,
    ResultadoResumen,
    VistaPreviaAvisos,
    VistaPreviaAvisosRequerimientos,
    respaldo_creado,
    resultado_resumen,
    vista_previa_de,
    vista_previa_requerimientos_de,
)

_SEGUROS_URL: Final = "-_.!~*'()"  # lo que URLSearchParams y encodeURI dejan sin escapar en el nombre


class FuncionesSistemaServidor:
    def __init__(self, funciones: FuncionesServidor, usuario: UsuarioFunciones) -> None:
        self._funciones = funciones
        self._usuario = usuario

    async def probar_resumen(self) -> ResultadoResumen:
        return resultado_resumen(await self._funciones.invocar(self._usuario, FUNCION_RESUMEN, CUERPO_RESUMEN))

    async def vista_previa_avisos(self) -> VistaPreviaAvisos:
        datos = await self._funciones.invocar(self._usuario, FUNCION_AVISOS, CUERPO_AVISOS)
        vista = vista_previa_de(datos)
        if vista is None:
            registrar(logging.WARNING, "funcion_respuesta_inesperada", funcion=FUNCION_AVISOS, motivo="forma")
            raise ErrorApi(504, MENSAJE_SIN_RESPUESTA, Codigo.RED)
        return vista

    async def vista_previa_avisos_requerimientos(self) -> VistaPreviaAvisosRequerimientos:
        datos = await self._funciones.invocar(self._usuario, FUNCION_AVISOS_REQ, CUERPO_AVISOS_REQ)
        vista = vista_previa_requerimientos_de(datos)
        if vista is None:
            registrar(logging.WARNING, "funcion_respuesta_inesperada", funcion=FUNCION_AVISOS_REQ, motivo="forma")
            raise ErrorApi(504, MENSAJE_SIN_RESPUESTA, Codigo.RED)
        return vista

    async def crear_respaldo(self) -> RespaldoCreado:
        return respaldo_creado(await self._funciones.invocar(self._usuario, FUNCION_RESPALDO, CUERPO_RESPALDO))


class RespaldosEnAlmacen:
    def __init__(self, almacen: AlmacenArchivos, usuario: UsuarioAlmacen) -> None:
        self._almacen = almacen
        self._usuario = usuario

    async def listar(self, limite: int) -> list[ObjetoRespaldo]:
        if not isinstance(self._almacen, ListadoConTamano):
            raise AlmacenNoDisponible(MENSAJE_NO_CONECTADO)
        objetos = await self._almacen.listar_con_tamano(
            self._usuario, DEPOSITO_RESPALDOS, "", limite=limite, descendente=True
        )
        return [ObjetoRespaldo(o.nombre, o.tamano) for o in objetos]

    async def enlace(self, nombre: str) -> str:
        """``createSignedUrl(nombre, 120, { download: nombre })``: el enlace firmado más ``&download=<nombre>``
        (storage-js ``createSignedUrl``, ``dist/index.mjs:1067-1070``)."""
        try:
            url = await self._almacen.enlace_temporal(
                self._usuario, DEPOSITO_RESPALDOS, nombre, SEGUNDOS_ENLACE_RESPALDO
            )
        except ArchivoNoEncontrado as exc:
            raise ArchivoNoEncontrado(MENSAJE_RESPALDO_NO_EXISTE) from exc
        return url + "&download=" + urllib.parse.quote(nombre, safe=_SEGUROS_URL)
