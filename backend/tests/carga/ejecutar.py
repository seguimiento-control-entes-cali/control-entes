"""Prueba de carga del backend (B-44). Uso (desde ``backend/``)::

    uv run python -m tests.carga.ejecutar --parte local --usuarios 80 --duracion 300 --factor 10
    uv run python -m tests.carga.ejecutar --parte real --usuarios 240 --duracion 300 --cuentas <uuid>,<uuid>,...
    uv run python -m tests.carga.ejecutar --parte render --usuarios 80 --duracion 300 --url-render https://<prueba>.onrender.com

Qué hace (docs/backend/PRUEBA_CARGA_B44.md §2 a §4):

1. Revisa las guardas (``tests/carga/guardas.py``) ANTES de todo: nunca producción.
2. Genera en memoria la llave de prueba y publica su JWKS en 127.0.0.1 (``tests/carga/sesiones.py``).
3. Parte ``local``: crea la base desechable con el volumen ×factor (``preparar_local.py``) y mide
   ``verificar_cadena_auditoria()``. Parte ``real``: usa ``CE_PRUEBA_BD_URL`` (control-entes-prueba, SOLO LECTURA).
4. Arranca el backend con uvicorn en 127.0.0.1 (``--workers`` copias, ``CE_BD_POOL_MAX`` conexiones cada una).
5. Comprueba cada cuenta con ``GET /identidad/yo`` (rol y dependencia salen del perfil de la base, no del token).
6. Lanza los usuarios virtuales en rampa; cada uno abre pantallas al azar (pesos de ``escenario.py``) con una pausa
   entre ``--pausa-min`` y ``--pausa-max`` segundos. Mide cada pantalla y cada petición; cuenta conexiones.
7. Apaga todo; en ``local`` vuelve a verificar la cadena de auditoría (debe dar ok) y borra la base.
8. Escribe el resultado en JSON (``--salida``) y en Markdown (``--resumen-md``, p. ej. ``$GITHUB_STEP_SUMMARY``).

Parte ``render`` (PRUEBA_CARGA_B44.md §12): NO arranca backend ni abre la base. Mide el servidor REAL de prueba en
Render con sesiones REALES de control-entes-prueba (``tests/carga/render.py``), SOLO lecturas, tras comprobar
``/salud`` (con commit), ``/salud/lista`` y que el servidor acepta los tokens (un 401 detiene todo: el servidor no
verifica con las llaves de prueba).

Código de salida: 0 = medición completa (cumpla o no el criterio; el resumen lo dice); 2 = guardas o datos de entrada;
1 = la corrida no es válida (backend no arrancó, ninguna cuenta usable o cadena de auditoría rota);
3 = con ``--exigir-criterio``, la medición no cumplió p95 < 2 s y 0 % de 5xx.
"""

from __future__ import annotations

import argparse
import asyncio
import json
import os
import random
import secrets
import sys
import time
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field
from datetime import UTC, date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Final

import httpx2

from tests.carga import escenario, render
from tests.carga.guardas import URL_RENDER_PRUEBA, CargaNoPermitida, validar_entorno, validar_entorno_render
from tests.carga.medicion import Muestra, MuestreadorConexiones, cumple, resumir
from tests.carga.preparar_local import BaseDeCarga, borrar_base_de_carga, contar, crear_base_de_carga, verificar_cadena
from tests.carga.sesiones import FirmanteDePrueba, ServidorJwks
from tests.prueba_real.guardas import REF_PRUEBA

RAIZ_BACKEND: Final = Path(__file__).resolve().parents[2]
COLOMBIA: Final = timezone(timedelta(hours=-5))  # sin horario de verano
URL_PRUEBA: Final = f"https://{REF_PRUEBA}.supabase.co"
URL_FICTICIA_LOCAL: Final = "https://cargalocalficticia00.supabase.co"  # 20 letras: pasa la forma de CE_SUPABASE_URL
FABRICA: Final = {"real": "control_entes.main:app_desde_entorno", "local": "tests.carga.servidor_local:app_carga_local"}
PDF_FICTICIO: Final = b"%PDF-1.4 ficticio de la prueba de carga B-44 "


def _hoy() -> date:
    return datetime.now(COLOMBIA).date()


@dataclass(slots=True)
class CuentaViva:
    id: str
    rol: str
    dependencia_id: int | None
    token: str = field(repr=False)


@dataclass(slots=True)
class Contexto:
    cliente: httpx2.AsyncClient
    cuentas: list[CuentaViva]
    escrituras: bool
    vigencia: int
    planes: list[str]
    ente_id: int | None
    acciones_por_dep: dict[int, list[str]]
    inicio: float
    planes_por_dep: dict[int, list[str]] = field(default_factory=dict)
    detalles: dict[str, str] = field(default_factory=dict)  # primer texto de cada error, por ruta y código
    muestras_pantallas: list[Muestra] = field(default_factory=list)
    muestras_peticiones: list[Muestra] = field(default_factory=list)


