// Guarda de la construcción (guarda-construccion.ts y su complemento en vite.config.ts): la 3.0 de producción nunca
// se construye con el backend de PRUEBA, y una construcción con la base de PRUEBA nunca trae la dirección de producción.
// Se prueba la regla y también el complemento REAL que usa `npm run build` (publicar.yml y el ensayo local).
import { describe, expect, it } from 'vitest';
import configVite from '../vite.config.ts?raw';
import {
  archivosConProduccion,
  guardaConstruccion,
  MARCA_BACKEND_PRUEBA,
  REF_PRODUCCION,
  REF_PRUEBA,
  revisarCombinacion,
  usaBasePrueba
} from '../guarda-construccion';
import autorizados from '../backends-autorizados.json';
import scriptEnsayo from '../../scripts/ensayo-conexion-local.mjs?raw';
import publicar from '../../.github/workflows/publicar.yml?raw';
import { leerEntorno } from '../src/config/entorno';

const PROD = `https://${REF_PRODUCCION}.supabase.co`;
const PRUEBA = `https://${REF_PRUEBA}.supabase.co`;
const LOCAL = 'http://127.0.0.1:54321';
const RENDER_PRUEBA = 'https://control-entes-backend-prueba.onrender.com';
const base = { VITE_VARIANTE: 'institucional', VITE_SUPABASE_ANON_KEY: 'sb_publishable_ficticia123' };

const complemento = () => guardaConstruccion();
type Gancho = (...a: unknown[]) => unknown;
const llamar = (g: unknown, ctx: unknown, ...a: unknown[]) =>
  (typeof g === 'function' ? g : (g as { handler: Gancho }).handler).call(ctx, ...a);
const contexto = {
  error(m: string) {
    throw new Error(m);
  }
};

