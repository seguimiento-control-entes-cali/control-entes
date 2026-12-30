// Implementación real de los contratos con supabase-js (D-24): único lugar donde se importa supabase-js.
// Copia el mismo comportamiento de la 2.x (src/js/21-arranque.js y 08-vistas-catalogos-y-seguridad.js):
//  · ingreso con contraseña → perfil → cuenta activa → si la cuenta tiene verificación en dos pasos, pedir el código;
//  · el código se verifica con el primer factor TOTP verificado (challengeAndVerify);
//  · cada ingreso registra una fila en public.accesos (si falla, no impide entrar).
// La seguridad la ponen las políticas RLS de la base; aquí solo se traduce.
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  ErrorDatos,
  MENSAJE_CONFLICTO,
  type Datos,
  type Perfil,
  type ResultadoCargaExcel,
  type Sesion
} from '../contratos';
import { esRol } from '../../dominio/roles';
import type { RevisionCruce, TemaManual } from '../../dominio/cruces';
import type { Requerimiento } from '../../dominio/requerimientos';
import type { CierreOrfeoHecho, RevisionCierreOrfeo } from '../../dominio/cierre-orfeo';
import type { SolicitudOrfeo, SolicitudOrfeoPedida } from '../../dominio/solicitud-orfeo';
import type { Database, Json } from './tipos.generados';
import { huellaArchivo } from '../../dominio/huella-archivo';
import { fechaColombia } from '../../dominio/fechas';
import {
  contenidoNoCoincide,
  revisarDocumento,
  rutaDocumento,
  type ElementoPapelera
} from '../../dominio/planes-memoria';
import { celularOculto } from '../../dominio/directorio';
import type { ArchivoInventario } from '../../dominio/respaldo-archivos';
import { rutaSoporte } from '../../dominio/requerimientos';
import { errorOrdenador, exigeDosFirmas, rutaPlanFirmado } from '../../dominio/plan-firmado';
import { rutaPlantilla } from '../../dominio/oficio-respuesta';
import type {
  Accion,
  Avance,
  DocumentoArchivo,
  Hallazgo,
  InformeAvance,
  Plan,
  Prorroga,
  Traslado
} from '../../dominio/planes';
import {
  esRespaldo,
  type CargaExcel,
  type ConfiguracionGeneral,
  type EventoSistema,
  type VistaPreviaAvisos,
  type VistaPreviaAvisosRequerimientos
} from '../../dominio/configuracion';
import {
  aplicarCierres,
  completarHistorico,
  desdeBaseDeDatos,
  fechaDeCorte,
  type FilaHistoricoBD,
  type RequerimientoManual
} from '../../dominio/historico';

/** Cliente con los tipos de la base (tipos.generados.ts): un nombre de tabla o columna mal escrito no compila. */
export type ClienteSupabase = SupabaseClient<Database>;

export function crearClienteSupabase(url: string, clave: string): ClienteSupabase {
  return createClient<Database>(url, clave, { auth: { persistSession: true, autoRefreshToken: true } });
}

interface AlmacenLocal {
  getItem(clave: string): string | null;
  removeItem(clave: string): void;
}

/**
 * Cierra solo la sesión de este equipo, aunque no haya conexión. No basta con signOut({ scope: 'local' }): si el token ya
 * venció (equipo suspendido o navegador reabierto), supabase-js intenta renovarlo hasta 30 s y, sin red, devuelve el
 * error y deja la sesión guardada (auth-js 2.118.0, _signOut y __loadSession). Aquí se borra primero del navegador (una
 * renovación en curso se descarta sola: _callRefreshToken comprueba que la sesión guardada siga siendo la misma) y
 * después se le avisa al servidor, sin esperarlo. Con el token vencido el servidor no acepta el aviso: la sesión queda
 * allá sin uso, porque nadie conserva su token de renovación.
 */
async function salirDeEsteEquipo(sb: ClienteSupabase): Promise<void> {
  const clave = (sb.auth as unknown as { storageKey?: string }).storageKey;
  let guardada: string | null = null;
  try {
    const almacen = (globalThis as { localStorage?: AlmacenLocal }).localStorage;
    guardada = (clave && almacen?.getItem(clave)) || null;
    if (clave && almacen && guardada) {
      almacen.removeItem(clave);
      almacen.removeItem(clave + '-user');
    }
  } catch {
    // sin localStorage, supabase-js guarda la sesión en memoria: se usa su propio cierre
  }
  if (!guardada) {
    await sb.auth.signOut({ scope: 'local' });
    return;
  }
  try {
    const token = (JSON.parse(guardada) as { access_token?: string }).access_token;
    if (token) void sb.auth.admin.signOut(token, 'local').catch(() => undefined);
  } catch {
    // lo guardado no se podía leer: ya está borrado
  }
}

/**
 * Token de acceso de la sesión actual, para el backend (B-50, CONVIVENCIA §4.2.3: el ingreso lo sigue haciendo
 * supabase-js y el backend recibe el mismo token). null si no hay sesión.
 */
export async function tokenDeAcceso(sb: ClienteSupabase): Promise<string | null> {
  const { data } = await sb.auth.getSession();
  return data.session?.access_token ?? null;
}

interface FilaPerfil {
  id: string;
  email: string | null;
  nombre: string | null;
  rol: string;
  dependencia_id: number | null;
  activo: boolean;
}

export function aPerfil(f: FilaPerfil): Perfil {
  if (!esRol(f.rol))
    throw new ErrorDatos('sin_permiso', 'El rol de la cuenta no es válido. Contacte al administrador.');
  return {
    id: f.id,
    correo: f.email ?? '',
    nombre: f.nombre ?? '',
    rol: f.rol,
    dependenciaId: f.dependencia_id,
    activo: f.activo
  };
}

/** El QR llega como "data:image/svg+xml;utf-8,<svg …>" sin codificar; se codifica para que se dibuje completo
 *  (igual que qrSeguro de la 2.x, src/js/08-vistas-catalogos-y-seguridad.js). */
export function qrSeguro(qr: string): string {
  const s = String(qr || '');
  const i = s.indexOf(',');
  if (i < 0 || !/^data:image\/svg\+xml/i.test(s) || /;base64,/i.test(s.slice(0, i + 1))) return s;
  const svg = s.slice(i + 1);
  return (
    'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(/%3C/i.test(svg) ? decodeURIComponent(svg) : svg)
  );
}

/** Error al guardar: sin permiso (RLS) o el mensaje del servidor. */
const errorGuardar = (error: { message: string }, que: string) =>
  /row-level security|permission/i.test(error.message)
    ? new ErrorDatos('sin_permiso', 'No tiene permiso para editar ' + que + '.')
    : new ErrorDatos('otro', 'No se pudo guardar: ' + error.message);

interface RespuestaBase {
  data: unknown;
  error: { message: string; code?: string } | null;
}

/**
 * D-01 · Un `update` o un `delete` que la RLS no deja hacer NO da error: responde bien con 0 filas. Por eso los cambios
 * por id piden de vuelta las filas tocadas (`.select('id')`) y aquí se comprueba que haya alguna.
 * Pedirlas no esconde un cambio que sí se hizo: cuando la consulta filtra por una columna (`.eq('id', …)`), PostgreSQL ya
 * exige que la fila se pueda LEER antes y después del cambio (política de SELECT); si la fila nueva dejara de ser visible,
 * el cambio falla con error, no con 0 filas (comprobado en tests/rls.test.mjs, sección 8).
 */
function exigirFila(
  r: RespuestaBase,
  traducir: (e: { message: string }) => ErrorDatos,
  accion: 'guardó' | 'eliminó' = 'guardó'
): void {
  if (r.error) throw traducir(r.error);
  if (!Array.isArray(r.data) || r.data.length === 0)
    throw new ErrorDatos(
      'sin_permiso',
      `No se ${accion}: el registro ya no existe o no tiene permiso para cambiarlo. Actualice la página y revise.`
    );
}

/**
 * Un celular oculto (`********5566`) NUNCA se escribe: se quita el campo y la base conserva el número real (en un registro
 * nuevo, queda vacío).
 */
function sinCelularOculto<T extends { telefono: string }>(
  fila: T
): Omit<T, 'telefono'> & { telefono?: string } {
  if (!celularOculto(fila.telefono)) return fila;
  const { telefono: _oculto, ...resto } = fila;
  void _oculto;
  return resto;
}

/**
 * ¿La base rechazó la operación con seguridad (y por eso no quedó nada guardado)? Solo si respondió con su propio código:
 * uno de PostgreSQL (P0001, 23505, 42501…) o uno de la API sobre la petición (PGRST1xx a PGRST3xx). Sin código (se cayó la
 * red, el servidor intermedio cortó la espera) o con uno de conexión (clases 08 y 57P, PGRST0xx) no se sabe si alcanzó.
 */
const rechazoSeguro = (e: { code?: string }) => /^(?!08|57P)[0-9A-Z]{5}$|^PGRST[1-3]\d\d$/.test(e.code ?? '');

