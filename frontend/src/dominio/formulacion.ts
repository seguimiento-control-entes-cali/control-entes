// Planes de mejoramiento: QUIÉN HACE QUÉ (script 28, pedido de Control Interno del 17-nov-2026).
// La dependencia dueña del hallazgo formula el análisis de causa y las acciones y los envía; Control Interno
// valida o devuelve con observación; nadie se valida a sí mismo (ni el Super administrador: scripts 39 y 40, decisión
// de Erika del 5-dic-2026; el Super administrador conserva validar como respaldo, nunca sobre lo que él envió). Son las
// mismas reglas que aplica la base de datos (pm_hallazgos_rol_guard, pm_enviar_formulacion, pm_revisar_formulacion):
// aquí se usan para mostrar los botones correctos y en la demostración.
import type { Accion, Hallazgo } from './planes';

export type EstadoFormulacion = 'borrador' | 'enviado' | 'validado' | 'devuelto';

export const ESTADOS_FORMULACION: Record<EstadoFormulacion, { texto: string; clase: string; ayuda: string }> =
  {
    borrador: {
      texto: 'En formulación',
      clase: 'amarillo',
      ayuda: 'La dependencia está formulando el análisis de causa y las acciones.'
    },
    enviado: {
      texto: 'En revisión de Control Interno',
      clase: 'neutral',
      ayuda: 'La dependencia lo envió; Control Interno lo valida o lo devuelve.'
    },
    devuelto: {
      texto: 'Devuelto para ajustes',
      clase: 'rojo',
      ayuda: 'Control Interno pidió ajustes: la dependencia corrige y lo vuelve a enviar.'
    },
    validado: {
      texto: 'Validado por Control Interno',
      clase: 'verde',
      ayuda: 'Formulación validada: la dependencia puede cargarlo en el SIA Contralorías.'
    }
  };

export const estadoDe = (h: Pick<Hallazgo, 'formulacion_estado'>): EstadoFormulacion =>
  (h.formulacion_estado as EstadoFormulacion) || 'validado';

const DEPENDENCIA = ['secretario', 'enlace'];

/**
 * ¿Puede escribir el análisis de causa y las acciones de este hallazgo? Solo la dependencia responsable, mientras el
 * hallazgo está en borrador o devuelto. El Super administrador y Control Interno NO los escriben (decisión de Erika,
 * 5-dic-2026, script 40: «el que cambia la causa o las acciones es la dependencia»; si hay un error, Control Interno
 * devuelve el hallazgo y la dependencia lo corrige y lo reenvía).
 */
export function puedeFormular(
  h: Pick<Hallazgo, 'dependencia_id' | 'formulacion_estado'>,
  rol: string,
  depPropia: number | null
): boolean {
  return (
    DEPENDENCIA.includes(rol) &&
    depPropia != null &&
    String(h.dependencia_id ?? '') === String(depPropia) &&
    ['borrador', 'devuelto'].includes(estadoDe(h))
  );
}

const SUPERVISA = ['admin', 'control_interno'];

/** Mismo texto de la base (pm_hallazgos_integridad_guard, script 50). */
export const MENSAJE_DEPENDENCIA_FIJA =
  'La dependencia del hallazgo la asignan Control Interno o el Super administrador, con el hallazgo en borrador o devuelto';

/**
 * ¿Puede asignar o cambiar la dependencia responsable del hallazgo? Igual que la base (script 50, A-1): Control Interno
 * o el Super administrador, al crearlo (h nulo) o mientras está en borrador o devuelto. En un hallazgo validado que no la
 * tiene solo se completa, aparte y una sola vez: puedeCompletarDependencia.
 */
export const puedeAsignarDependencia = (
  h: Pick<Hallazgo, 'formulacion_estado'> | null | undefined,
  rol: string
) => SUPERVISA.includes(rol) && (!h || ['borrador', 'devuelto'].includes(estadoDe(h)));

/** Mismos textos de la base (pm_hallazgos_integridad_guard, script 55). */
export const MENSAJE_SOLO_LA_DEPENDENCIA =
  'El hallazgo ya está validado: complete solo la dependencia, sin cambiar otro dato en el mismo guardado';
export const MENSAJE_DEPENDENCIA_CON_ACCIONES =
  'La dependencia del hallazgo validado debe ser una de las que tienen acciones en él';

