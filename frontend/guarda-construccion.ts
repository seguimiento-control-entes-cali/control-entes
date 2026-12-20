// Guarda de la construcción de la 3.0 (ensayo de conexión, DIAGNOSTICO_CONEXION_18DIC.md §4 y §5 a3).
// La usa vite.config.ts en TODA construcción (`npm run build`): la de publicar.yml y la del ensayo local
// (scripts/ensayo-conexion-local.mjs). Nunca mezcla producción con prueba:
//   1. Supabase de PRODUCCIÓN + backend de PRUEBA → falla (el Render de prueba rechazaría los tokens de producción,
//      llenaría «Salud del sistema» de producción con vueltas a Supabase y su interruptor es uno solo para todos).
//   2. Supabase de PRUEBA + backend que no sea de prueba ni local → falla (el backend de producción no conoce esas
//      cuentas; un ensayo nunca toca producción).
//   3. Construcción con la base de PRUEBA cuyo resultado trae la dirección de PRODUCCIÓN → falla.
//   4. Supabase LOCAL (http://127.0.0.1, solo pruebas: docs/backend/E2E_SUPABASE_LOCAL.md) sin VITE_SUPABASE_LOCAL=si, o
//      con un backend que no sea local → falla; y si el resultado trae la dirección de producción o de prueba, también.
//   5. VITE_BACKEND_URL mal escrita → falla (H-9): la app la ignoraría y seguiría con Supabase sin que nadie lo note.
//   6. Supabase de PRODUCCIÓN + backend que no está en backends-autorizados.json → falla (H-15): a esa dirección viaja la
//      sesión de cada usuario y, si otra persona ya tenía el nombre en Render, la dirección sería de ella.
// Sin dependencias ni navegador: Vite la lee con Node y las pruebas la importan tal cual.
import type { Plugin } from 'vite';
import { leerBackendUrl } from './src/config/entorno';
import autorizados from './backends-autorizados.json';

/** Proyecto de Supabase de producción (configuracion.json, CLAUDE.md «Estado verificado»). */
export const REF_PRODUCCION = 'xnerfqmjgunqddpwpoep';
/** Proyecto de Supabase de prueba, control-entes-prueba (CLAUDE.md; backend-prueba-real.yml). */
export const REF_PRUEBA = 'znyodmfsuqegjhaknggt';
/** Marca del servidor de prueba del backend en Render (control-entes-backend-prueba.onrender.com). */
export const MARCA_BACKEND_PRUEBA = 'backend-prueba';

type Variables = Record<string, string | undefined>;
// Existe en Node 18+; el proyecto no instala @types/node (igual que process en vite.config.ts)
declare const TextDecoder: new () => { decode(datos: Uint8Array): string };

const texto = (v: string | undefined) => (v || '').trim().toLowerCase();
const esLocal = (url: string) => /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/.test(url);

/** ¿La construcción apunta a la base de prueba? (la demo no usa Supabase). */
export function usaBasePrueba(env: Variables): boolean {
  return texto(env.VITE_VARIANTE || 'demo') !== 'demo' && texto(env.VITE_SUPABASE_URL).includes(REF_PRUEBA);
}

/** ¿La construcción apunta a una Supabase encendida en el mismo equipo? */
export function usaBaseLocal(env: Variables): boolean {
  return texto(env.VITE_VARIANTE || 'demo') !== 'demo' && esLocal(texto(env.VITE_SUPABASE_URL));
}

