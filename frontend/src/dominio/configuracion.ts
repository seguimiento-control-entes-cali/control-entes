// Configuración. Copia de la 2.x: saveCfg (18-acciones.js), guardarResumen, guardarAvisos, rpFecha y los textos de
// vConfig, respaldoCargar y saludCargar (src/js/08-vistas-catalogos-y-seguridad.js). Paridad comprobada en
// pruebas/paridad-configuracion.test.ts.

/** Fila de public.config. Las columnas de los scripts 14, 17 y 24 pueden faltar si el script no se instaló. */
export interface ConfiguracionGeneral {
  dias_rojo: number;
  correo_disciplinario: string;
  resumen_activo?: boolean;
  resumen_ultimo?: string | null;
  resumen_ultimo_detalle?: string;
  respaldo_ultimo?: string | null;
  respaldo_ultimo_detalle?: string;
  avisos_activo?: boolean;
  avisos_copia_correo?: string;
  avisos_ultimo?: string | null;
  avisos_ultimo_detalle?: string;
  /**
   * Script 66: aviso diario de vencimiento de REQUERIMIENTOS (apagado por defecto) y correo del enlace de Control
   * Interno que recibe copia SOLO de lo que vence en exactamente 2 días hábiles (vacío por defecto).
   */
  avisos_req_activo?: boolean;
  avisos_req_copia_ci?: string;
  avisos_req_ultimo?: string | null;
  avisos_req_ultimo_detalle?: string;
  /**
   * Script 68 (decisión de Erika del 29-dic-2026): false (por defecto) = el aviso va SOLO al enlace de Control Interno;
   * true = también a cada dependencia, con copia al Super administrador.
   */
  avisos_req_a_dependencias?: boolean;
  /** Script 72: fecha (AAAA-MM-DD) del último resumen de cada 5 días a Control Interno; null = nunca hubo. La escribe la función. */
  avisos_req_ultimo_resumen?: string | null;
  /** Script 43: firmante por defecto de los planes de mejoramiento (decisión de Erika del 8-dic-2026: el Alcalde). */
  firmante_planes_nombre?: string;
  firmante_planes_cargo?: string;
}
/** ¿Está instalado el script que agrega estas columnas? (la 2.x pregunta 'resumen_activo' in S.cfg, etc.). */
export const tieneResumen = (c: ConfiguracionGeneral) => 'resumen_activo' in c;
export const tieneFirmantePlanes = (c: ConfiguracionGeneral) => 'firmante_planes_nombre' in c;

/** Cargo por defecto de quien firma los planes (supabase/43_registrar_suscripcion.sql, default de la columna). */
export const CARGO_ALCALDE = 'Alcalde Distrital de Santiago de Cali';
/**
 * Firmante por defecto de los planes (script 43): el Alcalde Distrital, con el nombre que el Super administrador
 * guarda en Configuración. Sin la configuración (script sin instalar o sin leer), nombre vacío y el cargo del Alcalde.
 */
export function firmantePorDefecto(c: ConfiguracionGeneral | null | undefined): {
  nombre: string;
  cargo: string;
} {
  return {
    nombre: (c?.firmante_planes_nombre ?? '').trim(),
    cargo: (c?.firmante_planes_cargo ?? '').trim() || CARGO_ALCALDE
  };
}
/** Configuración: el nombre del firmante es vacío (sin configurar) o de 5 a 200 caracteres; el cargo, de 3 a 200. */
export function validarFirmantePlanes(nombre: string, cargo: string): string | null {
  const n = nombre.trim(),
    c = cargo.trim();
  if (n && n.length < 5) return 'El nombre del Alcalde debe tener al menos 5 caracteres';
  if (c.length < 3) return 'Indique el cargo de quien firma los planes';
  if (n.length > 200 || c.length > 200) return 'El nombre y el cargo admiten hasta 200 caracteres';
  return null;
}
export const tieneAvisos = (c: ConfiguracionGeneral) => 'avisos_activo' in c;
/** ¿Está instalado el script 66 (aviso de vencimiento de requerimientos)? */
export const tieneAvisosRequerimientos = (c: ConfiguracionGeneral) => 'avisos_req_activo' in c;
/** ¿Está instalado el script 68 (casilla «Enviar también a las dependencias»)? */
export const tieneAvisosADependencias = (c: ConfiguracionGeneral) => 'avisos_req_a_dependencias' in c;
export const tieneRespaldos = (c: ConfiguracionGeneral) => 'respaldo_ultimo' in c;