/** Errores de requerimientos con los mismos textos de la 2.x (dbErr de src/js/04-capa-de-datos.js). */
export function errorRequerimiento(error: { message: string }): ErrorDatos {
  const m = error.message;
  if (/duplicate key.*radicado/i.test(m))
    return new ErrorDatos('otro', 'Ese radicado ya existe en el sistema');
  if (/duplicate key.*orfeo/i.test(m))
    return new ErrorDatos('otro', 'Ese radicado ORFEO ya fue registrado en otro requerimiento');
  if (/row-level security/i.test(m))
    return new ErrorDatos('sin_permiso', 'Tu rol no tiene permiso para esta operación');
  if (/duplicate key/i.test(m)) return new ErrorDatos('otro', 'Ya existe un registro con esos datos');
  return new ErrorDatos('otro', m);
}

/** 42501 de registrar_descarga cuando el archivo no existe o la persona no lo puede ver (script 53). */
const sinAccesoAlArchivo = (e: { message: string; code?: string }) =>
  e.code === '42501' && /No tiene acceso a ese archivo/i.test(e.message);

/**
 * Deja en la base quién descarga qué archivo (registrar_descarga, script 53). Se llama ANTES de descargar o de pedir
 * la URL firmada de todo archivo guardado que sale al equipo de la persona. Devuelve el error, o null si quedó.
 */
async function registrarDescarga(sb: ClienteSupabase, deposito: string, ruta: string) {
  const { error } = await sb.rpc('registrar_descarga', { p_deposito: deposito, p_ruta: ruta });
  return error;
}

/** Sin registro no hay descarga: los mensajes 42501 de la base ya vienen en español; el resto se explica. */
const errorDescarga = (error: { message: string; code?: string }) =>
  error.code === '42501' && !/permission denied|row-level security/i.test(error.message)
    ? new ErrorDatos('sin_permiso', error.message)
    : new ErrorDatos(
        'otro',
        'No se pudo registrar la descarga y por eso no se entregó el archivo: ' + error.message
      );

const TABLA_PLANES = {
  plan: 'pm_planes',
  hall: 'pm_hallazgos',
  acc: 'pm_acciones',
  pror: 'pm_prorrogas',
  inf: 'pm_informes_avance',
  tras: 'pm_traslados'
} as const;
/** pmErr de la 2.x: mensajes claros para las restricciones de los planes; el resto, como los requerimientos. */
export function errorPlanes(error: { message: string }): ErrorDatos {
  if (/pm_hallazgos_numero_unq/.test(error.message))
    return new ErrorDatos('otro', 'Ya existe un hallazgo con ese número en el plan');
  // QA-4: la guarda de la base (13_planes_mejoramiento.sql:130) no ve un hallazgo ajeno y responde como si el plan no cuadrara
  if (/La acción no corresponde al plan de su hallazgo/.test(error.message))
    return new ErrorDatos(
      'sin_permiso',
      'No se guardó la acción: no tiene permiso para agregarla a ese hallazgo, porque es de otra dependencia o no pertenece a este plan.'
    );
  // Script 60: pm_eliminar_con_motivo no borró nada (no existe o la RLS no deja): el mismo aviso que el DELETE de siempre
  if (/^No se eliminó: el registro no existe o su rol no puede eliminarlo/.test(error.message))
    return new ErrorDatos(
      'sin_permiso',
      'No se eliminó: el registro ya no existe o no tiene permiso para cambiarlo. Actualice la página y revise.'
    );
  if (/pm_acciones_fechas_ok/.test(error.message))
    return new ErrorDatos('otro', 'La fecha de terminación no puede ser anterior a la de inicio');
  return errorRequerimiento(error);
}

/** La base todavía no tiene una función nueva (script sin instalar): PGRST202 de la API o 42883 de PostgreSQL. */
const FALTA_SCRIPT_70 = 'Falta ejecutar en Supabase el script supabase/70_cerrar_con_radicado_orfeo.sql';
const FALTA_SCRIPT_71 = 'Falta ejecutar en Supabase el script supabase/71_conectar_con_orfeo.sql';
/** La base todavía no tiene una tabla nueva (script sin instalar): 42P01 de PostgreSQL o PGRST205 de la API. */
const faltaTabla = (e: { code?: string; message?: string }) =>
  e.code === '42P01' ||
  e.code === 'PGRST205' ||
  /Could not find the table|relation .* does not exist/i.test(e.message ?? '');

const esFuncionFaltante = (e: { code?: string; message?: string }) =>
  e.code === 'PGRST202' || e.code === '42883' || /Could not find the function/i.test(e.message ?? '');
/** La base todavía no tiene una columna nueva (script sin instalar): 42703 de PostgreSQL o PGRST204 de la API. */
export const faltaColumna = (e: { code?: string; message?: string }) =>
  e.code === '42703' ||
  e.code === 'PGRST204' ||
  /column .* does not exist|Could not find the '.*' column/i.test(e.message ?? '');

const red = () =>
  new ErrorDatos('red', 'No hay conexión con el servidor. Revise su internet e intente de nuevo.');