describe('guarda de la construcción · reglas', () => {
  it('producción + backend de prueba: falla', () => {
    const e = revisarCombinacion({ ...base, VITE_SUPABASE_URL: PROD, VITE_BACKEND_URL: RENDER_PRUEBA });
    expect(e).toHaveLength(1);
    expect(e[0]).toMatch(/PRUEBA.*PRODUCCIÓN/);
  });

  it('producción sin backend (hoy) o con un backend propio de la lista: se construye', () => {
    expect(revisarCombinacion({ ...base, VITE_SUPABASE_URL: PROD })).toEqual([]);
    expect(revisarCombinacion({ ...base, VITE_SUPABASE_URL: PROD, VITE_BACKEND_URL: '' })).toEqual([]);
    expect(
      revisarCombinacion(
        {
          ...base,
          VITE_SUPABASE_URL: PROD,
          VITE_BACKEND_URL: ' https://Control-entes-backend.onrender.com/ '
        },
        ['https://control-entes-backend.onrender.com']
      )
    ).toEqual([]);
  });

  it('base de prueba con el backend de prueba o uno local: se construye', () => {
    expect(
      revisarCombinacion({ ...base, VITE_SUPABASE_URL: PRUEBA, VITE_BACKEND_URL: RENDER_PRUEBA })
    ).toEqual([]);
    expect(
      revisarCombinacion({ ...base, VITE_SUPABASE_URL: PRUEBA, VITE_BACKEND_URL: 'http://127.0.0.1:8000' })
    ).toEqual([]);
    expect(revisarCombinacion({ ...base, VITE_SUPABASE_URL: PRUEBA })).toEqual([]);
  });

  it('base de prueba con un backend que no es de prueba, o con la dirección de producción: falla', () => {
    expect(
      revisarCombinacion({
        ...base,
        VITE_SUPABASE_URL: PRUEBA,
        VITE_BACKEND_URL: 'https://control-entes-backend.onrender.com'
      })
    ).toHaveLength(1);
    expect(
      revisarCombinacion({
        ...base,
        VITE_SUPABASE_URL: PRUEBA,
        VITE_BACKEND_URL: `https://x.com/${REF_PRODUCCION}`
      })
    ).toHaveLength(2);
    // «local» solo si EMPIEZA por http://127.0.0.1 o http://localhost (validador del PR #231: sin el ^ pasaba)
    expect(
      revisarCombinacion({
        ...base,
        VITE_SUPABASE_URL: PRUEBA,
        VITE_BACKEND_URL: 'https://otro.ejemplo.org/?http://127.0.0.1:8000'
      }).join()
    ).toMatch(/solo se usa el backend de prueba/);
    // Los espacios alrededor no cambian la regla
    expect(
      revisarCombinacion({ ...base, VITE_SUPABASE_URL: PRUEBA, VITE_BACKEND_URL: ' http://127.0.0.1:8000 ' })
    ).toEqual([]);
  });

  it('producción con un servidor que no está en la lista cerrada: falla (H-15)', () => {
    const propio = 'https://control-entes-backend.onrender.com';
    for (const ajena of [
      propio + '.ejemplo.org',
      propio + '/otra',
      propio + ':8443',
      'https://control-entes-backend-x1y2.onrender.com',
      'http://127.0.0.1:8000'
    ])
      expect(
        revisarCombinacion({ ...base, VITE_SUPABASE_URL: PROD, VITE_BACKEND_URL: ajena }, [propio]).join(),
        ajena
      ).toMatch(/backends-autorizados/);
    // La lista de hoy está vacía: con la base real no se construye con ningún servidor
    expect(revisarCombinacion({ ...base, VITE_SUPABASE_URL: PROD, VITE_BACKEND_URL: propio })).toHaveLength(
      autorizados.produccion.length ? 0 : 1
    );
    for (const d of autorizados.produccion as string[]) {
      expect(d).toMatch(/^https:\/\/[a-z0-9.-]+$/);
      expect(d).not.toContain(MARCA_BACKEND_PRUEBA);
    }
  });

  it('una dirección del backend mal escrita no se construye (H-9): la app la ignoraría sin avisar', () => {
    for (const mala of [
      'control-entes-backend.onrender.com',
      'http://control-entes-backend.onrender.com',
      'https:/control-entes-backend.onrender.com',
      'https://u:clave@control-entes-backend.onrender.com',
      'https://control-entes-backend.onrender.com?x=1'
    ]) {
      const e = revisarCombinacion({ ...base, VITE_SUPABASE_URL: PROD, VITE_BACKEND_URL: mala });
      expect(e.join(), mala).toMatch(/VITE_BACKEND_URL está mal escrita/);
      expect(e.join()).not.toContain('clave');
    }
  });

  it('mayúsculas y espacios no la burlan; la demo nunca usa backend', () => {
    expect(
      revisarCombinacion({
        ...base,
        VITE_SUPABASE_URL: ` ${PROD.toUpperCase()} `,
        VITE_BACKEND_URL: RENDER_PRUEBA.toUpperCase()
      })
    ).toHaveLength(1);
    expect(
      revisarCombinacion({ VITE_VARIANTE: 'demo', VITE_SUPABASE_URL: PROD, VITE_BACKEND_URL: RENDER_PRUEBA })
    ).toEqual([]);
    expect(usaBasePrueba({ VITE_SUPABASE_URL: PRUEBA })).toBe(false); // sin variante = demo
    expect(usaBasePrueba({ ...base, VITE_SUPABASE_URL: PRUEBA })).toBe(true);
  });

  it('detecta archivos construidos con la dirección de producción', () => {
    expect(
      archivosConProduccion([
        { nombre: 'a.js', contenido: `x("${PRUEBA}")` },
        { nombre: 'b.js', contenido: `x("${PROD}")` }
      ])
    ).toEqual(['b.js']);
  });

  it('Supabase local: solo declarada con VITE_SUPABASE_LOCAL=si y con un backend local o ninguno', () => {
    const local = { ...base, VITE_SUPABASE_URL: LOCAL, VITE_SUPABASE_LOCAL: 'si' };
    expect(revisarCombinacion(local)).toEqual([]);
    expect(revisarCombinacion({ ...local, VITE_BACKEND_URL: 'http://127.0.0.1:8000' })).toEqual([]);
    expect(revisarCombinacion({ ...local, VITE_SUPABASE_LOCAL: undefined })).toHaveLength(1); // publicar.yml no la pone
    expect(revisarCombinacion({ ...local, VITE_BACKEND_URL: RENDER_PRUEBA })).toHaveLength(1);
    // La marca no cambia nada de las otras bases
    expect(
      revisarCombinacion({ ...local, VITE_SUPABASE_URL: PROD, VITE_BACKEND_URL: RENDER_PRUEBA })
    ).toHaveLength(1);
  });

  it('toda dirección http que la app acepta es local para la guarda: sin la marca, no se construye', () => {
    for (const u of [LOCAL, LOCAL + '/', `  ${LOCAL} `, 'http://localhost:54321', 'http://localhost:80//']) {
      const env = { ...base, VITE_SUPABASE_URL: u };
      expect(leerEntorno(env).supabaseUrl, u).toMatch(/^http:/);
      for (const marca of [undefined, '', 'no', 'true', '1'])
        expect(revisarCombinacion({ ...env, VITE_SUPABASE_LOCAL: marca }), `${u} ${marca}`).toHaveLength(1);
    }
  });

  it('publicar.yml no pone la marca y rechaza todo lo que no sea https://<proyecto>.supabase.co', () => {
    expect(publicar).not.toContain('VITE_SUPABASE_LOCAL');
    const [regla = '', patron = ''] =
      /\[\[ "\$VITE_SUPABASE_URL" =~ (\S+) \]\] \|\| \{ [^\n]*exit 1; \}/.exec(publicar) ?? [];
    expect(regla, 'falta la regla').not.toBe('');
    const re = new RegExp(patron);
    expect(re.test(PROD)).toBe(true);
    for (const u of [
      '',
      LOCAL,
      'https://localhost:54321',
      'https://ajeno.org',
      PROD.replace('https', 'http'),
      PROD + '.ajeno.org',
      PROD + '\n' + LOCAL
    ])
      expect(re.test(u), u).toBe(false);
    // Antes de construir
    expect(publicar.indexOf(regla)).toBeLessThan(publicar.indexOf('npm run build'));
  });

  it('el script del ensayo local usa los mismos proyectos que la guarda', () => {
    expect(scriptEnsayo).toContain(`REF_PRODUCCION = '${REF_PRODUCCION}'`);
    expect(scriptEnsayo).toContain(`REF_PRUEBA = '${REF_PRUEBA}'`);
  });
});

