// Revisión del index.html CONSTRUIDO (dist/index.html): la construcción falla si falta la CSP o si se debilita.
// Corre al final de `npm run build` (package.json), así no se publica una 3.0 sin CSP (publicar.yml usa npm run build).
// Uso: node scripts/revisar-csp.mjs [ruta del index.html]   (por defecto dist/index.html)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const ruta = path.resolve(raiz, process.argv[2] || 'dist/index.html');

/** Lista de problemas del index.html construido; vacía si todo está bien. */
export function revisarIndice(html) {
  const p = [];
  const meta = /<meta http-equiv="Content-Security-Policy" content="([^"]*)"\s*\/?>/i.exec(html);
  if (!meta) return ['falta <meta http-equiv="Content-Security-Policy"> en el index.html construido'];
  const csp = meta[1].replace(/&quot;/g, '"');
  const dir = Object.fromEntries(
    csp
      .split(';')
      .map(s => s.trim().split(/\s+/))
      .filter(a => a[0])
      .map(([d, ...v]) => [d.toLowerCase(), v])
  );
  for (const [d, esperado] of [
    ['default-src', "'self'"],
    ['script-src', "'self'"],
    ['object-src', "'none'"],
    ['base-uri', "'self'"],
    ['form-action', "'self'"]
  ])
    if (!dir[d] || !dir[d].includes(esperado)) p.push(`la CSP debe tener ${d} ${esperado}`);
  if (!dir['connect-src']) p.push('la CSP debe limitar connect-src');
  if (/'unsafe-inline'|'unsafe-eval'|'unsafe-hashes'|(^|\s)\*(\s|;|$)/.test(csp))
    p.push("la CSP no debe permitir 'unsafe-inline', 'unsafe-eval' ni el comodín *");
  // Comodines dentro de una dirección (https://*.dominio, servidor:*) abren dominios enteros
  for (const [d, v] of Object.entries(dir))
    for (const x of v)
      if (x !== '*' && x.includes('*')) p.push(`${d} no debe usar comodines en direcciones (${x})`);
  // Los guiones solo pueden venir del propio sitio: ningún dominio externo, nonce ni hash
  if (dir['script-src'] && (dir['script-src'].length !== 1 || dir['script-src'][0] !== "'self'"))
    p.push(`script-src debe ser solo 'self' (llegó: ${dir['script-src'].join(' ')})`);
  for (const d of ['script-src', 'connect-src', 'default-src'])
    for (const v of dir[d] || [])
      if (/^(https?:|wss?:|data:|blob:)$/i.test(v)) p.push(`${d} no debe abrir el esquema completo ${v}`);
  // Debe ir antes de cualquier guion o estilo, o no los cubre desde el principio
  const primerRecurso = html.search(/<script|<link rel="stylesheet"|<style/i);
  if (primerRecurso >= 0 && meta.index > primerRecurso)
    p.push('la CSP debe ir antes del primer <script>, <style> o <link>');
  // Sin guiones en línea (la CSP los bloquearía y la app no arrancaría)
  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi))
    if (!/\bsrc=/i.test(m[1]) || m[2].trim())
      p.push('hay un <script> en línea: la CSP sin unsafe-inline lo bloquea');
  if (/<style\b/i.test(html)) p.push('hay un <style> en línea: la CSP sin unsafe-inline lo bloquea');
  if (/\son[a-z]+=/i.test(html)) p.push('hay un manejador en línea (onclick=…): la CSP lo bloquea');
  if (!/<meta name="referrer" content="strict-origin-when-cross-origin"\s*\/?>/i.test(html))
    p.push('falta <meta name="referrer" content="strict-origin-when-cross-origin">');
  return p;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (!fs.existsSync(ruta)) {
    console.error(`revisar-csp: no existe ${ruta}; construya primero (npm run build)`);
    process.exit(1);
  }
  const problemas = revisarIndice(fs.readFileSync(ruta, 'utf8'));
  if (problemas.length) {
    console.error('revisar-csp: el index.html construido NO cumple la política de seguridad:');
    for (const x of problemas) console.error('  · ' + x);
    process.exit(1);
  }
  console.log(
    `revisar-csp: CSP y política de referencia presentes y estrictas en ${path.relative(raiz, ruta)}`
  );
}