export function datosSupabase(sb: ClienteSupabase): Datos {
  /** Llama a una función del servidor como la 2.x: su { error } o el error de la llamada se muestran tal cual. */
  async function funcion(nombre: string, cuerpo: Record<string, unknown>): Promise<Record<string, unknown>> {
    const { data, error } = await sb.functions.invoke(nombre, { body: cuerpo });
    const d = (data ?? {}) as Record<string, unknown>;
    if (error) throw new ErrorDatos('otro', String(d.error ?? error.message));
    if (d.error) throw new ErrorDatos('otro', String(d.error));
    return d;
  }
  /**
   * D-02 · Si la operación se rechaza después de subir el PDF, se intenta borrar el archivo. La base solo deja borrar en
   * «archivo» y solo al Super administrador (archivo_borrar, 20_norma_cgsc_y_memoria.sql:169); en «soportes» no hay
   * política de DELETE: nadie puede, y el borrado responde bien sin borrar nada. Por eso, ANTES de subir, se revisa el
   * estado que la base va a exigir (revisarCierre, revisarAvance, revisarPlanFirmado y revisarDocumentoNuevo).
   * Si no es seguro que la base la rechazó, no se borra: pudo alcanzar a registrar el archivo y quedaría sin su PDF.
   */
  async function borrarSubida(deposito: 'soportes' | 'archivo', path: string, error: { code?: string }) {
    if (!rechazoSeguro(error)) return;
    await sb.storage.from(deposito).remove([path]);
  }

  // Revisiones antes de subir un PDF. Leen el estado de AHORA (la pantalla pudo quedar vieja) y usan los textos de la base.
  // Solo rechazan lo que es seguro que la base rechazaría: si una lectura falla, se sigue y decide la base, como siempre.
  async function revisarCierre(id: string, orfeo: string) {
    const [r, o] = await Promise.all([
      sb.from('requerimientos').select('estado').eq('id', id).limit(1),
      sb.from('requerimientos').select('id').eq('orfeo_salida', orfeo).limit(1)
    ]);
    if (!r.error && !r.data.length)
      throw new ErrorDatos('sin_permiso', 'El requerimiento no existe o no tiene permiso para responderlo');
    if (r.data?.[0]?.estado === 'cerrado') throw new ErrorDatos('otro', 'El requerimiento ya está cerrado');
    if (o.data?.length)
      throw new ErrorDatos('otro', `El radicado ORFEO ${orfeo} ya fue registrado en otro requerimiento`);
  }
  async function revisarAvance(accionId: string) {
    const a = await sb.from('pm_acciones').select('plan_id, hallazgo_id').eq('id', accionId).limit(1);
    if (a.error) return;
    const acc = a.data[0];
    if (!acc)
      throw new ErrorDatos('sin_permiso', 'La acción no existe o no tiene permiso para reportar sus avances');
    const [p, h, v] = await Promise.all([
      sb.from('pm_planes').select('estado').eq('id', acc.plan_id).limit(1),
      sb.from('pm_hallazgos').select('formulacion_estado').eq('id', acc.hallazgo_id).limit(1),
      sb.from('pm_avances').select('id').eq('accion_id', accionId).eq('estado', 'reportado').limit(1)
    ]);
    if (p.data?.[0]?.estado === 'formulacion')
      throw new ErrorDatos(
        'otro',
        'El plan aún no está suscrito: los avances se reportan cuando esté en ejecución'
      );
    if ((h.data?.[0]?.formulacion_estado ?? 'validado') !== 'validado')
      throw new ErrorDatos(
        'otro',
        'Podrá reportar avances cuando Control Interno valide la formulación de este hallazgo'
      );
    if (v.data?.length) throw new ErrorDatos('otro', 'Esta acción ya tiene un avance pendiente de validar');
  }
  async function revisarPlanFirmado(planId: string, ordenador: string) {
    const r = await sb.from('pm_planes').select('estado, formato').eq('id', planId).limit(1);
    if (r.error) return;
    const p = r.data[0];
    if (!p)
      throw new ErrorDatos('sin_permiso', 'El plan no existe o no tiene permiso para cargar el plan firmado');
    if (p.estado !== 'formulacion')
      throw new ErrorDatos(
        'otro',
        'El plan ya no está en formulación: el plan firmado se carga antes de registrar la suscripción'
      );
    const falta = exigeDosFirmas(p as Pick<Plan, 'formato'>) ? errorOrdenador(ordenador) : null;
    if (falta) throw new ErrorDatos('otro', falta);
    // La dependencia solo ve los hallazgos en que participa: los que no ve los revisa la base
    const h = await sb
      .from('pm_hallazgos')
      .select('id')
      .eq('plan_id', planId)
      .neq('formulacion_estado', 'validado')
      .limit(1);
    if (h.data?.length)
      throw new ErrorDatos(
        'otro',
        'El plan se imprime y se firma cuando Control Interno haya validado todos los hallazgos'
      );
  }
  async function revisarDocumentoNuevo(meta: { plan_id?: string | null; requerimiento_id?: string | null }) {
    for (const [tabla, id, que] of [
      ['pm_planes', meta.plan_id, 'El plan'],
      ['requerimientos', meta.requerimiento_id, 'El requerimiento']
    ] as const) {
      if (!id) continue;
      const { data, error } = await sb.from(tabla).select('id').eq('id', id).limit(1);
      if (!error && !data.length)
        throw new ErrorDatos(
          'sin_permiso',
          que + ' del documento no existe o no tiene permiso para guardarle documentos'
        );
    }
  }

  async function perfilDe(usuarioId: string): Promise<Perfil | null> {
    const { data, error } = await sb.from('profiles').select('*').eq('id', usuarioId).maybeSingle();
    if (error) throw red();
    return data ? aPerfil(data as FilaPerfil) : null;
  }

  async function nivel(): Promise<{ actual: 'aal1' | 'aal2'; siguiente: string | null }> {
    const { data } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
    return { actual: data?.currentLevel === 'aal2' ? 'aal2' : 'aal1', siguiente: data?.nextLevel ?? null };
  }

  async function sesion(): Promise<Sesion | null> {
    const { data } = await sb.auth.getSession();
    const s = data.session;
    if (!s) return null;
    const n = await nivel();
    // Con verificación en dos pasos pendiente no hay sesión completa todavía
    if (n.siguiente === 'aal2' && n.actual !== 'aal2') return null;
    return { usuarioId: s.user.id, correo: s.user.email ?? '', nivel: n.actual };
  }

  return {
    auth: {
      async ingresar(correo, clave) {
        const { data, error } = await sb.auth.signInWithPassword({ email: correo.trim(), password: clave });
        if (error || !data.session) throw new ErrorDatos('credenciales', 'Correo o contraseña incorrectos.');
        const perfil = await perfilDe(data.session.user.id);
        if (!perfil) {
          await sb.auth.signOut();
          throw new ErrorDatos('sin_permiso', 'No se pudo cargar tu perfil. Contacta al administrador.');
        }
        if (!perfil.activo) {
          await sb.auth.signOut();
          throw new ErrorDatos(
            'cuenta_inactiva',
            'Tu cuenta está pendiente de activación por un administrador.'
          );
        }
        const n = await nivel();
        if (n.siguiente === 'aal2' && n.actual !== 'aal2') return { tipo: 'requiere_codigo' };
        return { tipo: 'listo', sesion: { usuarioId: perfil.id, correo: perfil.correo, nivel: n.actual } };
      },
      async verificarCodigo(codigo) {
        const limpio = codigo.replace(/\D/g, '');
        if (limpio.length !== 6) throw new ErrorDatos('codigo', 'Escriba los 6 dígitos.');
        const { data, error } = await sb.auth.mfa.listFactors();
        if (error) throw red();
        const factor = (data?.totp ?? []).find(f => f.status === 'verified');
        if (!factor) throw new ErrorDatos('codigo', 'La cuenta no tiene verificación en dos pasos activa.');
        const v = await sb.auth.mfa.challengeAndVerify({ factorId: factor.id, code: limpio });
        if (v.error)
          throw new ErrorDatos('codigo', 'El código no es correcto o ya cambió. Escriba el código actual.');
        const s = await sesion();
        if (!s) throw new ErrorDatos('codigo', 'No se pudo completar la verificación. Intente de nuevo.');
        return s;
      },
      sesionActual: sesion,
      async salir(alcance) {
        if (alcance === 'local') return salirDeEsteEquipo(sb);
        await sb.auth.signOut();
      },
      async recuperarClave(correo, volverA) {
        const { error } = await sb.auth.resetPasswordForEmail(correo.trim(), { redirectTo: volverA });
        if (error) throw new ErrorDatos('otro', 'No se pudo enviar el enlace: ' + error.message);
      },
      async confirmarEnlace(tokenHash, tipo) {
        const { error } = await sb.auth.verifyOtp({ token_hash: tokenHash, type: tipo });
        if (!error) return;
        if (/expired|invalid|not found/i.test(error.message))
          throw new ErrorDatos(
            'otro',
            'Este enlace ya se usó o venció. Pida al Super administrador que le envíe uno nuevo, o use «¿Olvidaste tu contraseña?».'
          );
        throw new ErrorDatos('otro', 'No se pudo confirmar el enlace: ' + error.message);
      },
      async debeCambiarClave() {
        const { data } = await sb.auth.getUser();
        return data?.user?.user_metadata?.debe_cambiar_clave === true;
      },
      async cambiarClave(nueva) {
        // Al cambiarla se quita la marca de clave temporal
        const { error } = await sb.auth.updateUser({ password: nueva, data: { debe_cambiar_clave: false } });
        if (error) throw new ErrorDatos('otro', 'No se pudo guardar: ' + error.message);
      },
      async tieneVerificacion() {
        const { data, error } = await sb.auth.mfa.listFactors();
        if (error) throw red();
        return (data?.totp ?? []).some(f => f.status === 'verified');
      },
      async iniciarVerificacion() {
        const { data: f, error: e1 } = await sb.auth.mfa.listFactors();
        if (e1) throw red();
        // Igual que la 2.x: se quitan los intentos anteriores sin terminar
        for (const x of (f?.all ?? []).filter(x => x.factor_type === 'totp' && x.status !== 'verified'))
          await sb.auth.mfa.unenroll({ factorId: x.id });
        const n = (f?.totp ?? []).filter(x => x.status === 'verified').length;
        const nombre = 'Celular ' + (n + 1) + ' (' + new Date().toLocaleDateString('es-CO') + ')';
        const { data, error } = await sb.auth.mfa.enroll({ factorType: 'totp', friendlyName: nombre });
        if (error || !data)
          throw new ErrorDatos(
            'otro',
            'No se pudo iniciar la verificación en dos pasos: ' + (error?.message ?? '')
          );
        return { factorId: data.id, qr: qrSeguro(data.totp.qr_code), secreto: data.totp.secret };
      },
      async confirmarVerificacion(factorId, codigo) {
        const limpio = codigo.replace(/\D/g, '');
        if (limpio.length !== 6) throw new ErrorDatos('codigo', 'Escriba los 6 dígitos que muestra la app.');
        const { error } = await sb.auth.mfa.challengeAndVerify({ factorId, code: limpio });
        if (error)
          throw new ErrorDatos(
            'codigo',
            'El código no es correcto o ya cambió. Escriba el código actual de la app.'
          );
      },
      async celularesVerificados() {
        const { data, error } = await sb.auth.mfa.listFactors();
        if (error) throw red();
        return (data?.totp ?? [])
          .filter(f => f.status === 'verified')
          .map(f => ({
            id: f.id,
            nombre: f.friendly_name ?? '',
            desde: String(f.created_at ?? '').slice(0, 10)
          }));
      },
      async quitarCelular(factorId) {
        const { error } = await sb.auth.mfa.unenroll({ factorId });
        if (error) throw new ErrorDatos('otro', error.message);
      },
      async cancelarVerificacion(factorId) {
        await sb.auth.mfa.unenroll({ factorId }).then(
          () => undefined,
          () => undefined
        );
      }
    },
    identidad: {
      async miPerfil() {
        const s = await sesion();
        if (!s) return null;
        const p = await perfilDe(s.usuarioId);
        return p && p.activo ? p : null;
      },
      async registrarAcceso() {
        // Igual que la 2.x: el registro de acceso nunca impide entrar
        await sb
          .from('accesos')
          .insert({})
          .then(
            () => undefined,
            () => undefined
          );
      }
    },
    catalogos: {
      // Con el script 30 se leen también el titular del ente y el cargo de quien firma; sin él, como antes
      async entes() {
        const r = await sb
          .from('entes')
          .select('id, nombre, sigla, tipo, activo, titular_nombre, titular_cargo')
          .order('nombre');
        if (!r.error)
          return (r.data ?? []).map(({ titular_nombre, titular_cargo, ...e }) => ({
            ...e,
            titularNombre: titular_nombre ?? '',
            titularCargo: titular_cargo ?? ''
          }));
        if (!faltaColumna(r.error)) throw red();
        const { data, error } = await sb
          .from('entes')
          .select('id, nombre, sigla, tipo, activo')
          .order('nombre');
        if (error) throw red();
        return data ?? [];
      },
      async dependencias() {
        const r = await sb
          .from('dependencias')
          .select('id, nombre, secretario_nombre, correo, telefono, activo, cargo_remitente')
          .order('nombre');
        let filas: {
          id: number;
          nombre: string;
          secretario_nombre: string | null;
          correo: string | null;
          telefono: string | null;
          activo: boolean;
          cargo_remitente?: string | null;
        }[];
        if (!r.error) filas = r.data ?? [];
        else {
          if (!faltaColumna(r.error)) throw red();
          const v = await sb
            .from('dependencias')
            .select('id, nombre, secretario_nombre, correo, telefono, activo')
            .order('nombre');
          if (v.error) throw red();
          filas = v.data ?? [];
        }
        return filas.map(d => ({
          id: d.id,
          nombre: d.nombre,
          secretarioNombre: d.secretario_nombre ?? '',
          correo: d.correo ?? '',
          telefono: d.telefono ?? '',
          activo: d.activo,
          cargoRemitente: d.cargo_remitente ?? ''
        }));
      },
      // Lectura interna, sin registrar_descarga: la plantilla se llena en el navegador y lo que sale es el oficio
      // nuevo (proyectarRespuesta, PantallaRequerimientos.tsx). Sin plantilla sigue devolviendo null.
      async plantillaOficio(dependenciaId) {
        const { data, error } = await sb.storage.from('plantillas').download(rutaPlantilla(dependenciaId));
        if (error || !data) return null;
        return new Uint8Array(await data.arrayBuffer());
      },
      async subirPlantillaOficio(dependenciaId, archivo) {
        const { error } = await sb.storage
          .from('plantillas')
          .upload(rutaPlantilla(dependenciaId), await archivo.arrayBuffer(), {
            contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            upsert: true
          });
        if (!error) return;
        if (/bucket not found/i.test(error.message))
          throw new ErrorDatos('otro', 'Falta instalar el script 30 (supabase/30_proyectar_respuesta.sql).');
        throw errorGuardar(error, 'las plantillas');
      },
      async dependenciasConPlantilla() {
        const { data, error } = await sb.storage.from('plantillas').list('oficio', { limit: 1000 });
        if (error || !data) return [];
        return data
          .map(o => /^dep-(\d+)\.docx$/.exec(o.name)?.[1])
          .filter((x): x is string => !!x)
          .map(Number);
      },
      async configuracion() {
        const { data, error } = await sb
          .from('config')
          .select('dias_rojo, correo_disciplinario')
          .eq('id', 1)
          .maybeSingle();
        if (error) throw red();
        return { diasRojo: data?.dias_rojo || 5, correoDisciplinario: data?.correo_disciplinario ?? '' };
      },
      // Igual que saveCatalog de la 2.x: update por id o insert. La auditoría la escribe el servidor (triggers).
      // Sin el script 30, se guarda sin los campos nuevos (como antes).
      async guardarEnte({ id, ...e }) {
        const base = { nombre: e.nombre, sigla: e.sigla, tipo: e.tipo, activo: e.activo };
        const guardar = (fila: typeof base & { titular_nombre?: string; titular_cargo?: string }) =>
          id === undefined
            ? sb.from('entes').insert(fila)
            : sb.from('entes').update(fila).eq('id', id).select('id');
        let r: RespuestaBase = await guardar({
          ...base,
          titular_nombre: e.titularNombre ?? '',
          titular_cargo: e.titularCargo ?? ''
        });
        if (r.error && faltaColumna(r.error)) r = await guardar(base);
        // Un registro nuevo rechazado por la RLS sí da error; solo el cambio por id puede quedar en 0 filas
        if (r.error) throw errorGuardar(r.error, 'los catálogos');
        if (id !== undefined) exigirFila(r, x => errorGuardar(x, 'los catálogos'));
      },
      async guardarDependencia({ id, ...d }) {
        const base = sinCelularOculto({
          nombre: d.nombre,
          secretario_nombre: d.secretarioNombre,
          correo: d.correo,
          telefono: d.telefono,
          activo: d.activo
        });
        const guardar = (fila: typeof base & { cargo_remitente?: string }) =>
          id === undefined
            ? sb.from('dependencias').insert(fila)
            : sb.from('dependencias').update(fila).eq('id', id).select('id');
        let r: RespuestaBase = await guardar({ ...base, cargo_remitente: d.cargoRemitente ?? '' });
        if (r.error && faltaColumna(r.error)) r = await guardar(base);
        // Un registro nuevo rechazado por la RLS sí da error; solo el cambio por id puede quedar en 0 filas
        if (r.error) throw errorGuardar(r.error, 'los catálogos');
        if (id !== undefined) exigirFila(r, x => errorGuardar(x, 'los catálogos'));
      }
    },
    actividad: {
      async perfiles() {
        const { data, error } = await sb
          .from('profiles')
          .select('id, email, rol, dependencia_id, activo')
          .order('email');
        if (error) throw red();
        return data ?? [];
      },
      async ultimosAccesos() {
        // Igual que la 2.x: los 1000 ingresos más recientes y, de cada cuenta, el último
        const { data, error } = await sb
          .from('accesos')
          .select('user_id, created_at')
          .order('created_at', { ascending: false })
          .limit(1000);
        const acc: Record<string, string> = {};
        if (!error) for (const x of data ?? []) if (!acc[x.user_id]) acc[x.user_id] = x.created_at;
        return acc;
      },
      async notificaciones() {
        const { data, error } = await sb
          .from('notificaciones')
          .select(
            'created_at, organismo, enviado_por, n_items, destinatario, plantilla, telefono, correo, canal, mensaje'
          )
          .order('created_at', { ascending: false })
          .limit(300);
        if (error) return [];
        return (data ?? []).map(x => ({
          ts: x.created_at,
          org: x.organismo,
          usuario: x.enviado_por,
          n: x.n_items,
          nombre: x.destinatario,
          tpl: x.plantilla,
          tel: x.telefono,
          correo: x.correo || '',
          canal: x.canal || 'whatsapp',
          mensaje: x.mensaje
        }));
      },
      async informes() {
        const { data, error } = await sb
          .from('informes')
          .select('created_at, generado_por, alcance, vigencias, n_registros, huella')
          .order('created_at', { ascending: false })
          .limit(100);
        if (error) return [];
        return (data ?? []).map(x => ({
          ts: x.created_at,
          usuario: x.generado_por,
          alcance: x.alcance,
          vigencias: x.vigencias,
          n: x.n_registros,
          huella: x.huella
        }));
      },
      async registrarNotificacion(n) {
        const { error } = await sb.from('notificaciones').insert({
          organismo: n.org,
          destinatario: n.nombre || '',
          telefono: celularOculto(n.tel) ? '' : n.tel || '',
          correo: n.correo || '',
          plantilla: n.tpl ?? '',
          n_items: n.n,
          canal: n.canal || 'whatsapp',
          mensaje: n.mensaje ?? ''
        });
        if (error) throw errorGuardar(error, 'las notificaciones');
      },
      async registrarInforme(e) {
        const { error } = await sb.from('informes').insert({
          alcance: e.alcance,
          vigencias: e.vigencias,
          corte: e.corte || null,
          n_registros: e.n,
          huella: e.huella
        });
        if (error) throw errorGuardar(error, 'los informes');
      }
    },
    auditoria: {
      async eventos() {
        const { data, error } = await sb
          .from('audit_log')
          .select('id, tabla, accion, registro_id, usuario, payload, cambios, prev_hash, hash, created_at')
          .order('id', { ascending: false })
          .limit(300);
        if (error) throw red();
        return data ?? [];
      },
      async verificar() {
        const { data, error } = await sb.rpc('verificar_cadena_auditoria');
        if (error) throw new ErrorDatos('otro', 'No se pudo verificar la cadena: ' + error.message);
        const r = data?.[0];
        if (!r) throw new ErrorDatos('otro', 'La verificación no devolvió resultado.');
        return { ok: r.ok, total: r.total, primer_id_roto: r.primer_id_roto };
      }
    },
    historico: {
      async cargarVigencias(c) {
        const { data, error } = await sb.rpc('cargar_historico', { p: c as unknown as Json });
        if (error) {
          if (
            /cargar_historico/.test(error.message || '') &&
            /function|exist|schema cache/i.test(error.message || '')
          )
            throw new ErrorDatos('otro', 'Falta ejecutar en Supabase el script supabase/16_carga_excel.sql');
          throw errorRequerimiento(error);
        }
        return (data ?? { registros: c.filas.length }) as unknown as ResultadoCargaExcel;
      },
      async radicados() {
        // Igual que la 2.x (loadHist + aplicarCierresApp): por páginas de 1000 y luego los cierres hechos en la app
        let todas: FilaHistoricoBD[] = [];
        for (let desde = 0; ; desde += 1000) {
          const { data, error } = await sb
            .from('historico_requerimientos')
            .select(
              'vigencia, radicacion_ente, ente, orfeo_entrada, fecha_recibo, organismo, tipo_organismo, asunto, termino_dias_habiles, fecha_maxima, orfeo_respuesta, fecha_respuesta, respondio, oportunidad, retraso_dias_habiles, dias_habiles_responder'
            )
            .order('id')
            .range(desde, desde + 999);
          if (error) throw red();
          todas = todas.concat(data ?? []);
          if (!data || data.length < 1000) break;
        }
        let base = desdeBaseDeDatos(todas);
        const { data: cierres, error } = await sb
          .from('requerimientos')
          .select('hist_key, orfeo_salida, fecha_cierre')
          .not('hist_key', 'is', null)
          .eq('estado', 'cerrado');
        if (!error && cierres?.length) {
          const filas = aplicarCierres(
            base.filas,
            cierres.map(c => ({
              hist_key: c.hist_key ?? '',
              orfeo_salida: c.orfeo_salida ?? '',
              fecha_cierre: c.fecha_cierre ?? ''
            }))
          );
          base = { filas, corte: fechaDeCorte(filas) };
        }
        // Lo registrado a mano en la app (sin hist_key) entra en el histórico y en los informes, y los abiertos se
        // calculan a hoy (decisión de Erika, 27-dic-2026). Si algo de esto no se puede leer, se avisa: un informe sin
        // los registrados a mano o con estados viejos no debe pasar por completo.
        // Hoy en Colombia según la base (22_fecha_colombia.sql), como el backend; si no responde, la misma fecha en
        // la zona de Colombia según el reloj del equipo
        const hoyBase = await sb.rpc('hoy_colombia');
        const hoy =
          !hoyBase.error && typeof hoyBase.data === 'string'
            ? hoyBase.data.slice(0, 10)
            : fechaColombia(new Date());
        const manuales: RequerimientoManual[] = [];
        for (let desde = 0; ; desde += 1000) {
          const { data, error: e } = await sb
            .from('requerimientos')
            .select(
              'radicado, vigencia, ente_id, dependencia_id, asunto, fecha_radicacion, fecha_limite, estado, fecha_cierre, orfeo_salida'
            )
            .is('hist_key', null)
            // por radicado (único entre los registrados en la app, 12_operativo_desde_historico.sql:27-28), como el
            // backend: el id es aleatorio y cambia de una base a otra
            .order('radicado')
            .range(desde, desde + 999);
          if (e) throw red();
          manuales.push(
            ...(data ?? []).map(r => ({
              radicado: r.radicado,
              vigencia: r.vigencia,
              ente: String(r.ente_id),
              dependencia: String(r.dependencia_id),
              asunto: r.asunto,
              fecha_radicacion: r.fecha_radicacion,
              fecha_limite: r.fecha_limite,
              estado: r.estado === 'cerrado' ? ('cerrado' as const) : ('abierto' as const),
              fecha_cierre: r.fecha_cierre ? String(r.fecha_cierre).slice(0, 10) : null,
              orfeo_salida: r.orfeo_salida
            }))
          );
          if (!data || data.length < 1000) break;
        }
        if (manuales.length) {
          const [entes, deps] = await Promise.all([
            sb.from('entes').select('id, nombre'),
            sb.from('dependencias').select('id, nombre')
          ]);
          if (entes.error || deps.error) throw red();
          const nEnte = new Map((entes.data ?? []).map(e => [String(e.id), e.nombre]));
          const nDep = new Map((deps.data ?? []).map(d => [String(d.id), d.nombre]));
          for (const m of manuales) {
            m.ente = nEnte.get(m.ente ?? '') ?? null;
            m.dependencia = nDep.get(m.dependencia ?? '') ?? null;
          }
        }
        return completarHistorico(base, manuales, hoy);
      }
    },
    planes: {
      async datos() {
        // pmAll de la 2.x: cada tabla por páginas de 1000, en orden y por id
        const todo = async <T>(tabla: string, orden: string): Promise<T[]> => {
          let desde = 0,
            out: T[] = [];
          for (;;) {
            const { data, error } = await sb
              .from(tabla as 'pm_planes')
              .select('*')
              .order(orden as 'id')
              .order('id')
              .range(desde, desde + 999);
            if (error) throw new ErrorDatos('otro', error.message);
            out = out.concat((data ?? []) as unknown as T[]);
            if ((data ?? []).length < 1000) break;
            desde += 1000;
          }
          return out;
        };
        const [planes, hallazgos, acciones, avances] = await Promise.all([
          todo<Plan>('pm_planes', 'fecha_suscripcion'),
          todo<Hallazgo>('pm_hallazgos', 'orden'),
          todo<Accion>('pm_acciones', 'orden'),
          todo<Avance>('pm_avances', 'created_at')
        ]);
        // Traslados (script 18): si la tabla no está o el rol no la ve, se sigue sin ellos (igual que la 2.x)
        let traslados: Traslado[] | null;
        try {
          traslados = await todo<Traslado>('pm_traslados', 'created_at');
        } catch {
          traslados = null;
        }
        // ¿Script 19 instalado? (pmLoad de la 2.x: la columna direccion_tecnica)
        const v19 = !(await sb.from('pm_planes').select('direccion_tecnica').limit(1)).error;
        // Script 20: prórrogas, informes semestrales y archivo documental; si falta, se ocultan esas funciones
        let v20 = true,
          prorrogas: Prorroga[] = [],
          informes: InformeAvance[] = [],
          documentos: DocumentoArchivo[] = [];
        try {
          [prorrogas, informes, documentos] = await Promise.all([
            todo<Prorroga>('pm_prorrogas', 'created_at'),
            todo<InformeAvance>('pm_informes_avance', 'created_at'),
            todo<DocumentoArchivo>('archivo_documentos', 'created_at')
          ]);
        } catch {
          v20 = false;
        }
        // Script 28 (quién hace qué): si falta, la pantalla funciona como antes
        const v28 = !(await sb.from('pm_hallazgos').select('formulacion_estado').limit(1)).error;
        // Script 31 (seguimiento del DACI): si falta, no se muestra el bloque
        const v31 = !(await sb.from('pm_acciones').select('daci_verificacion').limit(1)).error;
        // Script 43 (registrar la suscripción con nombre y cargo de quien firmó): si falta, se suscribe como antes
        const v43 = !(await sb.from('pm_planes').select('suscrito_nombre').limit(1)).error;
        // Script 51 (suscripción de un PM_01 con las dos firmas y el plan firmado): si falta, se registra como con el 43
        const v51 = v43 && !(await sb.from('pm_planes').select('plan_firmado_doc_id').limit(1)).error;
        // Script 60 (motivo para cerrar y eliminar): si falta, se cierra y se elimina como antes
        const v60 = !(await sb.from('pm_planes').select('cierre_motivo').limit(1)).error;
        return {
          planes,
          hallazgos,
          acciones,
          avances,
          traslados,
          v19,
          v20,
          v28,
          v31,
          v43,
          v51,
          v60,
          prorrogas,
          informes,
          documentos
        };
      },
      async guardar(tipo, o, id, version) {
        const tabla = TABLA_PLANES[tipo];
        if (id) {
          // Ediciones a la vez: con la versión que se abrió, solo se actualiza si nadie la cambió después
          const conVersion = !!version && (tipo === 'plan' || tipo === 'hall' || tipo === 'acc');
          let q = sb
            .from(tabla)
            .update(o as never)
            .eq('id', id);
          if (conVersion) q = q.filter('updated_at', 'eq', version);
          const r = await q.select('id');
          if (conVersion && !r.error && !(r.data ?? []).length) {
            const actual = await sb.from(tabla).select('updated_at').eq('id', id).limit(1);
            const fila = (actual.data ?? [])[0] as { updated_at?: string } | undefined;
            if (fila && fila.updated_at !== version) throw new ErrorDatos('otro', MENSAJE_CONFLICTO);
          }
          exigirFila(r, errorPlanes);
          return id;
        }
        const { data, error } = await sb
          .from(tabla)
          .insert(o as never)
          .select('id')
          .single();
        if (error) throw errorPlanes(error);
        return String((data as { id: string }).id);
      },
      async eliminar(tipo, id, motivo) {
        // Script 60: con motivo, una sola función que borra con los permisos de la persona y anota el porqué
        if (motivo !== undefined && tipo !== 'tras') {
          const { error } = await sb.rpc('pm_eliminar_con_motivo', {
            p_tipo: tipo,
            p_id: id,
            p_motivo: motivo
          });
          if (error) throw errorPlanes(error);
          return;
        }
        const r = await sb.from(TABLA_PLANES[tipo]).delete().eq('id', id).select('id');
        exigirFila(r, errorPlanes, 'eliminó');
      },
      async eliminarPlan(id, motivo) {
        const { error } =
          motivo !== undefined
            ? await sb.rpc('pm_eliminar_con_motivo', { p_tipo: 'plan', p_id: id, p_motivo: motivo })
            : await sb.rpc('pm_eliminar_plan', { p_id: id });
        if (error) throw errorPlanes(error);
      },
      // pmReportar de la 2.x: el PDF va a soportes/pm/<plan>/<acción>_<hora>.pdf; si el registro falla, se borra
      async reportar(a, o, archivo) {
        let path: string | null = null;
        const hash = archivo ? await huellaArchivo(archivo) : null;
        if (archivo) {
          await revisarAvance(a.id);
          path = `pm/${a.plan_id}/${a.id}_${Date.now()}.pdf`;
          const up = await sb.storage.from('soportes').upload(path, archivo as unknown as ArrayBuffer, {
            contentType: 'application/pdf',
            upsert: false
          });
          if (up.error) throw new ErrorDatos('otro', 'No se pudo subir el PDF: ' + up.error.message);
        }
        const { error } = await sb.rpc('pm_reportar_avance', {
          p_accion: a.id,
          p_fecha: o.fecha_corte,
          p_cantidad: o.cantidad,
          p_descripcion: o.descripcion,
          p_orfeo: o.radicado_orfeo || '',
          p_path: path as string,
          p_hash: hash as string
        } as never);
        if (error) {
          if (path) await borrarSubida('soportes', path, error);
          throw errorPlanes(error);
        }
        return { hash };
      },
      async revisar(id, estado, observacion) {
        const { error } = await sb.rpc('pm_revisar_avance', {
          p_id: id,
          p_estado: estado,
          p_observacion: observacion || ''
        });
        if (error) throw errorPlanes(error);
      },
      async enviarFormulacion(hallazgoId) {
        const { error } = await sb.rpc('pm_enviar_formulacion', { p_hallazgo: hallazgoId });
        if (error) throw errorPlanes(error);
      },
      async revisarFormulacion(hallazgoId, estado, observacion) {
        const { error } = await sb.rpc('pm_revisar_formulacion', {
          p_hallazgo: hallazgoId,
          p_estado: estado,
          p_observacion: observacion || ''
        });
        if (error) throw errorPlanes(error);
      },
      async marcarSia(planId, fecha) {
        const { data, error } = await sb.rpc('pm_marcar_sia', { p_plan: planId, p_fecha: fecha });
        if (error) throw errorPlanes(error);
        return Number(data ?? 0);
      },
      // Script 51: el PDF va al depósito «archivo» en <plan>/plan_firmado_<hora>.pdf con la sesión de quien carga
      // (la base exige que sea suyo y sin usar, como el 47); si el registro falla, se borra
      async cargarPlanFirmado(planId, archivo, ordenadorGasto) {
        const buf = await archivo.arrayBuffer();
        const sha = await huellaArchivo({ arrayBuffer: () => Promise.resolve(buf) });
        await revisarPlanFirmado(planId, ordenadorGasto);
        const path = rutaPlanFirmado(planId, Date.now());
        const up = await sb.storage
          .from('archivo')
          .upload(path, buf, { contentType: 'application/pdf', upsert: false });
        if (up.error) throw new ErrorDatos('otro', 'No se pudo subir el PDF: ' + up.error.message);
        const { data, error } = await sb.rpc('pm_cargar_plan_firmado', {
          p_plan: planId,
          p_path: path,
          p_sha256: sha,
          p_tamano: buf.byteLength,
          p_ordenador_gasto: ordenadorGasto
        });
        if (error) {
          await borrarSubida('archivo', path, error);
          throw errorPlanes(error);
        }
        return String(data);
      },
      async buscarInforme(contraloria, numero) {
        const { data, error } = await sb.rpc('pm_buscar_informe', {
          p_contraloria: contraloria,
          p_numero: numero
        });
        if (error) return []; // sin el script 28 no se puede comprobar: se sigue como antes
        return (data ?? []).map(r => ({
          plan_id: String(r.plan_id),
          ejercicio: String(r.ejercicio ?? ''),
          creado_por: String(r.creado_por ?? '')
        }));
      },
      // pmDocSubir: el archivo va al depósito privado «archivo»; si el registro falla, se borra
      async subirDocumento(archivo, meta) {
        const nombre = meta.nombre || archivo.name || 'documento';
        const r = revisarDocumento(nombre, archivo.size);
        if ('error' in r) throw new ErrorDatos('otro', r.error);
        const buf = await archivo.arrayBuffer();
        const malo = contenidoNoCoincide(nombre, new Uint8Array(buf.slice(0, 4096)));
        if (malo) throw new ErrorDatos('otro', malo);
        const sha = await huellaArchivo({ arrayBuffer: () => Promise.resolve(buf) });
        await revisarDocumentoNuevo(meta);
        const path = rutaDocumento(meta.plan_id, fechaColombia(new Date()), Date.now(), nombre);
        const up = await sb.storage.from('archivo').upload(path, buf, { contentType: r.mime, upsert: false });
        if (up.error) throw new ErrorDatos('otro', 'No se pudo guardar el archivo: ' + up.error.message);
        const { data: u } = await sb.auth.getUser();
        const { data, error } = await sb
          .from('archivo_documentos')
          .insert({
            plan_id: meta.plan_id || null,
            requerimiento_id: meta.requerimiento_id || null,
            tipo: meta.tipo || 'otro',
            nombre,
            path,
            mime: r.mime,
            tamano: archivo.size,
            sha256: sha,
            radicado_orfeo: meta.radicado_orfeo || '',
            observaciones: meta.observaciones || '',
            subido_email: u.user?.email ?? ''
          } as never)
          .select('id')
          .single();
        if (error) {
          await borrarSubida('archivo', path, error);
          throw errorPlanes(error);
        }
        return String((data as { id: string }).id);
      },
      async contenidoDocumento(d) {
        const registro = await registrarDescarga(sb, 'archivo', d.path);
        if (registro) throw errorDescarga(registro);
        const { data, error } = await sb.storage.from('archivo').download(d.path);
        if (error || !data) throw new ErrorDatos('otro', 'No se pudo descargar: ' + (error?.message ?? ''));
        return data.arrayBuffer();
      },
      async moverDocumento(id, aPapelera) {
        const r = await sb
          .from('archivo_documentos')
          .update({ eliminado_at: aPapelera ? new Date().toISOString() : null } as never)
          .eq('id', id)
          .select('id');
        exigirFila(r, errorPlanes);
      },
      // D-03 · Primero la ficha; el archivo, solo si la ficha ya no está. La base solo deja borrar la ficha al Super
      // administrador y desde la papelera (archivo_doc_purgar, 20_norma_cgsc_y_memoria.sql:204).
      // Si se borra la ficha y falla el archivo, se dice y se puede repetir: con la ficha ya borrada (0 filas y ya no
      // existe) el segundo intento solo termina de borrar el archivo. Su ruta queda además en la auditoría del borrado.
      async purgarDocumento(d) {
        const r = await sb.from('archivo_documentos').delete().eq('id', d.id).select('id');
        if (r.error) throw errorPlanes(r.error);
        if (!r.data?.length) {
          const queda = await sb
            .from('archivo_documentos')
            .select('id, eliminado_at')
            .eq('id', d.id)
            .limit(1);
          if (queda.error) throw errorPlanes(queda.error);
          const ficha = queda.data[0];
          if (ficha)
            throw ficha.eliminado_at
              ? new ErrorDatos(
                  'sin_permiso',
                  'Solo el Super administrador elimina documentos definitivamente'
                )
              : new ErrorDatos('otro', 'Solo se borra definitivamente un documento que está en la papelera');
        }
        const { data: borrados, error } = await sb.storage.from('archivo').remove([d.path]);
        if (error)
          throw new ErrorDatos(
            'otro',
            'El documento se quitó de la lista, pero no se pudo borrar su archivo. Pulse de nuevo «Eliminar definitivamente» para terminar.'
          );
        // Ni ficha ni archivo: ya no existía o la cuenta dejó de tener permiso (el depósito tampoco da error). No se hizo nada
        if (!r.data?.length && !borrados?.length) exigirFila(r, errorPlanes, 'eliminó');
      },
      async resolverProrroga(id, estado, radicado, fecha) {
        const { error } = await sb.rpc(
          'pm_resolver_prorroga' as never,
          {
            p_id: id,
            p_estado: estado,
            p_radicado: radicado,
            p_fecha: fecha
          } as never
        );
        if (error) throw errorPlanes(error);
      },
      // archivoInventario de la 2.x: lo que no se puede leer se omite (sin el script 20 no hay archivo documental)
      async inventarioArchivos() {
        const lee = async <T>(tabla: string, cols: string): Promise<T[]> => {
          let desde = 0,
            todo: T[] = [];
          for (;;) {
            const { data, error } = await sb
              .from(tabla as never)
              .select(cols)
              .order('id') // sin un orden fijo, una página puede repetir o saltarse filas
              .range(desde, desde + 999);
            if (error) return todo;
            todo = todo.concat((data ?? []) as T[]);
            if (!data || data.length < 1000) return todo;
            desde += 1000;
          }
        };
        const out: ArchivoInventario[] = [];
        (
          await lee<{ radicado: string; soporte_path: string | null; soporte_hash: string | null }>(
            'requerimientos',
            'radicado, soporte_path, soporte_hash'
          )
        ).forEach(r => {
          if (r.soporte_path)
            out.push({
              deposito: 'soportes',
              path: r.soporte_path,
              nombre: 'Respuesta ' + r.radicado + '.pdf',
              sha256: r.soporte_hash || '',
              origen: 'Respuesta de requerimiento'
            });
        });
        (
          await lee<{ id: string; soporte_path: string | null; soporte_hash: string | null }>(
            'pm_avances',
            'id, soporte_path, soporte_hash'
          )
        ).forEach(v => {
          if (v.soporte_path)
            out.push({
              deposito: 'soportes',
              path: v.soporte_path,
              nombre: 'Avance ' + v.id + '.pdf',
              sha256: v.soporte_hash || '',
              origen: 'Soporte de avance'
            });
        });
        (
          await lee<{ path: string; nombre: string; sha256: string; eliminado_at: string | null }>(
            'archivo_documentos',
            'path, nombre, sha256, eliminado_at'
          )
        ).forEach(d =>
          out.push({
            deposito: 'archivo',
            path: d.path,
            nombre: d.nombre,
            sha256: d.sha256,
            origen: d.eliminado_at ? 'Archivo documental (en la papelera)' : 'Archivo documental'
          })
        );
        return out;
      },
      async descargarArchivo(it, uso = 'descarga') {
        if (uso === 'descarga') {
          const registro = await registrarDescarga(sb, it.deposito, it.path);
          // Un archivo que no está sigue saliendo como FALTA en el manifiesto del ZIP; otro error detiene el ZIP
          if (registro && sinAccesoAlArchivo(registro)) return null;
          if (registro) throw errorDescarga(registro);
        }
        const { data, error } = await sb.storage.from(it.deposito).download(it.path);
        return error || !data ? null : data.arrayBuffer();
      },
      async papelera() {
        // Script 60: con el motivo de cada eliminación; sin el 60, la papelera de siempre
        let { data, error } = await sb.rpc('pm_papelera_con_motivo' as never);
        if (error && esFuncionFaltante(error)) ({ data, error } = await sb.rpc('pm_papelera' as never));
        if (error) throw errorPlanes(error);
        return ((data as unknown as ElementoPapelera[]) ?? []).map(x => ({
          ...x,
          audit_id: String(x.audit_id)
        }));
      },
      async restaurar(auditId) {
        const { data, error } = await sb.rpc(
          'pm_restaurar' as never,
          { p_audit_id: Number(auditId) } as never
        );
        if (error) throw errorPlanes(error);
        return String(data);
      },
      // pmImportar de la 2.x: todo en una transacción en la base (pm_importar)
      async importar(carga) {
        const { data, error } = await sb.rpc('pm_importar', { p: carga } as never);
        if (error) throw errorPlanes(error);
        return String(data);
      }
    },
    sistema: {
      async registrarError(mensaje, detalle) {
        await sb.rpc('registrar_error_app' as never, { p_mensaje: mensaje, p_detalle: detalle } as never);
      },
      async general() {
        // select('*'): si un script no está instalado, su columna no llega y la pantalla lo indica (igual que la 2.x)
        const { data, error } = await sb.from('config').select('*').eq('id', 1).maybeSingle();
        if (error) throw red();
        const { id: _id, ...c } = (data ?? { id: 1, dias_rojo: 5, correo_disciplinario: '' }) as Record<
          string,
          unknown
        >;
        void _id;
        return c as unknown as ConfiguracionGeneral;
      },
      async guardar(c) {
        exigirFila(await sb.from('config').update(c).eq('id', 1).select('id'), errorRequerimiento);
      },
      async probarResumen() {
        const r = await funcion('resumen-semanal', { prueba: true });
        const errores = (r.errores as string[] | undefined) ?? [];
        // Si el servidor de correo rechazó el envío se muestra su respuesta (antes se confundía con "sin pendientes")
        if (errores.length) throw new ErrorDatos('otro', 'el servidor de correo respondió: ' + errores[0]);
        return { enviados: Number(r.enviados ?? 0) };
      },
      async vistaPreviaAvisos() {
        return (await funcion('avisos-planes', { vista_previa: true })) as unknown as VistaPreviaAvisos;
      },
      async vistaPreviaAvisosRequerimientos() {
        return (await funcion('avisos-requerimientos', {
          vista_previa: true
        })) as unknown as VistaPreviaAvisosRequerimientos;
      },
      async respaldos() {
        const { data, error } = await sb.storage
          .from('respaldos')
          .list('', { limit: 20, sortBy: { column: 'name', order: 'desc' } });
        if (error) throw new ErrorDatos('otro', error.message);
        return (data ?? [])
          .filter(f => esRespaldo(f.name))
          .map(f => {
            const kb = (f.metadata as { size?: number } | null)?.size;
            return { nombre: f.name, kb: kb ? Math.round(kb / 1024) : null };
          });
      },
      async crearRespaldo() {
        const r = await funcion('respaldo', {});
        return { registros: Number(r.registros ?? 0), kb: Number(r.kb ?? 0) };
      },
      async urlRespaldo(nombre) {
        const registro = await registrarDescarga(sb, 'respaldos', nombre);
        if (registro) throw errorDescarga(registro);
        const { data, error } = await sb.storage
          .from('respaldos')
          .createSignedUrl(nombre, 120, { download: nombre });
        if (error) throw new ErrorDatos('otro', error.message);
        return data.signedUrl;
      },
      async eventos() {
        const { data, error } = await sb
          .from('eventos_sistema')
          .select('*')
          .in('nivel', ['error', 'aviso'])
          .eq('revisado', false)
          .order('created_at', { ascending: false })
          .limit(20);
        if (error) throw new ErrorDatos('otro', error.message);
        return (data ?? []) as EventoSistema[];
      },
      async marcarRevisado(id) {
        const r = await sb.from('eventos_sistema').update({ revisado: true }).eq('id', id).select('id');
        exigirFila(r, e => new ErrorDatos('otro', e.message));
      },
      async ultimasCargas() {
        const { data, error } = await sb
          .from('historico_cargas')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(5);
        return error ? null : ((data ?? []) as unknown as CargaExcel[]);
      }
    },
    cuentas: {
      async lista() {
        const { data, error } = await sb.from('profiles').select('*').order('email');
        if (error) throw red();
        return (data ?? []).map(x => ({
          id: x.id,
          email: x.email ?? '',
          nombre: x.nombre ?? '',
          rol: x.rol,
          dependencia_id: x.dependencia_id,
          activo: x.activo
        }));
      },
      // Igual que db.cuenta de la 2.x: la función responde { mensaje } o { error }
      async gestionar(accion, datos) {
        const { data, error } = await sb.functions.invoke('gestion-cuentas', { body: { accion, ...datos } });
        if (error) {
          let msg = error.message;
          try {
            const contexto = (error as { context?: { json(): Promise<{ error?: string }> } }).context;
            const j = contexto ? await contexto.json() : {};
            if (j.error) msg = j.error;
          } catch {
            /* la respuesta no trae JSON */
          }
          if (/Failed to send|not found|404/i.test(msg))
            msg =
              'La función gestion-cuentas no está desplegada en Supabase (ver docs/DESPLIEGUE.md, sección Cuentas).';
          throw new ErrorDatos('otro', msg);
        }
        const r = (data ?? {}) as { mensaje?: string; error?: string };
        if (r.error) throw new ErrorDatos('otro', r.error);
        return { mensaje: r.mensaje ?? 'Listo' };
      },
      async claveTemporal(id) {
        const { data, error } = await sb.functions.invoke('gestion-cuentas', {
          body: { accion: 'clave_temporal', id }
        });
        if (error) {
          let msg = error.message;
          try {
            const contexto = (error as { context?: { json(): Promise<{ error?: string }> } }).context;
            const j = contexto ? await contexto.json() : {};
            if (j.error) msg = j.error;
          } catch {
            /* la respuesta no trae JSON */
          }
          if (/Acción desconocida/i.test(msg))
            msg =
              'Falta actualizar la función gestion-cuentas en Supabase (ver docs/DESPLIEGUE.md, sección Cuentas).';
          throw new ErrorDatos('otro', msg);
        }
        const r = (data ?? {}) as { clave?: string; mensaje?: string; error?: string };
        if (r.error || !r.clave)
          throw new ErrorDatos('otro', r.error ?? 'No se pudo generar la clave temporal.');
        return { clave: r.clave, mensaje: r.mensaje ?? '' };
      },
      async guardar({ id, ...c }) {
        exigirFila(await sb.from('profiles').update(c).eq('id', id).select('id'), errorRequerimiento);
      }
    },
    requerimientos: {
      async lista(vigencia) {
        // Igual que la 2.x: por páginas de 1000, ordenados por fecha límite e id
        let desde = 0,
          out: Requerimiento[] = [];
        for (;;) {
          const { data, error } = await sb
            .from('v_requerimientos')
            .select('*')
            .eq('vigencia', vigencia)
            .order('fecha_limite')
            .order('id')
            .range(desde, desde + 999);
          if (error) throw errorRequerimiento(error);
          out = out.concat((data ?? []) as Requerimiento[]);
          if ((data ?? []).length < 1000) break;
          desde += 1000;
        }
        return out;
      },
      async crear(o) {
        const { error } = await sb.from('requerimientos').insert(o);
        if (error) throw errorRequerimiento(error);
      },
      async cerrar(r, orfeo, fecha, archivo) {
        const hash = await huellaArchivo(archivo);
        await revisarCierre(r.id, orfeo);
        const path = rutaSoporte(r, Date.now());
        const up = await sb.storage
          .from('soportes')
          .upload(path, archivo as unknown as ArrayBuffer, { contentType: 'application/pdf', upsert: false });
        if (up.error) throw new ErrorDatos('otro', 'No se pudo subir el PDF: ' + up.error.message);
        const { error } = await sb.rpc('cerrar_requerimiento', {
          p_id: r.id,
          p_orfeo: orfeo,
          p_fecha: fecha,
          p_path: path,
          p_hash: hash
        });
        if (error) {
          await borrarSubida('soportes', path, error);
          throw errorRequerimiento(error);
        }
        return { hash };
      },
      async escalar(id, canal) {
        const { error } = await sb.rpc('escalar_requerimiento', { p_id: id, p_canal: canal });
        if (error) throw errorRequerimiento(error);
      },
      async corregir(id, c) {
        const { error } = await sb.rpc('corregir_requerimiento', {
          p_id: id,
          p_radicado: c.radicado.trim().toUpperCase(),
          p_ente_id: c.ente_id,
          p_dependencia_id: c.dependencia_id,
          p_asunto: c.asunto.trim(),
          p_fecha_radicacion: c.fecha_radicacion,
          p_fecha_limite: c.fecha_limite,
          p_motivo: c.motivo.trim()
        });
        if (error) {
          if (esFuncionFaltante(error))
            throw new ErrorDatos(
              'otro',
              'Falta ejecutar en Supabase el script supabase/62_corregir_requerimiento.sql'
            );
          throw errorRequerimiento(error);
        }
      },
      async reabrir(id, motivo) {
        const { error } = await sb.rpc('reabrir_requerimiento', { p_id: id, p_motivo: motivo.trim() });
        if (error) {
          if (esFuncionFaltante(error))
            throw new ErrorDatos(
              'otro',
              'Falta ejecutar en Supabase el script supabase/63_reabrir_requerimiento.sql'
            );
          throw errorRequerimiento(error);
        }
      },
      async revisarCierreOrfeo(lineas) {
        const { data, error } = await sb.rpc('revisar_cierre_orfeo', {
          p_lineas: [...lineas] as unknown as Json
        });
        if (error) {
          if (esFuncionFaltante(error)) throw new ErrorDatos('otro', FALTA_SCRIPT_70);
          throw errorRequerimiento(error);
        }
        return data as unknown as RevisionCierreOrfeo;
      },
      async cerrarConOrfeo(lineas, motivo) {
        const { data, error } = await sb.rpc('cerrar_con_orfeo', {
          p_lineas: [...lineas] as unknown as Json,
          p_motivo: motivo.trim()
        });
        if (error) {
          if (esFuncionFaltante(error)) throw new ErrorDatos('otro', FALTA_SCRIPT_70);
          throw errorRequerimiento(error);
        }
        return data as unknown as CierreOrfeoHecho;
      },
      async solicitarRevisionOrfeo() {
        const { data, error } = await sb.rpc('solicitar_revision_orfeo');
        if (error) {
          if (esFuncionFaltante(error)) throw new ErrorDatos('otro', FALTA_SCRIPT_71);
          throw errorRequerimiento(error);
        }
        return data as unknown as SolicitudOrfeoPedida;
      },
      async ultimaSolicitudOrfeo() {
        const { data, error } = await sb
          .from('orfeo_solicitudes')
          .select('*')
          .order('id', { ascending: false })
          .limit(1);
        if (error) {
          if (faltaTabla(error)) throw new ErrorDatos('otro', FALTA_SCRIPT_71);
          throw errorRequerimiento(error);
        }
        return ((data ?? [])[0] as SolicitudOrfeo | undefined) ?? null;
      },
      async urlSoporte(path) {
        const registro = await registrarDescarga(sb, 'soportes', path);
        if (registro) throw errorDescarga(registro);
        const { data, error } = await sb.storage.from('soportes').createSignedUrl(path, 300);
        if (error) throw new ErrorDatos('otro', error.message);
        return data.signedUrl;
      }
    },
    cruces: {
      // Igual que loadCruceMeta de la 2.x: si no se pueden leer, se trabaja sin decisiones guardadas
      async temasManuales() {
        // D-04: por páginas de 1000 en el orden de la llave (única); en una sola consulta la API corta la lista
        const r: Record<string, TemaManual> = {};
        for (let desde = 0; ; desde += 1000) {
          const { data, error } = await sb
            .from('tema_manual')
            .select('row_key, tema, usuario, updated_at')
            .order('row_key')
            .range(desde, desde + 999);
          if (error) return {};
          for (const x of data ?? []) r[x.row_key] = { tema: x.tema, usuario: x.usuario, ts: x.updated_at };
          if (!data || data.length < 1000) return r;
        }
      },
      async revisiones() {
        const r: Record<string, RevisionCruce> = {};
        for (let desde = 0; ; desde += 1000) {
          const { data, error } = await sb
            .from('cruce_revision')
            .select('clave, estado, nota, usuario, updated_at')
            .order('clave')
            .range(desde, desde + 999);
          if (error) return {};
          for (const x of data ?? [])
            r[x.clave] = {
              estado: x.estado as RevisionCruce['estado'],
              nota: x.nota || '',
              usuario: x.usuario,
              ts: x.updated_at
            };
          if (!data || data.length < 1000) return r;
        }
      },
      // Quién y cuándo los pone el servidor (firmar_decision); la auditoría la lleva audit_trigger
      async guardarTema(llave, tema) {
        const { error } = tema
          ? await sb.from('tema_manual').upsert({ row_key: llave, tema }, { onConflict: 'row_key' })
          : await sb.from('tema_manual').delete().eq('row_key', llave);
        if (error) throw errorGuardar(error, 'los temas');
        // D-01: quitar una decisión que no estaba guardada es normal (0 filas); es un error solo si sigue ahí
        if (tema) return;
        const queda = await sb.from('tema_manual').select('row_key').eq('row_key', llave).limit(1);
        if (queda.error) throw errorGuardar(queda.error, 'los temas');
        if (queda.data.length) throw new ErrorDatos('sin_permiso', 'No tiene permiso para editar los temas.');
      },
      async guardarRevision(clave, estado, nota = '') {
        const { error } = estado
          ? await sb.from('cruce_revision').upsert({ clave, estado, nota }, { onConflict: 'clave' })
          : await sb.from('cruce_revision').delete().eq('clave', clave);
        if (error) throw errorGuardar(error, 'los cruces');
        if (estado) return; // D-01: igual que en guardarTema
        const queda = await sb.from('cruce_revision').select('clave').eq('clave', clave).limit(1);
        if (queda.error) throw errorGuardar(queda.error, 'los cruces');
        if (queda.data.length)
          throw new ErrorDatos('sin_permiso', 'No tiene permiso para editar los cruces.');
      }
    },
    directorio: {
      async organismos() {
        // Igual que la 2.x: la lista sale del histórico, leído por páginas de 1000 filas (solo las 2 columnas que se usan)
        const vistos = new Map<string, string>();
        for (let desde = 0; ; desde += 1000) {
          const { data, error } = await sb
            .from('historico_requerimientos')
            .select('organismo, tipo_organismo')
            .order('id')
            .range(desde, desde + 999);
          if (error) throw red();
          for (const f of data ?? [])
            if (!vistos.has(f.organismo)) vistos.set(f.organismo, f.tipo_organismo ?? '');
          if (!data || data.length < 1000) break;
        }
        return [...vistos].map(([nombre, nivel]) => ({ nombre, nivel }));
      },
      async responsables() {
        const { data, error } = await sb
          .from('directorio')
          .select('organismo, cargo, nombre, telefono, correo')
          .order('organismo');
        if (error) throw red();
        return (data ?? []).map(x => ({ ...x, correo: x.correo || '' }));
      },
      async guardar(r) {
        const { error } = await sb.from('directorio').upsert(
          sinCelularOculto({
            organismo: r.organismo,
            cargo: r.cargo,
            nombre: r.nombre,
            telefono: r.telefono,
            correo: r.correo
          }),
          { onConflict: 'organismo,cargo' }
        );
        if (error)
          throw new ErrorDatos(
            /row-level security|permission/i.test(error.message) ? 'sin_permiso' : 'otro',
            /row-level security|permission/i.test(error.message)
              ? 'No tiene permiso para editar el directorio.'
              : 'No se pudo guardar: ' + error.message
          );
      }
    }
  };
}