async def _peticion(
    ctx: Contexto, nombre: str, metodo: str, ruta: str, token: str, **kw: Any
) -> httpx2.Response | None:
    cabeceras = {"Authorization": f"Bearer {token}", **kw.pop("headers", {})}
    t0 = time.perf_counter()
    try:
        r: httpx2.Response | None = await ctx.cliente.request(metodo, ruta, headers=cabeceras, **kw)
        estado = r.status_code if r is not None else 0
    except httpx2.HTTPError as exc:
        r, estado = None, 0
        ctx.detalles.setdefault(f"{nombre} sin respuesta", type(exc).__name__)
    if r is not None and estado >= 400:
        ctx.detalles.setdefault(f"{nombre} {estado}", r.text[:200])
    ctx.muestras_peticiones.append(Muestra(nombre, estado, time.perf_counter() - t0, t0 - ctx.inicio))
    return r


def _planes_de(ctx: Contexto, cuenta: CuentaViva) -> list[str]:
    """Planes que esa cuenta puede abrir: todos para supervisión; para una dependencia, los que tienen acciones suyas
    (la primera corrida en Actions, 8-dic-2026, dio 404 al pedir a una dependencia planes ajenos)."""
    if cuenta.rol in escenario.SUPERVISION:
        return ctx.planes
    return ctx.planes_por_dep.get(cuenta.dependencia_id or -1, [])


async def _pantalla_lectura(
    ctx: Contexto, pantalla: escenario.Pantalla, cuenta: CuentaViva, etiquetas: dict[str, str] | None
) -> list[int]:
    rutas = []
    for p in pantalla.peticiones:
        ruta = p.ruta.replace("{vigencia}", str(ctx.vigencia))
        if "{plan_id}" in ruta:
            ruta = ruta.replace("{plan_id}", random.choice(_planes_de(ctx, cuenta)))  # noqa: S311 - mezcla, no seguridad
        rutas.append((p, ruta))
    # Histórico «condicional»: se manda la etiqueta de la última respuesta, como la 3.0 (RENDIMIENTO_X100.md §6)
    vistas = etiquetas or {}
    respuestas = await asyncio.gather(
        *(
            _peticion(
                ctx,
                p.nombre,
                p.metodo,
                r,
                cuenta.token,
                headers={"If-None-Match": vistas[r]} if r in vistas else {},
            )
            for p, r in rutas
        )
    )
    if etiquetas is not None:
        for (_, ruta), resp in zip(rutas, respuestas, strict=True):
            if resp is not None and "etag" in resp.headers:
                etiquetas[ruta] = resp.headers["etag"]
    return [r.status_code if r is not None else 0 for r in respuestas]


def _numero(cifras: int) -> str:
    return "".join(str(secrets.randbelow(10)) for _ in range(cifras))


def _subida(datos: dict[str, str], archivo: bytes = b"") -> dict[str, Any]:
    """Datos y archivo juntos en el cuerpo, como la 3.0 (``core/datos_y_archivo.py``, AD-34)."""
    return {
        "content": json.dumps(datos).encode() + b"\n" + archivo,
        "headers": {"Content-Type": "application/vnd.control-entes.datos-y-archivo"},
    }


async def _crear_y_cerrar(ctx: Contexto, cuenta: CuentaViva) -> list[int]:
    hoy = _hoy()
    cuerpo = {
        "radicado": f"{hoy.year}EE{_numero(9)}",
        "vigencia": hoy.year,
        "ente_id": ctx.ente_id,
        "dependencia_id": cuenta.dependencia_id,
        "asunto": "PRUEBA · requerimiento de la prueba de carga",
        "fecha_radicacion": (hoy - timedelta(days=5)).isoformat(),
        "fecha_limite": (hoy + timedelta(days=10)).isoformat(),
    }
    r = await _peticion(
        ctx, "requerimientos (crear)", "POST", escenario.API + "/requerimientos", cuenta.token, json=cuerpo
    )
    if r is None or r.status_code != 201:
        return [r.status_code if r is not None else 0]
    req = r.json()["id"]
    c = await _peticion(
        ctx,
        "requerimientos (cerrar)",
        "POST",
        f"{escenario.API}/requerimientos/{req}/cierre",
        cuenta.token,
        **_subida(
            {"orfeo": f"{hoy.year}{_numero(10)}", "fecha": hoy.isoformat(), "tipo_archivo": "application/pdf"},
            PDF_FICTICIO + secrets.token_bytes(16),
        ),
    )
    return [201, c.status_code if c is not None else 0]


async def _reportar_avance(ctx: Contexto, cuenta: CuentaViva) -> list[int]:
    acciones = ctx.acciones_por_dep.get(cuenta.dependencia_id or -1, [])
    if not acciones:
        return []
    hoy = _hoy()
    r = await _peticion(
        ctx,
        "planes/avances (reportar)",
        "POST",
        f"{escenario.API}/planes/acciones/{random.choice(acciones)}/avances",  # noqa: S311
        cuenta.token,
        **_subida(
            {
                "fecha_corte": hoy.isoformat(),
                "cantidad": "1",
                "descripcion": "PRUEBA · avance de la prueba de carga",
                "radicado_orfeo": f"{hoy.year}{_numero(10)}",
            }
        ),
    )
    return [r.status_code if r is not None else 0]


