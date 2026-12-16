// B-51: corre la comparación de los dos caminos (pruebas/paridad/) con Vite en modo SSR: el mismo TypeScript de
// src/datos que usa la 3.0, sin compilar aparte ni dependencias nuevas. Lo llama backend/tests/paridad/ejecutar.py.
// Uso: node scripts/paridad.mjs <entrada.json> <salida.json> [resumen.md]
import fs from 'node:fs';
import { createServer } from 'vite';

const [entrada, salida, resumen] = process.argv.slice(2);
if (!entrada || !salida) {
  console.error('Uso: node scripts/paridad.mjs <entrada.json> <salida.json> [resumen.md]');
  process.exit(2);
}
const vite = await createServer({
  configFile: false,
  root: process.cwd(),
  server: { middlewareMode: true, hmr: false, ws: false },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true },
  logLevel: 'error'
});
const { correr } = await vite.ssrLoadModule('/pruebas/paridad/ejecutar.ts');
const informe = await correr(JSON.parse(fs.readFileSync(entrada, 'utf8')), t => console.log(t));
fs.writeFileSync(salida, JSON.stringify(informe, null, 1));
if (resumen) fs.appendFileSync(resumen, informe.markdown);
// Se espera a que salga todo: process.exit corta lo que quede en la tubería
await new Promise(listo => process.stdout.write(informe.markdown + '\n', listo));
await vite.close();
process.exit(informe.aprobado ? 0 : 1); // los clientes de supabase-js dejan relojes activos
