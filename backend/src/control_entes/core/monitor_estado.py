"""Estado de cada grupo del monitor en disco (B-53; docs/backend/B53_MONITOR_Y_APAGADO.md).

Un archivo por grupo, ``grupo_<nombre>.json``, en ``CE_MONITOR_DIRECTORIO``. Es lo ÚNICO que comparten los procesos
(workers) del servidor y lo que sobrevive a un reinicio. Regla: un grupo está encendido SOLO si su archivo lo dice.
Sin archivo, ilegible, con otra forma o en un directorio donde no se puede escribir (no habría cómo dejar anotado un
apagado) → apagado. Por eso un disco que se borra al reiniciar deja todo apagado; nunca reenciende solo.

Solo se escribe ``encendido`` por decisión de una persona: con ``control_entes.herramientas.monitor`` o con la orden
fechada ``CE_MONITOR_ENCENDIDO_EL`` (``encender_por_orden``). Por su cuenta, el monitor solo escribe ``apagado``.
Los archivos no llevan datos personales ni secretos. Todo aquí es síncrono: el monitor lo llama desde un hilo aparte.
"""

from __future__ import annotations

import json
import os
import time
from dataclasses import asdict, dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import Final, Literal
from uuid import uuid4

# En Windows os.replace falla si otro proceso está leyendo el archivo en ese instante
_INTENTOS_DE_REEMPLAZO: Final = 20


class EstadoIlegible(Exception):
    """No se puede saber con certeza el estado: se trata como apagado."""


@dataclass(frozen=True, slots=True)
class EstadoGrupo:
    """``marca`` identifica el encendido: cambia cada vez que una persona enciende el grupo."""

    estado: Literal["encendido", "apagado"]
    marca: str
    origen: Literal["persona", "monitor"]
    motivo: str
    momento: str


def _ahora() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


def _archivo(directorio: Path, grupo: str) -> Path:
    return directorio / f"grupo_{grupo}.json"


def revisar_directorio(directorio: Path) -> None:
    if not directorio.is_dir():
        raise EstadoIlegible("el directorio no existe")
    if not os.access(directorio, os.W_OK):
        raise EstadoIlegible("sin permiso de escritura en el directorio")


def leer(directorio: Path, grupo: str) -> EstadoGrupo | None:
    """El estado escrito; ``None`` si nadie ha encendido el grupo en este directorio."""
    try:
        texto = _archivo(directorio, grupo).read_text(encoding="utf-8")
    except FileNotFoundError:
        return None
    except (OSError, UnicodeDecodeError) as exc:
        raise EstadoIlegible(type(exc).__name__) from exc
    try:
        datos = json.loads(texto)
        if datos["estado"] not in ("encendido", "apagado") or not datos["marca"]:
            raise ValueError
        if not all(isinstance(v, str) for v in datos.values()):
            raise ValueError
        return EstadoGrupo(**datos)
    except (ValueError, TypeError, KeyError, AttributeError) as exc:
        raise EstadoIlegible("el archivo no tiene la forma esperada") from exc


def _escribir(directorio: Path, grupo: str, estado: EstadoGrupo) -> None:
    """Reemplazo atómico: quien lee ve el archivo viejo o el nuevo, nunca uno a medias."""
    temporal = directorio / f".{grupo}.{uuid4().hex}.tmp"
    try:
        with temporal.open("w", encoding="utf-8") as f:
            json.dump(asdict(estado), f, ensure_ascii=False)
            f.flush()
            os.fsync(f.fileno())
        for intento in range(_INTENTOS_DE_REEMPLAZO):
            try:
                temporal.replace(_archivo(directorio, grupo))
                return
            except PermissionError:
                if intento == _INTENTOS_DE_REEMPLAZO - 1:
                    raise
                time.sleep(0.01)
    finally:
        temporal.unlink(missing_ok=True)


def encender(directorio: Path, grupo: str, motivo: str) -> EstadoGrupo:
    """Solo para la herramienta de línea de comandos (una persona). Marca nueva: los conteos empiezan de cero."""
    nuevo = EstadoGrupo("encendido", uuid4().hex, "persona", motivo, _ahora())
    _escribir(directorio, grupo, nuevo)
    return nuevo


def encender_por_orden(directorio: Path, grupo: str, orden: datetime) -> bool:
    """H-4: enciende por la orden fechada de ``CE_MONITOR_ENCENDIDO_EL``, UNA sola vez. Devuelve si lo hizo.

    No hace nada si esa orden ya se usó aquí (aunque después el monitor o una persona apagaran el grupo) o si lo último
    anotado es posterior a ella. Lanza ``EstadoIlegible`` si no se sabe qué había: ante la duda, apagado."""
    marca = f"orden-{orden.astimezone(UTC):%Y%m%dT%H%MZ}"
    actual = leer(directorio, grupo)
    if actual is not None:
        try:
            ya_decidido = actual.marca == marca or datetime.fromisoformat(actual.momento) >= orden
        except (ValueError, TypeError) as exc:
            raise EstadoIlegible("el archivo no dice cuándo se decidió") from exc
        if ya_decidido:
            return False
    _escribir(directorio, grupo, EstadoGrupo("encendido", marca, "persona", "orden en la configuración", _ahora()))
    return True


def apagar(
    directorio: Path, grupo: str, motivo: str, origen: Literal["persona", "monitor"], marca: str | None = None
) -> EstadoGrupo:
    """Deja el grupo apagado. Con ``marca``, solo si sigue vigente ESE encendido: un proceso con conteos viejos no apaga
    lo que una persona acaba de volver a encender. Devuelve el estado que quedó. Ante la duda (ilegible), apaga.

    Si no se puede escribir (disco lleno), borra el archivo: borrar no pide espacio y sin archivo el grupo está apagado
    para todos los procesos y también después de un reinicio. Solo se pierde el motivo, que queda en el registro."""
    try:
        actual = leer(directorio, grupo)
    except EstadoIlegible:
        actual = None
    if marca is not None and actual is not None and (actual.estado == "apagado" or actual.marca != marca):
        return actual
    nuevo = EstadoGrupo("apagado", marca or (actual.marca if actual else uuid4().hex), origen, motivo, _ahora())
    try:
        _escribir(directorio, grupo, nuevo)
    except OSError:
        _archivo(directorio, grupo).unlink(missing_ok=True)
    return nuevo