async def _abrir(
    ctx: Contexto, pantalla: escenario.Pantalla, cuenta: CuentaViva, etiquetas: dict[str, str] | None = None
) -> None:
    t0 = time.perf_counter()
    acciones: dict[str, Callable[[Contexto, CuentaViva], Awaitable[list[int]]]] = {
        "crear_y_cerrar_requerimiento": _crear_y_cerrar,
        "reportar_avance": _reportar_avance,
    }
    if pantalla.nombre in acciones:
        estados = await acciones[pantalla.nombre](ctx, cuenta)
    else:
        estados = await _pantalla_lectura(ctx, pantalla, cuenta, etiquetas)
    if not estados:
        return
    peor = max(estados, key=lambda e: (e == 0 or e >= 500, e >= 400, e))
    ctx.muestras_pantallas.append(Muestra(pantalla.nombre, peor, time.perf_counter() - t0, t0 - ctx.inicio))


async def _usuario(ctx: Contexto, n: int, args: argparse.Namespace, fin: float) -> None:
    cuenta = ctx.cuentas[n % len(ctx.cuentas)]
    disponibles = [
        p
        for p in escenario.pantallas(cuenta.rol, escrituras=ctx.escrituras, historico=args.historico)
        if (p.nombre != "plan_detalle" or _planes_de(ctx, cuenta))
        and (p.nombre != "reportar_avance" or ctx.acciones_por_dep.get(cuenta.dependencia_id or -1))
        and (p.nombre != "crear_y_cerrar_requerimiento" or (ctx.ente_id and cuenta.dependencia_id))
    ]
    pesos = [p.peso for p in disponibles]
    etiquetas: dict[str, str] | None = {} if args.historico == "condicional" else None
    await asyncio.sleep(args.rampa * n / max(1, args.usuarios))
    await _abrir(ctx, escenario.INICIO, cuenta)
    while time.perf_counter() < fin:
        await asyncio.sleep(random.uniform(args.pausa_min, args.pausa_max))  # noqa: S311
        if time.perf_counter() >= fin:
            break
        await _abrir(ctx, random.choices(disponibles, weights=pesos)[0], cuenta, etiquetas)  # noqa: S311


def _entorno_backend(args: argparse.Namespace, url_bd: str, jwks_url: str, base: BaseDeCarga | None) -> dict[str, str]:
    env = {k: v for k, v in os.environ.items() if not k.startswith("CE_")}
    env.update(
        {
            "CE_ENTORNO": "prueba",
            "CE_ORIGENES_PERMITIDOS": "http://localhost",
            "CE_SUPABASE_URL": URL_PRUEBA if args.parte == "real" else URL_FICTICIA_LOCAL,
            "CE_AUTH_MODO": "jwks",
            "CE_AUTH_JWKS_URL": jwks_url,
            "CE_AUTH_ALGORITMOS": "ES256",
            "CE_BD_URL": url_bd,
            "CE_BD_POOL_MIN": "1",
            "CE_BD_POOL_MAX": str(args.pool_max),
            "CE_NIVEL_REGISTRO": "WARNING",
            # AD-36: todos los usuarios virtuales comparten pocas cuentas y una dirección; aquí se mide el servidor, no
            # el tope por persona (ese cálculo está en DISENO_BACKEND §26.3).
            "CE_LIMITE_USUARIO_MINUTO": "1000000",
            "CE_LIMITE_USUARIO_RAFAGA": "1000000",
            "CE_LIMITE_IP_MINUTO": "1000000",
            "CE_LIMITE_IP_RAFAGA": "1000000",
        }
    )
    if base is not None:
        env["CE_PG_ADMIN_URL"] = base.url_servidor
        env["CE_CARGA_URL_ADMIN_BD"] = base.url_admin
    return env


async def _esperar_backend(cliente: httpx2.AsyncClient, proceso: asyncio.subprocess.Process) -> bool:
    for _ in range(120):
        if proceso.returncode is not None:
            return False
        try:
            if (await cliente.get("/salud")).status_code == 200:
                return True
        except httpx2.HTTPError:
            pass
        await asyncio.sleep(0.5)
    return False


async def _cuentas_vivas(cliente: httpx2.AsyncClient, ids: list[str], firmante: FirmanteDePrueba) -> list[CuentaViva]:
    vivas = []
    for uid in ids:
        token = firmante.token(uid)
        r = await cliente.get(escenario.API + "/identidad/yo", headers={"Authorization": f"Bearer {token}"})
        datos = r.json() if r.status_code == 200 else None
        if isinstance(datos, dict) and datos.get("activo") and datos.get("rol"):
            vivas.append(CuentaViva(uid, str(datos["rol"]), datos.get("dependenciaId"), token))
    return vivas


async def _datos_de_apoyo(
    cliente: httpx2.AsyncClient, cuentas: list[CuentaViva]
) -> tuple[list[str], int | None, dict[int, list[str]], dict[int, list[str]]]:
    """Planes visibles, un ente y las acciones de cada dependencia (para las pantallas que los necesitan)."""
    supervisor = next((c for c in cuentas if c.rol in escenario.SUPERVISION), cuentas[0])
    h = {"Authorization": f"Bearer {supervisor.token}"}
    planes: list[str] = []
    acciones: dict[int, list[str]] = {}
    planes_por_dep: dict[int, list[str]] = {}
    r = await cliente.get(escenario.API + "/planes/datos", headers=h)
    if r.status_code == 200:
        datos = r.json()
        planes = [p["id"] for p in datos.get("planes", [])]
        for a in datos.get("acciones", []):
            if a.get("dependencia_id") is not None:
                acciones.setdefault(int(a["dependencia_id"]), []).append(a["id"])
                de_la_dep = planes_por_dep.setdefault(int(a["dependencia_id"]), [])
                if a["plan_id"] not in de_la_dep:
                    de_la_dep.append(a["plan_id"])
    e = await cliente.get(escenario.API + "/catalogos/entes", headers=h)
    entes = e.json() if e.status_code == 200 else []
    return planes, (int(entes[0]["id"]) if entes else None), acciones, planes_por_dep