/** saveCfg: el umbral del semáforo va de 1 a 30 días. */
export const validarDiasRojo = (d: number) =>
  d >= 1 && d <= 30 ? null : 'Los días deben estar entre 1 y 30';

const CORREO_CALI = /^[a-z0-9._%+-]+@cali\.gov\.co$/;
/** guardarAvisos: la copia a Control Interno es vacía o un correo @cali.gov.co (en minúsculas). */
export function validarCopiaAvisos(copia: string): { copia: string; error: string | null } {
  const c = copia.trim().toLowerCase();
  return {
    copia: c,
    error: c && !CORREO_CALI.test(c) ? 'El correo de copia a Control Interno debe ser @cali.gov.co' : null
  };
}

export const textoResumenGuardado = (activo: boolean) =>
  activo ? 'Resumen semanal activado: se enviará los lunes a las 7:00 a. m.' : 'Resumen semanal desactivado';
export const textoAvisosGuardado = (activo: boolean) =>
  activo
    ? 'Aviso diario activado: se enviará de lunes a viernes a las 7:00 a. m.'
    : 'Aviso diario desactivado';

/** Aviso de vencimiento de requerimientos (script 66): el correo del enlace de Control Interno es vacío o @cali.gov.co. */
export function validarCopiaControlInterno(copia: string): { copia: string; error: string | null } {
  const c = copia.trim().toLowerCase();
  return {
    copia: c,
    error: c && !CORREO_CALI.test(c) ? 'El correo del enlace de Control Interno debe ser @cali.gov.co' : null
  };
}
export const textoAvisosRequerimientosGuardado = (activo: boolean) =>
  activo
    ? 'Aviso de vencimiento de requerimientos activado: se enviará de lunes a viernes a las 8:00 a. m.'
    : 'Aviso de vencimiento de requerimientos desactivado';
/** Script 68: a quién va el aviso. Sin la columna (68 sin ejecutar), la función lo envía solo a Control Interno. */
export const textoDestinoAvisoRequerimientos = (aDependencias: boolean) =>
  aDependencias
    ? 'Se envía a cada dependencia (con copia al Super administrador) y la copia al enlace de Control Interno.'
    : 'Por ahora se envía solo al enlace de Control Interno; las dependencias no lo reciben.';

/** rpFecha de la 2.x: respaldo_2026-10-25_2300.json.gz → 25/10/2026, 11:00 p. m. */
export function fechaRespaldo(nombre: string): string {
  const m = /respaldo_(\d{4})-(\d{2})-(\d{2})_(\d{2})(\d{2})/.exec(nombre);
  if (!m) return nombre;
  const h = +(m[4] as string),
    hh = h % 12 || 12;
  return `${m[3]}/${m[2]}/${m[1]}, ${hh}:${m[5]} ${h < 12 ? 'a. m.' : 'p. m.'}`;
}
/** Solo los archivos de copia (respaldo_….json.gz) del depósito respaldos. */
export const esRespaldo = (nombre: string) => /^respaldo_.*\.json\.gz$/.test(nombre);

