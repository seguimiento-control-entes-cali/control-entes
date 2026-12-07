// =====================================================================
// Reglas de seguridad de las cuentas (función gestion-cuentas). JavaScript puro, sin dependencias: lo usan la
// función del servidor (Deno) y las pruebas (tests/gestion-cuentas.test.mjs).
//
// Por qué (hallazgo L-53, 7-dic-2026): el registro público de Supabase Auth sigue ABIERTO por decisión de Erika y,
// desde el script 45, toda cuenta registrada así nace inactiva. Pero quien la registró (con su correo o con el de otra
// persona) eligió su contraseña. Si el Super administrador la activa tal cual, esa contraseña sigue sirviendo. Por eso,
// antes de activar o preparar una cuenta que NO es de confianza, la función le pone una contraseña aleatoria que nadie
// conoce (como ya hace «Cambiar titular») y envía al correo el enlace para que el titular real defina la suya.
//
// Una cuenta es de confianza si:
//   * nació por invitación (auth.users.invited_at con valor: solo lo pone la invitación del servidor, que exige la
//     llave de servicio), o
//   * esta función ya la creó o la aseguró y la marcó en app_metadata (MARCA_SEGURA). app_metadata solo lo cambia la
//     llave de servicio: un usuario no puede ponérselo él mismo (auth-js 2.65.0, src/lib/types.ts:396-404,
//     «Only a service role can modify»).
// Lo demás (registro público, cuentas viejas sin la marca) se asegura al activarla. Para una cuenta preparada
// (contraseña aleatoria desde que se creó) cambiar una contraseña aleatoria por otra no le quita nada a nadie.
// =====================================================================

export const MARCA_SEGURA = 'ce_cuenta_segura';
export const BLOQUEO = '876000h'; // cien años: el mismo bloqueo que «preparar» y «desactivar»

/* ¿La cuenta de Auth (objeto User de supabase-js) es de confianza? */
export function cuentaDeConfianza(usuario) {
  if (!usuario || typeof usuario !== 'object') return false;
  if (usuario.invited_at) return true;
  const meta = usuario.app_metadata;
  return Boolean(meta && typeof meta === 'object' && meta[MARCA_SEGURA] === true);
}

/* Atributos de updateUserById para asegurar una cuenta que no es de confianza: contraseña aleatoria (cambiarla cierra
   todas sus sesiones en el servidor de Auth), correo confirmado (para que el enlace de recuperación funcione), la marca
   de confianza y el bloqueo que corresponda (bloqueada si se prepara, desbloqueada si se activa). */
export function atributosAsegurar(clave, bloquear) {
  if (typeof clave !== 'string' || clave.length < 32) throw new Error('La contraseña aleatoria es demasiado corta.');
  return {
    password: clave,
    email_confirm: true,
    app_metadata: { [MARCA_SEGURA]: true },
    ban_duration: bloquear ? BLOQUEO : 'none'
  };
}

/* Mensaje veraz para el Super administrador según lo que de verdad se hizo.
   accion: 'invitar' (la cuenta ya existía), 'activar_invitar', 'activar' o 'preparar' (la cuenta ya existía).
   reiniciada: se le puso una contraseña aleatoria. errorCorreo: texto del error al enviar el enlace (o vacío).
   enlace: si se intentó enviar el enlace de contraseña. */
export function mensajeCuenta({ accion, correo, reiniciada, errorCorreo, enlace }) {
  const sinEnlace = errorCorreo ? `, pero no se pudo enviar el enlace (${errorCorreo}). Use "Reenviar enlace de contraseña".` : '';
  const reinicio = 'no se creó por invitación, así que se reinició su contraseña (la que tenía ya no sirve)';
  if (accion === 'preparar')
    return `Cuenta preparada para ${correo}, sin activar y sin enviar correo.` + (reiniciada ? ` Ya existía y ${reinicio}.` : '');
  if (accion === 'invitar') {
    const base = reiniciada
      ? `La cuenta de ${correo} ya existía y ${reinicio}. Quedó activa`
      : `La cuenta de ${correo} ya existía: se actualizaron sus datos y quedó activa`;
    return base + (sinEnlace || ` y se le envió el enlace para definir su contraseña.`);
  }
  if (reiniciada)
    return `Cuenta activada. La cuenta ${reinicio}` + (sinEnlace || ` y se envió a ${correo} el enlace para definir una nueva.`);
  if (!enlace) return 'Cuenta activada.';
  return errorCorreo
    ? `Cuenta activada, pero no se pudo enviar el enlace (${errorCorreo}). Use "Reenviar enlace de contraseña".`
    : `Cuenta activada. Se envió a ${correo} el enlace para definir su contraseña.`;
}
