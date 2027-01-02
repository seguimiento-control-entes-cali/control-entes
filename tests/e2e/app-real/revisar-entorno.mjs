/* Revisiones del flujo .github/workflows/e2e-app-real.yml antes de abrir el navegador (sin mostrar ningún valor):
     node tests/e2e/app-real/revisar-entorno.mjs                 secretos y variables completos + solo control-entes-prueba
     node tests/e2e/app-real/revisar-entorno.mjs --sin-secretos  solo la base, la clave publicable, la app y el backend local
     node tests/e2e/app-real/revisar-entorno.mjs --salida <dir>  la 3.0 construida no trae la dirección de producción
                                                                (ni la de prueba, con CE_E2E_DESTINO=local)
   Sale con 1 y un mensaje claro si algo falta o apunta a producción. */
import { revisarSalida } from '../../../scripts/ensayo-conexion-local.mjs';
import { REF_PRODUCCION, REF_PRUEBA, esDestinoLocal, faltantes, nombreBase, revisarConfiguracion } from './comun.mjs';

const args = process.argv.slice(2);
try {
  if (args[0] === '--salida') {
    if (esDestinoLocal(process.env)) {
      const { url } = revisarConfiguracion(process.env);
      const n = revisarSalida(args[1], { debeTraer: url, prohibidas: [REF_PRODUCCION, REF_PRUEBA] });
      console.log(`La 3.0 construida en ${args[1]}: ${n} archivos, con la base local y sin la de producción ni la de prueba.`);
    } else console.log(`La 3.0 construida en ${args[1]}: ${revisarSalida(args[1])} archivos, con la base de prueba y sin la de producción.`);
  } else {
    if (args[0] !== '--sin-secretos') {
      const f = faltantes(process.env);
      if (f.length) {
        const lista = f.join(', ');
        console.log(`::error title=Faltan secretos o variables::No se corre el robot: falta ${lista}. Los crea el coordinador (repositorio privado control-entes-documentos, docs/backend/PRUEBAS_APP_REAL.md §3).`);
        console.error(`NO SE CORRE el robot de la app real. Falta: ${lista}.`);
        process.exit(1);
      }
    }
    const c = revisarConfiguracion(process.env);
    console.log(`Base: ${c.url} (${nombreBase(c)}) · app: ${c.app} · dependencia: ${c.dependencia}${c.backend ? ` · CON BACKEND en ${c.backend}` : ' · sin backend'}${args[0] === '--sin-secretos' ? '' : ' · secretos completos'}.`);
  }
} catch (e) {
  console.log(`::error title=Detenido::${e.message}`);
  console.error(e.message);
  process.exit(1);
}