describe('guarda de la construcción · complemento de Vite', () => {
  it('vite.config.ts lo usa primero en la lista de complementos y solo al construir', () => {
    expect(configVite).toMatch(/import \{ guardaConstruccion \} from '\.\/guarda-construccion';/);
    expect(configVite).toMatch(/plugins: \[\s*guardaConstruccion\(\),/);
    expect(complemento().apply).toBe('build');
  });

  it('detiene la construcción de producción con el backend de prueba', () => {
    const p = complemento();
    expect(() =>
      llamar(p.configResolved, contexto, {
        env: { ...base, VITE_SUPABASE_URL: PROD, VITE_BACKEND_URL: RENDER_PRUEBA }
      })
    ).toThrow(/Guarda de la construcción/);
  });

  it('deja construir producción como hoy (sin backend)', () => {
    const p = complemento();
    expect(() =>
      llamar(p.configResolved, contexto, { env: { ...base, VITE_SUPABASE_URL: PROD } })
    ).not.toThrow();
    // Con la base de producción no revisa el contenido (la dirección de producción es la esperada)
    expect(() =>
      llamar(p.writeBundle, contexto, {}, { 'a.js': { type: 'chunk', fileName: 'a.js', code: PROD } })
    ).not.toThrow();
  });

  it('con la base de prueba, falla si lo construido trae la dirección de producción', () => {
    const p = complemento();
    llamar(p.configResolved, contexto, {
      env: { ...base, VITE_SUPABASE_URL: PRUEBA, VITE_BACKEND_URL: RENDER_PRUEBA }
    });
    const bueno = { 'a.js': { type: 'chunk', fileName: 'a.js', code: PRUEBA } };
    expect(() => llamar(p.writeBundle, contexto, {}, bueno)).not.toThrow();
    const malo = {
      ...bueno,
      'index.html': {
        type: 'asset',
        fileName: 'index.html',
        source: Uint8Array.from(`<a href="${PROD}">`, c => c.charCodeAt(0))
      }
    };
    expect(() => llamar(p.writeBundle, contexto, {}, malo)).toThrow(/index\.html/);
  });

  it('con una Supabase local, falla si lo construido trae la dirección de producción o la de prueba', () => {
    const p = complemento();
    llamar(p.configResolved, contexto, {
      env: { ...base, VITE_SUPABASE_URL: LOCAL, VITE_SUPABASE_LOCAL: 'si' }
    });
    const archivo = (code: string) => ({ 'a.js': { type: 'chunk', fileName: 'a.js', code } });
    expect(() => llamar(p.writeBundle, contexto, {}, archivo(LOCAL))).not.toThrow();
    for (const real of [PROD, PRUEBA])
      expect(() => llamar(p.writeBundle, contexto, {}, archivo(real))).toThrow(/LOCAL.*a\.js/);
  });
});
