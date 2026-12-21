#!/usr/bin/env node
/**
 * CUENTAS CUANDO EL PROYECTO DE ORIGEN SE PERDIÓ. La copia diaria no trae auth.users, pero sí los perfiles con el uuid de
 * cada persona. Este programa crea en el destino una cuenta por perfil CON ESE MISMO uuid, así los perfiles, las autorías
 * y la auditoría siguen apuntando a la misma persona.
 *
 *   SUPABASE_SERVICE_ROLE_KEY=… [RESPALDO_CLAVE=…] node scripts/trasladar-cuentas/recrear-desde-copia.mjs \
 *       <respaldo_….json.gz> --url https://<proyecto>.supabase.co
 *
 * Si el origen todavía existe, NO use este programa: exportar.sql e importar.sql conservan también la contraseña y el
 * segundo factor. Aquí se pierden los dos: cada persona pone contraseña nueva con «¿Olvidó su contraseña?» y el Super
 * administrador inscribe de nuevo su verificación en dos pasos.
 *
 * Orden: base instalada (00) → este programa → restaurar.sql. Va ANTES de los datos: al crear cada cuenta, el disparador
 * on_auth_user_created le hace un perfil inactivo, que restaurar.sql reemplaza por el de la copia. Se puede repetir: las
 * cuentas que ya están con su mismo uuid se dejan igual. Quien estaba inactivo en la copia queda también bloqueado en Auth, como lo
 * deja «Desactivar»: sin eso podría pedir contraseña nueva y abrir sesión (sin ver datos). No envía correos ni muestra correos en pantalla.
 */
import fs from 'node:fs';
import zlib from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cabeceras } from '../copia-externa.mjs';
import { estaCifrado, descifrar } from '../../supabase/functions/respaldo/cifrado.js';
import { BLOQUEO } from '../../supabase/functions/gestion-cuentas/reglas.js';

/** Perfiles de una copia (formato 2 o 3, cifrada o no): [{ id, email, activo }]. Falla si alguno no sirve para crear la cuenta. */
export async function perfilesDeCopia(bytes, frase) {
  let b = bytes;
  if (estaCifrado(b)) b = Buffer.from(await descifrar(new Uint8Array(b), frase));
  if (b[0] === 0x1f && b[1] === 0x8b) b = zlib.gunzipSync(b);
  const copia = JSON.parse(b.toString('utf8'));
  if (copia.formato !== 'control-entes-respaldo')
    throw new Error('El archivo no es una copia de seguridad de Control de Entes.');
  const texto = copia.tablas_texto?.profiles;
  const perfiles = (texto ? JSON.parse(texto) : copia.tablas?.profiles) || [];
  if (!perfiles.length) throw new Error('La copia no trae perfiles.');
  const malos = perfiles.filter(
    p => !/^[0-9a-f-]{36}$/i.test(p.id || '') || !/^[^@\s]+@[^@\s]+$/.test(p.email || '')
  );
  if (malos.length)
    throw new Error(`Perfiles sin correo o sin identificador: ${malos.map(p => p.id).join(', ')}.`);
  return perfiles.map(p => ({ id: p.id, email: p.email, activo: p.activo === true }));
}

/** Crea las cuentas que falten, con su uuid. Devuelve { creadas, existentes }. Se detiene ante la primera diferencia. */
export async function recrear(base, clave, perfiles, fetchFn = fetch) {
  const pedir = async (metodo, ruta, cuerpo) => {
    const r = await fetchFn(`${base}/auth/v1/admin/users${ruta}`, {
      method: metodo,
      headers: { ...cabeceras(clave), 'Content-Type': 'application/json' },
      body: cuerpo && JSON.stringify(cuerpo)
    });
    return { status: r.status, j: await r.json().catch(() => ({})) };
  };
  let creadas = 0,
    existentes = 0;
  for (const p of perfiles) {
    const ya = await pedir('GET', '/' + p.id);
    if (ya.status === 200) {
      if ((ya.j.email || '').toLowerCase() !== p.email.toLowerCase())
        throw new Error(`La cuenta ${p.id} ya existe con otro correo.`);
      existentes++;
      continue;
    }
    if (ya.status !== 404) throw new Error(`No se pudo consultar la cuenta ${p.id}: ${ya.status}.`);
    const r = await pedir('POST', '', {
      id: p.id,
      email: p.email,
      email_confirm: true,
      ...(p.activo ? {} : { ban_duration: BLOQUEO })
    });
    if (r.status !== 200 && r.status !== 201)
      throw new Error(
        `No se creó la cuenta ${p.id}: ${r.status} ${r.j.msg || r.j.message || ''}. ¿Ya hay datos restaurados u otra cuenta con ese correo?`
      );
    // Una versión de Auth que no acepte «id» crearía la cuenta con otro uuid: las autorías quedarían huérfanas
    if (r.j.id !== p.id)
      throw new Error(
        `El servidor creó la cuenta con otro identificador (${r.j.id} en vez de ${p.id}): bórrela y no siga.`
      );
    creadas++;
  }
  return { creadas, existentes };
}

async function principal() {
  const args = process.argv.slice(2);
  const i = args.indexOf('--url');
  const base = (i >= 0 ? args[i + 1] || '' : '').replace(/\/+$/, '');
  const archivo = args.find((a, k) => !a.startsWith('--') && (i < 0 || k !== i + 1));
  const clave = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  // Sin https solo se acepta este mismo equipo: la clave nunca viaja sin cifrar por la red
  if (!archivo || !/^https:\/\/|^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(base) || !clave)
    throw new Error(
      'Uso: SUPABASE_SERVICE_ROLE_KEY=… node scripts/trasladar-cuentas/recrear-desde-copia.mjs <respaldo.json.gz> --url https://…'
    );
  const perfiles = await perfilesDeCopia(fs.readFileSync(archivo), process.env.RESPALDO_CLAVE || '');
  const { creadas, existentes } = await recrear(base, clave, perfiles);
  console.log(
    `✓ ${creadas} cuentas creadas con su mismo identificador; ${existentes} ya estaban. Ahora ejecute restaurar.sql.`
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  principal().catch(e => {
    console.error('✗ ' + e.message);
    process.exit(1);
  });
