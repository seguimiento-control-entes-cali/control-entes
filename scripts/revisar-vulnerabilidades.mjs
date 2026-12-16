// Política de vulnerabilidades del flujo .github/workflows/vulnerabilidades.yml (hallazgo AD-9 del auditor DATIC).
// Lee el informe JSON de `npm audit --json` o de `pip-audit -f json` y decide si la revisión falla:
//   npm: falla si hay alguna vulnerabilidad ALTA o CRÍTICA con arreglo disponible (fixAvailable distinto de false).
//        Las altas/críticas sin arreglo y las moderadas/bajas se listan como aviso, sin fallar.
//   pip: pip-audit no informa la gravedad; falla si hay CUALQUIER vulnerabilidad con versión de arreglo
//        (fix_versions no vacío). Las que no tienen arreglo se listan como aviso.
// Sin red, sin dependencias. Uso: node scripts/revisar-vulnerabilidades.mjs npm|pip informe.json
// Código de salida: 0 = pasa; 1 = hay vulnerabilidades corregibles que bloquean; 2 = uso o informe inválido.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const GRAVES = new Set(['high', 'critical']);

/** @returns {{ bloquean: string[], avisos: string[] }} */
export function revisarNpm(informe) {
  if (!informe || typeof informe !== 'object' || typeof informe.vulnerabilities !== 'object' || informe.vulnerabilities === null) {
    throw new Error('El informe de npm audit no tiene la sección «vulnerabilities».');
  }
  const bloquean = [];
  const avisos = [];
  for (const [nombre, v] of Object.entries(informe.vulnerabilities)) {
    const gravedad = String(v?.severity ?? 'desconocida');
    const conArreglo = v?.fixAvailable !== false && v?.fixAvailable !== undefined;
    const linea = `${nombre} (${gravedad}${conArreglo ? ', con arreglo' : ', sin arreglo'}) ${v?.range ?? ''}`.trim();
    if (GRAVES.has(gravedad) && conArreglo) bloquean.push(linea);
    else avisos.push(linea);
  }
  return { bloquean, avisos };
}

/** @returns {{ bloquean: string[], avisos: string[] }} */
export function revisarPip(informe) {
  if (!informe || !Array.isArray(informe.dependencies)) {
    throw new Error('El informe de pip-audit no tiene la lista «dependencies».');
  }
  const bloquean = [];
  const avisos = [];
  for (const dep of informe.dependencies) {
    for (const v of dep?.vulns ?? []) {
      const arreglos = Array.isArray(v?.fix_versions) ? v.fix_versions : [];
      const linea = `${dep.name} ${dep.version}: ${v?.id ?? 'sin id'}${arreglos.length ? ` (arreglo: ${arreglos.join(', ')})` : ' (sin arreglo)'}`;
      if (arreglos.length) bloquean.push(linea);
      else avisos.push(linea);
    }
  }
  return { bloquean, avisos };
}

export function ejecutar(tipo, texto, log = console.log) {
  const revisar = { npm: revisarNpm, pip: revisarPip }[tipo];
  if (!revisar) {
    log('Uso: node scripts/revisar-vulnerabilidades.mjs npm|pip informe.json');
    return 2;
  }
  let informe;
  try {
    informe = JSON.parse(texto);
  } catch {
    log('El informe no es JSON válido.');
    return 2;
  }
  let r;
  try {
    r = revisar(informe);
  } catch (e) {
    log(e.message);
    return 2;
  }
  for (const a of r.avisos) log(`AVISO (no bloquea): ${a}`);
  for (const b of r.bloquean) log(`BLOQUEA: ${b}`);
  if (r.bloquean.length) {
    log(`${r.bloquean.length} vulnerabilidad(es) corregible(s) que bloquean (${tipo}). Actualice la dependencia.`);
    return 1;
  }
  log(`Sin vulnerabilidades corregibles que bloqueen (${tipo}); avisos: ${r.avisos.length}.`);
  return 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === fs.realpathSync(process.argv[1])) {
  const [tipo, archivo] = process.argv.slice(2);
  let texto = '';
  try {
    texto = fs.readFileSync(archivo, 'utf8');
  } catch {
    console.log(`No se pudo leer el informe «${archivo ?? ''}».`);
    process.exit(2);
  }
  process.exit(ejecutar(tipo, texto));
}
