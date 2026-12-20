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
//   * NACIÓ por invitación: invited_at con valor (solo lo pone la invitación del servidor, que exige la llave de
//     servicio) Y a lo sumo VENTANA_INVITACION_MS después de created_at. Ojo (validación del PR #113): invitar un
//     correo que ya existía SIN confirmar (p. ej. desde el panel de Supabase, «Invite user») también pone invited_at,
//     pero conserva la contraseña que eligió quien lo registró (supabase/auth, internal/api/invite.go: si el usuario
//     existe y no está confirmado, solo reenvía la invitación; internal/api/mail.go sendInvite: InvitedAt = ahora). En
//     ese caso invited_at queda muy después de created_at y la cuenta NO cuenta como de confianza. Reenviar una
//     invitación a una cuenta legítima que aún no la aceptó también la deja fuera, y no pasa nada: esa cuenta no tiene
//     contraseña propia todavía; se le pone una aleatoria y se le envía el enlace.
//   * o esta función ya la creó o la aseguró y la marcó en app_metadata (MARCA_SEGURA). app_metadata solo lo cambia la
//     llave de servicio: un usuario no puede ponérselo él mismo (auth-js 2.65.0, src/lib/types.ts:396-404,
//     «Only a service role can modify»).
// Lo demás (registro público, cuentas viejas sin la marca) se asegura al activarla. Para una cuenta preparada
// (contraseña aleatoria desde que se creó) cambiar una contraseña aleatoria por otra no le quita nada a nadie.
// =====================================================================

export const MARCA_SEGURA = 'ce_cuenta_segura';
export const BLOQUEO = '876000h'; // cien años: el mismo bloqueo que «preparar» y «desactivar»
// La invitación crea la cuenta y pone invited_at en la misma transacción (invite.go): segundos de diferencia como mucho
export const VENTANA_INVITACION_MS = 5 * 60 * 1000;

/* Nombre con que se anota cada acción en public.cuentas_eventos. La tabla solo admite 'invitar', 'cambiar_correo',
   'enlace_clave', 'activar' y 'desactivar' (check de supabase/10_cuentas.sql:9): antes, 'preparar', 'activar_invitar' y
   'clave_temporal' se rechazaban y, como no se miraba el error, NO quedaban anotadas. Se guardan con el nombre admitido
   más cercano y el real en detalle.operacion. */
export const ACCION_REGISTRO = { preparar: 'invitar', activar_invitar: 'activar', clave_temporal: 'enlace_clave' };

/* ¿La cuenta de Auth (objeto User de supabase-js) es de confianza? */
export function cuentaDeConfianza(usuario) {
  if (!usuario || typeof usuario !== 'object') return false;
  const meta = usuario.app_metadata;
  if (meta && typeof meta === 'object') {
    if (meta[MARCA_SEGURA] === true) return true;
    // La función la puso en false: una acción quedó a medias (p. ej. un cambio de titular). Aunque naciera por invitación,
    // hay que asegurarla de nuevo.
    if (meta[MARCA_SEGURA] === false) return false;
  }
  const invitada = Date.parse(usuario.invited_at ?? '');
  const creada = Date.parse(usuario.created_at ?? '');
  if (Number.isNaN(invitada) || Number.isNaN(creada)) return false;
  const dif = invitada - creada;
  return dif >= 0 && dif <= VENTANA_INVITACION_MS;
}

/* Correo listo para un filtro ilike de PostgREST: escapa los comodines % y _ (y la barra) para que «juan_perez» no
   encuentre también a «juanXperez». Sin esto, invitar o preparar podía tocar la cuenta de OTRA persona. */
export function escaparLike(texto) {
  return String(texto).replace(/[\\%_]/g, '\\$&');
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
      : `La cuenta de ${correo} ya existía: se actualizaron sus datos, quedó activa`;
    return base + (sinEnlace || ` y se le envió el enlace para definir su contraseña.`);
  }
  if (reiniciada)
    return `Cuenta activada. La cuenta ${reinicio}` + (sinEnlace || ` y se envió a ${correo} el enlace para definir una nueva.`);
  if (!enlace) return 'Cuenta activada.';
  return errorCorreo
    ? `Cuenta activada, pero no se pudo enviar el enlace (${errorCorreo}). Use "Reenviar enlace de contraseña".`
    : `Cuenta activada. Se envió a ${correo} el enlace para definir su contraseña.`;
}

/* Error veraz cuando el perfil no se pudo guardar como activo después de abrir el ingreso en Auth.
   yaActiva: la cuenta estaba activa antes (no se bloquea). errorVolver: si tampoco se pudo volver a dejar como estaba. */
export function mensajeNoActivada({ motivo, yaActiva, reiniciada, errorVolver }) {
  const estado = yaActiva
    ? `No se pudieron guardar los cambios en la base de datos (${motivo}). La cuenta ya estaba activa y no se bloqueó.`
    : `La cuenta NO quedó activada: no se pudo guardar en la base de datos (${motivo}). ` +
      (errorVolver
        ? `Tampoco se pudo volver a bloquear su ingreso (${errorVolver}), pero mientras siga inactiva no puede ver datos.`
        : 'Por seguridad, su ingreso quedó bloqueado.');
  const clave = reiniciada
    ? ' Su contraseña anterior ya no sirve' + (errorVolver ? ': cuando quede activa, use "Reenviar enlace de contraseña".' : '.')
    : '';
  return estado + clave + ' Vuelva a intentarlo.';
}
