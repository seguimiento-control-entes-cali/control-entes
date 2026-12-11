// CSP de la 3.0 publicada (src/config/csp.ts, complemento en vite.config.ts y revisión del index.html construido en
// scripts/revisar-csp.mjs, que corre al final de `npm run build`). Direcciones inventadas: ningún proyecto real.
import { describe, expect, it } from 'vitest';
import { etiquetasSeguridad, origenDe, politicaSeguridad } from '../src/config/csp';
import { revisarIndice } from '../scripts/revisar-csp.mjs';
import config from '../vite.config.ts?raw';
import paquete from '../package.json';

const SUPA = 'https://abcdefghijklmnopqrst.supabase.co';
const directiva = (csp: string, d: string) =>
  csp
    .split('; ')
    .find(x => x.startsWith(d + ' '))
    ?.slice(d.length + 1)
    .split(' ');
const indice = (
  cabeza: string,
  cuerpo = '<script type="module" crossorigin src="./assets/index.js"></script>'
) =>
  `<!doctype html><html><head><meta charset="UTF-8" />\n    ${cabeza}\n<title>x</title>${cuerpo}</head><body></body></html>`;

describe('CSP · política', () => {
  it('institucional: solo su sitio, Supabase (https y wss) y el backend si está configurado', () => {
    const csp = politicaSeguridad({
      variante: 'institucional',
      supabaseUrl: SUPA,
      backendUrl: 'https://api.ejemplo.org'
    });
    expect(directiva(csp, 'connect-src')).toEqual([
      "'self'",
      SUPA,
      'wss://abcdefghijklmnopqrst.supabase.co',
      'https://api.ejemplo.org'
    ]);
    expect(directiva(csp, 'default-src')).toEqual(["'self'"]);
    expect(directiva(csp, 'script-src')).toEqual(["'self'"]);
    expect(directiva(csp, 'object-src')).toEqual(["'none'"]);
    expect(directiva(csp, 'base-uri')).toEqual(["'self'"]);
    expect(directiva(csp, 'form-action')).toEqual(["'self'"]);
    expect(directiva(csp, 'frame-src')).toEqual(["'none'"]);
    expect(directiva(csp, 'img-src')).toEqual(["'self'", 'data:']);
    expect(csp).not.toMatch(/unsafe/);
  });
  it('sin backend no lo nombra; la demo no se conecta a nada fuera de su sitio', () => {
    expect(
      directiva(politicaSeguridad({ variante: 'institucional', supabaseUrl: SUPA }), 'connect-src')
    ).toHaveLength(3);
    const demo = politicaSeguridad({
      variante: 'demo',
      supabaseUrl: SUPA,
      backendUrl: 'https://api.ejemplo.org'
    });
    expect(directiva(demo, 'connect-src')).toEqual(["'self'"]);
  });
  it('origenDe deja solo esquema y servidor', () => {
    expect(origenDe('https://Api.Ejemplo.org:8443/ruta/x?y=1')).toBe('https://api.ejemplo.org:8443');
    expect(origenDe('')).toBe('');
    expect(origenDe(undefined)).toBe('');
  });
  it('las etiquetas pasan la revisión del index construido', () => {
    const html = indice(
      etiquetasSeguridad(politicaSeguridad({ variante: 'institucional', supabaseUrl: SUPA }))
    );
    expect(revisarIndice(html)).toEqual([]);
  });
});

describe('CSP · revisión del index.html construido (falla si se quita o se debilita)', () => {
  const buena = etiquetasSeguridad(politicaSeguridad({ variante: 'demo', supabaseUrl: '' }));
  it('sin CSP: falla', () => {
    expect(
      revisarIndice(indice('<meta name="referrer" content="strict-origin-when-cross-origin" />'))[0]
    ).toMatch(/falta <meta http-equiv="Content-Security-Policy">/);
  });
  it("con 'unsafe-inline', 'unsafe-eval' o comodín: falla", () => {
    for (const malo of [
      "script-src 'self' 'unsafe-inline'",
      "script-src 'self' 'unsafe-eval'",
      'connect-src *'
    ])
      expect(revisarIndice(indice(buena.replace("script-src 'self'", malo))).join(' ')).toMatch(
        /unsafe|comodín/
      );
  });
  it('un guion de otro dominio o una dirección con comodín: falla', () => {
    expect(
      revisarIndice(
        indice(buena.replace("script-src 'self'", "script-src 'self' https://cdn.ajeno.example"))
      ).join(' ')
    ).toMatch(/script-src debe ser solo 'self'/);
    expect(
      revisarIndice(
        indice(buena.replace("connect-src 'self'", "connect-src 'self' https://*.ajeno.example"))
      ).join(' ')
    ).toMatch(/comodines/);
  });
  it('sin object-src none o sin referrer: falla', () => {
    expect(revisarIndice(indice(buena.replace("object-src 'none'", "object-src 'self'"))).join(' ')).toMatch(
      /object-src/
    );
    expect(revisarIndice(indice(buena.replace(/<meta name="referrer"[^>]*>/, ''))).join(' ')).toMatch(
      /referrer/
    );
  });
  it('un guion en línea o un manejador onclick: falla', () => {
    expect(revisarIndice(indice(buena, '<script>alert(1)</script>')).join(' ')).toMatch(/en línea/);
    expect(revisarIndice(indice(buena, '<div onclick="x()"></div>')).join(' ')).toMatch(/manejador/);
  });
  it('la CSP después de un guion: falla', () => {
    const html = `<html><head><script src="./a.js"></script>${buena}</head></html>`;
    expect(revisarIndice(html).join(' ')).toMatch(/antes del primer/);
  });
});

describe('CSP · construcción', () => {
  it('vite.config.ts registra el complemento y npm run build revisa el resultado', () => {
    expect(config).toMatch(/cspEnIndice\(\),/);
    expect(config).toMatch(/apply:\s*'build'/);
    expect(paquete.scripts.build).toMatch(/node scripts\/revisar-csp\.mjs$/);
  });
});