export interface ArchivoRespaldo {
  nombre: string;
  kb: number | null;
}
export interface EventoSistema {
  id: number;
  created_at: string;
  origen: string;
  nivel: string;
  mensaje: string;
  detalle: unknown;
  usuario: string | null;
}
/** Detalle corto del error de un evento (los primeros 200 caracteres de detalle.error). */
export const errorDeEvento = (e: EventoSistema) => {
  const d = e.detalle as { error?: unknown } | null;
  return d && d.error ? String(d.error).slice(0, 200) : '';
};
export interface CargaExcel {
  created_at: string;
  vigencias: number[] | null;
  registros: number;
  usuario: string;
}
export interface VistaPreviaAvisos {
  hoy: string;
  dia_habil: boolean;
  activo: boolean;
  copia: string;
  sin_dependencia: number;
  dependencias: { dependencia: string; previo: number; atraso: number; correo: string }[];
}
/** Lo que el aviso de vencimiento de requerimientos enviaría hoy (función avisos-requerimientos, script 66). */
export interface VistaPreviaAvisosRequerimientos {
  hoy: string;
  dia_habil: boolean;
  activo: boolean;
  /** Correo del enlace de Control Interno ('' = sin copia). */
  copia_ci: string;
  /** Requerimientos que irían en la copia (vencen en exactamente 2 días hábiles). */
  copia_ci_requerimientos: number;
  /** Correos de los Super administradores que reciben cada aviso. */
  administradores: string[];
  sin_dependencia: number;
  dependencias: { dependencia: string; previo: number; vencido: number; correo: string }[];
  /** Script 68: si hoy se envía también a las dependencias (false = solo Control Interno). Falta si la función es anterior. */
  a_dependencias?: boolean;
  /** Script 68: si la columna existe en la base (false = falta ejecutar el 68: el aviso va solo a Control Interno). */
  columna_68?: boolean;
  /** Scripts 69 y 72: vencidos sin respuesta y ya respondidos que llevaría el resumen de cada 5 días a Control Interno. */
  copia_ci_vencidos?: number;
  copia_ci_respondidos?: number;
  /** Script 72: si hoy sale el resumen de cada 5 días, cuándo sale el próximo (AAAA-MM-DD) y cuándo salió el último ('' = nunca). */
  dia_resumen?: boolean;
  proximo_resumen?: string;
  ultimo_resumen?: string;
  /** Script 72: si la columna existe en la base (false = falta ejecutar el 72: no sale el resumen, solo lo de 2 días hábiles). */
  columna_72?: boolean;
}

/** 2026-01-04 → 4/01/2026 (fecha de la vista previa del resumen) */
const fechaCorta = (s: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  return m ? `${Number(m[3])}/${m[2]}/${m[1]}` : s;
};
/**
 * Script 72 (resumen cada 5 días a Control Interno; decisión de Erika del 30-dic-2026): texto de la vista previa que dice
 * si hoy sale el resumen y cuándo sale el próximo. null si la función desplegada no lo dice (anterior al 72).
 */
export function textoResumenCincoDias(v: VistaPreviaAvisosRequerimientos): string | null {
  if (v.columna_72 === false)
    return 'Falta instalar el resumen de cada 5 días (script 72): hoy solo saldría lo que vence en 2 días hábiles.';
  if (v.dia_resumen === undefined || !v.proximo_resumen) return null;
  const que = `${v.copia_ci_vencidos ?? 0} vencidos sin respuesta y ${v.copia_ci_respondidos ?? 0} ya respondidos`;
  const ultimo = v.ultimo_resumen
    ? ` El último salió el ${fechaCorta(v.ultimo_resumen)}.`
    : ' Todavía no ha salido ninguno.';
  // Día de resumen sin nada que contar: la función no lo cuenta como enviado y lo intenta el siguiente día hábil (index.ts)
  if (v.dia_resumen && !(v.copia_ci_vencidos ?? 0) && !(v.copia_ci_respondidos ?? 0))
    return `Hoy toca el resumen de cada 5 días, pero no hay vencidos sin respuesta ni ya respondidos: no sale y se intenta el siguiente día hábil.${ultimo}`;
  return v.dia_resumen
    ? `Hoy sale el resumen de cada 5 días a Control Interno (${que}).${ultimo}`
    : `Hoy no sale el resumen de cada 5 días. El próximo sale el ${fechaCorta(v.proximo_resumen)} (hoy llevaría ${que}).${ultimo}`;
}
