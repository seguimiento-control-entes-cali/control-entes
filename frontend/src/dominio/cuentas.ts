// Cuentas y roles. Copia de la 2.x: depIdDe, cuentaDe, titularDe y estadoCuenta de
// src/js/08-vistas-catalogos-y-seguridad.js, y las validaciones de guardarTitular y guardarInvitacion. Paridad
// comprobada en pruebas/paridad-cuentas.test.ts.
import {
  claveOrganismo,
  esNombreCompleto,
  celularOculto,
  normalizarCelular,
  normalizarCorreo,
  type Responsable
} from './directorio';

/** Cuenta de acceso (public.profiles). */
export interface Cuenta {
  id: string;
  email: string;
  nombre: string;
  rol: string;
  dependencia_id: number | null;
  activo: boolean;
}
type Dep = { id: number; nombre: string };

/** Acciones de la función gestion-cuentas (supabase/functions/gestion-cuentas). */
export type AccionCuenta =
  | 'preparar'
  | 'activar_invitar'
  | 'invitar'
  | 'cambiar_correo'
  | 'enlace_clave'
  | 'activar'
  | 'desactivar';

export const depIdDe = (org: string, deps: readonly Dep[]) =>
  deps.find(d => claveOrganismo(d.nombre) === claveOrganismo(org))?.id ?? null;

/** Cuenta de secretario de la dependencia (la que corresponde al titular del directorio). */
export function cuentaDe(org: string, deps: readonly Dep[], cuentas: readonly Cuenta[]): Cuenta | null {
  const id = depIdDe(org, deps);
  return id ? (cuentas.find(p => p.dependencia_id === id && p.rol === 'secretario') ?? null) : null;
}
export const titularDe = (org: string, responsables: readonly Responsable[]) =>
  responsables.find(x => claveOrganismo(x.organismo) === claveOrganismo(org)) ?? null;

export type EstadoCuenta = 'sin' | 'incompleto' | 'inactiva' | 'distinto' | 'activa';
/** estadoCuenta de la 2.x: [estado, tono de la píldora, texto]. */
export function estadoCuenta(
  org: string,
  deps: readonly Dep[],
  cuentas: readonly Cuenta[],
  responsables: readonly Responsable[]
): [EstadoCuenta, 'rojo' | 'neutral' | 'amarillo' | 'verde', string] {
  const p = cuentaDe(org, deps, cuentas),
    t = titularDe(org, responsables),
    mail = t ? normalizarCorreo(t.correo) : '';
  if (!p)
    return mail && esNombreCompleto(t?.nombre)
      ? ['sin', 'rojo', 'Sin cuenta']
      : ['incompleto', 'neutral', 'Faltan datos del titular'];
  if (!p.activo) return ['inactiva', 'neutral', 'Preparada, sin activar'];
  if (mail && String(p.email).toLowerCase() !== mail)
    return ['distinto', 'amarillo', 'Correo distinto al directorio'];
  return ['activa', 'verde', 'Activa'];
}

/** ¿El titular tiene correo institucional y nombre completo? (requisito para preparar o crear su cuenta). */
export const titularCompleto = (t: Responsable | null) =>
  !!t && !!normalizarCorreo(t.correo) && esNombreCompleto(t.nombre);

/** Validaciones de "Cambiar titular" (guardarTitular), con los mismos textos. Devuelve el error o null. */
export function validarTitular(
  d: { nombre: string; correo: string; telefono: string },
  idCuentaActual: string | null,
  cuentas: readonly Cuenta[],
  celularActual = ''
): string | null {
  const nombre = d.nombre.trim().replace(/\s+/g, ' '),
    correo = normalizarCorreo(d.correo),
    telTxt = d.telefono.trim();
  if (!esNombreCompleto(nombre)) return 'Escribe el nombre completo: nombres y apellidos.';
  if (!correo) return 'El correo debe ser institucional @cali.gov.co.';
  // El celular oculto que ya estaba se acepta sin tocar (la capa de datos no lo escribe)
  const sigueOculto = celularOculto(telTxt) && telTxt === celularActual.trim();
  if (telTxt && !sigueOculto && !normalizarCelular(telTxt))
    return 'El celular debe tener 10 dígitos e iniciar en 3.';
  const otro = cuentas.find(x => String(x.email).toLowerCase() === correo && x.id !== idCuentaActual);
  if (otro) return 'Ese correo ya pertenece a otra cuenta (' + otro.email + ').';
  return null;
}

