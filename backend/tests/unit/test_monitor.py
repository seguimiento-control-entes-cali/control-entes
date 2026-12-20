"""B-53: conteo, límites, estado en disco y verificación de la cadena del monitor, con reloj simulado."""

from __future__ import annotations

import asyncio
import logging
import threading
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from datetime import UTC, datetime, timedelta
from pathlib import Path
from uuid import uuid4

import pytest
from starlette.types import Message, Receive, Scope, Send

from control_entes.core import monitor as modulo
from control_entes.core import monitor_estado
from control_entes.core.config import GRUPOS_API, Config, ConfigMonitor, ErrorConfiguracion, GrupoApi
from control_entes.core.monitor import GRUPO_DE_MODULO, MiddlewareMonitor, Monitor, grupo_de_ruta
from control_entes.core.sesion import Sesion
from control_entes.herramientas import monitor as herramienta

SESION = Sesion(sub=str(uuid4()), aal="aal2", vence=datetime.now(UTC))


class Reloj:
    def __init__(self) -> None:
        self.t = 1_000.0

    def __call__(self) -> float:
        return self.t


class Cadena:
    """Verificación simulada: ``resultado`` es lo que responde (o la excepción que lanza)."""

    def __init__(self) -> None:
        self.resultado: bool | Exception = True
        self.sesiones: list[Sesion] = []

    async def __call__(self, sesion: Sesion) -> bool:
        self.sesiones.append(sesion)
        if isinstance(self.resultado, Exception):
            raise self.resultado
        return self.resultado


class Banco:
    def __init__(self, directorio: Path, config: ConfigMonitor | None = None) -> None:
        self.directorio = directorio
        self.reloj = Reloj()
        self.cadena = Cadena()
        self.config = config or ConfigMonitor(directorio=directorio)
        self.monitor = Monitor(self.config, GRUPOS_API, self.cadena, self.reloj)

    def pedir(self, grupo: GrupoApi, estado: int | None, *, segundos: float = 0.01, escribe: bool = False) -> None:
        medida = self.monitor.empezar(grupo, escribe)
        self.reloj.t += segundos
        self.monitor.terminar(medida, estado)

    def activos(self) -> set[str]:
        return {g for g in GRUPOS_API if self.monitor.activo(g)}


@asynccontextmanager
async def banco(directorio: Path, config: ConfigMonitor | None = None) -> AsyncIterator[Banco]:
    for g in GRUPOS_API:
        if monitor_estado.leer(directorio, g) is None:
            monitor_estado.encender(directorio, g, "prueba")
    b = Banco(directorio, config)
    await b.monitor.revisar()
    try:
        yield b
    finally:
        await b.monitor.detener()


TODOS = set(GRUPOS_API)


def test_el_quinto_error_apaga_solo_ese_grupo_y_queda_en_disco(tmp_path: Path) -> None:
    async def caso() -> None:
        async with banco(tmp_path) as b:
            assert b.activos() == TODOS
            for _ in range(4):
                b.pedir("planes", 500)
            assert b.activos() == TODOS
            b.pedir("planes", 503)
            assert b.activos() == TODOS - {"planes"}  # de inmediato en este proceso, antes de tocar el disco
            await b.monitor.revisar()
            escrito = monitor_estado.leer(tmp_path, "planes")
            assert escrito is not None
            assert (escrito.estado, escrito.origen, escrito.motivo) == ("apagado", "monitor", "errores")
            b.reloj.t += 24 * 3600
            await b.monitor.revisar()
            assert b.activos() == TODOS - {"planes"}  # el tiempo no lo vuelve a encender

    asyncio.run(caso())


def test_los_errores_viejos_salen_de_la_ventana(tmp_path: Path) -> None:
    async def caso() -> None:
        async with banco(tmp_path) as b:
            for _ in range(20):  # uno cada 100 s: nunca hay más de 3 en 300 s
                b.pedir("planes", 500, segundos=100)
            assert b.activos() == TODOS

    asyncio.run(caso())


def test_el_conteo_no_crece_con_los_dias_aunque_nada_falle() -> None:
    ventana = modulo.Ventana(300)
    for segundo in range(0, 3 * 24 * 3600, 7):
        ventana.sumar(segundo, error=False, lenta=False)
    assert len(ventana._casillas) <= 30
    assert 40 <= ventana.totales(3 * 24 * 3600)[0] <= 44  # 300 s, una cada 7 s


