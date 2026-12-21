"""Tipos y reglas de la PARTE 4 de ``planes`` (B-36: importación, papelera, prórrogas, informes semestrales,
formulación y SIA; sin web ni base). Plan: ``docs/backend/B36_PLANES.md`` §2, «Parte 4».

Contrato de la 3.0 (``frontend/src/datos/contratos/index.ts``): ``guardar('pror' | 'inf', datos, id?)`` (:311-315),
``importar(carga)`` (:334), ``resolverProrroga`` (:344-349), ``enviarFormulacion``, ``revisarFormulacion`` y
``marcarSia`` (:354-360), ``buscarInforme`` (:362-365), ``papelera()`` y ``restaurar(auditId)`` (:366-369).
Implementación con PostgREST: ``frontend/src/datos/supabase/index.ts:631-648`` (``guardar``), :692-720 (RPC de
formulación, SIA y búsqueda), :774-786 (``resolverProrroga``) y :853-874 (papelera, restaurar e importar).

QUIÉN PUEDE. Lo decide la BASE (leído el 8-dic-2026 en los scripts vigentes):

* ``pm_importar(p jsonb)`` (``39_alinear_permisos_planes.sql:270-371``): admin, control interno, secretario y enlace;
  la dependencia importa solo en «formulación», con el número del informe, sin informe repetido y solo sus acciones;
  admin y control interno pueden importar planes ya suscritos y con avances validados (decisión de Erika del
  5-dic-2026, «Importar Excel»: «sí así se queda»);
* ``pm_papelera()`` y ``pm_restaurar(p_audit_id)`` (``20_norma_cgsc_y_memoria.sql:300-375``): solo admin y control
  interno (a los demás la papelera les da una lista VACÍA y restaurar les responde «Solo el Super administrador o
  Control Interno restauran desde la papelera»);
* ``pm_prorrogas``: política ``pm_pror_write`` (``20:106-108``, admin y control interno) y la guarda
  ``pm_prorrogas_guard`` del 44 (``44_prorrogas_y_escalar.sql:153-198``): nace «solicitada» y sin respuesta; mientras
  está «solicitada» solo se corrigen el radicado y la fecha de la solicitud y las observaciones; resuelta, no cambia;
* ``pm_resolver_prorroga`` (``44:93-127``): admin y control interno (Control Interno REGISTRA lo que concedió la
  Contraloría; el Super administrador, de respaldo: decisión de Erika del 5-dic-2026) con las reglas del art. 16;
* ``pm_informes_avance``: política ``pm_inf_write`` (``20:243-245``, admin y control interno);
* ``pm_enviar_formulacion`` (``36_rol_nulo_niega.sql:104-130``): la dependencia del hallazgo (y el admin);
* ``pm_revisar_formulacion`` (``40_suscribir_y_autovalidacion.sql:252-282``): Control Interno (y el admin de
  respaldo, H3-A); NADIE valida ni devuelve lo que él mismo envió;
* ``pm_marcar_sia`` (``28_planes_quien_hace_que.sql:323-342``): los 4 roles que editan planes; la dependencia, solo
  los hallazgos suyos;
* ``pm_buscar_informe`` (``39:251-267``): cualquier cuenta con rol.

Aquí no se repite ninguna de esas reglas: solo los tipos, las columnas que la 3.0 escribe, los topes de tamaño y los
textos de error (los de la 3.0 y los de la base tal cual).

PENDIENTE (no se inventa): «Registrar la suscripción» será el script 43 (aún NO existe en ``supabase/``). Cuando se
una, cambiará el contrato de la suscripción del plan (parte 2, ``PUT /plan``) y quizá ``pm_importar`` si recibe quién
firmó: revisar ``CARGA_PLAN_*`` y ``esquemas_parte4.PlanImportado`` en ese momento.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from datetime import date
from typing import Final, Literal, Protocol

from control_entes.modules.planes.dominio.escrituras import MENSAJE_FECHA, Resultado, valor_para_bd
from control_entes.modules.planes.dominio.modelos import COLUMNAS_INFORMES, COLUMNAS_PRORROGAS, Columna, Fila
from control_entes.shared.errores import DatosRechazados

TipoParte4 = Literal["pror", "inf"]

# --- prórrogas e informes semestrales (guardar('pror' | 'inf', …)) ----------------------------------------------------
# Columnas que escribe la 3.0 (el ORDEN es el de los parámetros del SQL de ``infraestructura/parte4_bd.py``):
# prórroga: ``VentanaProrroga`` (``frontend/src/features/planes/Norma.tsx:307-318``); informe: ``VentanaInforme``
# (``Norma.tsx:497-504``). La 3.0 solo las CREA; la actualización (``guardar`` con id) existe en el contrato
# (``contratos/index.ts:311-315``) y aquí acepta las mismas columnas: la guarda del 44 decide qué puede cambiar.
CREAR_PRORROGA: Final[tuple[str, ...]] = (
    "plan_id",
    "accion_id",
    "tipo",
    "corte",
    "fecha_solicitud",
    "radicado_solicitud",
    "fecha_vencimiento_anterior",
    "fecha_nueva",
    "estado",
    "observaciones",
)
ACTUALIZAR_PRORROGA: Final[tuple[str, ...]] = CREAR_PRORROGA
CREAR_INFORME: Final[tuple[str, ...]] = (
    "plan_id",
    "corte",
    "fecha_envio",
    "radicado_orfeo",
    "documento_id",
    "observaciones",
)
ACTUALIZAR_INFORME: Final[tuple[str, ...]] = CREAR_INFORME

COLUMNAS_AL_CREAR_P4: Final[dict[TipoParte4, tuple[str, ...]]] = {"pror": CREAR_PRORROGA, "inf": CREAR_INFORME}
COLUMNAS_AL_ACTUALIZAR_P4: Final[dict[TipoParte4, tuple[str, ...]]] = {
    "pror": ACTUALIZAR_PRORROGA,
    "inf": ACTUALIZAR_INFORME,
}
TIPOS_DE_COLUMNA_P4: Final[dict[TipoParte4, dict[str, Columna]]] = {
    "pror": {c.nombre: c for c in COLUMNAS_PRORROGAS},
    "inf": {c.nombre: c for c in COLUMNAS_INFORMES},
}

# Textos. El de la prórroga repetida es el que muestra la 3.0 (``Norma.tsx:321-325``, para «una_accion|una_present|
# una_informe|duplicate»); el del informe repetido es el de ``errorRequerimiento`` (``supabase/index.ts:105``), que es
# el que la 3.0 muestra para ese caso. Los de las restricciones ``check`` son propios (la 3.0 mostraría el texto de
# PostgreSQL en inglés). Nombres de las restricciones: ``supabase/huella_esquema.json`` (scripts 20 y 44).
MENSAJE_PRORROGA_UNA_VEZ: Final = "Ya existe una prórroga para este caso: solo se permite una vez"
MENSAJE_REGISTRO_REPETIDO: Final = "Ya existe un registro con esos datos"
MENSAJE_PRORROGA_ACCION: Final = "Una prórroga de acción debe indicar la acción (y solo esa clase la indica)"
MENSAJE_PRORROGA_CORTE: Final = "Una prórroga de informe debe indicar el corte (y solo esa clase lo indica)"
MENSAJE_PRORROGA_FECHA_NUEVA: Final = "La nueva fecha debe ser posterior al vencimiento anterior"
MENSAJE_PRORROGA_ESTADO: Final = "Estado de prórroga no válido"
MENSAJE_PRORROGA_TIPO: Final = "Tipo de prórroga no válido"
MENSAJE_CORTE_INFORME: Final = "El corte del informe semestral debe ser el 30 de junio o el 31 de diciembre"

MENSAJES_DE_RESTRICCION_P4: Final[dict[str, str]] = {
    "pm_prorrogas_una_accion": MENSAJE_PRORROGA_UNA_VEZ,  # índice único parcial, 20:98
    "pm_prorrogas_una_present": MENSAJE_PRORROGA_UNA_VEZ,  # 20:99
    "pm_prorrogas_una_informe": MENSAJE_PRORROGA_UNA_VEZ,  # 20:100
    "pm_prorrogas_check": MENSAJE_PRORROGA_ACCION,  # 20:93
    "pm_prorrogas_check1": MENSAJE_PRORROGA_CORTE,  # 20:94
    "pm_prorrogas_check2": MENSAJE_PRORROGA_FECHA_NUEVA,  # 20:95
    "pm_prorrogas_estado_check": MENSAJE_PRORROGA_ESTADO,  # 20:86
    "pm_prorrogas_tipo_check": MENSAJE_PRORROGA_TIPO,  # 20:80
    "pm_informes_avance_plan_id_corte_key": MENSAJE_REGISTRO_REPETIDO,  # unique (plan_id, corte), 20:236
    "pm_informes_avance_corte_check": MENSAJE_CORTE_INFORME,  # 20:229
}


def valores_para_bd_p4(tipo: TipoParte4, recibidos: Mapping[str, object]) -> dict[str, object]:
    """Las columnas recibidas convertidas con ``valor_para_bd`` (parte 2) según la huella."""
    columnas = TIPOS_DE_COLUMNA_P4[tipo]
    return {nombre: valor_para_bd(columnas[nombre], valor) for nombre, valor in recibidos.items()}


@dataclass(frozen=True, slots=True)
class CambioP4:
    """Una escritura de prórroga o de informe: el tipo y los valores YA convertidos (solo las columnas recibidas)."""

    tipo: TipoParte4
    valores: Mapping[str, object]


# --- importación (pm_importar) ---------------------------------------------------------------------------------------
# Topes de tamaño (defensa contra cuerpos enormes; no son reglas de negocio). Un plan real de la Contraloría trae
# decenas de hallazgos (producción, 7-dic-2026: 3 planes, 5 hallazgos y 7 acciones en total, CLAUDE.md, lectura previa
# del 39/40); se deja holgura amplia.
MAX_HALLAZGOS: Final = 500
MAX_ACCIONES_POR_HALLAZGO: Final = 200
MAX_ACCIONES: Final = 5000
MENSAJE_DEMASIADAS_ACCIONES: Final = f"El archivo trae más de {MAX_ACCIONES} acciones: divídalo antes de importarlo"
# Tope de BYTES del cuerpo de la importación (O2, DISENO_BACKEND §22.3). El máximo que admiten los esquemas no sirve de
# tope (9 textos de 50 000 caracteres por acción × 5000 acciones pasan de 2 GB). Se reserva para cada acción 4 KiB (la
# acción ficticia de la paridad con la 3.0 mide 336-473 bytes en JSON: unas 9 veces más), 8 KiB por hallazgo sin sus
# acciones (193-308 bytes en la paridad) y 64 KiB para el plan (542-923 bytes): 24 641 536 bytes (23,5 MB). Un plan
# con el máximo de acciones y textos 9 veces más largos que la paridad cabe; uno más grande se divide, como ya pide
# MENSAJE_DEMASIADAS_ACCIONES.
TOPE_BYTES_IMPORTACION: Final = MAX_ACCIONES * 4 * 1024 + MAX_HALLAZGOS * 8 * 1024 + 64 * 1024
MENSAJE_IMPORTACION_GRANDE: Final = "El archivo es demasiado grande para importarlo de una vez: divídalo"


def revisar_carga(carga: Mapping[str, object]) -> None:
    """Lo que el modelo de la API no puede revisar solo: el total de acciones y que cada fecha exista en el calendario
    (``2026-02-31`` cumple el patrón ``AAAA-MM-DD`` pero ``pm_importar`` fallaría al convertirla, con un texto de
    PostgreSQL en inglés). Las reglas de negocio (quién importa, hallazgos vacíos, informe repetido) las decide la base.
    """
    plan = carga.get("plan")
    hallazgos = carga.get("hallazgos")
    fechas: list[object] = []
    if isinstance(plan, Mapping):
        fechas += [plan.get(c) for c in ("fecha_informe", "fecha_suscripcion", "fecha_radicacion_informe")]
    total = 0
    if isinstance(hallazgos, Sequence):
        for h in hallazgos:
            acciones = h.get("acciones") if isinstance(h, Mapping) else None
            if isinstance(acciones, Sequence):
                total += len(acciones)
                for a in acciones:
                    if isinstance(a, Mapping):
                        fechas += [a.get(c) for c in ("fecha_inicio", "fecha_fin", "fecha_corte")]
    if total > MAX_ACCIONES:
        raise DatosRechazados(MENSAJE_DEMASIADAS_ACCIONES)
    for f in fechas:
        if isinstance(f, str) and f:
            try:
                date.fromisoformat(f)
            except ValueError as exc:
                raise DatosRechazados(MENSAJE_FECHA) from exc


# --- respuestas de las funciones --------------------------------------------------------------------------------------
# Columnas de ``pm_papelera()`` (20:300-302, ``returns table``; la huella las guarda en «devuelve») y de
# ``pm_buscar_informe`` (39:251-252).
COLUMNAS_PAPELERA: Final[tuple[Columna, ...]] = (
    Columna("audit_id", "bigint", False),
    Columna("tabla", "text", False),
    Columna("registro_id", "text", False),
    Columna("plan_id", "text", False),
    Columna("descripcion", "text", False),
    Columna("eliminado_por", "text", False),
    Columna("eliminado_at", "timestamp with time zone", False),
    Columna("dependientes", "integer", False),
    # Script 60 (pm_papelera_con_motivo): el motivo y quién lo escribió; nulos en lo borrado antes del 60
    Columna("motivo", "text", True),
    Columna("motivo_por", "text", True),
)
COLUMNAS_BUSCAR_INFORME: Final[tuple[Columna, ...]] = (
    Columna("plan_id", "uuid", False),
    Columna("ejercicio", "text", False),
    Columna("creado_por", "text", False),
    Columna("fecha_suscripcion", "date", False),
)


class RepositorioParte4(Protocol):
    async def crear(self, cambio: CambioP4) -> str:
        """``insert`` de una prórroga o un informe como el usuario; devuelve el id nuevo."""
        ...

    async def actualizar(self, cambio: CambioP4, registro_id: str) -> Resultado:
        """``update`` de SOLO las columnas recibidas, como el usuario."""
        ...

    async def importar(self, carga_json: str) -> str:
        """RPC ``pm_importar(p jsonb)``; devuelve el id del plan nuevo."""
        ...

    async def papelera(self) -> list[Fila]:
        """RPC ``pm_papelera()`` (filas con ``COLUMNAS_PAPELERA``)."""
        ...

    async def restaurar(self, audit_id: int) -> str:
        """RPC ``pm_restaurar(p_audit_id)``; devuelve el resumen de la base."""
        ...

    async def resolver_prorroga(self, prorroga_id: str, estado: str, radicado: str, fecha: date) -> None:
        """RPC ``pm_resolver_prorroga``."""
        ...

    async def enviar_formulacion(self, hallazgo_id: str) -> None:
        """RPC ``pm_enviar_formulacion``."""
        ...

    async def revisar_formulacion(self, hallazgo_id: str, estado: str, observacion: str) -> None:
        """RPC ``pm_revisar_formulacion``."""
        ...

    async def marcar_sia(self, plan_id: str, fecha: date) -> int:
        """RPC ``pm_marcar_sia``; devuelve cuántos hallazgos marcó."""
        ...

    async def buscar_informe(self, contraloria: str, numero: str) -> list[Fila]:
        """RPC ``pm_buscar_informe`` (filas con ``COLUMNAS_BUSCAR_INFORME``)."""
        ...


def fecha_de(texto: str) -> date:
    """``AAAA-MM-DD`` (ya con el patrón de la API) → ``date``; una fecha que no existe (``2026-02-31``) es 422."""
    try:
        return date.fromisoformat(texto)
    except ValueError as exc:
        raise DatosRechazados(MENSAJE_FECHA) from exc
