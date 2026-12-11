// Configuración de la sesión en el navegador (docs/datic/SEGURIDAD.md §1.2).

/**
 * Minutos sin actividad (teclado, ratón, toque o desplazamiento en cualquier pestaña de la app) tras los cuales se
 * cierra la sesión en este equipo. 0 lo apaga. Se avisa SEGUNDOS_AVISO_INACTIVIDAD antes, con opción de seguir.
 */
export const MINUTOS_INACTIVIDAD = 30;
export const SEGUNDOS_AVISO_INACTIVIDAD = 120;

/**
 * Dónde guarda supabase-js la sesión (token de acceso y refresh token):
 *  · 'local'   (hoy) localStorage: sigue abierta al cerrar el navegador; se comparte entre pestañas.
 *  · 'pestana' sessionStorage: se borra al cerrar la pestaña o el navegador; cada pestaña nueva pide ingresar otra
 *              vez (correo, contraseña y, si aplica, el código de dos pasos). Los enlaces de invitación y de
 *              recuperación siguen sirviendo: se usan en la misma pestaña que los abre.
 * Recomendación técnica: 'pestana' en equipos compartidos; con el cierre por inactividad activo, 'local' es
 * aceptable para equipos personales. La decisión es de la responsable de la app (Erika) con DATIC.
 * Ninguna de las dos protege el token de un XSS: esa protección la dan React (escapa el texto) y la CSP.
 */
export const ALMACEN_SESION: 'local' | 'pestana' = 'local';