def test_una_funcion_de_supabase_que_contesta_que_fallo_no_apaga_el_grupo(tmp_path: Path) -> None:
    async def caso() -> None:
        async with banco(tmp_path) as b:
            for _ in range(30):  # p. ej. el resumen de prueba sin el correo configurado
                b.pedir("sistema_cuentas", 502, escribe=True)
            assert b.activos() == TODOS
            for _ in range(5):
                b.pedir("sistema_cuentas", 504, escribe=True)  # no se sabe qué pasó: sí cuenta
            assert b.activos() == TODOS - {"sistema_cuentas"}

    asyncio.run(caso())


@pytest.mark.parametrize("estado", [400, 401, 403, 404, 405, 409, 413, 422, 429, None])
def test_los_4xx_y_las_pestanas_cerradas_no_cuentan(tmp_path: Path, estado: int | None) -> None:
    async def caso() -> None:
        async with banco(tmp_path) as b:
            for _ in range(200):
                b.pedir("requerimientos", estado, segundos=0.5)
            assert b.activos() == TODOS
            # ni diluyen: con 200 respuestas 4xx alrededor, 20 lentas de 20 siguen siendo el 100 %
            for _ in range(20):
                b.pedir("requerimientos", 200, segundos=3)
            assert b.activos() == TODOS - {"requerimientos"}

    asyncio.run(caso())


@pytest.mark.parametrize(("lentas", "apaga"), [(19, False), (20, True)])
def test_lentitud_desde_el_20_por_ciento(tmp_path: Path, lentas: int, apaga: bool) -> None:
    async def caso() -> None:
        async with banco(tmp_path) as b:
            for _ in range(100 - lentas):
                b.pedir("lectura", 200)
            for _ in range(lentas):
                b.pedir("lectura", 200, segundos=2.1)
            assert b.monitor.activo("lectura") is not apaga

    asyncio.run(caso())


def test_lentitud_exige_una_muestra_minima_y_las_escrituras_tienen_su_limite(tmp_path: Path) -> None:
    async def caso() -> None:
        async with banco(tmp_path) as b:
            for _ in range(19):
                b.pedir("lectura", 200, segundos=5)
            assert b.monitor.activo("lectura")
            b.pedir("lectura", 200, segundos=5)
            assert not b.monitor.activo("lectura")
            for _ in range(29):
                b.pedir("planes", 200, segundos=9, escribe=True)  # una escritura de 9 s no es lenta (límite: 10 s)
            assert b.monitor.activo("planes")
            for _ in range(29):
                b.pedir("planes", 200, segundos=11, escribe=True)
            assert not b.monitor.activo("planes")

    asyncio.run(caso())


def test_una_lectura_colgada_cuenta_una_sola_vez_aunque_nunca_termine(tmp_path: Path) -> None:
    async def caso() -> None:
        async with banco(tmp_path) as b:
            colgadas = [b.monitor.empezar("lectura", False) for _ in range(4)]
            b.reloj.t += 16
            for _ in range(5):
                await b.monitor.revisar()
            assert b.monitor.activo("lectura")  # 4 fallas, no 20
            for m in colgadas:
                b.monitor.terminar(m, 500)  # ya estaban contadas
            assert b.monitor.activo("lectura")
            b.monitor.empezar("lectura", False)
            b.reloj.t += 16
            await b.monitor.revisar()
            assert not b.monitor.activo("lectura")

    asyncio.run(caso())


def test_lo_que_quedo_colgado_antes_de_reencender_no_apaga_de_nuevo(tmp_path: Path) -> None:
    async def caso() -> None:
        async with banco(tmp_path) as b:
            for _ in range(5):
                b.monitor.empezar("lectura", False)
            monitor_estado.encender(tmp_path, "lectura", "corregido")
            await b.monitor.revisar()
            b.reloj.t += 16
            await b.monitor.revisar()
            assert b.monitor.activo("lectura")

    asyncio.run(caso())


def test_la_subida_lenta_del_usuario_no_cuenta_como_lentitud(tmp_path: Path) -> None:
    async def caso() -> None:
        async with banco(tmp_path) as b:
            subidas = [b.monitor.empezar("planes", True) for _ in range(40)]
            for m in subidas:
                m.esperando_desde = b.reloj.t
            b.reloj.t += 200  # los usuarios tardan 200 s en mandar el PDF
            await b.monitor.revisar()
            for m in subidas:
                m.espera_cuerpo, m.esperando_desde = 200, None
                b.monitor.terminar(m, 200)
            assert b.activos() == TODOS

    asyncio.run(caso())


