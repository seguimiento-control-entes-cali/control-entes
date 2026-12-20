/* Inscribe la verificación en dos pasos (app autenticadora, TOTP) de la cuenta FICTICIA e2e.admin@ficticio.test en
   control-entes-prueba, UNA sola vez, para que el robot entre como Super administrador con aal2.
   Lo corre el coordinador (no el robot), en su equipo o en una terminal, con Node 20+ (sin instalar nada):

     CE_PRUEBA_CLAVE_PUBLICABLE=sb_publishable_…   (la de control-entes-prueba, pública)
     CE_E2E_CLAVE_ADMIN=…                          (la contraseña de e2e.admin@ficticio.test; no se imprime)
     node tests/e2e/app-real/inscribir-totp.mjs <archivo-de-salida FUERA del repositorio>

   Guarda el secreto TOTP (base32) SOLO en ese archivo y no lo imprime. Ese valor va al secreto de GitHub
   CE_E2E_TOTP_ADMIN; después se borra el archivo. Si la cuenta ya tiene un factor verificado, no hace nada (para
   cambiarlo hay que quitar el factor en el panel de control-entes-prueba). Nunca toca producción.
   Con CE_E2E_DESTINO=local lo llama supabase-local.mjs para la Supabase local de cada corrida. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CUENTAS, FallaGuarda, codigoTotp, fueraDeLaCarpeta, revisarConfiguracion, segundosRestantes } from './comun.mjs';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

async function principal() {
  const cfg = revisarConfiguracion(process.env);
  const admin = CUENTAS.find(c => c.clave === 'admin');
  const clave = process.env[admin.secreto];
  if (!clave) throw new FallaGuarda(`Falta ${admin.secreto} (contraseña de ${admin.correo}).`);
  const salida = path.resolve(process.argv[2] || '');
  if (!process.argv[2]) throw new FallaGuarda('Indique el archivo de salida (fuera del repositorio).');
  if (!fueraDeLaCarpeta(RAIZ, salida)) throw new FallaGuarda('El archivo de salida debe quedar FUERA del repositorio.');
  const llamar = async (ruta, cuerpo, token) => {
    const r = await fetch(cfg.url + ruta, {
      method: 'POST',
      headers: { apikey: cfg.clave, 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
      body: JSON.stringify(cuerpo)
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(`${ruta.split('?')[0]} → ${r.status}: ${j.msg || j.message || j.error_description || ''}`);
    return j;
  };
  const s = await llamar('/auth/v1/token?grant_type=password', { email: admin.correo, password: clave });
  const yaTiene = (s.user?.factors ?? []).some(f => f.factor_type === 'totp' && f.status === 'verified');
  if (yaTiene) return console.log(`${admin.correo} ya tiene la verificación en dos pasos: no se cambió nada.`);
  const f = await llamar('/auth/v1/factors', { factor_type: 'totp', friendly_name: 'Robot E2E (ficticio)' }, s.access_token);
  const secreto = f.totp?.secret;
  if (!secreto) throw new Error('Supabase no devolvió el secreto del factor.');
  if (segundosRestantes() < 6) await new Promise(ok => setTimeout(ok, (segundosRestantes() + 1) * 1000));
  const c = await llamar(`/auth/v1/factors/${f.id}/challenge`, {}, s.access_token);
  await llamar(`/auth/v1/factors/${f.id}/verify`, { challenge_id: c.id, code: codigoTotp(secreto) }, s.access_token);
  fs.writeFileSync(salida, secreto + '\n', { mode: 0o600 });
  console.log(`Verificación en dos pasos activada para ${admin.correo}. Secreto guardado en ${salida} (no se muestra).`);
  if (!cfg.destino) console.log('Siguiente: crear el secreto de GitHub CE_E2E_TOTP_ADMIN con ese valor y borrar el archivo.');
}

principal().catch(e => {
  console.error(e instanceof FallaGuarda ? 'No se hizo nada: ' + e.message : 'Falló: ' + e.message);
  process.exit(1);
});