/** Errores de la combinación de variables; lista vacía = se puede construir. */
export function revisarCombinacion(
  env: Variables,
  propios: readonly string[] = autorizados.produccion
): string[] {
  // La demostración nunca usa Supabase ni el backend (entorno.ts: leerEntorno devuelve antes de leer el backend)
  if (texto(env.VITE_VARIANTE || 'demo') === 'demo') return [];
  const supabase = texto(env.VITE_SUPABASE_URL);
  const backend = texto(env.VITE_BACKEND_URL);
  const errores: string[] = [];
  if (backend && !leerBackendUrl(env.VITE_BACKEND_URL))
    errores.push(
      'VITE_BACKEND_URL está mal escrita: debe ser https://servidor (o http://127.0.0.1:puerto en pruebas).'
    );
  if (supabase.includes(REF_PRODUCCION) && backend.includes(MARCA_BACKEND_PRUEBA))
    errores.push(
      'VITE_BACKEND_URL apunta al backend de PRUEBA y VITE_SUPABASE_URL a PRODUCCIÓN: no se construye. ' +
        'La 3.0 de producción solo puede usar un backend de producción (DIAGNOSTICO_CONEXION_18DIC.md §4).'
    );
  else if (supabase.includes(REF_PRODUCCION) && backend && !propios.includes(leerBackendUrl(backend)))
    errores.push(
      'VITE_BACKEND_URL no está en frontend/backends-autorizados.json: la sesión de los usuarios solo viaja a un servidor propio.'
    );
  if (supabase.includes(REF_PRUEBA) && backend.includes(REF_PRODUCCION))
    errores.push(
      'VITE_BACKEND_URL trae la dirección de PRODUCCIÓN en una construcción con la base de PRUEBA.'
    );
  if (
    supabase.includes(REF_PRUEBA) &&
    backend &&
    !backend.includes(MARCA_BACKEND_PRUEBA) &&
    !esLocal(backend)
  )
    errores.push(
      'Con la base de PRUEBA solo se usa el backend de prueba (' +
        MARCA_BACKEND_PRUEBA +
        ') o uno local (http://127.0.0.1 o localhost).'
    );
  if (usaBaseLocal(env)) {
    if (texto(env.VITE_SUPABASE_LOCAL) !== 'si')
      errores.push(
        'VITE_SUPABASE_URL es local: solo para pruebas, con VITE_SUPABASE_LOCAL=si (nunca se publica).'
      );
    if (backend && !esLocal(backend))
      errores.push(
        'Con una Supabase local, el backend también debe ser local (http://127.0.0.1 o localhost).'
      );
  }
  return errores;
}

/** Archivos construidos cuyo contenido trae la dirección de producción (o la de los proyectos que se indiquen). */
export function archivosConProduccion(
  archivos: { nombre: string; contenido: string }[],
  proyectos: string[] = [REF_PRODUCCION]
): string[] {
  return archivos.filter(a => proyectos.some(p => a.contenido.includes(p))).map(a => a.nombre);
}

/**
 * Complemento de Vite que aplica la guarda. Solo al construir (`npm run build`: publicar.yml y el ensayo local). Lee
 * las variables ya resueltas por Vite (las del proceso y las de los archivos .env*).
 */
export function guardaConstruccion(): Plugin {
  let env: Variables = {};
  return {
    name: 'ce-guarda-construccion',
    apply: 'build',
    configResolved(config) {
      env = config.env;
      const errores = revisarCombinacion(env);
      if (errores.length) throw new Error(`Guarda de la construcción:\n- ${errores.join('\n- ')}`);
    },
    writeBundle(_opciones, salida) {
      const local = usaBaseLocal(env);
      if (!usaBasePrueba(env) && !local) return;
      const malos = archivosConProduccion(
        Object.values(salida).map(s => ({
          nombre: s.fileName,
          contenido:
            s.type === 'chunk'
              ? s.code
              : typeof s.source === 'string'
                ? s.source
                : new TextDecoder().decode(s.source)
        })),
        local ? [REF_PRODUCCION, REF_PRUEBA] : [REF_PRODUCCION]
      );
      if (malos.length)
        this.error(
          local
            ? `Guarda de la construcción: la base es LOCAL y estos archivos traen la dirección de un proyecto real: ${malos.join(', ')}`
            : `Guarda de la construcción: la base es de PRUEBA y estos archivos traen la dirección de PRODUCCIÓN: ${malos.join(', ')}`
        );
    }
  };
}