/** Validaciones de "Invitar usuario" (guardarInvitacion). */
export function validarInvitacion(d: { nombre: string; correo: string; rol: string; dependencia: string }) {
  if (!esNombreCompleto(d.nombre.trim())) return 'Escribe el nombre completo.';
  if (!normalizarCorreo(d.correo)) return 'El correo debe ser institucional @cali.gov.co.';
  if (d.rol === 'enlace' && !d.dependencia) return 'Un enlace operativo debe tener dependencia.';
  return null;
}

/** Cuentas que no son la del secretario de una dependencia principal ("Otras cuentas"). */
export function otrasCuentas(cuentas: readonly Cuenta[], orgs: readonly string[], deps: readonly Dep[]) {
  const ids = new Set(orgs.map(o => depIdDe(o, deps)).filter(Boolean));
  return cuentas.filter(p => !(p.rol === 'secretario' && ids.has(p.dependencia_id)));
}

/** Comienzo del error de gestion-cuentas ('desactivar') cuando el ingreso quedó bloqueado y solo falló el perfil. */
const DESACTIVAR_A_MEDIAS = 'Quedó a medias: el ingreso nuevo ya está bloqueado';

/**
 * Guarda una fila de "Otras cuentas" (rol, dependencia y activo). Cambiar el estado pasa SIEMPRE por la función
 * gestion-cuentas, nunca por una escritura directa de «activo» en profiles:
 * - activar (acción 'activar'): la función asegura la cuenta si no nació por invitación (contraseña aleatoria y enlace
 *   al correo; hallazgo L-53, registro público abierto);
 * - desactivar (acción 'desactivar'; hallazgo del 8-dic-2026): la función bloquea el ingreso en Auth (ban_duration) y
 *   pone activo = false en profiles (caso 'desactivar' de gestion-cuentas/index.ts). Escribir solo activo = false
 *   dejaba banned_until nulo y la persona podía seguir iniciando sesión.
 * Orden: primero se guardan rol y dependencia SIN tocar el estado (la cuenta sigue como estaba) y después se llama a
 * la función. Si la función falla, la cuenta queda igual en profiles y en Auth (nunca «inactiva en la base pero con
 * ingreso abierto») y se lanza el error: no se devuelve un mensaje de éxito. Si la función alcanzó a bloquear el ingreso
 * y solo falló el perfil, el error lo dice así.
 * Devuelve el mensaje para mostrar.
 */
export async function guardarOtraCuenta(
  repo: {
    guardar(c: Pick<Cuenta, 'id' | 'rol' | 'dependencia_id' | 'activo'>): Promise<void>;
    gestionar(accion: AccionCuenta, datos: Record<string, unknown>): Promise<{ mensaje: string }>;
  },
  antes: Pick<Cuenta, 'id' | 'activo'>,
  cambios: Pick<Cuenta, 'rol' | 'dependencia_id' | 'activo'>
): Promise<string> {
  const activar = !antes.activo && cambios.activo;
  const desactivar = antes.activo && !cambios.activo;
  await repo.guardar({
    id: antes.id,
    rol: cambios.rol,
    dependencia_id: cambios.dependencia_id,
    // El estado no cambia con esta escritura: lo cambia la función (activar o desactivar)
    activo: activar || desactivar ? antes.activo : cambios.activo
  });
  if (activar) return (await repo.gestionar('activar', { id: antes.id })).mensaje;
  if (!desactivar) return 'Cuenta actualizada';
  try {
    return (await repo.gestionar('desactivar', { id: antes.id })).mensaje;
  } catch (e) {
    const motivo = (e as Error).message;
    // La función ya bloqueó el ingreso y solo falló el perfil: decir «aún puede ingresar» no sería cierto
    if (motivo.startsWith(DESACTIVAR_A_MEDIAS))
      throw new Error(
        'La cuenta NO se terminó de desactivar (el rol y la dependencia sí se guardaron). ' + motivo
      );
    throw new Error(
      'La cuenta NO se desactivó: la persona aún puede ingresar (el rol y la dependencia sí se guardaron). ' +
        motivo
    );
  }
}

/** Matriz de permisos por rol (se aplica en la base de datos por RLS). */
export const MATRIZ_PERMISOS: readonly (readonly string[])[] = [
  ['Super administrador', 'Todo', 'Sí', 'Sí', 'Sí', 'Sí'],
  ['Alcalde / Despacho', 'Todo', 'No', 'No', 'Sí', 'Sí'],
  ['Control Interno', 'Todo', 'No', 'No', 'Sí', 'Sí'],
  ['Secretario de Despacho', 'Su dependencia', 'No', 'Su dependencia', 'No', 'No'],
  ['Enlace operativo', 'Su dependencia', 'Su dependencia', 'Su dependencia', 'Sí', 'No']
];