/**
 * ¿Puede COMPLETAR la dependencia que le falta a un hallazgo ya validado? (script 55) Control Interno o el Super
 * administrador, solo si está vacía. Es definitivo: después la base no deja cambiarla ni quitarla desde la aplicación.
 */
export const puedeCompletarDependencia = (
  h: Pick<Hallazgo, 'formulacion_estado' | 'dependencia_id'>,
  rol: string
) => SUPERVISA.includes(rol) && estadoDe(h) === 'validado' && h.dependencia_id == null;

/**
 * Dependencias que la base acepta al completar (script 55): si el hallazgo tiene acciones, solo las que tienen acciones en
 * él (también una inactiva); si no tiene, cualquiera de las activas. Vacío = hay acciones y ninguna tiene dependencia.
 */
export function dependenciasParaCompletar(
  h: Pick<Hallazgo, 'id'>,
  acciones: readonly Pick<Accion, 'hallazgo_id' | 'dependencia_id'>[],
  deps: readonly { id: number; nombre: string; activo?: boolean }[]
): { id: number; nombre: string }[] {
  const suyas = acciones.filter(a => a.hallazgo_id === h.id);
  const lista = suyas.length
    ? [...new Set(suyas.map(a => a.dependencia_id).filter((x): x is number => x != null))].map(id => ({
        id,
        nombre: deps.find(d => d.id === id)?.nombre ?? `Dependencia n.º ${id}`
      }))
    : deps.filter(d => d.activo !== false).map(({ id, nombre }) => ({ id, nombre }));
  return lista.sort((a, b) => a.nombre.localeCompare(b.nombre));
}

/**
 * Acciones que siguen a la dependencia del hallazgo cuando esta cambia: las que están a nombre de la dependencia anterior
 * o sin dependencia. Las de otras dependencias no se tocan. La base no las mueve sola: si se quedan con la anterior, la
 * nueva no las puede cambiar (política pm_acc_upd: la acción debe ser de su dependencia).
 */
export const accionesDeLaDependencia = <A extends Pick<Accion, 'hallazgo_id' | 'dependencia_id'>>(
  h: Pick<Hallazgo, 'id' | 'dependencia_id'>,
  acciones: readonly A[]
): A[] =>
  acciones.filter(
    a =>
      a.hallazgo_id === h.id && (a.dependencia_id == null || a.dependencia_id === (h.dependencia_id ?? null))
  );

/** Quién tiene la sesión (id y correo), para comparar con quien envió o reportó (H3-A, script 40). */
export interface Quien {
  id: string;
  correo: string;
}

/**
 * ¿La formulación la envió esta misma cuenta? Igual que la base (pm_revisar_formulacion, script 40): si el hallazgo
 * guarda el id de quien lo envió, se compara por id; si no (enviado antes del script 40), por correo.
 */
export function loEnvioLaSesion(
  h: Pick<Hallazgo, 'formulacion_enviado_uid' | 'formulacion_enviado_por'>,
  quien: Quien | null | undefined
): boolean {
  if (!quien) return false;
  if (h.formulacion_enviado_uid) return h.formulacion_enviado_uid === quien.id;
  const por = (h.formulacion_enviado_por ?? '').trim();
  return por !== '' && por.toLowerCase() === quien.correo.trim().toLowerCase();
}

/**
 * ¿Puede validar o devolver la formulación? (Control Interno o el Super administrador, cuando está enviada, y nunca la
 * que envió la misma cuenta: la revisa otra persona.)
 */
export const puedeRevisarFormulacion = (
  h: Pick<Hallazgo, 'formulacion_estado' | 'formulacion_enviado_uid' | 'formulacion_enviado_por'>,
  rol: string,
  quien?: Quien | null
) => ['admin', 'control_interno'].includes(rol) && estadoDe(h) === 'enviado' && !loEnvioLaSesion(h, quien);

/**
 * ¿Puede enviarla a Control Interno? La dependencia dueña, o el Super administrador (como pm_enviar_formulacion), solo en
 * borrador o devuelto. Enviar no cambia la causa ni las acciones: solo las pasa a revisión.
 */
export const puedeEnviar = (
  h: Pick<Hallazgo, 'dependencia_id' | 'formulacion_estado'>,
  rol: string,
  depPropia: number | null
) => ['borrador', 'devuelto'].includes(estadoDe(h)) && (rol === 'admin' || puedeFormular(h, rol, depPropia));