@pytest.mark.parametrize(("red_s", "trabajo_s", "activo"), [(0.4, 0.0, True), (0.0, 0.4, False)])
def test_el_middleware_separa_la_red_del_usuario_del_trabajo_del_servidor(
    tmp_path: Path, red_s: float, trabajo_s: float, activo: bool
) -> None:
    """Con el reloj de verdad: un límite de 200 ms y 400 ms gastados en la red o en el servidor."""

    async def caso() -> None:
        monitor_estado.encender(tmp_path, "planes", "prueba")
        config = ConfigMonitor(directorio=tmp_path, lenta_escritura_ms=200, muestra_minima=1)
        monitor = Monitor(config, ["planes"], Cadena())
        await monitor.revisar()

        async def recibir() -> Message:
            await asyncio.sleep(red_s)
            return {"type": "http.request", "body": b"x", "more_body": False}

        async def enviar(_: Message) -> None: ...

        async def app(_: Scope, receive: Receive, send: Send) -> None:
            await receive()
            await asyncio.sleep(trabajo_s)
            await send({"type": "http.response.start", "status": 200, "headers": []})

        scope = {"type": "http", "method": "POST", "path": "/api/v1/planes/documentos"}
        await MiddlewareMonitor(app, monitor)(scope, recibir, enviar)
        assert monitor.activo("planes") is activo
        await monitor.detener()

    asyncio.run(caso())


def test_dos_procesos_comparten_el_apagado_y_un_conteo_viejo_no_apaga_lo_recien_encendido(tmp_path: Path) -> None:
    async def caso() -> None:
        async with banco(tmp_path) as a, banco(tmp_path) as b:
            for _ in range(5):
                a.pedir("planes", 500)
            await a.monitor.revisar()
            assert b.monitor.activo("planes")  # todavía no lo ha leído
            await b.monitor.revisar()
            assert b.activos() == TODOS - {"planes"}

            monitor_estado.encender(tmp_path, "planes", "revisado")
            await b.monitor.revisar()
            vieja = b.monitor.empezar("planes", False)
            for _ in range(4):
                b.pedir("planes", 500)
            monitor_estado.encender(tmp_path, "planes", "otra vez")  # la persona enciende de nuevo: marca distinta
            b.pedir("planes", 500)  # quinto error, contra el encendido anterior
            assert not b.monitor.activo("planes")
            await b.monitor.revisar()
            assert b.monitor.activo("planes")  # respeta el encendido nuevo, con los conteos en cero
            b.monitor.terminar(vieja, 500)  # una petición del encendido anterior tampoco cuenta
            for _ in range(4):
                b.pedir("planes", 500)
            assert b.monitor.activo("planes")

    asyncio.run(caso())


def test_reiniciar_no_reenciende_y_un_disco_vacio_deja_todo_apagado(tmp_path: Path) -> None:
    async def caso() -> None:
        async with banco(tmp_path) as b:
            for _ in range(5):
                b.pedir("planes", 500)
        # ``detener`` alcanzó a anotarlo aunque el ciclo periódico no corrió
        reinicio = Banco(tmp_path)
        assert reinicio.activos() == set()  # antes de leer el disco, nada está encendido
        await reinicio.monitor.revisar()
        assert reinicio.activos() == TODOS - {"planes"}
        await reinicio.monitor.detener()

        vacio = tmp_path / "disco-nuevo"
        vacio.mkdir()
        for directorio in (vacio, tmp_path / "no-existe"):
            otro = Banco(directorio)
            await otro.monitor.revisar()
            assert otro.activos() == set()
            await otro.monitor.detener()

    asyncio.run(caso())


@pytest.mark.parametrize(
    "texto",
    [
        "",
        "{",
        "[]",
        "null",
        '{"estado":"encendido"}',
        '{"estado":"si","marca":"x"}',
        '{"estado":"encendido","marca":"","origen":"persona","motivo":"","momento":""}',
    ],
)
def test_un_archivo_ilegible_es_apagado_y_solo_de_ese_grupo(tmp_path: Path, texto: str) -> None:
    async def caso() -> None:
        async with banco(tmp_path) as b:
            (tmp_path / "grupo_lectura.json").write_text(texto, encoding="utf-8")
            await b.monitor.revisar()
            assert b.activos() == TODOS - {"lectura"}

    asyncio.run(caso())


def _disco_lleno(*_: object, **__: object) -> None:
    raise OSError("disco lleno")


