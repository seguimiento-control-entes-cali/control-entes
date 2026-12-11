// Cierre de sesión por inactividad: reglas puras (sin navegador ni React). El reloj y los eventos los pone
// app/inactividad.tsx. Motivo: las sesiones de Supabase Auth del proyecto no vencen por tiempo (el refresh token
// sigue vivo mientras el navegador lo tenga), así que un equipo desatendido quedaba con la sesión abierta.

export type EstadoInactividad =
  | { tipo: 'activo' }
  /** Faltan `segundos` para cerrar: se muestra el aviso. */
  | { tipo: 'aviso'; segundos: number }
  | { tipo: 'cerrar' };

/**
 * Estado según la última actividad. `limiteMs` = tiempo sin actividad que cierra la sesión; `avisoMs` = cuánto antes
 * se avisa. Un reloj que retrocede (cambio de hora del equipo) cuenta como actividad reciente, no cierra.
 */
export function estadoInactividad(
  ultimaActividad: number,
  ahora: number,
  limiteMs: number,
  avisoMs: number
): EstadoInactividad {
  const quieto = Math.max(0, ahora - ultimaActividad);
  if (quieto >= limiteMs) return { tipo: 'cerrar' };
  const falta = limiteMs - quieto;
  if (falta <= avisoMs) return { tipo: 'aviso', segundos: Math.ceil(falta / 1000) };
  return { tipo: 'activo' };
}

/**
 * Marca de última actividad compartida entre pestañas (texto con milisegundos). Solo se acepta un número entero
 * positivo que no esté en el futuro (con 1 minuto de margen); cualquier otra cosa se ignora.
 */
export function leerMarcaActividad(valor: string | null | undefined, ahora: number): number | null {
  if (!valor || !/^\d{1,16}$/.test(valor)) return null;
  const n = Number(valor);
  return n > 0 && n <= ahora + 60_000 ? n : null;
}

/** «1:45» para el aviso. */
export function textoCuentaRegresiva(segundos: number): string {
  const s = Math.max(0, Math.ceil(segundos));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