/**
 * ¿El hallazgo es del flujo de formulación? Los de planes anteriores al script 28 quedaron «validados» sin haber
 * pasado por la app (sin análisis ni revisión): para ellos no se muestra el bloque de formulación.
 */
export const enFlujoFormulacion = (
  h: Pick<Hallazgo, 'formulacion_estado' | 'formulacion_revisado_at' | 'causa_metodo'>
) => estadoDe(h) !== 'validado' || !!h.formulacion_revisado_at || !!h.causa_metodo;

/**
 * ¿Ya se pueden reportar avances de las acciones de este hallazgo? Solo cuando su formulación está validada por
 * Control Interno (orden del proceso: formular → enviar → validar → ejecutar y reportar). Sin hallazgo, sí.
 */
export const reportarHabilitado = (h: Pick<Hallazgo, 'formulacion_estado'> | null | undefined) =>
  !h || estadoDe(h) === 'validado';

export type PasoDependencia = 'formular' | 'corregir' | 'esperar' | 'sia';

/** Lo que le toca hacer a la dependencia con un hallazgo de su flujo de formulación (null: nada pendiente). */
export function pasoDependencia(
  h: Pick<Hallazgo, 'formulacion_estado' | 'formulacion_revisado_at' | 'causa_metodo' | 'sia_cargado_at'>
): PasoDependencia | null {
  const e = estadoDe(h);
  if (e === 'borrador') return 'formular';
  if (e === 'devuelto') return 'corregir';
  if (e === 'enviado') return 'esperar';
  return h.formulacion_revisado_at && !h.sia_cargado_at ? 'sia' : null;
}

/** Lo que falta para enviar (vacío: se puede enviar). Mismos requisitos que pm_enviar_formulacion. */
export function faltaParaEnviar(
  h: Pick<Hallazgo, 'id' | 'causa_metodo' | 'causa_raiz'>,
  acciones: readonly Pick<Accion, 'hallazgo_id'>[]
): string[] {
  const f: string[] = [];
  if (!h.causa_metodo) f.push('elegir la herramienta del análisis de causa');
  if ((h.causa_raiz ?? '').trim().length < 10) f.push('escribir la causa raíz (mínimo 10 caracteres)');
  if (!acciones.some(a => a.hallazgo_id === h.id)) f.push('formular al menos una acción');
  return f;
}

/** Campos que cambia cada paso (los usa la demostración; en Supabase los cambian las funciones del script 28). */
export function enviar(
  h: Hallazgo,
  acciones: readonly Accion[],
  usuario: string,
  ahora: string,
  uid?: string
): Partial<Hallazgo> {
  const falta = faltaParaEnviar(h, acciones);
  if (falta.length) throw new Error('Falta ' + falta.join(', '));
  if (!['borrador', 'devuelto'].includes(estadoDe(h)))
    throw new Error('Este hallazgo ya fue enviado o validado');
  return {
    formulacion_estado: 'enviado',
    formulacion_enviado_por: usuario,
    formulacion_enviado_at: ahora,
    formulacion_enviado_uid: uid ?? null
  };
}
export function revisar(
  h: Hallazgo,
  estado: 'validado' | 'devuelto',
  observacion: string,
  usuario: string,
  ahora: string,
  uid?: string
): Partial<Hallazgo> {
  if (estadoDe(h) !== 'enviado') throw new Error('La dependencia aún no ha enviado este hallazgo a revisión');
  if (uid && loEnvioLaSesion(h, { id: uid, correo: usuario })) throw new Error(MENSAJE_AUTOVALIDACION);
  if (estado === 'devuelto' && observacion.trim().length < 5)
    throw new Error('Para devolverlo escriba la observación con los ajustes que debe hacer la dependencia');
  return {
    formulacion_estado: estado,
    formulacion_obs: observacion.trim(),
    formulacion_revisado_por: usuario,
    formulacion_revisado_at: ahora
  };
}

/** Mismo texto que la base (supabase/40_suscribir_y_autovalidacion.sql, pm_revisar_formulacion). */
export const MENSAJE_AUTOVALIDACION =
  'No puede validar ni devolver una formulación que usted mismo envió: la revisa otra persona de Control Interno';

export const EVALUACIONES_CGSC = [
  ['efectiva', 'Efectiva'],
  ['parcialmente_efectiva', 'Parcialmente efectiva'],
  ['no_efectiva', 'No efectiva']
] as const;