def test_con_el_disco_lleno_el_apagado_vale_para_todos_y_sobrevive_al_reinicio(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def caso() -> None:
        async with banco(tmp_path) as a, banco(tmp_path) as b:
            monkeypatch.setattr(monitor_estado, "_escribir", _disco_lleno)
            for _ in range(5):
                a.pedir("planes", 500)
            await a.monitor.revisar()
            await b.monitor.revisar()
            assert a.activos() == b.activos() == TODOS - {"planes"}
        reinicio = Banco(tmp_path)
        await reinicio.monitor.revisar()
        assert reinicio.activos() == TODOS - {"planes"}
        await reinicio.monitor.detener()

    asyncio.run(caso())


def test_una_carpeta_sin_permiso_apaga_todo_y_al_volver_respeta_el_apagado_por_falla(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def caso() -> None:
        async with banco(tmp_path) as b:
            with monkeypatch.context() as m:
                m.setattr("os.access", lambda *_: False)
                for _ in range(5):
                    b.pedir("planes", 500)
                await b.monitor.revisar()
                assert b.activos() == set()
            await b.monitor.revisar()
            await b.monitor.revisar()
            assert b.activos() == TODOS - {"planes"}  # no reencendió: se anotó en cuanto se pudo
            estado = monitor_estado.leer(tmp_path, "planes")
            assert estado is not None
            assert (estado.estado, estado.motivo) == ("apagado", "errores")

    asyncio.run(caso())


def test_el_monitor_no_borra_el_motivo_de_quien_apago_a_mano(tmp_path: Path) -> None:
    encendido = monitor_estado.encender(tmp_path, "planes", "día 1")
    monitor_estado.apagar(tmp_path, "planes", "pausa", "persona")
    quedo = monitor_estado.apagar(tmp_path, "planes", "errores", "monitor", encendido.marca)
    assert (quedo.origen, quedo.motivo) == ("persona", "pausa")
    assert monitor_estado.leer(tmp_path, "planes") == quedo


def test_una_falla_imprevista_al_leer_apaga_y_no_impide_arrancar(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def caso() -> None:
        async with banco(tmp_path) as b:
            with monkeypatch.context() as m:

                def imprevista(*_: object) -> None:
                    raise RecursionError

                m.setattr(monitor_estado, "leer", imprevista)
                await b.monitor.iniciar()
                assert b.activos() == set()
            await b.monitor.revisar()
            assert b.activos() == TODOS

    asyncio.run(caso())


def test_si_no_puede_anotar_el_apagado_igual_queda_apagado_aqui_y_lo_reintenta(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    async def caso() -> None:
        async with banco(tmp_path) as b:
            with monkeypatch.context() as m:
                m.setattr(monitor_estado, "_escribir", _disco_lleno)
                m.setattr(Path, "unlink", _disco_lleno)  # tampoco deja borrar
                for _ in range(5):
                    b.pedir("planes", 500)
                for _ in range(10):
                    await b.monitor.revisar()
                assert not b.monitor.activo("planes")
            assert caplog.text.count("monitor_no_pudo_anotar_el_apagado") == 1  # una línea, no una por segundo
            await b.monitor.revisar()
            estado = monitor_estado.leer(tmp_path, "planes")
            assert estado is not None
            assert estado.estado == "apagado"

    logging.getLogger("control_entes").propagate = True
    asyncio.run(caso())


def test_un_disco_que_no_responde_apaga_sin_frenar_el_servidor(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    async def caso() -> None:
        async with banco(tmp_path) as b:
            liberar = threading.Event()
            original = monitor_estado.leer

            def colgado(directorio: Path, grupo: str) -> object:
                liberar.wait(10)
                return original(directorio, grupo)

            monkeypatch.setattr(modulo, "ESPERA_DISCO_S", 0.05)
            monkeypatch.setattr(monitor_estado, "leer", colgado)
            vueltas = 0

            async def otra_cosa() -> None:
                nonlocal vueltas
                while True:
                    vueltas += 1
                    await asyncio.sleep(0)

            tarea = asyncio.create_task(otra_cosa())
            await b.monitor.revisar()
            assert b.activos() == set()
            assert vueltas > 10  # el bucle de eventos siguió atendiendo
            liberar.set()
            monkeypatch.setattr(modulo, "ESPERA_DISCO_S", 3)
            await b.monitor.revisar()
            assert b.activos() == TODOS
            tarea.cancel()

    asyncio.run(caso())


class DiscoConPuerta:
    """La lectura del disco se queda esperando hasta ``liberar``; cuenta cuántas veces se leyó la carpeta."""

    def __init__(self, monkeypatch: pytest.MonkeyPatch) -> None:
        self.entro = threading.Event()
        self.liberar = threading.Event()
        self.lecturas = 0
        original = monitor_estado.revisar_directorio

        def revisar_directorio(directorio: Path) -> None:
            self.lecturas += 1
            self.entro.set()
            assert self.liberar.wait(10)
            original(directorio)

        monkeypatch.setattr(monitor_estado, "revisar_directorio", revisar_directorio)

    async def esperar_lectura(self) -> None:
        assert await asyncio.to_thread(self.entro.wait, 10)
        self.entro.clear()


def test_dos_revisiones_a_la_vez_comparten_la_lectura_y_no_apagan_nada(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def caso() -> None:
        async with banco(tmp_path) as b:
            disco = DiscoConPuerta(monkeypatch)

            async def dos_seguidas() -> None:
                await b.monitor.revisar()
                disco.liberar.clear()  # la segunda lectura empieza antes de que la otra revisión vea la primera
                await b.monitor.revisar()

            seguidas = asyncio.create_task(dos_seguidas())
            otra = asyncio.create_task(b.monitor.revisar())
            await disco.esperar_lectura()
            disco.liberar.set()
            await otra
            assert b.activos() == TODOS
            await disco.esperar_lectura()
            tercera = asyncio.create_task(b.monitor.revisar())
            await asyncio.sleep(0)
            disco.liberar.set()
            await asyncio.gather(seguidas, tercera)
            assert b.activos() == TODOS
            assert disco.lecturas == 2  # nadie olvidó la lectura en curso: con el disco lento no se amontonan

    asyncio.run(caso())


def test_si_la_lectura_compartida_falla_de_verdad_todo_queda_apagado(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def caso() -> None:
        async with banco(tmp_path) as b:

            def falla(directorio: Path) -> None:
                raise RuntimeError("imprevista")

            with monkeypatch.context() as m:
                m.setattr(monitor_estado, "revisar_directorio", falla)
                await asyncio.gather(b.monitor.revisar(), b.monitor.revisar())
                assert b.activos() == set()
            await b.monitor.revisar()
            assert b.activos() == TODOS

    asyncio.run(caso())


def test_cerrar_durante_una_lectura_no_pierde_el_apagado_recien_decidido(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def caso() -> None:
        for g in GRUPOS_API:
            monitor_estado.encender(tmp_path, g, "prueba")
        b = Banco(tmp_path)
        await b.monitor.iniciar()
        disco = DiscoConPuerta(monkeypatch)
        await disco.esperar_lectura()  # la del ciclo periódico: ya no lleva lo que se decida desde aquí
        for _ in range(5):
            b.pedir("planes", 500)
        cierre = asyncio.create_task(b.monitor.detener())
        await asyncio.sleep(0.05)
        disco.liberar.set()
        await cierre
        estado = monitor_estado.leer(tmp_path, "planes")
        assert estado is not None
        assert (estado.estado, estado.motivo) == ("apagado", "errores")

    asyncio.run(caso())


def test_cerrar_con_el_disco_lento_no_se_queda_esperando_y_anota_el_apagado_cuando_conteste(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def caso() -> None:
        for g in GRUPOS_API:
            monitor_estado.encender(tmp_path, g, "prueba")
        b = Banco(tmp_path)
        await b.monitor.revisar()
        disco = DiscoConPuerta(monkeypatch)
        en_curso = asyncio.create_task(b.monitor.revisar())
        await disco.esperar_lectura()
        for _ in range(5):
            b.pedir("planes", 500)
        monkeypatch.setattr(modulo, "ESPERA_DISCO_S", 0.05)
        await asyncio.wait_for(b.monitor.detener(), 5)  # el disco sigue sin contestar
        disco.liberar.set()
        await en_curso
        await asyncio.to_thread(b.monitor._hilo.shutdown, wait=True)  # lo mismo que hace Python al terminar
        estado = monitor_estado.leer(tmp_path, "planes")
        assert estado is not None
        assert (estado.estado, estado.motivo) == ("apagado", "errores")

    asyncio.run(caso())


def test_una_revision_cancelada_o_tres_a_la_vez_no_cambian_lo_encendido(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def caso() -> None:
        async with banco(tmp_path) as b:
            disco = DiscoConPuerta(monkeypatch)
            varias = [asyncio.create_task(b.monitor.revisar()) for _ in range(4)]
            await disco.esperar_lectura()
            varias[0].cancel()  # la que empezó la lectura: las demás la siguen esperando
            await asyncio.sleep(0)
            disco.liberar.set()
            resultados = await asyncio.gather(*varias, return_exceptions=True)
            assert isinstance(resultados[0], asyncio.CancelledError)
            assert resultados[1:] == [None] * 3
            assert b.activos() == TODOS
            assert disco.lecturas == 1

    asyncio.run(caso())


def test_detener_sin_iniciar_o_dos_veces_no_falla(tmp_path: Path) -> None:
    async def caso() -> None:
        b = Banco(tmp_path)
        await b.monitor.detener()
        await b.monitor.detener()

    asyncio.run(caso())


# --- Cadena de auditoría ----------------------------------------------------------------------------------------------


async def _verificacion(b: Banco) -> None:
    b.monitor.ofrecer_sesion(SESION)
    if b.monitor._verificacion is not None:
        await b.monitor._verificacion


def test_cadena_rota_apaga_solo_los_grupos_que_escribieron(tmp_path: Path) -> None:
    async def caso() -> None:
        async with banco(tmp_path) as b:
            b.pedir("lectura", 200)
            await _verificacion(b)
            assert b.cadena.sesiones == []  # sin escrituras no se verifica nada
            b.cadena.resultado = False
            b.pedir("planes", 201, escribe=True)
            await _verificacion(b)
            assert b.cadena.sesiones == [SESION]
            assert b.activos() == TODOS - {"planes"}
            await b.monitor.revisar()
            estado = monitor_estado.leer(tmp_path, "planes")
            assert estado is not None
            assert estado.motivo == "cadena_auditoria"

    asyncio.run(caso())


def test_la_cadena_se_verifica_como_mucho_una_vez_por_intervalo(tmp_path: Path) -> None:
    async def caso() -> None:
        async with banco(tmp_path) as b:
            for _ in range(30):
                b.pedir("planes", 200, escribe=True, segundos=1)
                await _verificacion(b)
            assert len(b.cadena.sesiones) == 1
            b.reloj.t += 60
            await _verificacion(b)  # una petición cualquiera, sin escribir: quedaban escrituras sin verificar
            assert len(b.cadena.sesiones) == 2
            b.reloj.t += 60
            await _verificacion(b)
            assert len(b.cadena.sesiones) == 2  # ya no hay nada pendiente

    asyncio.run(caso())


def test_no_poder_verificar_no_apaga_y_se_reintenta(tmp_path: Path) -> None:
    async def caso() -> None:
        async with banco(tmp_path) as b:
            b.cadena.resultado = RuntimeError("base ocupada")
            b.pedir("planes", 200, escribe=True)
            await _verificacion(b)
            assert b.activos() == TODOS
            b.reloj.t += 60
            b.cadena.resultado = False
            await _verificacion(b)
            assert b.activos() == TODOS - {"planes"}

    asyncio.run(caso())


def test_una_escritura_que_termino_en_500_tambien_obliga_a_verificar(tmp_path: Path) -> None:
    async def caso() -> None:
        async with banco(tmp_path) as b:
            b.pedir("planes", 500, escribe=True)  # pudo alcanzar a guardar
            await _verificacion(b)
            assert len(b.cadena.sesiones) == 1

    asyncio.run(caso())


def test_una_verificacion_lenta_descansa_veinte_veces_lo_que_tardo(tmp_path: Path) -> None:
    async def caso() -> None:
        async with banco(tmp_path) as b:

            async def lenta(sesion: Sesion) -> bool:
                b.reloj.t += 10
                return await b.cadena(sesion)

            b.monitor._verificar_cadena = lenta
            for espera, veces in ((0, 1), (199, 1), (2, 2)):
                b.reloj.t += espera
                b.pedir("planes", 200, escribe=True, segundos=0)
                await _verificacion(b)
                assert len(b.cadena.sesiones) == veces

    asyncio.run(caso())


@pytest.mark.parametrize(
    ("metodo", "ruta", "escribe"),
    [
        ("POST", "/api/v1/auditoria/verificar", False),
        ("POST", "/x/api/v1/auditoria/verificar", False),
        ("GET", "/api/v1/catalogos/entes", False),
        ("PUT", "/api/v1/cruces/temas", True),
    ],
)
def test_que_peticiones_obligan_a_verificar(tmp_path: Path, metodo: str, ruta: str, escribe: bool) -> None:
    async def caso() -> None:
        async with banco(tmp_path) as b:

            async def app(_: Scope, __: Receive, send: Send) -> None:
                await send({"type": "http.response.start", "status": 200, "headers": []})

            async def recibir() -> Message:
                return {"type": "http.request", "body": b"", "more_body": False}

            async def enviar(_: Message) -> None: ...

            raiz = "/x" if ruta.startswith("/x") else ""
            scope = {"type": "http", "method": metodo, "path": ruta, "root_path": raiz}
            await MiddlewareMonitor(app, b.monitor)(scope, recibir, enviar)
            assert b.monitor._grupos["lectura"].sin_verificar is escribe

    asyncio.run(caso())


# --- Configuración, direcciones y herramienta -----------------------------------------------------------------

_BASE = {"CE_ENTORNO": "prueba", "CE_ORIGENES_PERMITIDOS": "https://app.ejemplo.test"}


def test_por_defecto_apagado_aunque_haya_umbrales(tmp_path: Path) -> None:
    assert Config.desde_entorno(_BASE).monitor is None
    assert Config.desde_entorno({**_BASE, "CE_MONITOR_ERRORES": "9"}).monitor is None
    leida = Config.desde_entorno(
        {**_BASE, "CE_MONITOR_MODO": "encendido", "CE_MONITOR_DIRECTORIO": str(tmp_path), "CE_MONITOR_ERRORES": "9"}
    ).monitor
    assert leida == ConfigMonitor(directorio=tmp_path, errores=9)


@pytest.mark.parametrize(
    ("variables", "nombrada"),
    [
        ({"CE_MONITOR_MODO": "si"}, "CE_MONITOR_MODO"),
        ({"CE_MONITOR_MODO": "encendido"}, "CE_MONITOR_DIRECTORIO"),
        ({"CE_MONITOR_MODO": "encendido", "CE_MONITOR_DIRECTORIO": "relativo"}, "CE_MONITOR_DIRECTORIO"),
        ({"CE_MONITOR_ERRORES": "0"}, "CE_MONITOR_ERRORES"),
        ({"CE_MONITOR_LENTAS_PORCENTAJE": "101"}, "CE_MONITOR_LENTAS_PORCENTAJE"),
    ],
)
def test_una_variable_mal_escrita_no_arranca(variables: dict[str, str], nombrada: str) -> None:
    with pytest.raises(ErrorConfiguracion) as error:
        Config.desde_entorno({**_BASE, **variables})
    assert [p for p in error.value.problemas if nombrada in p]


def test_direcciones_de_cada_grupo() -> None:
    assert grupo_de_ruta({"path": "/api/v1/planes/datos"}) == ("planes", "planes")
    assert grupo_de_ruta({"path": "/x/api/v1/cuentas", "root_path": "/x"}) == ("sistema_cuentas", "cuentas")
    for fuera in ("/salud", "/api/v1/interruptor", "/api/v1/identidad/yo", "/api/v1/planesx", "/api/v1/", ""):
        assert grupo_de_ruta({"path": fuera}) is None
    assert set(GRUPO_DE_MODULO.values()) == TODOS


def test_la_herramienta_enciende_apaga_y_muestra(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    monkeypatch.delenv("CE_MONITOR_DIRECTORIO", raising=False)
    assert herramienta.main(["estado"]) == 2
    monkeypatch.setenv("CE_MONITOR_DIRECTORIO", str(tmp_path))
    assert herramienta.main(["encender", "lectura", "--motivo", "día 1"]) == 0
    encendido = monitor_estado.leer(tmp_path, "lectura")
    assert encendido is not None
    assert (encendido.estado, encendido.origen) == ("encendido", "persona")
    assert herramienta.main(["apagar", "lectura", "--motivo", "pausa"]) == 0
    capsys.readouterr()
    assert herramienta.main(["estado"]) == 0
    salida = capsys.readouterr().out.splitlines()
    assert salida[0].startswith("lectura: APAGADO desde ")
    assert "nadie lo ha encendido" in salida[1]
    for mal in ("", "   ", "x" * 201, "a\x1b[2J"):
        with pytest.raises(SystemExit):
            herramienta.main(["encender", "planes", "--motivo", mal])
    with pytest.raises(SystemExit):
        herramienta.main(["encender", "../planes", "--motivo", "x"])
    assert [p.name for p in tmp_path.iterdir()] == ["grupo_lectura.json"]
    monkeypatch.setenv("CE_MONITOR_DIRECTORIO", "relativa")
    assert herramienta.main(["estado"]) == 2
    monkeypatch.setenv("CE_MONITOR_DIRECTORIO", str(tmp_path / "no-existe"))
    assert herramienta.main(["encender", "lectura", "--motivo", "x"]) == 1


# --- H-4: encender sin consola, con una orden fechada ----------------------------------------------------

ORDEN = datetime(2026, 12, 28, 12, 30, tzinfo=UTC)  # 7:30 a. m. en Colombia


async def _arrancar(directorio: Path, minutos: float, orden: datetime = ORDEN) -> Banco:
    """Un arranque del servidor ``minutos`` después de ``ORDEN``."""
    b = Banco(directorio, ConfigMonitor(directorio=directorio, encendido_el=orden))
    b.monitor._calendario = lambda: ORDEN + timedelta(minutes=minutos)
    await b.monitor.iniciar()
    return b


def test_la_orden_fechada_enciende_al_arrancar_y_el_apagado_automatico_sigue(tmp_path: Path) -> None:
    async def caso() -> None:
        b = await _arrancar(tmp_path, 3)
        assert b.activos() == TODOS
        for _ in range(5):
            b.pedir("planes", 500)
        assert b.activos() == TODOS - {"planes"}
        await b.monitor.detener()
        # la misma orden, todavía vigente y con el disco conservado: ya se usó, no reenciende lo que el monitor apagó
        b = await _arrancar(tmp_path, 10)
        assert b.activos() == TODOS - {"planes"}
        await b.monitor.detener()

    asyncio.run(caso())


def test_un_reinicio_con_el_disco_borrado_no_reenciende(tmp_path: Path) -> None:
    """Render borra el disco en cada reinicio: pasada la vigencia, la orden vieja no vale y todo amanece apagado."""

    async def caso() -> None:
        for n, (minutos, enciende) in enumerate(
            [(-6, False), (-4, True), (0, True), (20, True), (21, False), (60 * 24 * 30, False)]
        ):
            nuevo = tmp_path / str(n)
            nuevo.mkdir()
            b = await _arrancar(nuevo, minutos)
            assert b.activos() == (TODOS if enciende else set()), minutos
            await b.monitor.detener()

    asyncio.run(caso())


def test_con_disco_conservado_un_reinicio_tardio_respeta_lo_encendido_y_una_orden_nueva_manda(tmp_path: Path) -> None:
    async def caso() -> None:
        ahora = datetime.now(UTC)
        monitor_estado.encender_por_orden(tmp_path, "lectura", ahora - timedelta(hours=2))
        monitor_estado.apagar(tmp_path, "planes", "errores", "monitor")
        b = await _arrancar(tmp_path, 60 * 24)
        assert b.activos() == {"lectura"}
        await b.monitor.detener()
        # lo apagado después de la orden queda apagado; una orden posterior lo enciende
        assert monitor_estado.encender_por_orden(tmp_path, "planes", ahora - timedelta(minutes=1)) is False
        assert monitor_estado.encender_por_orden(tmp_path, "planes", datetime.now(UTC) + timedelta(minutes=1)) is True

    asyncio.run(caso())


def test_si_no_se_sabe_que_habia_o_no_hay_carpeta_la_orden_no_enciende(tmp_path: Path) -> None:
    async def caso() -> None:
        (tmp_path / "grupo_planes.json").write_text("{", encoding="utf-8")
        sin_fecha = '{"estado":"apagado","marca":"x","origen":"monitor","motivo":"errores","momento":"?"}'
        (tmp_path / "grupo_lectura.json").write_text(sin_fecha, encoding="utf-8")
        b = await _arrancar(tmp_path, 1)
        assert b.activos() == TODOS - {"planes", "lectura"}
        await b.monitor.detener()
        b = await _arrancar(tmp_path / "no-existe", 1)
        assert b.activos() == set()
        await b.monitor.detener()

    asyncio.run(caso())


def test_la_orden_se_escribe_en_hora_de_colombia(tmp_path: Path) -> None:
    env = {**_BASE, "CE_MONITOR_MODO": "encendido", "CE_MONITOR_DIRECTORIO": str(tmp_path)}
    leida = Config.desde_entorno({**env, "CE_MONITOR_ENCENDIDO_EL": " 2026-12-28 07:30 "}).monitor
    assert leida is not None
    assert leida.encendido_el == ORDEN
    assert not leida.orden_mal_escrita
    sin_cero = Config.desde_entorno({**env, "CE_MONITOR_ENCENDIDO_EL": "2026-12-28 7:30"}).monitor
    assert sin_cero == leida
    vacia = Config.desde_entorno({**env, "CE_MONITOR_ENCENDIDO_EL": "  "}).monitor
    assert vacia is not None
    assert (vacia.encendido_el, vacia.orden_mal_escrita) == (None, False)


@pytest.mark.parametrize(
    "mala", ["28/12/2026 7:30", "2026-12-28", "2026-02-30 07:30", "2026-12-28 24:00", "si", "2026-12-28T07:30"]
)
def test_una_fecha_mal_escrita_arranca_con_todo_apagado(
    tmp_path: Path, mala: str, caplog: pytest.LogCaptureFixture
) -> None:
    """Si impidiera arrancar, Render dejaría el servidor anterior con los grupos viejos: quien apaga un grupo y escribe
    mal la hora creería haberlo apagado."""
    env = {**_BASE, "CE_MONITOR_MODO": "encendido", "CE_MONITOR_DIRECTORIO": str(tmp_path)}
    leida = Config.desde_entorno({**env, "CE_MONITOR_ENCENDIDO_EL": mala}).monitor
    assert leida is not None

    async def caso() -> None:
        b = Banco(tmp_path, leida)
        await b.monitor.iniciar()
        assert b.activos() == set()
        await b.monitor.detener()

    asyncio.run(caso())
    assert "monitor_orden_no_vigente" in caplog.text
