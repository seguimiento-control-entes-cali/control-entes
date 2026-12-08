// =====================================================================
// Edge Function: gestion-cuentas
// Crea cuentas por invitación, cambia el correo cuando cambia el titular de una
// dependencia, reenvía el enlace de contraseña y activa o desactiva cuentas.
//
// Por qué una Edge Function: estas operaciones exigen la service_role key, que
// NUNCA puede ir en la app. Aquí vive en el servidor de Supabase (variable de
// entorno SUPABASE_SERVICE_ROLE_KEY, la pone Supabase automáticamente).
// Solo atiende a usuarios con rol 'admin' activo. Cada acción queda en
// public.cuentas_eventos (y en la cadena de auditoría).
//
// Seguridad (L-53, 7-dic-2026): el registro público de Auth se cerró el 7-dic-2026, pero una cuenta puede existir sin
// haber pasado por aquí (creada antes del cierre, o si el registro se volviera a abrir), con una contraseña que eligió
// quien la registró. Antes de activar o preparar una cuenta que no es
// de confianza se le pone una contraseña aleatoria y se envía el enlace al correo: ver ./reglas.js.
//
// Despliegue: ver docs/DESPLIEGUE.md, sección "Cuentas". Desde el panel (editor) se pega la versión unida que genera
// `node scripts/funcion-para-pegar.mjs gestion-cuentas` (incluye ./reglas.js).
// =====================================================================
import { createClient } from 'jsr:@supabase/supabase-js@2.45.4';
import { BLOQUEO, MARCA_SEGURA, atributosAsegurar, cuentaDeConfianza, escaparLike, mensajeCuenta } from './reglas.js';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};
const DOMINIO = /^[a-z0-9._%+-]+@cali\.gov\.co$/;
const ROLES = ['admin', 'alcalde', 'control_interno', 'secretario', 'enlace'];
const responder = (cuerpo: unknown, estado = 200) =>
  new Response(JSON.stringify(cuerpo), { status: estado, headers: { ...CORS, 'Content-Type': 'application/json' } });
const correoValido = (c: unknown) => {
  const v = String(c ?? '').replace(/\s/g, '').toLowerCase();
  return DOMINIO.test(v) ? v : '';
};
const nombreCompleto = (n: unknown) => String(n ?? '').trim().split(/\s+/).filter(w => w.length > 1).length >= 2;
const claveAleatoria = () => crypto.randomUUID() + crypto.randomUUID();

/* Verificación en dos pasos (supabase/14): si la cuenta ya la activó, la sesión debe venir con el código (aal2).
   Sin esto, una contraseña robada bastaría para usar esta función, aunque la base de datos ya la exija. */