async def _calibrar(ctx: Contexto, repeticiones: int) -> list[dict[str, Any]]:
    """Costo EN FRÍO de cada petición de lectura, sin carga: una cuenta de supervisión y una de dependencia piden cada
    ruta ``repeticiones`` veces, una tras otra. Da el tiempo y el TAMAÑO de cada respuesta antes de la carga, para saber
    qué ruta pesa (docs/backend/RENDIMIENTO_X100.md)."""
    elegidas: list[CuentaViva] = []
    for grupo in (escenario.SUPERVISION, frozenset({"enlace"})):
        cuenta = next((c for c in ctx.cuentas if c.rol in grupo), None)
        if cuenta is not None:
            elegidas.append(cuenta)
    filas: list[dict[str, Any]] = []
    for cuenta in elegidas:
        for pantalla in (*escenario.LECTURAS, escenario.HISTORICO_POR_VIGENCIA):
            if cuenta.rol not in pantalla.roles:
                continue
            for p in pantalla.peticiones:
                ruta = p.ruta.replace("{vigencia}", str(ctx.vigencia))
                if "{plan_id}" in ruta:
                    planes = _planes_de(ctx, cuenta)
                    if not planes:
                        continue
                    ruta = ruta.replace("{plan_id}", planes[0])
                tiempos: list[float] = []
                estado, tamano = 0, 0
                for _ in range(repeticiones):
                    t0 = time.perf_counter()
                    try:
                        r = await ctx.cliente.get(ruta, headers={"Authorization": f"Bearer {cuenta.token}"})
                        estado, tamano = r.status_code, len(r.content)
                    except httpx2.HTTPError:
                        estado, tamano = 0, 0
                    tiempos.append(time.perf_counter() - t0)
                filas.append(
                    {
                        "rol": cuenta.rol,
                        "peticion": p.nombre,
                        "estado": estado,
                        "bytes": tamano,
                        "mediana_s": round(sorted(tiempos)[len(tiempos) // 2], 3),
                        "max_s": round(max(tiempos), 3),
                    }
                )
    return filas


async def _medir_jwks_supabase() -> dict[str, Any]:
    """Parte 1: tiempo de bajar el JWKS PÚBLICO de control-entes-prueba (el verificador real lo hace cada 10 min)."""
    url = f"{URL_PRUEBA}/auth/v1/.well-known/jwks.json"
    tiempos = []
    async with httpx2.AsyncClient(timeout=10) as c:
        for _ in range(5):
            t0 = time.perf_counter()
            try:
                r = await c.get(url)
                if r.status_code == 200:
                    tiempos.append(round((time.perf_counter() - t0) * 1000, 1))
            except httpx2.HTTPError:
                pass
    return {"url": url, "milisegundos": tiempos}


def _markdown(resultado: dict[str, Any]) -> str:
    p = resultado["parametros"]
    lineas = [
        f"## B-44 · prueba de carga · parte {p['parte']} · {p['usuarios']} usuarios",
        "",
        *(
            [
                f"Servidor: {resultado['render']['url']} · commit {resultado['render']['commit']} · "
                f"~{resultado['render']['peticiones_por_minuto_por_cuenta_estimadas']} peticiones/min por cuenta "
                f"(tope por defecto {resultado['render']['tope_por_persona_por_minuto_por_defecto']}) · "
                f"respuestas 429: {resultado['render'].get('respuestas_429', 0)} · cuentas {resultado['cuentas']}",
                "",
            ]
            if "render" in resultado
            else []
        ),
        f"Fecha (UTC): {resultado['fecha_utc']} · meseta {p['duracion_s']} s tras rampa de {p['rampa_s']} s · pausa "
        f"{p['pausa_min_s']}-{p['pausa_max_s']} s"
        + (
            f" · workers {p['workers']} · pool máx. {p['pool_max']} por copia"
            if p["parte"] != "render"
            else " · procesos y conexiones: los del servidor de Render"
        )
        + (f" · volumen ×{p['factor']}" if p["parte"] == "local" else "")
        + f" · histórico de supervisión: {p.get('historico', 'completo')}",
        "",
        f"**Cumple el criterio (p95 < 2 s y 0 % de 5xx por pantalla): {'SÍ' if resultado['cumple'] else 'NO'}**",
        *[f"- {m}" for m in resultado["motivos"]],
        "",
        "| Pantalla | n | p50 s | p95 s | p99 s | máx s | 5xx/red | 4xx | por s |",
        "|---|---|---|---|---|---|---|---|---|",
    ]
    for nombre, f in resultado["pantallas"].items():
        lineas.append(
            f"| {nombre} | {f['n']} | {f['p50_s']} | {f['p95_s']} | {f['p99_s']} | {f['max_s']} | "
            f"{f['errores_5xx_o_red']} | {f['errores_4xx']} | {f['por_segundo']} |"
        )
    t = resultado["totales"]
    lineas += [
        "",
        f"Peticiones en la meseta: {t['peticiones']} ({t['peticiones_por_s']} por s); 5xx o sin respuesta: "
        f"{t['peticiones_5xx_o_red']}; 4xx: {t['peticiones_4xx']}.",
        "Conexiones (pg_stat_activity, incluye la del medidor): "
        + json.dumps(resultado["conexiones"], ensure_ascii=False),
    ]
    if "local" in resultado:
        loc = resultado["local"]
        lineas += [
            f"Volumen antes: {json.dumps(loc['conteos_antes'], ensure_ascii=False)}",
            f"Volumen después: {json.dumps(loc['conteos_despues'], ensure_ascii=False)}",
            f"Cadena de auditoría antes: {json.dumps(loc['cadena_antes'])}; "
            f"después: {json.dumps(loc['cadena_despues'])}",
        ]
    if resultado.get("calibracion"):
        lineas += [
            "",
            "Costo en frío por petición (sin carga, una tras otra; antes de la carga):",
            "",
            "| Rol | Petición | Estado | Bytes | Mediana s | Máx s |",
            "|---|---|---|---|---|---|",
        ]
        lineas += [
            f"| {c['rol']} | {c['peticion']} | {c['estado']} | {c['bytes']} | {c['mediana_s']} | {c['max_s']} |"
            for c in resultado["calibracion"]
        ]
    if resultado.get("primer_error_por_ruta"):
        lineas += ["", "Primer texto de cada error (ruta y código):"]
        lineas += [f"- `{k}`: {v}" for k, v in resultado["primer_error_por_ruta"].items()]
    if "jwks_supabase" in resultado:
        lineas.append(f"JWKS público de control-entes-prueba (ms): {resultado['jwks_supabase']['milisegundos']}")
    return "\n".join(lineas) + "\n"


def _resultado_inicial(args: argparse.Namespace) -> dict[str, Any]:
    en_render = args.parte == "render"  # en Render los procesos y conexiones son los del servidor (no se eligen aquí)
    return {
        "fecha_utc": datetime.now(UTC).isoformat(timespec="seconds"),
        "parametros": {
            "parte": args.parte,
            "usuarios": args.usuarios,
            "duracion_s": args.duracion,
            "rampa_s": args.rampa,
            "pausa_min_s": args.pausa_min,
            "pausa_max_s": args.pausa_max,
            "workers": None if en_render else args.workers,
            "pool_max": None if en_render else args.pool_max,
            "factor": args.factor if args.parte == "local" else None,
            "historico": args.historico,
        },
    }


async def correr(args: argparse.Namespace) -> int:
    if args.parte == "render":
        return await _correr_render(args, _resultado_inicial(args))
    url_backend = f"http://127.0.0.1:{args.puerto}"
    try:
        url_bd = validar_entorno(args.parte, os.environ, url_backend)
    except CargaNoPermitida as exc:
        print(f"Prueba de carga DETENIDA: {exc}", file=sys.stderr)
        return 2
    ids = [c.strip() for c in (args.cuentas or os.environ.get("CE_CARGA_CUENTAS", "")).split(",") if c.strip()]
    if args.parte == "real" and not ids:
        print(
            "Falta --cuentas (o CE_CARGA_CUENTAS): ids de las cuentas ficticias activas de prueba (§5).",
            file=sys.stderr,
        )
        return 2
    emisor = (URL_PRUEBA if args.parte == "real" else URL_FICTICIA_LOCAL) + "/auth/v1"
    firmante = FirmanteDePrueba(emisor)
    resultado = _resultado_inicial(args)
    creadas: list[BaseDeCarga] = []
    try:
        return await _correr_con_base(args, url_bd, ids, firmante, resultado, creadas.append)
    finally:
        for base in creadas:  # la base desechable se borra SIEMPRE, también si algo falla a mitad
            await borrar_base_de_carga(base)


async def _correr_con_base(
    args: argparse.Namespace,
    url_bd: str,
    ids: list[str],
    firmante: FirmanteDePrueba,
    resultado: dict[str, Any],
    al_crear: Callable[[BaseDeCarga], None],
) -> int:
    url_backend = f"http://127.0.0.1:{args.puerto}"
    base: BaseDeCarga | None = None
    codigo = 0
    with ServidorJwks(firmante.jwks) as jwks:
        if args.parte == "local":
            print(f"Preparando la base desechable con volumen ×{args.factor}…", flush=True)
            base = await crear_base_de_carga(url_bd, args.factor)
            al_crear(base)
            print(f"Base lista en {base.segundos_preparacion} s: {base.conteos}", flush=True)
            ids = [c.id for c in base.cuentas]
            resultado["local"] = {
                "conteos_antes": base.conteos,
                "segundos_preparacion": base.segundos_preparacion,
                "cadena_antes": await verificar_cadena(base),
            }
        else:
            resultado["jwks_supabase"] = await _medir_jwks_supabase()
        url_app_bd = base.url_app if base is not None else url_bd
        comando = [
            sys.executable, "-m", "uvicorn", "--factory", FABRICA[args.parte], "--host", "127.0.0.1",
            "--port", str(args.puerto), "--workers", str(args.workers), "--no-access-log", "--log-level", "warning",
        ]  # fmt: skip
        proceso = await asyncio.create_subprocess_exec(
            *comando, cwd=RAIZ_BACKEND, env=_entorno_backend(args, url_app_bd, jwks.url, base)
        )
        limites = httpx2.Limits(max_connections=args.usuarios * 4, max_keepalive_connections=args.usuarios * 4)
        try:
            async with httpx2.AsyncClient(base_url=url_backend, timeout=args.timeout, limits=limites) as cliente:
                if not await _esperar_backend(cliente, proceso):
                    print("El backend no arrancó (ver el registro de arriba).", file=sys.stderr)
                    return 1
                cuentas = await _cuentas_vivas(cliente, ids, firmante)
                roles: dict[str, int] = {}
                for c in cuentas:
                    roles[c.rol] = roles.get(c.rol, 0) + 1
                resultado["cuentas"] = {"pedidas": len(ids), "usables": len(cuentas), "por_rol": roles}
                print(f"Cuentas usables: {resultado['cuentas']}", flush=True)
                if not cuentas:
                    print("Ninguna cuenta respondió con perfil activo: la prueba no es válida (§5).", file=sys.stderr)
                    return 1
                planes, ente_id, acciones, planes_por_dep = await _datos_de_apoyo(cliente, cuentas)
                ctx = Contexto(cliente, cuentas, args.parte == "local", _hoy().year, planes, ente_id, acciones, 0.0)
                ctx.planes_por_dep = planes_por_dep
                if args.calibrar > 0:
                    print("Costo en frío de cada petición…", flush=True)
                    resultado["calibracion"] = await _calibrar(ctx, args.calibrar)
                inicio = time.perf_counter()
                ctx.inicio = inicio
                parar = asyncio.Event()
                muestreador = MuestreadorConexiones(base.url_admin if base is not None else url_bd)
                tarea_conexiones = asyncio.create_task(muestreador.correr(parar))
                fin = inicio + args.rampa + args.duracion
                print(f"Carga: {args.usuarios} usuarios, rampa {args.rampa} s, meseta {args.duracion} s…", flush=True)
                await asyncio.gather(*(_usuario(ctx, n, args, fin) for n in range(args.usuarios)))
                duracion_real = time.perf_counter() - inicio
                parar.set()
                await tarea_conexiones
        finally:
            if proceso.returncode is None:
                proceso.terminate()
                try:
                    await asyncio.wait_for(proceso.wait(), timeout=30)
                except TimeoutError:
                    proceso.kill()
        _resumir_corrida(ctx, args, duracion_real, resultado)
        resultado["conexiones"] = muestreador.resumen()
        if base is not None:
            resultado["local"]["cadena_despues"] = await verificar_cadena(base)
            resultado["local"]["conteos_despues"] = await contar(base.url_admin)
            if not resultado["local"]["cadena_despues"].get("ok"):
                print("La cadena de auditoría NO quedó íntegra: la corrida no es válida.", file=sys.stderr)
                codigo = 1
    await asyncio.to_thread(_escribir, args, resultado)
    if codigo == 0 and args.exigir_criterio and not resultado["cumple"]:
        codigo = 3
    return codigo


def _resumir_corrida(ctx: Contexto, args: argparse.Namespace, duracion_real: float, resultado: dict[str, Any]) -> None:
    """Percentiles por pantalla y por petición de la MESETA (lo de la rampa no cuenta) y el criterio de éxito."""
    meseta = max(1.0, duracion_real - args.rampa)
    en_meseta_p = [m for m in ctx.muestras_pantallas if m.inicio >= args.rampa]
    en_meseta_q = [m for m in ctx.muestras_peticiones if m.inicio >= args.rampa]
    resultado["pantallas"] = resumir(en_meseta_p, meseta)
    resultado["peticiones"] = resumir(en_meseta_q, meseta)
    resultado["totales"] = {
        "peticiones": len(en_meseta_q),
        "peticiones_por_s": round(len(en_meseta_q) / meseta, 2),
        "peticiones_5xx_o_red": sum(1 for m in en_meseta_q if m.estado == 0 or m.estado >= 500),
        "peticiones_4xx": sum(1 for m in en_meseta_q if 400 <= m.estado < 500),
        "pantallas_en_rampa": len(ctx.muestras_pantallas) - len(en_meseta_p),
    }
    resultado["primer_error_por_ruta"] = dict(sorted(ctx.detalles.items()))
    resultado["cumple"], resultado["motivos"] = cumple(resultado["pantallas"])


def peticiones_por_pantalla(rol: str, historico: str = "completo") -> float:
    """Peticiones que lanza en promedio una pantalla de lectura de ese rol (pesos de ``escenario.py``)."""
    lista = escenario.pantallas(rol, escrituras=False, historico=historico)
    total = sum(p.peso for p in lista)
    return sum(p.peso * len(p.peticiones) for p in lista) / total if total else 0.0


async def _comprobar_render(cliente: httpx2.AsyncClient) -> dict[str, Any]:
    """Antes de la carga: ``/salud`` con commit y ``/salud/lista`` con la base ok. Si no, ``CargaNoPermitida``."""
    try:
        s = await cliente.get("/salud")
        lista = await cliente.get("/salud/lista")
    except httpx2.HTTPError as exc:
        raise CargaNoPermitida(f"El servidor de Render no respondió ({type(exc).__name__}).") from exc
    datos = s.json() if s.status_code == 200 else {}
    commit = str(datos.get("commit", "")) if isinstance(datos, dict) else ""
    if s.status_code != 200 or not commit or not all(c in "0123456789abcdef" for c in commit):
        raise CargaNoPermitida(f"/salud no respondió con el commit desplegado (HTTP {s.status_code}).")
    datos_lista = lista.json() if lista.status_code == 200 else {}
    if not isinstance(datos_lista, dict) or datos_lista.get("estado") != "lista" or datos_lista.get("base") != "ok":
        raise CargaNoPermitida(f"/salud/lista no dice que la base responde (HTTP {lista.status_code}).")
    return {"commit": commit, "version": datos.get("version")}


async def _cuentas_render(cliente: httpx2.AsyncClient, sesiones: list[render.SesionReal]) -> list[CuentaViva]:
    """Cada sesión pide ``/identidad/yo`` UNA vez. Un 401 detiene todo: el servidor no acepta tokens de prueba."""
    vivas = []
    for s in sesiones:
        r = await cliente.get(escenario.API + "/identidad/yo", headers={"Authorization": f"Bearer {s.token}"})
        if r.status_code == 401:
            raise CargaNoPermitida(
                f"El servidor respondió 401 al token REAL de «{s.nombre}»: no acepta los tokens de "
                "control-entes-prueba (revise CE_AUTH_MODO=jwks y CE_SUPABASE_URL del servidor). La carga NO se lanza."
            )
        datos = r.json() if r.status_code == 200 else None
        if isinstance(datos, dict) and datos.get("activo") and datos.get("rol"):
            vivas.append(
                CuentaViva(str(datos.get("id", s.nombre)), str(datos["rol"]), datos.get("dependenciaId"), s.token)
            )
        else:
            print(
                f"La cuenta «{s.nombre}» no está activa o no tiene rol (HTTP {r.status_code}); no se usa.", flush=True
            )
    return vivas


async def _correr_render(args: argparse.Namespace, resultado: dict[str, Any]) -> int:
    """Parte ``render``: sesiones reales, comprobación previa y carga de SOLO LECTURA contra el servidor de Render."""
    try:
        url = validar_entorno_render(os.environ, args.url_render)
        apikey = render.clave_publicable(os.environ)
        credenciales = render.credenciales_de(os.environ)
    except CargaNoPermitida as exc:
        print(f"Prueba de carga DETENIDA: {exc}", file=sys.stderr)
        return 2
    if not credenciales:
        print(
            "Prueba de carga DETENIDA: no hay contraseñas de cuentas ficticias (secretos CE_E2E_CLAVE_*).",
            file=sys.stderr,
        )
        return 2
    segundos = render.segundos_de_la_prueba(args.rampa, args.duracion, args.calibrar)
    sesiones: list[render.SesionReal] = []
    codigo = 0
    async with httpx2.AsyncClient(timeout=30) as supabase:
        try:
            for cred in credenciales:
                try:
                    sesiones.append(await render.iniciar_sesion(supabase, apikey, cred))
                except CargaNoPermitida as exc:
                    if cred.nombre != "admin":  # el admin es opcional (necesita TOTP); las demás no
                        raise
                    print(f"Se mide sin el Super administrador: {exc}", flush=True)
            if not sesiones:
                raise CargaNoPermitida("Ninguna cuenta pudo iniciar sesión.")
            render.revisar_duracion_del_token(min(s.expira_en_s for s in sesiones), segundos)
            codigo = await _carga_render(args, url, sesiones, resultado)
        except CargaNoPermitida as exc:
            print(f"Prueba de carga DETENIDA: {exc}", file=sys.stderr)
            codigo = 1 if sesiones else 2
        finally:
            for s in sesiones:  # cierra SOLO las sesiones de esta corrida
                await render.cerrar_sesion(supabase, apikey, s.token)
    if "pantallas" in resultado:
        await asyncio.to_thread(_escribir, args, resultado)
        if codigo == 0 and args.exigir_criterio and not resultado["cumple"]:
            codigo = 3
    return codigo


async def _carga_render(
    args: argparse.Namespace, url: str, sesiones: list[render.SesionReal], resultado: dict[str, Any]
) -> int:
    limites = httpx2.Limits(max_connections=args.usuarios * 4, max_keepalive_connections=args.usuarios * 4)
    async with httpx2.AsyncClient(
        base_url=url, timeout=args.timeout, limits=limites, event_hooks={"request": [render.solo_lecturas]}
    ) as cliente:
        servidor = await _comprobar_render(cliente)
        print(f"Servidor de Render: commit {servidor['commit']}", flush=True)
        cuentas = await _cuentas_render(cliente, sesiones)
        if not cuentas:
            raise CargaNoPermitida("Ninguna cuenta respondió con perfil activo: la prueba no es válida.")
        roles: dict[str, int] = {}
        for c in cuentas:
            roles[c.rol] = roles.get(c.rol, 0) + 1
        por_pantalla = max(peticiones_por_pantalla(c.rol, args.historico) for c in cuentas)
        estimado = render.peticiones_por_minuto_por_cuenta(
            args.usuarios, len(cuentas), args.pausa_min, args.pausa_max, por_pantalla
        )
        resultado["cuentas"] = {"pedidas": len(sesiones), "usables": len(cuentas), "por_rol": roles}
        resultado["render"] = {
            "url": url,
            **servidor,
            "peticiones_por_minuto_por_cuenta_estimadas": round(estimado, 1),
            "tope_por_persona_por_minuto_por_defecto": render.TOPE_USUARIO_MINUTO,
        }
        print(f"Cuentas usables: {resultado['cuentas']}", flush=True)
        if estimado > render.TOPE_USUARIO_MINUTO:
            print(
                f"AVISO: ~{estimado:.0f} peticiones por minuto por cuenta superan el tope por persona por defecto "
                f"({render.TOPE_USUARIO_MINUTO}): habrá 429 y la corrida no será válida. Agregue cuentas ficticias "
                f"({render.VAR_CUENTAS_EXTRA}) o alargue la pausa.",
                flush=True,
            )
        planes, ente_id, acciones, planes_por_dep = await _datos_de_apoyo(cliente, cuentas)
        repartidas = render.repartir(args.usuarios, cuentas)
        ctx = Contexto(cliente, repartidas, False, _hoy().year, planes, ente_id, acciones, 0.0)
        ctx.planes_por_dep = planes_por_dep
        if args.calibrar > 0:
            print("Costo en frío de cada petición…", flush=True)
            resultado["calibracion"] = await _calibrar(ctx, args.calibrar)
        ctx.inicio = time.perf_counter()
        fin = ctx.inicio + args.rampa + args.duracion
        print(f"Carga: {args.usuarios} usuarios, rampa {args.rampa} s, meseta {args.duracion} s…", flush=True)
        await asyncio.gather(*(_usuario(ctx, n, args, fin) for n in range(args.usuarios)))
        duracion_real = time.perf_counter() - ctx.inicio
    _resumir_corrida(ctx, args, duracion_real, resultado)
    resultado["conexiones"] = {"muestras": 0, "error": "no se miden: la parte render no abre la base"}
    frenadas = sum(f["estados"].get(429, 0) for f in resultado["peticiones"].values())
    resultado["render"]["respuestas_429"] = frenadas
    if frenadas:
        resultado["cumple"] = False
        resultado["motivos"].append(
            f"{frenadas} respuestas 429 (tope por persona, AD-36): la corrida midió el tope, no el servidor"
        )
    return 0


def _escribir(args: argparse.Namespace, resultado: dict[str, Any]) -> None:
    if args.salida:
        Path(args.salida).write_text(json.dumps(resultado, ensure_ascii=False, indent=2, default=str), encoding="utf-8")
    resumen = _markdown(resultado)
    print(resumen, flush=True)
    if args.resumen_md:
        with Path(args.resumen_md).open("a", encoding="utf-8") as f:
            f.write(resumen)


def _argumentos(argv: list[str] | None = None) -> argparse.Namespace:
    p = argparse.ArgumentParser(description="Prueba de carga del backend (B-44). Nunca contra producción.")
    p.add_argument("--parte", choices=("real", "local", "render"), required=True)
    p.add_argument(
        "--url-render",
        default=URL_RENDER_PRUEBA,
        help="parte render: servidor de PRUEBA de Render (https://<servicio>.onrender.com)",
    )
    p.add_argument("--usuarios", type=int, default=80)
    p.add_argument("--duracion", type=int, default=300, help="segundos de meseta (después de la rampa)")
    p.add_argument("--rampa", type=int, default=60, help="segundos para que entren todos los usuarios")
    p.add_argument("--pausa-min", type=float, default=3.0)
    p.add_argument("--pausa-max", type=float, default=7.0)
    p.add_argument("--factor", type=int, choices=(1, 10, 100), default=1, help="volumen ficticio (solo parte local)")
    p.add_argument("--workers", type=int, default=1, help="copias del backend (uvicorn --workers)")
    p.add_argument("--pool-max", type=int, default=10, help="CE_BD_POOL_MAX por copia")
    p.add_argument("--puerto", type=int, default=8765)
    p.add_argument("--timeout", type=float, default=30.0, help="segundos máximos por petición")
    p.add_argument("--cuentas", default="", help="parte real: ids de cuentas ficticias activas, separados por comas")
    p.add_argument("--salida", default="", help="archivo JSON con el resultado completo")
    p.add_argument("--resumen-md", default="", help="archivo donde AGREGAR el resumen en Markdown")
    p.add_argument(
        "--calibrar", type=int, default=3, help="veces que se pide cada ruta en frío antes de la carga (0 = no)"
    )
    p.add_argument(
        "--historico",
        choices=escenario.MODOS_HISTORICO,
        default="completo",
        help="cómo abre supervisión el histórico: la lista completa o solo la vigencia en curso (RENDIMIENTO_X100 §5)",
    )
    p.add_argument("--exigir-criterio", action="store_true", help="salir con 3 si no se cumple el criterio")
    args = p.parse_args(argv)
    if (
        not 1 <= args.usuarios <= 1000
        or args.duracion < 1
        or args.rampa < 0
        or args.calibrar < 0
        or not 0 <= args.pausa_min <= args.pausa_max
    ):
        p.error("valores fuera de rango (usuarios 1-1000, duración ≥ 1, rampa ≥ 0, 0 ≤ pausa-min ≤ pausa-max)")
    return args


def main(argv: list[str] | None = None) -> int:
    return asyncio.run(correr(_argumentos(argv)))


if __name__ == "__main__":
    raise SystemExit(main())
