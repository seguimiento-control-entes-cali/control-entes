// Implementación en memoria de los contratos para la variante de demostración (D-16): sin red y sin Supabase.
// Cuentas ficticias, una por rol; contraseña "demo". La del Super administrador pide además el código 123456,
// para poder mostrar la verificación en dos pasos.
import {
  ErrorDatos,
  type Datos,
  type Dependencia,
  type Ente,
  type InformeGenerado,
  type Perfil,
  type Sesion
} from '../contratos';
import { DEPENDENCIAS_DEMO, ENTES_DEMO } from './catalogos-semilla';
import { semillaRequerimientos } from './requerimientos-semilla';
import { semillaFormulacion, semillaPlanes, vistaPorDependencia } from './planes-semilla';
import {
  puedeEditarPlanes,
  puedeReportar,
  txt,
  type Accion,
  type Avance,
  type DatosPlanes,
  type DocumentoArchivo,
  type Hallazgo,
  type InformeAvance,
  type Plan,
  type Prorroga,
  errorMotivo,
  type Traslado
} from '../../dominio/planes';
import { requisitosProrroga } from '../../dominio/planes-norma';
import {
  MENSAJE_DEPENDENCIA_CON_ACCIONES,
  MENSAJE_DEPENDENCIA_FIJA,
  MENSAJE_SOLO_LA_DEPENDENCIA,
  enviar,
  estadoDe,
  puedeAsignarDependencia,
  puedeCompletarDependencia,
  puedeFormular,
  revisar
} from '../../dominio/formulacion';
import { errorFirmante, revisionAprobacion } from '../../dominio/planes-oficio';
import {
  bloqueosDosFirmas,
  enFirmas,
  errorOrdenador,
  exigeDosFirmas,
  puedeCargarPlanFirmado,
  rutaPlanFirmado
} from '../../dominio/plan-firmado';
import {
  contenidoNoCoincide,
  revisarDocumento,
  rutaDocumento,
  type ElementoPapelera
} from '../../dominio/planes-memoria';
import { huellaArchivo } from '../../dominio/huella-archivo';
import { fechaColombia } from '../../dominio/fechas';
import { textoCorto } from '../../dominio/actividad';
import {
  validarCorreccion,
  validarMotivoCierreOrfeo,
  validarReapertura,
  type Requerimiento
} from '../../dominio/requerimientos';
import {
  SALIDA_ORFEO,
  SIN_RADICADO,
  validarNotaLineaOrfeo,
  type CierreOrfeoHecho,
  type LineaOrfeo,
  type LineaRevisada,
  type RevisionCierreOrfeo
} from '../../dominio/cierre-orfeo';
import type { SolicitudOrfeo, SolicitudOrfeoPedida } from '../../dominio/solicitud-orfeo';
import {
  completarHistorico,
  desdeBaseDeDatos,
  fechaDeCorte,
  type RadicadoHistorico
} from '../../dominio/historico';
import type { Cuenta } from '../../dominio/cuentas';
import type { ConfiguracionGeneral } from '../../dominio/configuracion';
import { ORGANISMOS_DEMO, RESPONSABLES_DEMO } from './directorio-semilla';
import { claveOrganismo, type Responsable } from '../../dominio/directorio';
import { nuevoEvento, verificarCadena, type EventoAuditoria } from '../../dominio/auditoria';
import { diferencias, type Notificacion } from '../../dominio/actividad';
import { puedeClasificar, type RevisionCruce, type TemaManual } from '../../dominio/cruces';

export const CLAVE_DEMO = 'demo';
export const CODIGO_DEMO = '123456';

export const PERFILES_DEMO: readonly Perfil[] = [
  {
    id: 'demo-admin',
    correo: 'admin.demo@cali.gov.co',
    nombre: 'Administración (demo)',
    rol: 'admin',
    dependenciaId: null,
    activo: true
  },
  {
    id: 'demo-alcalde',
    correo: 'despacho.demo@cali.gov.co',
    nombre: 'Despacho (demo)',
    rol: 'alcalde',
    dependenciaId: 10,
    activo: true
  },
  {
    id: 'demo-ci',
    correo: 'control.interno.demo@cali.gov.co',
    nombre: 'Control Interno (demo)',
    rol: 'control_interno',
    dependenciaId: 3,
    activo: true
  },
  {
    id: 'demo-secretario',
    correo: 'secretaria.demo@cali.gov.co',
    nombre: 'Secretaría de Salud (demo)',
    rol: 'secretario',
    dependenciaId: 21,
    activo: true
  },
  {
    id: 'demo-enlace',
    correo: 'enlace.demo@cali.gov.co',
    nombre: 'Enlace de Salud (demo)',
    rol: 'enlace',
    dependenciaId: 21,
    activo: true
  }
];

const pideCodigo = (p: Perfil) => p.rol === 'admin';
/** Imagen de muestra en lugar del código QR (en la demostración no hay app autenticadora que lo lea). */
const QR_DEMO =
  'data:image/svg+xml;charset=utf-8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="#fff"/>' +
      '<text x="50" y="55" font-size="12" text-anchor="middle" fill="#333">QR de demostración</text></svg>'
  );

import plantillaOficioEjemplo from '../../../plantillas/oficio_respuesta_ejemplo.docx?inline';

/** Plantilla genérica del oficio de respuesta (viene como data URL en base64; se convierte a bytes). */
const plantillaEjemplo = () =>
  Uint8Array.from(
    (globalThis as unknown as { atob(s: string): string }).atob(plantillaOficioEjemplo.split(',')[1] ?? ''),
    (c: string) => c.charCodeAt(0)
  );

/** Mismo orden que la base (order('nombre')). */
const porNombre = (a: { nombre: string }, b: { nombre: string }) => a.nombre.localeCompare(b.nombre, 'es');