const nivelSesion = (jwt: string) => {
  try {
    const p = jwt.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(atob(p + '='.repeat((4 - (p.length % 4)) % 4))).aal ?? 'aal1';
  } catch {
    return 'aal1';
  }
};
// Script 27: el Super administrador (único que llega aquí) SIEMPRE necesita el código, lo haya activado o no.
const exigeCodigo = (jwt: string) => nivelSesion(jwt) !== 'aal2';

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return responder('ok');
  if (req.method !== 'POST') return responder({ error: 'Método no permitido' }, 405);

  const URL = Deno.env.get('SUPABASE_URL')!;
  const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const SITIO = Deno.env.get('SITIO_URL') ?? ''; // dirección publicada de la app (para los enlaces del correo)
  const admin = createClient(URL, SERVICE, { auth: { persistSession: false, autoRefreshToken: false } });

  // 1. ¿Quién llama? Debe ser un administrador activo.
  const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { data: quien, error: eQuien } = await admin.auth.getUser(jwt);
  if (eQuien || !quien?.user) return responder({ error: 'Sesión no válida. Vuelve a ingresar.' }, 401);
  const { data: perfil } = await admin.from('profiles').select('rol, activo, email').eq('id', quien.user.id).maybeSingle();
  if (!perfil || perfil.rol !== 'admin' || !perfil.activo)
    return responder({ error: 'Solo el Super administrador puede gestionar cuentas.' }, 403);
  if (exigeCodigo(jwt))
    return responder({ error: 'Ingrese con su código de verificación en dos pasos para gestionar cuentas.' }, 403);

  let b: Record<string, unknown>;
  try {
    b = await req.json();
  } catch {
    return responder({ error: 'Solicitud mal formada.' }, 400);
  }
  const registrar = (accion: string, detalle: Record<string, unknown>) =>
    admin.from('cuentas_eventos').insert({ accion, actor: perfil.email, detalle });

  // Dependencia por nombre: la crea si no existe (con el nombre oficial del histórico)
  const dependenciaId = async (nombre: unknown): Promise<number | null> => {
    const n = String(nombre ?? '').trim();
    if (!n) return null;
    const { data: d } = await admin.from('dependencias').select('id').eq('nombre', n).maybeSingle();
    if (d) return d.id;
    const { data: nueva, error } = await admin.from('dependencias').insert({ nombre: n, activo: true }).select('id').single();
    if (error) throw new Error('No se pudo crear la dependencia: ' + error.message);
    return nueva.id;
  };
  const usuarioPorCorreo = async (correo: string) => {
    const { data } = await admin.from('profiles').select('id, email, rol, dependencia_id, activo').ilike('email', escaparLike(correo)).maybeSingle();
    return data;
  };
  const enviarEnlaceClave = (correo: string) =>
    admin.auth.resetPasswordForEmail(correo, SITIO ? { redirectTo: SITIO } : undefined);
  /* Deja la cuenta de Auth lista para activarla (bloquear = false) o para dejarla preparada (bloquear = true). Si no es
     de confianza (no nació por invitación ni la creó o aseguró esta función), le pone una contraseña aleatoria: así deja
     de servir la que eligió quien la registró y el servidor de Auth cierra sus sesiones. También le quita la
     verificación en dos pasos que haya inscrito quien la registró: si no, el titular real no podría ingresar (se le
     pediría un código que solo tiene esa persona). Devuelve si la reinició y cuántos factores quitó. */
  const asegurar = async (
    id: string,
    bloquear: boolean
  ): Promise<{ error?: string; reiniciada: boolean; factores: number }> => {
    const { data: u, error: eU } = await admin.auth.admin.getUserById(id);
    if (eU || !u?.user)
      return { error: 'No se pudo leer la cuenta en Supabase: ' + (eU?.message ?? 'no existe'), reiniciada: false, factores: 0 };
    if (cuentaDeConfianza(u.user)) {
      const { error } = await admin.auth.admin.updateUserById(id, { ban_duration: bloquear ? BLOQUEO : 'none' });
      return { error: error?.message, reiniciada: false, factores: 0 };
    }
    const { error } = await admin.auth.admin.updateUserById(id, atributosAsegurar(claveAleatoria(), bloquear));
    if (error) return { error: 'No se pudo asegurar la cuenta: ' + error.message, reiniciada: true, factores: 0 };
    // getUserById trae los factores de la cuenta (el servidor de Auth carga el usuario con ellos)
    const factores = (u.user.factors ?? []) as { id: string }[];
    for (const f of factores) {
      const { error: eF } = await admin.auth.admin.mfa.deleteFactor({ id: f.id, userId: id });
      if (eF)
        return { error: 'No se pudo quitar la verificación en dos pasos de la cuenta: ' + eF.message, reiniciada: true, factores: 0 };
    }
    return { reiniciada: true, factores: factores.length };
  };

  try {
    switch (b.accion) {
      // ---- Crear (invitar) la cuenta de una dependencia o de un usuario general ----
      case 'invitar': {
        const correo = correoValido(b.correo);
        if (!correo) return responder({ error: 'El correo debe ser institucional @cali.gov.co.' }, 400);
        if (!nombreCompleto(b.nombre)) return responder({ error: 'Escribe el nombre completo (nombres y apellidos).' }, 400);
        const rol = ROLES.includes(String(b.rol)) ? String(b.rol) : 'secretario';
        const depId = rol === 'secretario' || rol === 'enlace' ? await dependenciaId(b.dependencia) : null;
        if ((rol === 'secretario' || rol === 'enlace') && !depId) return responder({ error: 'Falta la dependencia.' }, 400);
        let existente = await usuarioPorCorreo(correo);
        // La cuenta ya existía (p. ej. creada por el registro público con este correo): NO se envía invitación (Auth la
        // rechaza si el correo ya está confirmado); se asegura antes de activarla y se envía el enlace de contraseña.
        let previa: { reiniciada: boolean; factores: number } | null = null;
        if (existente) {
          if (existente.id === quien.user.id)
            return responder({ error: 'Esa es su propia cuenta: use Mi cuenta y seguridad.' }, 400);
          const r = await asegurar(existente.id, false);
          if (r.error) return responder({ error: r.error }, 400);
          previa = r;
        } else {
          const { data, error } = await admin.auth.admin.inviteUserByEmail(correo, {
            data: { nombre: String(b.nombre).trim() },
            ...(SITIO ? { redirectTo: SITIO } : {})
          });
          if (error) return responder({ error: 'Supabase no pudo enviar la invitación: ' + error.message }, 400);
          existente = { id: data.user.id } as never;
        }
        const { error: eP } = await admin.from('profiles')
          .update({ email: correo, nombre: String(b.nombre).trim(), rol, dependencia_id: depId, activo: true })
          .eq('id', existente!.id);
        if (eP) throw new Error(eP.message);
        if (!previa) {
          await registrar('invitar', { correo, nombre: b.nombre, rol, dependencia: b.dependencia ?? null });
          return responder({ ok: true, id: existente!.id, mensaje: `Invitación enviada a ${correo}.` });
        }
        const { error: eMail } = await enviarEnlaceClave(correo);
        await registrar('invitar', {
          correo, nombre: b.nombre, rol, dependencia: b.dependencia ?? null, ya_existia: true, clave_reiniciada: previa.reiniciada, factores_quitados: previa.factores
        });
        return responder({
          ok: true,
          id: existente!.id,
          mensaje: mensajeCuenta({ accion: 'invitar', correo, reiniciada: previa.reiniciada, errorCorreo: eMail?.message ?? '', enlace: true })
        });
      }

      // ---- Preparar la cuenta sin enviar correo: queda creada y bloqueada hasta que se active ----
      case 'preparar': {
        const correo = correoValido(b.correo);
        if (!correo) return responder({ error: 'El correo debe ser institucional @cali.gov.co.' }, 400);
        if (!nombreCompleto(b.nombre)) return responder({ error: 'Escribe el nombre completo (nombres y apellidos).' }, 400);
        const rol = ROLES.includes(String(b.rol)) ? String(b.rol) : 'secretario';
        const depId = rol === 'secretario' || rol === 'enlace' ? await dependenciaId(b.dependencia) : null;
        if ((rol === 'secretario' || rol === 'enlace') && !depId) return responder({ error: 'Falta la dependencia.' }, 400);
        let existente = await usuarioPorCorreo(correo);
        if (existente && existente.activo) return responder({ error: 'Esa cuenta ya existe y está activa.' }, 409);
        let reiniciada = false;
        let factores = 0;
        if (existente) {
          // Ya existía e inactiva (p. ej. por el registro público): se asegura y queda bloqueada, como una preparada.
          const r = await asegurar(existente.id, true);
          if (r.error) return responder({ error: r.error }, 400);
          reiniciada = r.reiniciada;
          factores = r.factores;
        } else {
          // Sin invitación: correo confirmado, contraseña aleatoria que nadie conoce, acceso bloqueado y la marca de
          // confianza (la creó esta función).
          const { data, error } = await admin.auth.admin.createUser({
            email: correo, email_confirm: true, password: claveAleatoria(),
            user_metadata: { nombre: String(b.nombre).trim() }, app_metadata: { [MARCA_SEGURA]: true }, ban_duration: BLOQUEO
          });
          if (error) return responder({ error: 'Supabase no pudo crear la cuenta: ' + error.message }, 400);
          existente = { id: data.user.id } as never;
        }
        const { error: eP } = await admin.from('profiles')
          .update({ email: correo, nombre: String(b.nombre).trim(), rol, dependencia_id: depId, activo: false })
          .eq('id', existente!.id);
        if (eP) throw new Error(eP.message);
        await registrar('preparar', { correo, nombre: b.nombre, rol, dependencia: b.dependencia ?? null, clave_reiniciada: reiniciada, factores_quitados: factores });
        return responder({ ok: true, id: existente!.id, mensaje: mensajeCuenta({ accion: 'preparar', correo, reiniciada }) });
      }

      // ---- Activar una cuenta preparada (o desactivada) y enviar el enlace para definir la contraseña ----
      case 'activar_invitar': {
        const id = String(b.id ?? '');
        if (!id) return responder({ error: 'Falta la cuenta a activar.' }, 400);
        const { data: pf } = await admin.from('profiles').select('email').eq('id', id).maybeSingle();
        if (!pf) return responder({ error: 'La cuenta no existe.' }, 404);
        const r = await asegurar(id, false);
        if (r.error) return responder({ error: r.error }, 400);
        await admin.from('profiles').update({ activo: true }).eq('id', id);
        const { error: eMail } = await enviarEnlaceClave(pf.email);
        await registrar('activar_invitar', { id, correo: pf.email, clave_reiniciada: r.reiniciada, factores_quitados: r.factores });
        return responder({
          ok: true,
          mensaje: mensajeCuenta({ accion: 'activar_invitar', correo: pf.email, reiniciada: r.reiniciada, errorCorreo: eMail?.message ?? '', enlace: true })
        });
      }

      // ---- Cambio de titular: la cuenta de la dependencia pasa al nuevo correo ----
      case 'cambiar_correo': {
        const id = String(b.id ?? '');
        const nuevo = correoValido(b.correo);
        if (!id) return responder({ error: 'Falta la cuenta a modificar.' }, 400);
        if (!nuevo) return responder({ error: 'El correo nuevo debe ser institucional @cali.gov.co.' }, 400);
        if (!nombreCompleto(b.nombre)) return responder({ error: 'Escribe el nombre completo del nuevo titular.' }, 400);
        const otro = await usuarioPorCorreo(nuevo);
        if (otro && otro.id !== id) return responder({ error: 'Ese correo ya pertenece a otra cuenta.' }, 409);
        const { data: antes } = await admin.from('profiles').select('email, nombre').eq('id', id).maybeSingle();
        if (!antes) return responder({ error: 'La cuenta no existe.' }, 404);
        // Correo nuevo confirmado y contraseña anterior invalidada: el titular saliente pierde el acceso.
        const { error } = await admin.auth.admin.updateUserById(id, {
          email: nuevo, email_confirm: true, password: claveAleatoria(), user_metadata: { nombre: String(b.nombre).trim() },
          app_metadata: { [MARCA_SEGURA]: true }
        });
        if (error) return responder({ error: 'No se pudo cambiar el correo: ' + error.message }, 400);
        await admin.from('profiles').update({ email: nuevo, nombre: String(b.nombre).trim(), activo: true }).eq('id', id);
        const { error: eMail } = await enviarEnlaceClave(nuevo);
        await registrar('cambiar_correo', { id, de: antes.email, a: nuevo, titular_anterior: antes.nombre, titular_nuevo: b.nombre });
        return responder({
          ok: true,
          mensaje: eMail
            ? `Correo cambiado a ${nuevo}, pero no se pudo enviar el enlace de contraseña (${eMail.message}). Usa "Reenviar enlace".`
            : `La cuenta ahora es de ${nuevo}. Se envió el enlace para que defina su contraseña. El titular anterior ya no puede ingresar.`
        });
      }

      // ---- Reenviar el enlace para definir o recuperar la contraseña ----
      case 'enlace_clave': {
        const correo = correoValido(b.correo);
        if (!correo) return responder({ error: 'Correo no válido.' }, 400);
        const { error } = await enviarEnlaceClave(correo);
        if (error) return responder({ error: 'No se pudo enviar el enlace: ' + error.message }, 400);
        await registrar('enlace_clave', { correo });
        return responder({ ok: true, mensaje: `Enlace enviado a ${correo}.` });
      }

      // ---- Clave temporal (24-nov-2026): sin correo. Los filtros de seguridad del correo institucional gastan los
      //      enlaces de un solo uso; el Super administrador genera una clave temporal y se la entrega en persona.
      //      La cuenta queda marcada (debe_cambiar_clave) y la app obliga a cambiarla al ingresar. ----
      case 'clave_temporal': {
        const id = String(b.id ?? '');
        if (!/^[0-9a-f-]{36}$/.test(id)) return responder({ error: 'Cuenta no válida.' }, 400);
        if (id === quien.user.id)
          return responder({ error: 'Para su propia cuenta use Mi cuenta y seguridad → Cambiar mi contraseña.' }, 400);
        const { data: dest } = await admin.from('profiles').select('email, activo').eq('id', id).maybeSingle();
        if (!dest) return responder({ error: 'No existe esa cuenta.' }, 404);
        if (!dest.activo) return responder({ error: 'La cuenta está desactivada: actívela primero.' }, 400);
        // 14 caracteres sin letras ni números confundibles (sin 0/O, 1/l/I): «Cali» + 4 mayúsculas + 4 minúsculas + 2 números
        const elegir = (s: string, n: number) => {
          const r = crypto.getRandomValues(new Uint32Array(n));
          return Array.from(r, x => s[x % s.length]).join('');
        };
        const clave = 'Cali' + elegir('ABCDEFGHJKLMNPQRSTUVWXYZ', 4) + elegir('abcdefghjkmnpqrstuvwxyz', 4) + elegir('23456789', 2);
        const { data: u } = await admin.auth.admin.getUserById(id);
        const meta = { ...(u?.user?.user_metadata ?? {}), debe_cambiar_clave: true };
        const { error } = await admin.auth.admin.updateUserById(id, {
          password: clave,
          email_confirm: true,
          user_metadata: meta,
          app_metadata: { [MARCA_SEGURA]: true } // la clave la generó el Super administrador: la anterior ya no sirve
        });
        if (error) return responder({ error: 'No se pudo poner la clave temporal: ' + error.message }, 400);
        // La clave NO se guarda en el registro: solo quién la generó y para quién
        await registrar('clave_temporal', { id, correo: dest.email });
        return responder({
          ok: true,
          clave,
          mensaje: `Clave temporal para ${dest.email}. Entréguela en persona o por teléfono; al ingresar se le pedirá cambiarla.`
        });
      }

      // ---- Activar o desactivar (desactivar también bloquea el inicio de sesión) ----
      case 'activar':
      case 'desactivar': {
        const id = String(b.id ?? '');
        if (id === quien.user.id) return responder({ error: 'No puedes desactivar tu propia cuenta.' }, 400);
        const activo = b.accion === 'activar';
        if (!activo) {
          const { error } = await admin.auth.admin.updateUserById(id, { ban_duration: BLOQUEO });
          if (error) return responder({ error: error.message }, 400);
          await admin.from('profiles').update({ activo }).eq('id', id);
          await registrar(String(b.accion), { id });
          return responder({ ok: true, mensaje: 'Cuenta desactivada: ya no puede ingresar.' });
        }
        const r = await asegurar(id, false);
        if (r.error) return responder({ error: r.error }, 400);
        await admin.from('profiles').update({ activo }).eq('id', id);
        // Si se reinició la contraseña, el titular necesita el enlace para definir la suya
        let eMail: { message: string } | null = null;
        let correo = '';
        if (r.reiniciada) {
          const { data: pf } = await admin.from('profiles').select('email').eq('id', id).maybeSingle();
          correo = pf?.email ?? '';
          eMail = correo ? (await enviarEnlaceClave(correo)).error : { message: 'la cuenta no tiene correo' };
        }
        await registrar(String(b.accion), { id, clave_reiniciada: r.reiniciada, factores_quitados: r.factores });
        return responder({
          ok: true,
          mensaje: mensajeCuenta({ accion: 'activar', correo, reiniciada: r.reiniciada, errorCorreo: eMail?.message ?? '', enlace: r.reiniciada })
        });
      }

      default:
        return responder({ error: 'Acción desconocida.' }, 400);
    }
  } catch (e) {
    return responder({ error: (e as Error).message }, 500);
  }
});
