// Cierre de la sesión por inactividad (docs/datic/SEGURIDAD.md §1.2).

/**
 * Minutos sin actividad (teclado, ratón o toque en cualquier pestaña de la app) tras los cuales se cierra la sesión en
 * este equipo. ÚNICO lugar donde se cambia; 0 lo apaga. Por qué 30: es el máximo que fija NIST SP 800-63B-3 (§4.2.3,
 * nivel AAL2, el de la verificación en dos pasos) y el tope del rango de 15 a 30 minutos que da OWASP para
 * aplicaciones de oficina. Menos tiempo interrumpiría a quien lee un expediente en papel o en un PDF.
 */
export const MINUTOS_INACTIVIDAD = 30;
/** Cuánto antes se muestra el aviso con la cuenta regresiva. */
export const SEGUNDOS_AVISO_INACTIVIDAD = 120;
