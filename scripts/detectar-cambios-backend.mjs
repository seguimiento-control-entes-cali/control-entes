// Detector de cambios del backend para .github/workflows/backend.yml (hallazgo AD-11, docs/backend/AUDITORIA_DATIC.md).
// Responde «backend=true» si el rango de commits toca backend/**, supabase/**, el contrato de la 3.0, tests/rls.test.mjs,
// el propio flujo backend.yml o este detector (lista exacta en RE_RUTAS_BACKEND), y
// «backend=false» si no. Ante cualquier duda (rango inválido, primer envío con antes = 0000…, evento desconocido, error de git)
// responde «true»: es preferible correr las pruebas de más que dejar pasar un cambio sin probar.
// Solo usa git y Node (sin acciones de terceros, sin secretos, sin red).
// Uso en el flujo: node scripts/detectar-cambios-backend.mjs   (lee variables de entorno y escribe en GITHUB_OUTPUT)
//   EVENTO     github.event_name ('pull_request' o 'push')
//   BASE_PR    github.event.pull_request.base.sha
//   CABEZA_PR  github.event.pull_request.head.sha
//   ANTES_PUSH github.event.before
//   DESPUES_PUSH github.sha
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

// Rutas que obligan a correr las pruebas pesadas del backend. Se anclan al inicio: docs/backend/** NO cuenta.
// Además de backend/**, el flujo y el detector, las que las pruebas del backend LEEN desde fuera de backend/ (validación
// del PR #100, 6-dic-2026): supabase/** (el 00 que instala la base de integración, el 01, el 37 y la huella del esquema),
// el contrato de la 3.0 (frontend/src/datos/contratos/) y tests/rls.test.mjs (B-27 repite sus verificaciones). Sin
// ellas, un PR que cambiaba la base o el JS se unía sin correr B-27 y el backend quedaba en rojo en el PR siguiente.
// Validación del PR #109 (7-dic-2026): también frontend/src/dominio/, que leen las pruebas de contrato y la de paridad
// del histórico (huellas de historico.ts, dias-habiles.ts, fechas.ts y directorio.ts en tests/unit/paridad_historico.json).
// 7-dic-2026 (B-41/B-43): también el flujo manual backend-prueba-real.yml, cuya forma revisa
// backend/tests/unit/test_flujo_prueba_real.py.
export const RE_RUTAS_BACKEND =
  /^(backend\/|supabase\/|frontend\/src\/datos\/contratos\/|frontend\/src\/dominio\/|tests\/rls\.test\.mjs$|\.github\/workflows\/backend(-prueba-real)?\.yml$|scripts\/detectar-cambios-backend\.mjs$)/;
const RE_SHA = /^[0-9a-f]{40}$/;
const RE_CEROS = /^0+$/;

/** ¿Alguno de los archivos pertenece al backend o a su flujo? */
export function hayCambioDeBackend(archivos) {
  return archivos.some((a) => RE_RUTAS_BACKEND.test(a));
}

/** Calcula el rango de git a comparar. Devuelve { rango } o { motivo } (cuando no hay forma segura de calcularlo). */
export function calcularRango(env) {
  const evento = env.EVENTO || '';
  if (evento === 'pull_request') {
    if (!RE_SHA.test(env.BASE_PR || '') || !RE_SHA.test(env.CABEZA_PR || ''))
      return { motivo: 'solicitud de cambios sin las dos huellas (base y cabeza)' };
    return { rango: `${env.BASE_PR}...${env.CABEZA_PR}` };
  }
  if (evento === 'push') {
    const antes = env.ANTES_PUSH || '';
    if (RE_CEROS.test(antes)) return { motivo: 'envío sin commit anterior (rama nueva o primer envío: antes = 0000…)' };
    if (!RE_SHA.test(antes) || !RE_SHA.test(env.DESPUES_PUSH || ''))
      return { motivo: 'envío con huellas inválidas' };
    return { rango: `${antes}..${env.DESPUES_PUSH}` };
  }
  return { motivo: `evento no previsto («${evento}»)` };
}

/** git real: devuelve la lista de archivos tocados en el rango (sin detectar renombres: cuenta origen y destino). */
export function archivosDelRango(rango, cwd = process.cwd()) {
  try {
    const salida = execFileSync('git', ['diff', '--name-only', '--no-renames', '-z', rango], {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe']
    });
    return salida.split('\0').filter(Boolean);
  } catch (e) {
    throw new Error(String(e.stderr || e.message).trim());
  }
}

/** Decide. `listarArchivos(rango)` se inyecta para poder probarlo. Nunca lanza: ante un error responde true. */
export function detectar(env, listarArchivos = archivosDelRango) {
  const { rango, motivo } = calcularRango(env);
  if (!rango) return { backend: true, motivo: `${motivo}: se ejecutan las pruebas del backend por precaución`, archivos: [] };
  let archivos;
  try {
    archivos = listarArchivos(rango);
  } catch (e) {
    return { backend: true, motivo: `no se pudo calcular la diferencia (${String(e.message || e).split('\n')[0]}): se ejecutan las pruebas del backend por precaución`, archivos: [], rango };
  }
  const backend = hayCambioDeBackend(archivos);
  return { backend, motivo: backend ? 'cambió el backend o su flujo' : 'no cambió el backend: las pruebas pesadas se omiten', archivos, rango };
}

/** Ejecuta todo: imprime el motivo y escribe backend=true|false en GITHUB_OUTPUT (o en pantalla si no existe). */
export function ejecutar(env = process.env, listarArchivos = archivosDelRango, escribir = (t) => console.log(t)) {
  const r = detectar(env, listarArchivos);
  if (r.rango) escribir(`rango: ${r.rango}`);
  for (const a of r.archivos) escribir(`  ${a}`);
  escribir(`${r.motivo}`);
  const linea = `backend=${r.backend ? 'true' : 'false'}`;
  if (env.GITHUB_OUTPUT) fs.appendFileSync(env.GITHUB_OUTPUT, linea + '\n');
  else escribir(linea);
  return r;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) ejecutar();
