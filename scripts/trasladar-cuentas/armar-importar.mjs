#!/usr/bin/env node
/**
 * Traslado de cuentas, paso 2: arma el SQL de importación a partir del JSON que devolvió exportar.sql.
 *
 *   node scripts/trasladar-cuentas/armar-importar.mjs datos_privados/cuentas_AAAA-MM-DD.json [--salida importar-listo.sql]
 *
 * Valida que el archivo sea una exportación de cuentas de Control de Entes (formato, versión, conteos) y pone el JSON
 * en la plantilla scripts/trasladar-cuentas/importar.sql, dentro de un separador de texto que no aparezca en los datos
 * (igual que scripts/restaurar-respaldo.mjs). No se conecta a ninguna base.
 *
 * El JSON y el SQL armado son SECRETOS (huellas de contraseñas y semillas TOTP): solo en el computador de quien hace el
 * traslado, nunca en el repositorio (.gitignore excluye cuentas_*.json e importar-listo*.sql). Borrarlos al terminar.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const MARCA = '$CUENTAS$__CUENTAS_JSON__$CUENTAS$';
const PLANTILLA = path.join(path.dirname(fileURLToPath(import.meta.url)), 'importar.sql');

/* Devuelve el texto SQL listo para ejecutar, o lanza un Error con el motivo. */
export function armarImportacion(textoJson, plantilla = fs.readFileSync(PLANTILLA, 'utf8')) {
  let c;
  try {
    c = JSON.parse(textoJson);
  } catch {
    throw new Error('El archivo no es JSON válido (¿se copió completo desde la celda «cuentas»?).');
  }
  if (c?.formato !== 'control-entes-cuentas' || c.version !== 1)
    throw new Error('El archivo no es una exportación de cuentas de Control de Entes (formato control-entes-cuentas, versión 1).');
  for (const [clave, conteo] of [['usuarios', 'usuarios'], ['identidades', 'identidades'], ['factores', 'factores']]) {
    if (!Array.isArray(c[clave])) throw new Error(`Falta la lista «${clave}».`);
    if (c[clave].length !== Number(c.conteo?.[conteo]))
      throw new Error(`«${clave}» trae ${c[clave].length} filas y el conteo dice ${c.conteo?.[conteo]}: archivo incompleto o editado.`);
  }
  const ids = new Set();
  for (const u of c.usuarios) {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(u?.id))) throw new Error('Hay una cuenta sin identificador uuid.');
    ids.add(String(u.id).toLowerCase());
  }
  for (const f of [...c.identidades, ...c.factores])
    if (!ids.has(String(f?.user_id).toLowerCase())) throw new Error('Hay una identidad o un factor de una cuenta que no viene en el archivo.');
  if (!/^[0-9a-f]{32}$/.test(String(c.huella_cuentas))) throw new Error('Falta la huella de cuentas.');
  const partes = plantilla.split(MARCA);
  if (partes.length !== 2) throw new Error('La plantilla importar.sql no tiene exactamente una marca para el JSON.');
  // Separador que no aparezca en los datos; el JSON se pasa tal cual (sin volver a serializar: no cambia ningún valor)
  let m = 'cuentas';
  while (textoJson.includes('$' + m + '$')) m += 'x';
  return partes[0] + '$' + m + '$' + textoJson.trim() + '$' + m + '$' + partes[1];
}

const esPrincipal = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (esPrincipal) {
  const args = process.argv.slice(2);
  const archivo = args.find(a => !a.startsWith('--'));
  if (!archivo) {
    console.error('Uso: node scripts/trasladar-cuentas/armar-importar.mjs <cuentas.json> [--salida importar-listo.sql]');
    process.exit(2);
  }
  const i = args.indexOf('--salida');
  const salida = i >= 0 ? args[i + 1] : 'importar-listo.sql';
  try {
    const sql = armarImportacion(fs.readFileSync(archivo, 'utf8'));
    fs.writeFileSync(salida, sql, { mode: 0o600 });
    const c = JSON.parse(fs.readFileSync(archivo, 'utf8'));
    console.log(`✓ ${salida}: ${c.usuarios.length} cuentas, ${c.identidades.length} identidades, ${c.factores.length} factores verificados.`);
    console.log('  SECRETO: no lo suba al repositorio ni lo envíe por correo; bórrelo (y el JSON) al terminar el traslado.');
  } catch (e) {
    console.error('✗ ' + e.message);
    process.exit(1);
  }
}
