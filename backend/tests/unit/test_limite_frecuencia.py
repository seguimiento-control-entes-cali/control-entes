"""B-25: límite de frecuencia por copia (``core/limite_frecuencia.py``) y casos de uso de ``auditoria`` sin base."""

from __future__ import annotations

import pytest

from control_entes.core.limite_frecuencia import Limitado, LimitadorFrecuencia
from control_entes.modules.auditoria.aplicacion import casos
from control_entes.modules.auditoria.dominio.modelos import (
    MAXIMO_EVENTOS,
    MENSAJE_SIN_RESULTADO,
    EventoAuditoria,
    ResultadoVerificacion,
    SinResultado,
)

pytestmark = pytest.mark.anyio


@pytest.fixture
def anyio_backend() -> str:
    return "asyncio"


class Reloj:
    def __init__(self) -> None:
        self.t = 1000.0

    def __call__(self) -> float:
        return self.t


async def test_un_usuario_espera_el_intervalo_completo_entre_operaciones() -> None:
    reloj = Reloj()
    lim = LimitadorFrecuencia(30, 5, reloj=reloj)
    async with lim.turno("ana"):
        pass
    reloj.t += 10
    with pytest.raises(Limitado) as exc:
        async with lim.turno("ana"):
            pytest.fail("no debía entrar")  # pragma: no cover
    assert (exc.value.espera_s, exc.value.motivo) == (20, "por_usuario")
    async with lim.turno("beto"):  # otro usuario no espera
        pass
    reloj.t += 20
    async with lim.turno("ana"):  # cumplido el intervalo, vuelve a poder
        pass


async def test_la_espera_se_redondea_hacia_arriba_y_nunca_es_cero() -> None:
    reloj = Reloj()
    lim = LimitadorFrecuencia(30, 5, reloj=reloj)
    async with lim.turno("ana"):
        pass
    reloj.t += 29.9
    with pytest.raises(Limitado) as exc:
        async with lim.turno("ana"):
            pass  # pragma: no cover
    assert exc.value.espera_s == 1


async def test_no_hay_mas_de_las_simultaneas_permitidas_y_el_turno_se_libera_aunque_falle() -> None:
    lim = LimitadorFrecuencia(30, 1, reloj=Reloj())
    async with lim.turno("ana"):
        with pytest.raises(Limitado) as exc:
            async with lim.turno("beto"):
                pass  # pragma: no cover
        assert (exc.value.espera_s, exc.value.motivo) == (5, "simultaneas")
    with pytest.raises(RuntimeError):
        async with lim.turno("carla"):
            raise RuntimeError("falla dentro")
    async with lim.turno("dario"):  # el turno de carla se liberó pese al error
        pass


async def test_un_rechazo_por_simultaneas_no_gasta_el_intervalo_del_usuario() -> None:
    lim = LimitadorFrecuencia(30, 1, reloj=Reloj())
    async with lim.turno("ana"):
        with pytest.raises(Limitado):
            async with lim.turno("beto"):
                pass  # pragma: no cover
    async with lim.turno("beto"):  # beto no quedó marcado: puede de inmediato
        pass


async def test_la_tabla_de_usuarios_tiene_tope() -> None:
    reloj = Reloj()
    lim = LimitadorFrecuencia(30, 1, max_claves=3, reloj=reloj)
    for nombre in ("a", "b", "c", "d"):
        async with lim.turno(nombre):
            pass
    assert len(lim._ultimo) == 3  # se borró la más antigua («a»)
    assert "a" not in lim._ultimo


@pytest.mark.parametrize(("intervalo", "simultaneas", "tope"), [(0, 1, 1), (30, 0, 1), (30, 1, 0)])
def test_parametros_invalidos(intervalo: float, simultaneas: int, tope: int) -> None:
    with pytest.raises(ValueError, match="intervalo_s"):
        LimitadorFrecuencia(intervalo, simultaneas, max_claves=tope)


# --- casos de uso --------------------------------------------------------------------------------------------------


class RepoFalso:
    def __init__(self, resultado: ResultadoVerificacion | None) -> None:
        self.resultado = resultado
        self.limite_pedido = 0

    async def eventos_recientes(self, limite: int) -> list[EventoAuditoria]:
        self.limite_pedido = limite
        return []

    async def verificar_cadena(self) -> ResultadoVerificacion | None:
        return self.resultado


async def test_eventos_pide_los_300_del_contrato() -> None:
    repo = RepoFalso(None)
    assert await casos.eventos(repo) == []
    assert repo.limite_pedido == MAXIMO_EVENTOS == 300


async def test_verificar_sin_fila_es_error_con_el_texto_de_la_3_0() -> None:
    with pytest.raises(SinResultado, match=MENSAJE_SIN_RESULTADO):
        await casos.verificar(RepoFalso(None))
    r = ResultadoVerificacion(ok=False, total=4, primer_id_roto=4)
    assert await casos.verificar(RepoFalso(r)) == r
