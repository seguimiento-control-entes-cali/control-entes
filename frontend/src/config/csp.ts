// Política de seguridad del contenido (CSP) de la 3.0 publicada. GitHub Pages no deja poner cabeceras propias, así
// que la política va en <meta http-equiv="Content-Security-Policy"> dentro del index.html construido (vite.config.ts,
// complemento cspEnIndice). Se arma con la MISMA configuración que usa la app (leerEntorno): la dirección de Supabase
// y la del backend salen de las variables VITE_*; aquí no se escribe ninguna dirección.
//
// Lo que una <meta> NO puede poner (el navegador lo ignora o no existe como meta) y queda para cuando DATIC aloje la
// app detrás de su servidor o proxy, como cabeceras HTTP:
//   · frame-ancestors (impedir que otra página meta la app en un marco: clickjacking)
//   · Strict-Transport-Security (HSTS), X-Content-Type-Options: nosniff, Permissions-Policy
//   · report-uri / report-to (avisos de violaciones al servidor)
import type { Entorno } from './entorno';

/** Origen (esquema://servidor[:puerto]) de una dirección ya validada por leerEntorno; '' si no se puede leer. */
export function origenDe(url: string | undefined): string {
  const m = /^(https?:\/\/[^/?#]+)/i.exec((url || '').trim());
  return m?.[1] ? m[1].toLowerCase() : '';
}

/**
 * Política para la variante y direcciones de este entorno. La demo (datos ficticios en memoria) no se conecta a
 * nada fuera de su propio sitio. Sin 'unsafe-inline' ni 'unsafe-eval': la construcción no tiene guiones en línea
 * (prueba en pruebas/csp.test.ts) y pdf.js corre con isEvalSupported: false (features/planes/leer-plan.ts).
 */
export function politicaSeguridad(e: Pick<Entorno, 'variante' | 'supabaseUrl' | 'backendUrl'>): string {
  const conexiones = ["'self'"];
  if (e.variante !== 'demo') {
    const supabase = origenDe(e.supabaseUrl);
    if (supabase) {
      conexiones.push(supabase);
      // supabase-js abre el canal en tiempo real por WebSocket en el mismo servidor (hoy la app no lo usa; si algún
      // día lo usa, no se rompe)
      conexiones.push(supabase.replace(/^https:/, 'wss:'));
    }
    const backend = origenDe(e.backendUrl);
    if (backend) conexiones.push(backend);
  }
  const directivas: [string, string[]][] = [
    ['default-src', ["'self'"]],
    ['script-src', ["'self'"]],
    // Los estilos vienen de archivos propios; React pone los style={{…}} por el DOM (no los bloquea la CSP)
    ['style-src', ["'self'"]],
    // data: = código QR del segundo factor (llega como data:image/svg+xml) y recursos pequeños que Vite incrusta
    ['img-src', ["'self'", 'data:']],
    ['font-src', ["'self'", 'data:']],
    ['connect-src', conexiones],
    // Service worker de la PWA y worker de pdf.js, ambos del mismo sitio
    ['worker-src', ["'self'"]],
    ['manifest-src', ["'self'"]],
    ['frame-src', ["'none'"]],
    ['object-src', ["'none'"]],
    ['base-uri', ["'self'"]],
    ['form-action', ["'self'"]]
  ];
  return directivas.map(([d, v]) => `${d} ${v.join(' ')}`).join('; ');
}

/** Etiquetas que se agregan al <head> del index.html construido: CSP y política de referencia. */
export function etiquetasSeguridad(politica: string): string {
  return (
    `<meta http-equiv="Content-Security-Policy" content="${politica.replace(/"/g, '&quot;')}" />\n    ` +
    '<meta name="referrer" content="strict-origin-when-cross-origin" />'
  );
}