export function datosDemo(): Datos {
  let actual: { perfil: Perfil; sesion: Sesion } | null = null;
  let pendiente: Perfil | null = null;
  const accesos: Record<string, string> = {};
  const verificados = new Set<string>();
  const directorio: Responsable[] = RESPONSABLES_DEMO.map(r => ({ ...r }));
  const entes: Ente[] = ENTES_DEMO.map(e => ({ titularNombre: '', titularCargo: '', ...e }));
  const dependencias: Dependencia[] = DEPENDENCIAS_DEMO.map(d => ({
    ...d,
    secretarioNombre: '',
    correo: '',
    telefono: '',
    cargoRemitente: ''
  }));
  const plantillasSubidas = new Map<number, Uint8Array>();
  // Pista de auditoría en memoria, como la demo de la 2.x (empieza con la carga inicial)
  const auditoria: EventoAuditoria[] = [];
  // Decisiones de Cruces y temas (la 2.x las guarda en el navegador en la demo; aquí, en memoria)
  const temasMan = new Map<string, TemaManual>();
  const revisiones = new Map<string, RevisionCruce>();
  const informes: InformeGenerado[] = [];
  const notificaciones: Notificacion[] = [];
  // Requerimientos del módulo operativo (los mismos 15 de la 2.x, con fechas relativas a hoy)
  const reqs: Requerimiento[] = semillaRequerimientos(fechaColombia(new Date()));
  // «Cerrar con ORFEO» (script 70) en la demostración: se busca por id o por el radicado (la semilla no trae el ORFEO
  // de entrada del Excel); mismas revisiones que revisar_cierre_orfeo en la base, en el mismo orden.
  // Script 71: también Control Interno (el Super administrador, con su código de verificación)
  const esAdminOControlInterno = () => {
    const p = actual?.perfil;
    if (!p) return null;
    if (p.rol === 'control_interno' || (p.rol === 'admin' && actual?.sesion.nivel === 'aal2')) return p;
    return null;
  };
  const exigirAdminOrfeo = () => {
    const p = esAdminOControlInterno();
    if (!p)
      throw new ErrorDatos(
        'otro',
        'Solo el Super administrador (con su código de verificación) y Control Interno cierran requerimientos con el radicado ORFEO.'
      );
    return p;
  };
  // «Conectar con ORFEO» (script 71) en la demostración: la solicitud queda «En cola» (aquí no hay asistente que la tome)
  const solicitudesOrfeo: SolicitudOrfeo[] = [];
  const revisarOrfeoDemo = (lineas: readonly LineaOrfeo[]): RevisionCierreOrfeo => {
    exigirAdminOrfeo();
    if (lineas.length === 0)
      throw new ErrorDatos(
        'otro',
        'Pegue al menos una línea con el ORFEO de entrada y el radicado de respuesta.'
      );
    if (lineas.length > 500)
      throw new ErrorDatos('otro', 'Se pueden cerrar hasta 200 requerimientos por vez.');
    const hoy = fechaColombia(new Date());
    const vistas = new Set<string>();
    const salidas = new Set<string>();
    let validas = 0;
    let sinRad = 0;
    const revisadas = lineas.map((l, i): LineaRevisada => {
      const entrada = (l.entrada ?? '').trim();
      const salida = (l.salida ?? '').trim();
      const sin = salida.toUpperCase() === SIN_RADICADO;
      const nota = (l.nota ?? '').trim();
      const clave = (l.id ?? '').trim() || entrada.toUpperCase();
      const t = reqs.find(x =>
        l.id ? x.id === l.id.trim() : x.radicado.toUpperCase() === entrada.toUpperCase()
      );
      let estado: LineaRevisada['estado'] = 'lista';
      let detalle = '';
      if (!clave || !salida)
        [estado, detalle] = ['incompleta', 'Falta el ORFEO de entrada o el radicado de respuesta.'];
      else if (!t) [estado, detalle] = ['no_encontrado', 'No hay un requerimiento con ese ORFEO de entrada.'];
      else if (t.estado === 'cerrado') [estado, detalle] = ['ya_cerrado', 'Ya está cerrado.'];
      else if (!sin && !SALIDA_ORFEO.test(salida))
        [estado, detalle] = ['salida_mal_escrita', 'El radicado de respuesta debe tener de 10 a 20 números.'];
      else if (sin && validarNotaLineaOrfeo(nota))
        [estado, detalle] = ['nota_faltante', validarNotaLineaOrfeo(nota) ?? ''];
      else if (vistas.has(t.id))
        [estado, detalle] = ['repetido', 'Este requerimiento ya está en otra línea.'];
      else if (!sin && salidas.has(salida))
        [estado, detalle] = ['salida_repetida', 'Esa respuesta ya está en otra línea.'];
      else if (!sin && reqs.some(x => x.orfeo_salida === salida))
        [estado, detalle] = ['salida_usada', 'Ese radicado de respuesta ya cierra otro requerimiento.'];
      const fecha = l.fecha?.trim() || (estado === 'lista' ? hoy : null);
      if (estado === 'lista' && fecha && (fecha > hoy || (t && fecha < t.fecha_radicacion)))
        [estado, detalle] = [
          'fecha_invalida',
          'La fecha de respuesta no puede ser futura ni anterior a la de recibo.'
        ];
      if (estado === 'lista' && t) {
        validas++;
        vistas.add(t.id);
        if (sin) sinRad++;
        else salidas.add(salida);
      }
      return {
        linea: i + 1,
        entrada,
        salida: sin ? null : salida,
        sin_radicado: sin,
        nota: nota || null,
        fecha,
        estado,
        detalle,
        id: t?.id ?? null,
        radicado: t?.radicado ?? null,
        vigencia: t?.vigencia ?? null,
        ente: t ? (entes.find(e => e.id === t.ente_id)?.nombre ?? null) : null,
        dependencia: t ? (dependencias.find(d => d.id === t.dependencia_id)?.nombre ?? null) : null,
        asunto: t?.asunto ?? null
      };
    });
    return { revisadas: lineas.length, validas, sin_radicado: sinRad, hoy, lineas: revisadas };
  };
  const alertasLog: { requerimiento_id: string; canal: string }[] = [];
  // Planes de mejoramiento de la demostración (los mismos de la 2.x, ficticios)
  const planes = semillaPlanes(fechaColombia(new Date()));
  {
    // Script 28: plan en formulación para probar quién hace qué (aparte de la semilla que se compara con la 2.x)
    const f = semillaFormulacion(fechaColombia(new Date()));
    planes.planes.push(...f.planes);
    planes.hallazgos.push(...f.hallazgos);
    planes.acciones.push(...f.acciones);
  }
  // Archivo documental y papelera de la demostración (en memoria: el contenido solo existe durante la sesión)
  let documentos: DocumentoArchivo[] = [];
  const prorrogas: Prorroga[] = [];
  let traslados: Traslado[] = [];
  const informesAvance: InformeAvance[] = [];
  const archivos = new Map<string, ArrayBuffer>();
  type Lista = 'planes' | 'hallazgos' | 'acciones' | 'avances';
  const papelera: (ElementoPapelera & { plan_id: string; filas: [Lista, object][]; restaurado?: boolean })[] =
    [];
  /** pmDemoPapelera: cada eliminación guarda lo que se borró para poder restaurarlo. */
  function aPapelera(tipo: 'plan' | 'hall' | 'acc', id: string, motivo: string) {
    const filas: [Lista, object][] = [];
    const add = (l: Lista, f: object) => filas.push([l, { ...f }]);
    let tabla: string, desc: string, planId: string;
    if (tipo === 'plan') {
      const f = planes.planes.find(x => x.id === id);
      if (!f) return;
      [tabla, desc, planId] = ['pm_planes', f.ejercicio, id];
      add('planes', f);
      planes.hallazgos.filter(x => x.plan_id === id).forEach(x => add('hallazgos', x));
      planes.acciones.filter(x => x.plan_id === id).forEach(x => add('acciones', x));
      planes.avances.filter(x => x.plan_id === id).forEach(x => add('avances', x));
    } else if (tipo === 'hall') {
      const f = planes.hallazgos.find(x => x.id === id);
      if (!f) return;
      [tabla, desc, planId] = [
        'pm_hallazgos',
        'Hallazgo ' + f.numero + ': ' + textoCorto(f.descripcion, 140),
        f.plan_id
      ];
      add('hallazgos', f);
      planes.acciones
        .filter(x => x.hallazgo_id === id)
        .forEach(a => {
          add('acciones', a);
          planes.avances.filter(v => v.accion_id === a.id).forEach(v => add('avances', v));
        });
    } else {
      const f = planes.acciones.find(x => x.id === id);
      if (!f) return;
      [tabla, desc, planId] = ['pm_acciones', textoCorto(f.accion, 160), f.plan_id];
      add('acciones', f);
      planes.avances.filter(v => v.accion_id === id).forEach(v => add('avances', v));
    }
    papelera.push({
      audit_id: 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
      tabla,
      registro_id: id,
      plan_id: planId,
      descripcion: desc,
      eliminado_at: new Date().toISOString(),
      dependientes: filas.length - 1,
      motivo,
      motivo_por: actual?.perfil.correo ?? '',
      filas
    });
  }
  /** Script 60 en la demostración: el motivo de una eliminación es obligatorio, como en la base. */
  const motivoValido = (motivo: string | undefined) => {
    const err = errorMotivo(motivo ?? '');
    if (err) throw new ErrorDatos('otro', err);
    return (motivo ?? '').trim();
  };
  /** Correo de quien edita planes (Super administrador o Control Interno); si no, el error indicado. */
  const editorPlanes = (mensaje: string) => {
    const p = actual?.perfil;
    if (!p || !puedeEditarPlanes(p.rol)) throw new ErrorDatos('sin_permiso', mensaje);
    return p.correo;
  };
  // Script 28 (quién hace qué): la dependencia formula lo suyo; Control Interno no formula, solo observa.
  const CI_ACCION = [
    'obs_ci',
    'obs_ci_estado',
    'obs_ci_at',
    'cal_cumplimiento',
    'cal_efectividad',
    'dependencia_id',
    'daci_verificacion',
    'daci_fecha',
    'daci_observacion',
    'daci_por'
  ];
  const CAUSA = ['causa_metodo', 'causa_raiz', 'causa_documento', 'causa_detalle'];
  const cambia = (antes: Record<string, unknown> | undefined, o: Record<string, unknown>, k: string) =>
    k in o && JSON.stringify(o[k] ?? null) !== JSON.stringify(antes?.[k] ?? null);
  // Scripts 39 y 40 (alinear permisos de planes): la demo aplica las mismas reglas que la base para el Super administrador
  // y Control Interno, con los mismos textos (H1, H3-A, H5, H13 y §2.3 del plan docs/datic/PLAN_ALINEAR_PERMISOS_PLANES.md).
  const COLUMNAS_FORMULACION = [
    'formulacion_estado',
    'formulacion_obs',
    'formulacion_enviado_por',
    'formulacion_enviado_at',
    'formulacion_enviado_uid',
    'formulacion_revisado_por',
    'formulacion_revisado_at',
    'sia_cargado_at'
  ];
  // De la acción: lo de seguimiento (Control Interno) y el avance validado no cuentan como «formulación» (script 40)
  const SEGUIMIENTO_ACCION = [...CI_ACCION, 'avance', 'fecha_corte', 'updated_at'];
  const hallazgoDe = (hid: unknown) => planes.hallazgos.find(h => h.id === hid);
  /** H8 (script 39): quién cargó el informe y cuándo, sin ningún correo (igual que pm_buscar_informe y pm_importar). */
  const quienCargo = (x: Plan): string => {
    const correo = (x as { creado_por?: string }).creado_por;
    const cuenta = PERFILES_DEMO.find(q => q.correo === correo);
    const que = !correo
      ? 'Control Interno'
      : !cuenta
        ? 'otra cuenta'
        : cuenta.rol === 'admin'
          ? 'el Super administrador'
          : cuenta.rol === 'control_interno'
            ? 'Control Interno'
            : (DEPENDENCIAS_DEMO.find(d => d.id === cuenta.dependenciaId)?.nombre ?? 'otra cuenta');
    const [anio, mes, dia] = String((x as { created_at?: string }).created_at || x.fecha_suscripcion || '')
      .slice(0, 10)
      .split('-');
    return anio && mes && dia ? `${que} el ${dia}/${mes}/${anio}` : que;
  };
  /** §2.3 (decisión de Erika, 5-dic-2026): el análisis de causa y las acciones los formula solo la dependencia; el Super administrador no los cambia en ningún estado (igual que pm_hallazgos_rol_guard y pm_acciones_rol_guard del script 40). */
  const formulaSoloLaDependencia = (que: 'causa' | 'acciones'): never => {
    throw new ErrorDatos(
      'sin_permiso',
      que === 'causa'
        ? 'El análisis de causa lo formula la dependencia; Control Interno lo valida o lo devuelve'
        : 'Las acciones las formula la dependencia; Control Interno las valida o las devuelve'
    );
  };
  const reglasDeLaBase = (
    tipo: string,
    o: Record<string, unknown>,
    id: string | null | undefined,
    p: Perfil
  ) => {
    if (tipo === 'plan') {
      if (!id && (o.estado ?? 'en_ejecucion') === 'en_ejecucion')
        throw new ErrorDatos(
          'otro',
          'Un plan nuevo empieza en formulación. Para registrar un plan ya suscrito use «Importar Excel».'
        );
      const plan = id ? planes.planes.find(x => x.id === id) : undefined;
      // Script 60: cerrar pide el motivo; quién y cuándo los anota la base (aquí, la demostración); reabrir los vacía
      delete o.cierre_por;
      delete o.cierre_por_email;
      delete o.cierre_at;
      if (o.estado === 'cerrado' && plan?.estado !== 'cerrado') {
        const err = errorMotivo(String(o.cierre_motivo ?? ''));
        if (err) throw new ErrorDatos('otro', err.replace('el motivo', 'el motivo del cierre del plan'));
        Object.assign(o, {
          cierre_motivo: String(o.cierre_motivo).trim(),
          cierre_por_email: p.correo,
          cierre_at: new Date().toISOString()
        });
      } else if (o.estado && o.estado !== 'cerrado')
        Object.assign(o, { cierre_motivo: null, cierre_por_email: null, cierre_at: null });
      else delete o.cierre_motivo;
      if (plan && o.estado === 'en_ejecucion' && plan.estado !== 'en_ejecucion') {
        const { bloqueos } = revisionAprobacion(plan, { ...planes, v28: true } as unknown as DatosPlanes);
        if (bloqueos.length) throw new ErrorDatos('otro', bloqueos[0] as string);
        // Script 43: nombre y cargo de quien firmó (después de H1, como la base)
        const errF = errorFirmante(
          String(o.suscrito_nombre ?? plan.suscrito_nombre ?? ''),
          String(o.suscrito_cargo ?? plan.suscrito_cargo ?? '')
        );
        if (errF) throw new ErrorDatos('otro', errF);
        // Script 51: un PM_01 que pasa de formulación a ejecución pide el ordenador del gasto y el plan firmado
        if (plan.estado === 'formulacion') {
          const b = bloqueosDosFirmas({ ...plan, ...o } as Plan, { documentos, v51: true });
          if (b.length) throw new ErrorDatos('otro', b[0] as string);
        }
      }
    }
    if (tipo === 'hall') {
      const antes = id ? (hallazgoDe(id) as unknown as Record<string, unknown> | undefined) : undefined;
      if (!id) {
        // Un hallazgo nuevo empieza en borrador, sin validar (también el que agrega el Super administrador)
        Object.assign(o, {
          formulacion_estado: 'borrador',
          formulacion_obs: '',
          formulacion_enviado_por: '',
          formulacion_enviado_at: null,
          formulacion_enviado_uid: null,
          formulacion_revisado_por: '',
          formulacion_revisado_at: null,
          sia_cargado_at: null
        });
        // El hallazgo que agrega el Super administrador nace con la causa vacía: la formula la dependencia (script 40)
        if (p.rol === 'admin')
          Object.assign(o, { causa_metodo: '', causa_raiz: '', causa_documento: '', causa_detalle: {} });
      } else {
        if (COLUMNAS_FORMULACION.some(k => cambia(antes, o, k)))
          throw new ErrorDatos(
            'sin_permiso',
            'El estado de la formulación cambia al enviarla, validarla o devolverla'
          );
        if (p.rol === 'admin' && CAUSA.some(k => cambia(antes, o, k))) formulaSoloLaDependencia('causa');
        // Script 50 (A-1): la dependencia se asigna con el hallazgo en borrador o devuelto
        const h = hallazgoDe(id);
        if (cambia(antes, o, 'dependencia_id') && !puedeAsignarDependencia(h, p.rol)) {
          // Script 55: en un hallazgo validado solo se completa la que falta, sin cambiar nada más
          if (!h || !puedeCompletarDependencia(h, p.rol))
            throw new ErrorDatos('otro', MENSAJE_DEPENDENCIA_FIJA);
          if (Object.keys(o).some(k => k !== 'dependencia_id' && cambia(antes, o, k)))
            throw new ErrorDatos('otro', MENSAJE_SOLO_LA_DEPENDENCIA);
          const suyas = planes.acciones.filter(a => a.hallazgo_id === id);
          if (suyas.length && !suyas.some(a => a.dependencia_id === o.dependencia_id))
            throw new ErrorDatos('otro', MENSAJE_DEPENDENCIA_CON_ACCIONES);
        }
      }
    }
    if (tipo === 'acc' && p.rol === 'admin') {
      const antes = id
        ? (planes.acciones.find(a => a.id === id) as unknown as Record<string, unknown>)
        : undefined;
      const hid = id ? antes?.hallazgo_id : o.hallazgo_id;
      const cambios = id
        ? Object.keys(o).filter(k => !SEGUIMIENTO_ACCION.includes(k) && cambia(antes, o, k))
        : ['nueva'];
      if (cambios.length && hallazgoDe(hid)) formulaSoloLaDependencia('acciones');
    }
  };
  const guardadoPermitido = (tipo: string, o: Record<string, unknown>, id?: string | null) => {
    const p = actual?.perfil;
    if (!p) throw new ErrorDatos('sin_permiso', 'Inicia sesión');
    const hallDe = (hid: unknown) => planes.hallazgos.find(h => h.id === hid);
    if (p.rol === 'admin') {
      reglasDeLaBase(tipo, o, id, p);
      return p.correo;
    }
    if (p.rol === 'control_interno') {
      reglasDeLaBase(tipo, o, id, p);
      if (tipo === 'acc') {
        if (!id)
          throw new ErrorDatos(
            'sin_permiso',
            'Las acciones las formula la dependencia; Control Interno las valida o las devuelve'
          );
        const antes = planes.acciones.find(a => a.id === id) as unknown as
          | Record<string, unknown>
          | undefined;
        const otros = Object.keys(o).filter(k => !CI_ACCION.includes(k) && cambia(antes, o, k));
        if (otros.length)
          throw new ErrorDatos(
            'sin_permiso',
            'Control Interno no modifica la acción: déjelo en la observación'
          );
      }
      if (tipo === 'hall' && id) {
        const antes = hallDe(id) as unknown as Record<string, unknown> | undefined;
        if (CAUSA.some(k => cambia(antes, o, k)))
          throw new ErrorDatos(
            'sin_permiso',
            'El análisis de causa lo formula la dependencia; Control Interno lo valida o lo devuelve'
          );
      }
      return p.correo;
    }
    if (['secretario', 'enlace'].includes(p.rol)) {
      // Como en la base (script 28): la evaluación de la Contraloría la registra Control Interno
      const EVAL = ['eval_cgsc', 'eval_cgsc_obs', 'eval_cgsc_fecha', 'puntaje_cgsc'];
      const antesEval = (tipo === 'hall' ? hallDe(id) : planes.planes.find(x => x.id === id)) as unknown as
        | Record<string, unknown>
        | undefined;
      // Script 31: la verificación del DACI la registra Control Interno
      const DACI = ['daci_verificacion', 'daci_fecha', 'daci_observacion', 'daci_por'];
      if (
        tipo === 'acc' &&
        DACI.some(k =>
          cambia(
            planes.acciones.find(a => a.id === id) as unknown as Record<string, unknown> | undefined,
            o,
            k
          )
        )
      )
        throw new ErrorDatos('sin_permiso', 'La verificación de las metas la registra Control Interno');
      if ((tipo === 'hall' || tipo === 'plan') && EVAL.some(k => cambia(antesEval, o, k)))
        throw new ErrorDatos('sin_permiso', 'La evaluación de la Contraloría la registra Control Interno');
      // Script 50 (A-1): la dependencia no cambia a quién le corresponde el hallazgo
      if (
        tipo === 'hall' &&
        id &&
        cambia(hallDe(id) as unknown as Record<string, unknown> | undefined, o, 'dependencia_id')
      )
        throw new ErrorDatos('otro', MENSAJE_DEPENDENCIA_FIJA);
      const h =
        tipo === 'hall'
          ? id
            ? hallDe(id)
            : (o as never)
          : tipo === 'acc'
            ? hallDe(o.hallazgo_id ?? planes.acciones.find(a => a.id === id)?.hallazgo_id)
            : null;
      // Script 39 (H5): la dependencia no crea planes ni hallazgos a mano; los carga Control Interno o ella los trae con
      // «Importar Excel» (que es una función del módulo)
      if ((tipo === 'plan' || tipo === 'hall') && !id)
        throw new ErrorDatos(
          'sin_permiso',
          'La dependencia no crea planes ni hallazgos a mano: los carga Control Interno o se importan desde el archivo'
        );
      if ((tipo === 'hall' || tipo === 'acc') && h && puedeFormular(h, p.rol, p.dependenciaId)) {
        if (tipo === 'acc' && String(o.dependencia_id ?? p.dependenciaId) !== String(p.dependenciaId))
          throw new ErrorDatos('sin_permiso', 'Solo formula acciones de su dependencia');
        return p.correo;
      }
      throw new ErrorDatos(
        'sin_permiso',
        'Solo puede formular los hallazgos de su dependencia mientras no estén enviados o validados'
      );
    }
    throw new ErrorDatos('sin_permiso', 'Tu rol no puede modificar planes de mejoramiento');
  };
  // pmRevisar de la 2.x: al validar, la acción toma el último avance validado (por corte y por revisión)
  async function revisarDemo(id: string, estado: 'validado' | 'devuelto', obs: string) {
    const usuario = editorPlanes('Solo el Super administrador o Control Interno validan avances');
    const v = planes.avances.find(x => x.id === id);
    if (!v) throw new ErrorDatos('otro', 'El avance no existe');
    if (v.estado !== 'reportado') throw new ErrorDatos('otro', 'Este avance ya fue revisado');
    // Script 40 (H3-A): un avance no lo valida quien lo reportó
    if (v.reportado_por && v.reportado_por === actual?.perfil.id)
      throw new ErrorDatos('otro', 'Un avance no lo valida quien lo reportó');
    if (estado === 'devuelto' && txt(obs).length < 5)
      throw new ErrorDatos('otro', 'Indica a la dependencia por qué se devuelve el avance');
    const antes = { ...v };
    Object.assign(v, {
      estado,
      observacion: txt(obs),
      revisado_email: usuario,
      revisado_at: new Date().toISOString()
    });
    auditar('pm_avances', 'UPDATE', id, v, usuario, diferencias(antes, { ...v }));
    if (estado === 'validado') {
      const a = planes.acciones.find(x => x.id === v.accion_id);
      const ultimoValidado = planes.avances
        .filter(x => x.accion_id === v.accion_id && x.estado === 'validado')
        .sort(
          (x, y) =>
            String(y.fecha_corte).localeCompare(String(x.fecha_corte)) ||
            String(y.revisado_at).localeCompare(String(x.revisado_at))
        )[0];
      if (a && ultimoValidado) {
        const ant = { ...a };
        a.avance = ultimoValidado.cantidad;
        a.fecha_corte = ultimoValidado.fecha_corte;
        auditar('pm_acciones', 'UPDATE', a.id, a, usuario, diferencias(ant, { ...a }));
      }
    }
  }
  // Histórico después de cargar un Excel en la demostración (si no, el de ejemplo)
  let historicoCargado: { filas: RadicadoHistorico[]; corte: string } | null = null;
  // Configuración de la demostración (en memoria; el semáforo la usa al momento)
  const config: ConfiguracionGeneral = {
    dias_rojo: 5,
    correo_disciplinario: '',
    resumen_activo: false,
    resumen_ultimo: null,
    resumen_ultimo_detalle: '',
    avisos_activo: false,
    avisos_copia_correo: '',
    avisos_ultimo: null,
    avisos_ultimo_detalle: '',
    // Script 66: aviso de vencimiento de requerimientos, apagado y sin correo de Control Interno
    avisos_req_activo: false,
    avisos_req_copia_ci: '',
    avisos_req_ultimo: null,
    avisos_req_ultimo_detalle: '',
    avisos_req_a_dependencias: false,
    // Script 43: firmante por defecto de los planes (nombre ficticio en la demostración)
    firmante_planes_nombre: 'Nombre Ficticio del Alcalde',
    firmante_planes_cargo: 'Alcalde Distrital de Santiago de Cali'
  };
  const soloEnDemo = (que: string) => new ErrorDatos('otro', 'En modo demostración ' + que);
  // Cuentas de la pantalla Cuentas y roles (copia editable; el ingreso de la demo sigue usando PERFILES_DEMO)
  const cuentas: Cuenta[] = PERFILES_DEMO.map(x => ({
    id: x.id,
    email: x.correo,
    nombre: x.nombre,
    rol: x.rol,
    dependencia_id: x.dependenciaId,
    activo: x.activo
  }));
  const auditar = (
    tabla: string,
    accion: string,
    registro: string,
    payload: unknown,
    usuario: string,
    cambios?: unknown
  ) =>
    auditoria.push(
      nuevoEvento(auditoria, {
        tabla,
        accion,
        registro_id: registro,
        usuario,
        payload: JSON.parse(JSON.stringify(payload)),
        cambios: cambios ?? {},
        created_at: new Date().toISOString()
      })
    );
  auditar('requerimientos', 'INSERT', 'seed', { nota: 'Carga inicial de demostración' }, 'sistema');
  function permisoCruces(): string {
    if (!actual || !puedeClasificar(actual.perfil.rol))
      throw new ErrorDatos(
        'sin_permiso',
        'Solo el Super administrador, el Despacho y Control Interno pueden clasificar temas y revisar cruces.'
      );
    return actual.perfil.correo;
  }
  // Igual que saveCatalog de la 2.x en la demo: actualiza o agrega con el id siguiente, y lo deja en la auditoría
  function guardarEnCatalogo<T extends { id: number }>(
    tabla: 'entes' | 'dependencias',
    lista: T[],
    o: Omit<T, 'id'> & { id?: number }
  ) {
    if (!actual || actual.perfil.rol !== 'admin')
      throw new ErrorDatos('sin_permiso', 'Solo el Super administrador puede editar los catálogos.');
    const i = o.id === undefined ? -1 : lista.findIndex(x => x.id === o.id);
    if (i >= 0) {
      const antes = { ...lista[i] } as T;
      lista[i] = { ...lista[i], ...o } as T;
      auditar(
        tabla,
        'UPDATE',
        String(o.id),
        o,
        actual.perfil.correo,
        diferencias({ ...antes }, { ...lista[i] })
      );
    } else {
      const nuevo = { ...o, id: Math.max(0, ...lista.map(x => x.id)) + 1 } as T;
      lista.push(nuevo);
      auditar(tabla, 'INSERT', String(nuevo.id), nuevo, actual.perfil.correo, {});
    }
  }

  return {
    auth: {
      async ingresar(correo, clave) {
        const perfil = PERFILES_DEMO.find(p => p.correo === correo.trim().toLowerCase());
        // Cuenta real escrita en la app de prueba: se explica (24-nov-2026, la responsable se confundió de app)
        if (!perfil)
          throw new ErrorDatos(
            'credenciales',
            'Esta es la APP DE PRUEBA: su cuenta real no funciona aquí. Use un usuario de prueba de la lista (contraseña «demo») o entre a la aplicación real.'
          );
        if (clave !== CLAVE_DEMO)
          throw new ErrorDatos(
            'credenciales',
            'En la app de prueba la contraseña de todos los usuarios es «demo».'
          );
        if (pideCodigo(perfil)) {
          pendiente = perfil;
          return { tipo: 'requiere_codigo' };
        }
        actual = { perfil, sesion: { usuarioId: perfil.id, correo: perfil.correo, nivel: 'aal1' } };
        return { tipo: 'listo', sesion: actual.sesion };
      },
      async verificarCodigo(codigo) {
        if (!pendiente) throw new ErrorDatos('otro', 'Primero ingrese con su correo y contraseña.');
        if (codigo.replace(/\D/g, '') !== CODIGO_DEMO)
          throw new ErrorDatos('codigo', 'El código no es correcto o ya cambió. Escriba el código actual.');
        actual = {
          perfil: pendiente,
          sesion: { usuarioId: pendiente.id, correo: pendiente.correo, nivel: 'aal2' }
        };
        pendiente = null;
        return actual.sesion;
      },
      async sesionActual() {
        return actual?.sesion ?? null;
      },
      async salir() {
        actual = null;
        pendiente = null;
      },
      async recuperarClave() {
        // En la demostración no se envían correos.
      },
      async cambiarClave() {
        if (!actual) throw new ErrorDatos('otro', 'Primero ingrese con su correo y contraseña.');
        // En la demostración la contraseña no cambia (siempre es "demo").
      },
      async debeCambiarClave() {
        return false;
      },
      async confirmarEnlace() {
        throw new ErrorDatos(
          'otro',
          'En la demostración no hay correos de invitación: ingrese con la contraseña «demo».'
        );
      },
      async tieneVerificacion() {
        return !!actual && (pideCodigo(actual.perfil) || verificados.has(actual.perfil.id));
      },
      async iniciarVerificacion() {
        if (!actual) throw new ErrorDatos('otro', 'Primero ingrese con su correo y contraseña.');
        return { factorId: 'demo-factor-' + actual.perfil.id, qr: QR_DEMO, secreto: 'DEMO DEMO DEMO DEMO' };
      },
      async confirmarVerificacion(factorId, codigo) {
        if (codigo.replace(/\D/g, '') !== CODIGO_DEMO)
          throw new ErrorDatos(
            'codigo',
            'El código no es correcto o ya cambió. Escriba el código actual de la app.'
          );
        verificados.add(factorId.replace('demo-factor-', ''));
      },
      // En la demostración no hay celulares reales (Mi cuenta lo indica)
      async celularesVerificados() {
        return [];
      },
      async quitarCelular() {},
      async cancelarVerificacion() {
        // Nada que deshacer en la demostración.
      }
    },
    identidad: {
      async miPerfil() {
        return actual?.perfil ?? null;
      },
      async registrarAcceso() {
        if (actual) accesos[actual.perfil.id] = new Date().toISOString();
      }
    },
    catalogos: {
      async entes() {
        return entes.map(e => ({ ...e })).sort(porNombre);
      },
      async dependencias() {
        return dependencias.map(d => ({ ...d })).sort(porNombre);
      },
      async configuracion() {
        return { diasRojo: config.dias_rojo || 5, correoDisciplinario: config.correo_disciplinario };
      },
      async guardarEnte(e) {
        guardarEnCatalogo('entes', entes, e);
      },
      async guardarDependencia(d) {
        guardarEnCatalogo('dependencias', dependencias, d);
      },
      // En la demostración todas las dependencias usan la plantilla genérica de ejemplo (sin logos ni datos
      // reales); la que se suba reemplaza la de esa dependencia mientras dure la sesión.
      async plantillaOficio(dependenciaId) {
        return plantillasSubidas.get(dependenciaId) ?? plantillaEjemplo();
      },
      async subirPlantillaOficio(dependenciaId, archivo) {
        plantillasSubidas.set(dependenciaId, new Uint8Array(await archivo.arrayBuffer()));
      },
      async dependenciasConPlantilla() {
        return dependencias.map(d => d.id);
      }
    },
    actividad: {
      async perfiles() {
        return PERFILES_DEMO.map(p => ({
          id: p.id,
          email: p.correo,
          rol: p.rol,
          dependencia_id: p.dependenciaId,
          activo: p.activo
        }));
      },
      async ultimosAccesos() {
        return { ...accesos };
      },
      async notificaciones() {
        return notificaciones.map(n => ({ ...n }));
      },
      async registrarNotificacion(n) {
        // Igual que la 2.x en la demo: se guarda (máximo 300) y queda en la auditoría
        const usuario = actual?.perfil.correo ?? '';
        notificaciones.unshift({ ...n, ts: new Date().toISOString(), usuario });
        notificaciones.splice(300);
        auditar(
          'notificaciones',
          'INSERT',
          String(notificaciones.length),
          { organismo: n.org, destinatario: n.nombre ?? '', plantilla: n.tpl, n_items: n.n },
          usuario
        );
      },
      async informes() {
        return informes.map(i => ({ ...i }));
      },
      async registrarInforme(e) {
        // Igual que la 2.x en la demo: se guarda y queda en la auditoría
        const usuario = actual?.perfil.correo ?? '';
        informes.unshift({
          ts: new Date().toISOString(),
          usuario,
          alcance: e.alcance,
          vigencias: e.vigencias,
          n: e.n,
          huella: e.huella
        });
        informes.splice(100);
        auditar(
          'informes',
          'INSERT',
          String(informes.length),
          { alcance: e.alcance, vigencias: e.vigencias, huella: e.huella },
          usuario
        );
      }
    },
    auditoria: {
      async eventos() {
        return auditoria.slice().reverse().slice(0, 300);
      },
      async verificar() {
        return verificarCadena(auditoria);
      },
      async simularManipulacion() {
        const e = auditoria[1];
        if (!e) return false;
        (e.payload as Record<string, unknown>).asunto = 'ALTERADO';
        (e.payload as Record<string, unknown>).manipulado = true;
        return true;
      }
    },
    historico: {
      async radicados() {
        // El histórico de ejemplo (datos/demo/historico.json, ficticio) se carga aparte, solo cuando se abre
        const base = historicoCargado
          ? { filas: historicoCargado.filas.map(r => ({ ...r })), corte: historicoCargado.corte }
          : (await import('./historico-demo')).radicadosDemo();
        // Como la base: lo registrado en la app entra en el histórico y los abiertos se calculan a hoy (completarHistorico)
        const visibles = reqs.filter(
          r =>
            !actual?.perfil ||
            !['secretario', 'enlace'].includes(actual.perfil.rol) ||
            r.dependencia_id === actual.perfil.dependenciaId
        );
        return completarHistorico(
          base,
          visibles.map(r => ({
            radicado: r.radicado,
            vigencia: r.vigencia,
            ente: entes.find(e => e.id === r.ente_id)?.nombre ?? null,
            dependencia: dependencias.find(d => d.id === r.dependencia_id)?.nombre ?? null,
            asunto: r.asunto,
            fecha_radicacion: r.fecha_radicacion,
            fecha_limite: r.fecha_limite,
            estado: r.estado,
            fecha_cierre: r.fecha_cierre ? String(r.fecha_cierre).slice(0, 10) : null,
            orfeo_salida: r.orfeo_salida ?? null
          })),
          fechaColombia(new Date())
        );
      },
      // ceAplicarEnMemoria de la 2.x: en la demostración la carga solo cambia los datos de este navegador
      async cargarVigencias(c) {
        const p = actual?.perfil;
        if (!p || p.rol !== 'admin')
          throw new ErrorDatos('sin_permiso', 'Solo el Super administrador carga el Excel de control');
        const { radicadosDemo } = await import('./historico-demo');
        const actualH = historicoCargado ?? (await radicadosDemo());
        const otras = actualH.filas.filter(r => !c.vigencias.includes(r.v));
        const nuevas = desdeBaseDeDatos(c.filas).filas;
        const filas = otras.concat(nuevas).map((r, i) => ({ ...r, i }));
        historicoCargado = { filas, corte: fechaDeCorte(filas) };
        auditar(
          'historico_cargas',
          'INSERT',
          String(Date.now()),
          { vigencias: c.vigencias, archivos: c.archivos, registros: c.filas.length },
          p.correo
        );
        return { registros: c.filas.length, demo: true };
      }
    },
    planes: {
      async datos() {
        const p = actual?.perfil;
        // pmDemoView de la 2.x: secretario y enlace solo ven lo de su dependencia y no ven traslados
        if (p && ['secretario', 'enlace'].includes(p.rol)) {
          const vista = vistaPorDependencia(planes, p.dependenciaId);
          // Script 28: también los planes que la dependencia creó (carga del informe), aunque aún no tengan hallazgos
          for (const x of planes.planes)
            if (
              (x as { creado_por?: string }).creado_por === p.correo &&
              !vista.planes.some(v => v.id === x.id)
            )
              vista.planes.push(x);
          return {
            ...JSON.parse(JSON.stringify(vista)),
            traslados: [],
            v19: true,
            v20: true,
            v28: true,
            v31: true,
            v43: true,
            v51: true,
            v60: true,
            prorrogas: [],
            informes: [],
            // Script 29: la dependencia ve los documentos que ella misma subió
            documentos: JSON.parse(
              JSON.stringify(documentos.filter(x => x.subido_email === p.correo))
            ) as DocumentoArchivo[]
          };
        }
        return {
          ...JSON.parse(JSON.stringify(planes)),
          traslados: JSON.parse(JSON.stringify(traslados)) as Traslado[],
          v19: true,
          v20: true,
          v28: true,
          v31: true,
          v43: true,
          v51: true,
          v60: true,
          prorrogas: JSON.parse(JSON.stringify(prorrogas)) as Prorroga[],
          informes: JSON.parse(JSON.stringify(informesAvance)) as InformeAvance[],
          documentos: JSON.parse(JSON.stringify(documentos)) as DocumentoArchivo[]
        };
      },
      // pmSave de la 2.x en la demostración
      async guardar(tipo, o, id) {
        const usuario = guardadoPermitido(tipo, o, id);
        const lista = (tipo === 'plan'
          ? planes.planes
          : tipo === 'hall'
            ? planes.hallazgos
            : tipo === 'pror'
              ? prorrogas
              : tipo === 'inf'
                ? informesAvance
                : tipo === 'tras'
                  ? traslados
                  : planes.acciones) as unknown as Record<string, unknown>[];
        if (
          tipo === 'hall' &&
          planes.hallazgos.some(h => h.plan_id === o.plan_id && h.numero === o.numero && h.id !== id)
        )
          throw new ErrorDatos(
            'otro',
            'Ya existe un hallazgo con el número ' + String(o.numero) + ' en este plan'
          );
        const tabla = (
          {
            plan: 'pm_planes',
            hall: 'pm_hallazgos',
            acc: 'pm_acciones',
            pror: 'pm_prorrogas',
            inf: 'pm_informes_avance',
            tras: 'pm_traslados'
          } as const
        )[tipo];
        if (tipo === 'pror') {
          const o2 = o as Partial<Prorroga>;
          const dup = prorrogas.some(
            x =>
              x.estado !== 'negada' &&
              x.tipo === o2.tipo &&
              (o2.tipo === 'accion'
                ? x.accion_id === o2.accion_id
                : x.plan_id === o2.plan_id && (o2.tipo !== 'informe' || x.corte === o2.corte))
          );
          if (dup)
            throw new ErrorDatos('otro', 'Ya existe una prórroga para este caso: solo se permite una vez');
        }
        if (id) {
          const t = lista.find(x => x.id === id);
          if (!t) throw new ErrorDatos('otro', 'El registro no existe');
          const antes = { ...t };
          Object.assign(t, o);
          auditar(tabla, 'UPDATE', id, t, usuario, diferencias(antes, { ...t }));
          return id;
        }
        const nuevo: Record<string, unknown> = {
          ...o,
          id: tipo[0] + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
          created_at: new Date().toISOString()
        };
        if (tipo === 'acc') Object.assign(nuevo, { avance: 0, fecha_corte: null });
        lista.push(nuevo);
        auditar(tabla, 'INSERT', String(nuevo.id), nuevo, usuario);
        return String(nuevo.id);
      },
      async eliminar(tipo, id, motivo) {
        // Script 39 (H4): Control Interno no elimina acciones (las formula la dependencia; con su hallazgo se van al borrar el hallazgo)
        if (tipo === 'acc' && actual?.perfil.rol === 'control_interno')
          throw new ErrorDatos(
            'sin_permiso',
            'Las acciones las formula la dependencia; Control Interno no las elimina'
          );
        // Script 28: la dependencia puede quitar una acción de su hallazgo mientras lo formula
        const usuario =
          tipo === 'acc' ? guardadoPermitido('acc', {}, id) : editorPlanes('Tu rol no puede eliminar');
        // Script 40 (§2.3): el Super administrador no borra acciones; las formula la dependencia
        if (tipo === 'acc' && actual?.perfil.rol === 'admin') {
          const ac = planes.acciones.find(x => x.id === id);
          if (ac && hallazgoDe(ac.hallazgo_id)) formulaSoloLaDependencia('acciones');
        }
        if (tipo === 'tras') {
          traslados = traslados.filter(t => t.id !== id);
          auditar('pm_traslados', 'DELETE', id, { id }, usuario);
          return;
        }
        const accIds =
          tipo === 'acc' ? [id] : planes.acciones.filter(a => a.hallazgo_id === id).map(a => a.id);
        if (planes.avances.some(v => accIds.includes(v.accion_id)))
          throw new ErrorDatos(
            'otro',
            tipo === 'acc'
              ? 'La acción tiene avances reportados: no se puede eliminar'
              : 'El hallazgo tiene acciones con avances reportados: no se puede eliminar'
          );
        aPapelera(tipo, id, motivoValido(motivo));
        if (tipo === 'hall') {
          planes.acciones = planes.acciones.filter(a => a.hallazgo_id !== id);
          planes.hallazgos = planes.hallazgos.filter(h => h.id !== id);
        } else planes.acciones = planes.acciones.filter(a => a.id !== id);
        auditar(tipo === 'acc' ? 'pm_acciones' : 'pm_hallazgos', 'DELETE', id, { id }, usuario);
      },
      async eliminarPlan(id, motivo) {
        const usuario = editorPlanes('Solo el Super administrador o Control Interno eliminan planes');
        if (planes.avances.some(v => v.plan_id === id && !/^Importado del archivo/.test(v.observacion || '')))
          throw new ErrorDatos(
            'otro',
            'El plan tiene avances reportados por las dependencias: no se puede eliminar'
          );
        // Como la base (60: pm_borrado_guard): primero las reglas del 13, después el motivo
        aPapelera('plan', id, motivoValido(motivo));
        planes.avances = planes.avances.filter(v => v.plan_id !== id);
        planes.acciones = planes.acciones.filter(a => a.plan_id !== id);
        planes.hallazgos = planes.hallazgos.filter(h => h.plan_id !== id);
        planes.planes = planes.planes.filter(p => p.id !== id);
        auditar('pm_planes', 'DELETE', id, { id }, usuario);
      },
      // pmReportar de la 2.x en la demostración
      async reportar(a0, o, archivo) {
        const p = actual?.perfil;
        const a = planes.acciones.find(x => x.id === a0.id);
        if (p && a && ['admin', 'control_interno'].includes(p.rol))
          throw new ErrorDatos(
            'sin_permiso',
            'Los avances los reporta la dependencia responsable; Control Interno los valida'
          );
        if (!p || !a || !puedeReportar(a, p.rol, p.dependenciaId))
          throw new ErrorDatos(
            'sin_permiso',
            'Solo puedes reportar avances de las acciones de tu dependencia'
          );
        // Script 39 (H2): el plan debe estar suscrito y el hallazgo validado por Control Interno
        if (planes.planes.find(x => x.id === a.plan_id)?.estado === 'formulacion')
          throw new ErrorDatos(
            'otro',
            'El plan aún no está suscrito: los avances se reportan cuando esté en ejecución'
          );
        const hall = planes.hallazgos.find(x => x.id === a.hallazgo_id);
        if (hall && estadoDe(hall) !== 'validado')
          throw new ErrorDatos(
            'otro',
            'Podrá reportar avances cuando Control Interno valide la formulación de este hallazgo'
          );
        if (planes.avances.some(v => v.accion_id === a.id && v.estado === 'reportado'))
          throw new ErrorDatos('otro', 'Esta acción ya tiene un avance pendiente de validar');
        const hash = archivo ? await huellaArchivo(archivo) : null;
        const v: Avance = {
          id: 'v' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
          accion_id: a.id,
          plan_id: a.plan_id,
          dependencia_id: a.dependencia_id,
          fecha_corte: o.fecha_corte,
          cantidad: o.cantidad,
          descripcion: o.descripcion,
          radicado_orfeo: o.radicado_orfeo || '',
          soporte_path: archivo ? (archivo.name ?? 'soporte.pdf') : null,
          soporte_hash: hash,
          estado: 'reportado',
          observacion: '',
          reportado_email: p.correo,
          reportado_por: p.id,
          revisado_email: '',
          revisado_at: null,
          created_at: new Date().toISOString()
        };
        planes.avances.push(v);
        auditar('pm_avances', 'INSERT', v.id, v, p.correo);
        return { hash };
      },
      async revisar(id, estado, obs) {
        await revisarDemo(id, estado, obs);
      },
      async enviarFormulacion(hid) {
        const p = actual?.perfil;
        const h = planes.hallazgos.find(x => x.id === hid);
        if (!p || !h) throw new ErrorDatos('otro', 'Hallazgo no encontrado');
        // Como pm_enviar_formulacion: la dependencia responsable (en borrador o devuelto) o el Super administrador
        if (p.rol !== 'admin' && !puedeFormular(h, p.rol, p.dependenciaId))
          throw new ErrorDatos(
            'sin_permiso',
            'Solo la dependencia responsable del hallazgo envía su formulación'
          );
        try {
          const antes = { ...h };
          Object.assign(h, enviar(h, planes.acciones, p.correo, new Date().toISOString(), p.id));
          auditar('pm_hallazgos', 'UPDATE', h.id, h, p.correo, diferencias(antes, { ...h }));
        } catch (e) {
          throw new ErrorDatos('otro', (e as Error).message);
        }
      },
      async revisarFormulacion(hid, estado, obs) {
        const p = actual?.perfil;
        const h = planes.hallazgos.find(x => x.id === hid);
        if (!p || !h) throw new ErrorDatos('otro', 'Hallazgo no encontrado');
        if (!['admin', 'control_interno'].includes(p.rol))
          throw new ErrorDatos(
            'sin_permiso',
            'Solo Control Interno o el Super administrador validan o devuelven la formulación'
          );
        try {
          const antes = { ...h };
          Object.assign(h, revisar(h, estado, obs, p.correo, new Date().toISOString(), p.id));
          auditar('pm_hallazgos', 'UPDATE', h.id, h, p.correo, diferencias(antes, { ...h }));
        } catch (e) {
          throw new ErrorDatos('otro', (e as Error).message);
        }
      },
      async marcarSia(planId, fecha) {
        const p = actual?.perfil;
        if (!p || p.rol === 'alcalde')
          throw new ErrorDatos('sin_permiso', 'Sin permiso para registrar el cargue en el SIA');
        const hs = planes.hallazgos.filter(
          h =>
            h.plan_id === planId &&
            h.formulacion_estado === 'validado' &&
            (['admin', 'control_interno'].includes(p.rol) ||
              String(h.dependencia_id) === String(p.dependenciaId))
        );
        if (!hs.length)
          throw new ErrorDatos('otro', 'No hay hallazgos validados de su dependencia en este plan');
        for (const h of hs) h.sia_cargado_at = fecha;
        return hs.length;
      },
      // Script 51 en la demostración: las mismas reglas de pm_cargar_plan_firmado (quién, cuándo, ordenador y PDF)
      async cargarPlanFirmado(planId, archivo, ordenadorGasto) {
        const yo = actual?.perfil;
        const plan = planes.planes.find(x => x.id === planId);
        const conCreador = plan
          ? {
              ...plan,
              created_by: (plan as { creado_por?: string }).creado_por === yo?.correo ? yo?.id : null
            }
          : null;
        if (
          !yo ||
          !conCreador ||
          !(
            yo.rol === 'admin' ||
            puedeCargarPlanFirmado(
              { ...conCreador, estado: 'formulacion' },
              { ...planes, v28: true, v51: true },
              yo.rol,
              yo.dependenciaId,
              yo.id
            )
          )
        )
          throw new ErrorDatos('sin_permiso', 'Solo la dependencia del plan carga el plan firmado');
        if (conCreador.estado !== 'formulacion')
          throw new ErrorDatos(
            'otro',
            'El plan ya no está en formulación: el plan firmado se carga antes de registrar la suscripción'
          );
        if (!enFirmas(conCreador, { ...planes, v28: true }))
          throw new ErrorDatos(
            'otro',
            'El plan se imprime y se firma cuando Control Interno haya validado todos los hallazgos'
          );
        const ord = ordenadorGasto.trim();
        const errO = exigeDosFirmas(conCreador)
          ? errorOrdenador(ord)
          : ord.length > 200
            ? 'El nombre del ordenador del gasto admite hasta 200 caracteres'
            : null;
        if (errO) throw new ErrorDatos('otro', errO);
        const buf = await archivo.arrayBuffer();
        if (String.fromCharCode(...new Uint8Array(buf.slice(0, 5))) !== '%PDF-')
          throw new ErrorDatos('otro', 'El archivo no parece ser un PDF válido');
        const sha256 = await huellaArchivo({ arrayBuffer: () => Promise.resolve(buf) });
        const path = rutaPlanFirmado(planId, Date.now());
        archivos.set(path, buf);
        const doc: DocumentoArchivo = {
          id: 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
          plan_id: planId,
          requerimiento_id: null,
          tipo: 'soporte',
          nombre: 'Plan de mejoramiento firmado.pdf',
          path,
          mime: 'application/pdf',
          tamano: buf.byteLength,
          sha256,
          radicado_orfeo: '',
          observaciones: 'Plan firmado por el representante legal y el ordenador del gasto (script 51)',
          subido_email: yo.correo,
          created_at: new Date().toISOString(),
          eliminado_at: null
        };
        documentos.push(doc);
        auditar('archivo_documentos', 'INSERT', doc.id, doc, yo.correo);
        const antes = { ...plan };
        Object.assign(plan as Plan, {
          plan_firmado_doc_id: doc.id,
          ...(ord ? { ordenador_gasto: ord } : {})
        });
        auditar('pm_planes', 'UPDATE', planId, plan, yo.correo, diferencias(antes, { ...plan }));
        return doc.id;
      },
      async buscarInforme(contraloria, numero) {
        const n = txt(numero).toLowerCase();
        if (!n) return [];
        return planes.planes
          .filter(
            x =>
              txt(x.numero_informe).toLowerCase() === n &&
              txt(x.contraloria).toLowerCase() === txt(contraloria).toLowerCase()
          )
          .map(x => ({ plan_id: x.id, ejercicio: x.ejercicio, creado_por: quienCargo(x) }));
      },
      async subirDocumento(archivo, meta) {
        // Script 29: la dependencia sube documentos a los planes que ve (p. ej. el informe original que cargó)
        const yo = actual?.perfil;
        const usuario =
          yo && ['secretario', 'enlace'].includes(yo.rol)
            ? (() => {
                const visibles = vistaPorDependencia(planes, yo.dependenciaId).planes.map(x => x.id);
                const propios = planes.planes
                  .filter(x => (x as { creado_por?: string }).creado_por === yo.correo)
                  .map(x => x.id);
                if (!meta.plan_id || ![...visibles, ...propios].includes(meta.plan_id))
                  throw new ErrorDatos(
                    'sin_permiso',
                    'Solo puede subir documentos a los planes de su dependencia'
                  );
                return yo.correo;
              })()
            : editorPlanes('Tu rol no puede modificar planes de mejoramiento');
        const nombre = meta.nombre || archivo.name || 'documento';
        const r = revisarDocumento(nombre, archivo.size);
        if ('error' in r) throw new ErrorDatos('otro', r.error);
        const buf = await archivo.arrayBuffer();
        const malo = contenidoNoCoincide(nombre, new Uint8Array(buf.slice(0, 4096)));
        if (malo) throw new ErrorDatos('otro', malo);
        const sha256 = await huellaArchivo({ arrayBuffer: () => Promise.resolve(buf) });
        const path = rutaDocumento(meta.plan_id, fechaColombia(new Date()), Date.now(), nombre);
        archivos.set(path, buf);
        const doc: DocumentoArchivo = {
          id: 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
          plan_id: meta.plan_id || null,
          requerimiento_id: meta.requerimiento_id || null,
          tipo: meta.tipo || 'otro',
          nombre,
          path,
          mime: r.mime,
          tamano: archivo.size,
          sha256,
          radicado_orfeo: meta.radicado_orfeo || '',
          observaciones: meta.observaciones || '',
          subido_email: usuario,
          created_at: new Date().toISOString(),
          eliminado_at: null
        };
        documentos.push(doc);
        auditar('archivo_documentos', 'INSERT', doc.id, doc, usuario);
        return doc.id;
      },
      async contenidoDocumento(d) {
        const b = archivos.get(d.path);
        if (!b)
          throw new ErrorDatos('otro', 'En la demostración, el contenido solo existe durante la sesión');
        return b.slice(0);
      },
      async moverDocumento(id, aPap) {
        const usuario = editorPlanes('Tu rol no puede modificar planes de mejoramiento');
        const d = documentos.find(x => x.id === id);
        if (!d) throw new ErrorDatos('otro', 'El documento no existe');
        const antes = { ...d };
        d.eliminado_at = aPap ? new Date().toISOString() : null;
        auditar('archivo_documentos', 'UPDATE', id, d, usuario, diferencias(antes, { ...d }));
      },
      async purgarDocumento(d) {
        const p = actual?.perfil;
        if (!p || p.rol !== 'admin')
          throw new ErrorDatos(
            'sin_permiso',
            'Solo el Super administrador elimina documentos definitivamente'
          );
        documentos = documentos.filter(x => x.id !== d.id);
        archivos.delete(d.path);
        auditar('archivo_documentos', 'DELETE', d.id, d, p.correo);
      },
      // pmProrResolver de la 2.x en la demostración: al conceder una prórroga de acción, cambia la fecha de terminación
      async resolverProrroga(id, estado, radicado, fecha) {
        const usuario = editorPlanes('Solo Control Interno o el Super administrador registran prórrogas');
        const pr = prorrogas.find(x => x.id === id);
        if (!pr || pr.estado !== 'solicitada') throw new ErrorDatos('otro', 'La prórroga ya fue resuelta');
        if (estado === 'concedida' && pr.tipo === 'accion') {
          const a = planes.acciones.find(x => x.id === pr.accion_id);
          if (!a) throw new ErrorDatos('otro', 'La acción no existe');
          const req = requisitosProrroga(
            'accion',
            { a: { ...a } },
            { fecha_solicitud: String(pr.fecha_solicitud), fecha_nueva: String(pr.fecha_nueva) },
            []
          );
          if (!req[1]?.ok)
            throw new ErrorDatos(
              'otro',
              'Artículo 16: la prórroga exige haber cumplido más de la mitad de la meta (avance validado)'
            );
          if (!req[2]?.ok)
            throw new ErrorDatos(
              'otro',
              'Artículo 16: el nuevo plazo no puede superar el 30 % del inicialmente establecido'
            );
          a.fecha_fin_original = a.fecha_fin_original || a.fecha_fin;
          a.fecha_fin = String(pr.fecha_nueva);
        }
        Object.assign(pr, { estado, radicado_respuesta: radicado, fecha_respuesta: fecha });
        auditar('pm_prorrogas', 'UPDATE', id, pr, usuario);
      },
      // En la demostración solo existen los documentos subidos en la sesión (igual que la 2.x)
      async inventarioArchivos() {
        return [...archivos.keys()].map(path => {
          const d = documentos.find(x => x.path === path);
          return {
            deposito: 'archivo' as const,
            path,
            nombre: d ? d.nombre : path,
            sha256: d ? d.sha256 : '',
            origen: 'Archivo documental'
          };
        });
      },
      async descargarArchivo(it) {
        const b = archivos.get(it.path);
        return b ? b.slice(0) : null;
      },
      async papelera() {
        editorPlanes('Tu rol no puede modificar planes de mejoramiento');
        return papelera
          .filter(x => !x.restaurado)
          .map(x => ({
            audit_id: x.audit_id,
            tabla: x.tabla,
            registro_id: x.registro_id,
            descripcion: x.descripcion,
            eliminado_at: x.eliminado_at,
            dependientes: x.dependientes,
            motivo: x.motivo ?? null,
            motivo_por: x.motivo_por ?? null
          }));
      },
      async restaurar(auditId) {
        const usuario = editorPlanes('Tu rol no puede modificar planes de mejoramiento');
        const x = papelera.find(r => r.audit_id === auditId);
        if (!x || x.restaurado) throw new ErrorDatos('otro', 'Este elemento ya fue restaurado');
        if (x.tabla !== 'pm_planes' && !planes.planes.some(p => p.id === x.plan_id))
          throw new ErrorDatos('otro', 'Primero restaure el plan al que pertenece');
        x.filas.forEach(([l, f]) => (planes[l] as object[]).push({ ...f }));
        x.restaurado = true;
        auditar(x.tabla, 'INSERT', x.registro_id, { restaurado: true }, usuario);
        return x.filas.length + ' registro(s) restaurado(s)';
      },
      // pmImportar de la 2.x en la demostración: los avances con corte entran como validados
      async importar(carga) {
        // Script 29: la dependencia también importa (plan en formulación, solo sus acciones, sin avances)
        const yo = actual?.perfil;
        const esDep = !!yo && ['secretario', 'enlace'].includes(yo.rol);
        if (!yo || !(esDep || puedeEditarPlanes(yo.rol)))
          throw new ErrorDatos('sin_permiso', 'Su rol no puede importar planes de mejoramiento');
        if (esDep && yo.dependenciaId == null)
          throw new ErrorDatos('sin_permiso', 'Su cuenta no tiene dependencia asignada');
        const usuario = yo.correo;
        const numero = txt(carga.plan.numero_informe).toLowerCase();
        if (esDep && !numero)
          throw new ErrorDatos('otro', 'Escriba el número del informe final de la Contraloría');
        const dup =
          esDep && numero
            ? planes.planes.find(
                x =>
                  txt(x.numero_informe).toLowerCase() === numero &&
                  txt(x.contraloria).toLowerCase() === txt(carga.plan.contraloria).toLowerCase()
              )
            : undefined;
        if (dup)
          throw new ErrorDatos(
            'otro',
            `Este informe ya fue cargado (plan «${dup.ejercicio}», por ${quienCargo(dup)}). Pida a Control Interno que le asigne sus hallazgos.`
          );
        const now = new Date().toISOString();
        const uid = (p: string) => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
        const plan = {
          ...carga.plan,
          ...(esDep ? { estado: 'formulacion', creado_por: usuario } : {}),
          id: uid('p'),
          created_at: now,
          updated_at: now
        } as unknown as Plan;
        const hall: Hallazgo[] = [],
          acc: Accion[] = [],
          av: Avance[] = [];
        carga.hallazgos.forEach((h, i) => {
          const { acciones, ...resto } = h;
          const hh = {
            ...resto,
            id: uid('h'),
            plan_id: plan.id,
            orden: i + 1,
            created_at: now,
            updated_at: now
          };
          if (esDep || plan.estado === 'formulacion') Object.assign(hh, { formulacion_estado: 'borrador' });
          hall.push(hh as unknown as Hallazgo);
          acciones.forEach(a => {
            if (esDep && a.dependencia_id != null && String(a.dependencia_id) !== String(yo.dependenciaId))
              return;
            const { descripcion_avance, ...ra } = a;
            const aa = {
              ...ra,
              id: uid('a'),
              plan_id: plan.id,
              hallazgo_id: hh.id,
              orden: acc.length + 1,
              avance: 0,
              fecha_corte: null as string | null,
              obs_ci_estado: a.obs_ci ? 'pendiente' : '',
              created_at: now,
              updated_at: now
            };
            if (esDep) Object.assign(aa, { dependencia_id: yo.dependenciaId, obs_ci: '', obs_ci_estado: '' });
            if (!esDep && a.avance != null && a.fecha_corte) {
              aa.avance = a.avance;
              aa.fecha_corte = a.fecha_corte;
              av.push({
                id: uid('v'),
                accion_id: aa.id,
                plan_id: plan.id,
                dependencia_id: aa.dependencia_id,
                fecha_corte: a.fecha_corte,
                cantidad: a.avance,
                descripcion: descripcion_avance || 'Avance importado del archivo ' + carga.archivo,
                radicado_orfeo: '',
                soporte_path: null,
                soporte_hash: null,
                estado: 'validado',
                observacion: 'Importado del archivo ' + carga.archivo,
                reportado_email: usuario,
                revisado_email: usuario,
                revisado_at: now,
                created_at: now
              });
            }
            acc.push(aa as unknown as Accion);
          });
        });
        planes.planes.push(plan);
        planes.hallazgos.push(...hall);
        planes.acciones.push(...acc);
        planes.avances.push(...av);
        auditar(
          'pm_planes',
          'INSERT',
          plan.id,
          { ...plan, hallazgos: hall.length, acciones: acc.length, archivo: carga.archivo },
          usuario
        );
        return plan.id;
      }
    },
    sistema: {
      // En la demostración no hay bitácora de errores del servidor
      async registrarError() {},
      async general() {
        return { ...config };
      },
      async guardar(c) {
        const p = actual?.perfil;
        if (!p || p.rol !== 'admin')
          throw new ErrorDatos('sin_permiso', 'Tu rol no tiene permiso para esta operación');
        const antes = { ...config };
        Object.assign(config, c);
        auditar('config', 'UPDATE', '1', { ...config }, p.correo, diferencias(antes, { ...config }));
      },
      async probarResumen() {
        throw soloEnDemo('no se envían correos');
      },
      async vistaPreviaAvisos() {
        throw soloEnDemo('no hay vista previa del aviso');
      },
      async vistaPreviaAvisosRequerimientos() {
        throw soloEnDemo('no hay vista previa del aviso');
      },
      async respaldos() {
        return [];
      },
      async crearRespaldo() {
        throw soloEnDemo('no se crean copias de seguridad.');
      },
      async urlRespaldo() {
        throw soloEnDemo('no hay copias para descargar.');
      },
      async eventos() {
        return [];
      },
      async marcarRevisado() {},
      async ultimasCargas() {
        return [];
      }
    },
    cuentas: {
      async lista() {
        return cuentas.map(c => ({ ...c })).sort((a, b) => a.email.localeCompare(b.email));
      },
      // Igual que db.cuenta de la 2.x en la demostración: simula gestion-cuentas sin enviar correos
      async gestionar(accion, datos) {
        const p = actual?.perfil;
        if (!p || p.rol !== 'admin')
          throw new ErrorDatos('sin_permiso', 'Solo el Super administrador gestiona cuentas.');
        const correo = String(datos.correo ?? '')
          .trim()
          .toLowerCase();
        const dep = datos.dependencia
          ? (dependencias.find(d => claveOrganismo(d.nombre) === claveOrganismo(String(datos.dependencia)))
              ?.id ?? null)
          : null;
        const nueva = () => {
          let c = cuentas.find(x => x.email === correo);
          if (!c) {
            c = {
              id: 'u' + (cuentas.length + 1) + '_' + Date.now(),
              email: correo,
              nombre: '',
              rol: 'secretario',
              dependencia_id: null,
              activo: false
            };
            cuentas.push(c);
          }
          return c;
        };
        const porId = () => {
          const c = cuentas.find(x => x.id === datos.id);
          if (!c) throw new ErrorDatos('otro', 'La cuenta no existe.');
          return c;
        };
        const datosCuenta = (activo: boolean) => ({
          nombre: String(datos.nombre ?? ''),
          rol: String(datos.rol ?? 'secretario'),
          dependencia_id: dep,
          activo
        });
        let mensaje: string;
        if (accion === 'preparar') {
          Object.assign(nueva(), datosCuenta(false));
          mensaje = 'Cuenta preparada para ' + correo + ', sin activar (simulado).';
        } else if (accion === 'activar_invitar') {
          const c = porId();
          c.activo = true;
          mensaje = 'Cuenta activada. Enlace enviado a ' + c.email + ' (simulado).';
        } else if (accion === 'invitar') {
          Object.assign(nueva(), datosCuenta(true));
          mensaje = 'Invitación enviada a ' + correo + ' (simulada en modo demostración).';
        } else if (accion === 'cambiar_correo') {
          if (cuentas.some(x => x.email === correo && x.id !== datos.id))
            throw new ErrorDatos('otro', 'Ese correo ya pertenece a otra cuenta.');
          Object.assign(porId(), { email: correo, nombre: String(datos.nombre ?? ''), activo: true });
          mensaje =
            'La cuenta ahora es de ' + correo + '. El titular anterior ya no puede ingresar (simulado).';
        } else if (accion === 'enlace_clave') mensaje = 'Enlace enviado a ' + correo + ' (simulado).';
        else {
          const c = cuentas.find(x => x.id === datos.id);
          if (c) c.activo = accion === 'activar';
          mensaje = accion === 'activar' ? 'Cuenta activada.' : 'Cuenta desactivada.';
        }
        auditar('cuentas_eventos', 'INSERT', accion, { accion, ...datos }, p.correo);
        return { mensaje };
      },
      async claveTemporal(id) {
        const p = actual?.perfil;
        if (!p || p.rol !== 'admin')
          throw new ErrorDatos('sin_permiso', 'Solo el Super administrador gestiona cuentas.');
        const c = cuentas.find(x => x.id === id);
        if (!c) throw new ErrorDatos('otro', 'La cuenta no existe.');
        auditar('cuentas_eventos', 'INSERT', 'clave_temporal', { accion: 'clave_temporal', id }, p.correo);
        return {
          clave: 'CaliDEMOdemo23',
          mensaje:
            'Clave temporal para ' + c.email + ' (simulada: en la demostración la clave siempre es «demo»).'
        };
      },
      async guardar(c) {
        const p = actual?.perfil;
        if (!p || p.rol !== 'admin')
          throw new ErrorDatos('sin_permiso', 'Solo el Super administrador gestiona cuentas.');
        const t = cuentas.find(x => x.id === c.id);
        if (!t) throw new ErrorDatos('otro', 'La cuenta no existe.');
        const antes = { ...t };
        Object.assign(t, { rol: c.rol, dependencia_id: c.dependencia_id, activo: c.activo });
        auditar('profiles', 'UPDATE', t.id, t, p.correo, diferencias(antes, { ...t }));
      }
    },
    requerimientos: {
      async lista(vigencia) {
        // Igual que la base (RLS req_read): secretario y enlace solo ven los de su dependencia
        const p = actual?.perfil;
        const propia = p && ['secretario', 'enlace'].includes(p.rol) ? p.dependenciaId : null;
        return reqs
          .filter(r => r.vigencia === vigencia && (propia === null || r.dependencia_id === propia))
          .map(r => ({ ...r }));
      },
      async crear(o) {
        const p = actual?.perfil;
        // Igual que la base (RLS req_ins): Super administrador, o enlace en su propia dependencia
        if (!p || !(p.rol === 'admin' || (p.rol === 'enlace' && o.dependencia_id === p.dependenciaId)))
          throw new ErrorDatos('sin_permiso', 'Tu rol no tiene permiso para esta operación');
        if (reqs.some(r => r.radicado === o.radicado))
          throw new ErrorDatos('otro', 'El radicado ' + o.radicado + ' ya existe');
        const r: Requerimiento = {
          ...o,
          id: 'd' + Date.now(),
          estado: 'abierto',
          orfeo_salida: null,
          fecha_cierre: null,
          soporte_path: null,
          soporte_hash: null,
          escalado_at: null
        };
        reqs.push(r);
        auditar('requerimientos', 'INSERT', r.id, r, p.correo);
      },
      async cerrar(r, orfeo, fecha, archivo) {
        const p = actual?.perfil;
        const t = reqs.find(x => x.id === r.id);
        // Mismas reglas que cerrar_requerimiento en la base (supabase/22_fecha_colombia.sql)
        if (!p || !['admin', 'secretario', 'enlace'].includes(p.rol))
          throw new ErrorDatos('sin_permiso', 'Tu rol no puede registrar respuestas ORFEO');
        if (!t) throw new ErrorDatos('otro', 'El requerimiento no existe');
        if (p.rol !== 'admin' && t.dependencia_id !== p.dependenciaId)
          throw new ErrorDatos('sin_permiso', 'Este requerimiento pertenece a otra dependencia');
        if (t.estado === 'cerrado') throw new ErrorDatos('otro', 'El requerimiento ya está cerrado');
        if (reqs.some(x => x.orfeo_salida === orfeo))
          throw new ErrorDatos(
            'otro',
            'El radicado ORFEO ' + orfeo + ' ya fue registrado en otro requerimiento'
          );
        const hash = await huellaArchivo(archivo);
        const antes = { ...t };
        Object.assign(t, {
          estado: 'cerrado',
          orfeo_salida: orfeo,
          fecha_cierre: fecha,
          soporte_hash: hash,
          soporte_path: archivo.name ?? null
        });
        auditar('requerimientos', 'UPDATE', t.id, t, p.correo, diferencias(antes, { ...t }));
        return { hash };
      },
      async corregir(id, c) {
        const p = actual?.perfil;
        // Mismas reglas que corregir_requerimiento en la base (supabase/62_corregir_requerimiento.sql)
        if (!p || p.rol !== 'admin' || actual?.sesion.nivel !== 'aal2')
          throw new ErrorDatos(
            'otro',
            'Solo el Super administrador corrige un requerimiento (con su código de verificación).'
          );
        const t = reqs.find(x => x.id === id);
        if (!t) throw new ErrorDatos('otro', 'No existe el requerimiento que quiere corregir.');
        // Las revisiones de la ventana (registrado en la app, formato, fechas, cambios y motivo), como la base
        const error = validarCorreccion(c, t);
        if (error) throw new ErrorDatos('otro', error);
        const motivo = c.motivo.trim(),
          radicado = c.radicado.trim().toUpperCase();
        if (reqs.some(x => x.id !== id && x.radicado === radicado))
          throw new ErrorDatos(
            'otro',
            'Ya hay otro requerimiento registrado con el radicado ' + radicado + '.'
          );
        const antes = { ...t };
        Object.assign(t, {
          radicado,
          ente_id: c.ente_id,
          dependencia_id: c.dependencia_id,
          asunto: c.asunto.trim(),
          fecha_radicacion: c.fecha_radicacion,
          fecha_limite: c.fecha_limite
        });
        auditar('requerimientos', 'UPDATE', t.id, { ...t, correccion_motivo: motivo }, p.correo, {
          ...diferencias(antes, { ...t }),
          correccion_motivo: { de: null, a: motivo }
        });
      },
      async reabrir(id, motivoPedido) {
        const p = actual?.perfil;
        // Mismas reglas y orden que reabrir_requerimiento en la base (supabase/63_reabrir_requerimiento.sql)
        if (!p || p.rol !== 'admin' || actual?.sesion.nivel !== 'aal2')
          throw new ErrorDatos(
            'otro',
            'Solo el Super administrador reabre un requerimiento (con su código de verificación).'
          );
        const sinEstado = validarReapertura(motivoPedido, { estado: 'cerrado' });
        if (sinEstado) throw new ErrorDatos('otro', sinEstado);
        const t = reqs.find(x => x.id === id);
        if (!t) throw new ErrorDatos('otro', 'No existe el requerimiento que quiere reabrir.');
        const error = validarReapertura(motivoPedido, t);
        if (error) throw new ErrorDatos('otro', error);
        const motivo = motivoPedido.trim();
        const antes = { ...t };
        // El PDF no se borra: solo se deja de apuntar (la auditoría conserva la ruta anterior)
        Object.assign(t, {
          estado: 'abierto',
          orfeo_salida: null,
          fecha_cierre: null,
          soporte_path: null,
          soporte_hash: null
        });
        auditar('requerimientos', 'UPDATE', t.id, { ...t, reapertura_motivo: motivo }, p.correo, {
          ...diferencias(antes, { ...t }),
          reapertura_motivo: { de: null, a: motivo }
        });
      },
      async revisarCierreOrfeo(lineas) {
        return revisarOrfeoDemo(lineas);
      },
      async solicitarRevisionOrfeo(): Promise<SolicitudOrfeoPedida> {
        const p = esAdminOControlInterno();
        if (!p)
          throw new ErrorDatos(
            'otro',
            'Solo el Super administrador (con su código de verificación) y Control Interno piden la revisión de ORFEO.'
          );
        const activa = solicitudesOrfeo.find(x => x.estado === 'pendiente' || x.estado === 'en_curso');
        if (activa) return { ...activa, nueva: false };
        const nueva: SolicitudOrfeo = {
          id: solicitudesOrfeo.length + 1,
          pedido_por: p.id,
          pedido_por_email: p.correo,
          rol: p.rol,
          pedido_at: new Date().toISOString(),
          estado: 'pendiente',
          iniciada_at: null,
          terminada_at: null,
          revisados: null,
          cerrados: null,
          nota: null
        };
        solicitudesOrfeo.push(nueva);
        auditar('orfeo_solicitudes', 'INSERT', String(nueva.id), { ...nueva }, p.correo);
        return { ...nueva, nueva: true };
      },
      async ultimaSolicitudOrfeo() {
        if (!esAdminOControlInterno()) return null; // la base no le muestra filas a otro rol (RLS)
        const u = solicitudesOrfeo[solicitudesOrfeo.length - 1];
        return u ? { ...u } : null;
      },
      async cerrarConOrfeo(lineas, motivoPedido) {
        // Mismas reglas y orden que cerrar_con_orfeo en la base (supabase/70_cerrar_con_radicado_orfeo.sql)
        const p = exigirAdminOrfeo();
        const errorMotivo = validarMotivoCierreOrfeo(motivoPedido);
        if (errorMotivo) throw new ErrorDatos('otro', errorMotivo);
        const revision = revisarOrfeoDemo(lineas);
        const mala = revision.lineas.find(l => l.estado !== 'lista');
        if (mala)
          throw new ErrorDatos(
            'otro',
            `Línea ${mala.linea} (${mala.entrada || mala.id || ''}): ${mala.detalle}. No se cerró ninguno.`
          );
        const motivo = motivoPedido.trim();
        const hecho: CierreOrfeoHecho = { cerrados: 0, sin_radicado: 0, requerimientos: [] };
        for (const l of revision.lineas) {
          const t = reqs.find(x => x.id === l.id);
          if (!t) continue;
          const antes = { ...t };
          Object.assign(t, {
            estado: 'cerrado',
            orfeo_salida: l.salida,
            fecha_cierre: l.fecha,
            soporte_path: null,
            soporte_hash: null
          });
          auditar(
            'requerimientos',
            'UPDATE',
            t.id,
            { ...t, cierre_orfeo_motivo: motivo, cierre_orfeo_nota: l.nota },
            p.correo,
            {
              ...diferencias(antes, { ...t }),
              cierre_orfeo_motivo: { de: null, a: motivo },
              ...(l.nota ? { cierre_orfeo_nota: { de: null, a: l.nota } } : {})
            }
          );
          if (l.sin_radicado) hecho.sin_radicado++;
          hecho.cerrados++;
          hecho.requerimientos.push({
            linea: l.linea,
            id: t.id,
            radicado: t.radicado,
            entrada: l.entrada,
            salida: l.salida,
            sin_radicado: l.sin_radicado,
            nota: l.nota,
            fecha: l.fecha ?? ''
          });
        }
        return hecho;
      },
      async escalar(id, canal) {
        const p = actual?.perfil;
        if (!p || !['admin', 'alcalde', 'control_interno', 'enlace'].includes(p.rol))
          throw new ErrorDatos('sin_permiso', 'Tu rol no puede escalar alertas');
        const t = reqs.find(x => x.id === id && x.estado === 'abierto');
        if (!t) throw new ErrorDatos('otro', 'El requerimiento no existe o ya está cerrado');
        t.escalado_at = new Date().toISOString();
        alertasLog.push({ requerimiento_id: id, canal });
        auditar(
          'alertas_log',
          'INSERT',
          String(alertasLog.length),
          { requerimiento_id: id, canal },
          p.correo
        );
      },
      async urlSoporte() {
        // La demostración no guarda archivos (igual que la 2.x, que oculta el botón)
        throw new ErrorDatos('otro', 'La demostración no guarda los PDF de soporte.');
      }
    },
    cruces: {
      async temasManuales() {
        return JSON.parse(JSON.stringify(Object.fromEntries(temasMan))) as Record<string, TemaManual>;
      },
      async revisiones() {
        return JSON.parse(JSON.stringify(Object.fromEntries(revisiones))) as Record<string, RevisionCruce>;
      },
      async guardarTema(llave, tema) {
        const usuario = permisoCruces();
        if (tema) temasMan.set(llave, { tema, usuario, ts: new Date().toISOString() });
        else temasMan.delete(llave);
        auditar('tema_manual', tema ? 'UPDATE' : 'DELETE', llave, { tema: tema || null }, usuario);
      },
      async guardarRevision(clave, estado, nota = '') {
        const usuario = permisoCruces();
        if (estado) revisiones.set(clave, { estado, nota, usuario, ts: new Date().toISOString() });
        else revisiones.delete(clave);
        auditar(
          'cruce_revision',
          estado ? 'UPDATE' : 'DELETE',
          clave,
          { estado: estado || null, nota },
          usuario
        );
      }
    },
    directorio: {
      async organismos() {
        return ORGANISMOS_DEMO.map(o => ({ ...o }));
      },
      async responsables() {
        return directorio.map(r => ({ ...r }));
      },
      async guardar(r) {
        if (!actual || !['admin', 'alcalde'].includes(actual.perfil.rol))
          throw new ErrorDatos(
            'sin_permiso',
            'Solo el Super administrador y el Despacho pueden editar el directorio.'
          );
        const i = directorio.findIndex(
          x => claveOrganismo(x.organismo) === claveOrganismo(r.organismo) && x.cargo === r.cargo
        );
        const antes = i >= 0 ? directorio[i] : undefined;
        if (i >= 0) directorio[i] = { ...r };
        else directorio.push({ ...r });
        auditar(
          'directorio',
          antes ? 'UPDATE' : 'INSERT',
          r.organismo + '|' + r.cargo,
          r,
          actual.perfil.correo,
          antes ? diferencias({ ...antes }, { ...r }) : {}
        );
      }
    }
  };
}
