// Implementación de los contratos por el backend FastAPI (B-50; ADR 0003: «se agrega datos/api/ con los mismos
// contratos»). Una ruta de backend/openapi.json por método; la lógica de negocio la tiene el backend (y la base):
// aquí solo se traduce. Donde la implementación de Supabase devuelve un valor vacío ante un error (p. ej.
// notificaciones → []), se hace lo mismo con los errores de negocio; los fallos del backend (FalloBackend) suben a
// combinar.ts, que vuelve a Supabase directo.
import { ErrorDatos, type Datos, type ResultadoCargaExcel } from '../contratos';
import type { CierreOrfeoHecho, RevisionCierreOrfeo } from '../../dominio/cierre-orfeo';
import type { SolicitudOrfeo, SolicitudOrfeoPedida } from '../../dominio/solicitud-orfeo';
import type { Requerimiento } from '../../dominio/requerimientos';
import { celularOculto, type Organismo, type Responsable } from '../../dominio/directorio';
import type { HistoricoAlDia } from '../../dominio/historico';
import type { EventoAuditoria, ResultadoVerificacion } from '../../dominio/auditoria';
import type { Notificacion, PerfilActividad } from '../../dominio/actividad';
import type { RevisionCruce, TemaManual } from '../../dominio/cruces';
import type { Cuenta } from '../../dominio/cuentas';
import type { DatosPlanes } from '../../dominio/planes';
import type { ElementoPapelera } from '../../dominio/planes-memoria';
import { contenidoNoCoincide, revisarDocumento } from '../../dominio/planes-memoria';
import type { ArchivoInventario } from '../../dominio/respaldo-archivos';
import type {
  ArchivoRespaldo,
  CargaExcel,
  ConfiguracionGeneral,
  EventoSistema,
  VistaPreviaAvisos,
  VistaPreviaAvisosRequerimientos
} from '../../dominio/configuracion';
import { ErrorDemasiadas, type ClienteApi } from './cliente';
import type { ModuloConectable } from './interruptor';

export type DatosApi = Pick<Datos, ModuloConectable>;

/**
 * Métodos que ESCRIBEN (con el modo «solo_lectura» siguen directo a Supabase). Los que no están aquí solo leen
 * (incluida auditoria.verificar, que es POST pero no cambia nada).
 */
export const ESCRITURAS: Readonly<Record<ModuloConectable, readonly string[]>> = {
  catalogos: ['guardarEnte', 'guardarDependencia', 'subirPlantillaOficio'],
  auditoria: [],
  directorio: ['guardar'],
  historico: ['cargarVigencias'],
  actividad: ['registrarNotificacion', 'registrarInforme'],
  cruces: ['guardarTema', 'guardarRevision'],
  requerimientos: [
    'crear',
    'cerrar',
    'escalar',
    'corregir',
    'reabrir',
    'cerrarConOrfeo',
    'solicitarRevisionOrfeo'
  ],
  planes: [
    'guardar',
    'eliminar',
    'eliminarPlan',
    'reportar',
    'revisar',
    'importar',
    'subirDocumento',
    'moverDocumento',
    'purgarDocumento',
    'resolverProrroga',
    'enviarFormulacion',
    'revisarFormulacion',
    'marcarSia',
    'cargarPlanFirmado',
    'restaurar'
  ],
  sistema: ['registrarError', 'guardar', 'probarResumen', 'crearRespaldo', 'marcarRevisado'],
  cuentas: ['gestionar', 'claveTemporal', 'guardar']
};

/**
 * Ante un error de NEGOCIO devuelve `vacio` (como la implementación de Supabase); un fallo del backend sigue, y también
 * el aviso de demasiadas solicitudes: los datos existen, solo hay que esperar.
 */
async function oVacio<T>(
  p: Promise<T>,
  vacio: T,
  cuando: (e: ErrorDatos) => boolean = e => !(e instanceof ErrorDemasiadas)
): Promise<T> {
  try {
    return await p;
  } catch (e) {
    if (e instanceof ErrorDatos && cuando(e)) return vacio;
    throw e;
  }
}

const sinPermiso = (e: ErrorDatos) => e.codigo === 'sin_permiso' || e.codigo === 'cuenta_inactiva';
/** El 404 de un archivo que no está o no se puede ver (planes/dominio/avances_documentos.py). */
const archivoNoExiste = (e: ErrorDatos) => /^El archivo no existe/.test(e.message);
/** El backend reemplaza el celular por el que recibe: un número oculto (`********5566`) nunca se le envía. */
function exigirCelularVisible(telefono: string): void {
  if (celularOculto(telefono))
    throw new ErrorDatos(
      'otro',
      'No se guardó: el celular está oculto para su rol. Escriba el número completo o pida el cambio al Super administrador.'
    );
}

const id = (x: string | number) => encodeURIComponent(String(x));

/** Ruta de cada tipo de registro de planes (backend/openapi.json). */
const RUTA_PLANES = {
  plan: '/planes',
  hall: '/planes/hallazgos',
  acc: '/planes/acciones',
  pror: '/planes/prorrogas',
  inf: '/planes/informes',
  tras: '/planes/traslados'
} as const;

export function datosApi(c: ClienteApi): DatosApi {
  return {
    catalogos: {
      entes: () => c.pedir('GET', '/catalogos/entes'),
      dependencias: () => c.pedir('GET', '/catalogos/dependencias'),
      configuracion: () => c.pedir('GET', '/catalogos/configuracion'),
      async guardarEnte({ id: n, ...e }) {
        const cuerpo = {
          nombre: e.nombre,
          sigla: e.sigla,
          tipo: e.tipo,
          activo: e.activo,
          titularNombre: e.titularNombre ?? '',
          titularCargo: e.titularCargo ?? ''
        };
        if (n === undefined) await c.pedir('POST', '/catalogos/entes', { json: cuerpo });
        else await c.pedir('PUT', '/catalogos/entes/' + id(n), { json: cuerpo, respuesta: 'nada' });
      },
      async guardarDependencia({ id: n, ...d }) {
        exigirCelularVisible(d.telefono);
        const cuerpo = {
          nombre: d.nombre,
          secretarioNombre: d.secretarioNombre,
          correo: d.correo,
          telefono: d.telefono,
          activo: d.activo,
          cargoRemitente: d.cargoRemitente ?? ''
        };
        if (n === undefined) await c.pedir('POST', '/catalogos/dependencias', { json: cuerpo });
        else await c.pedir('PUT', '/catalogos/dependencias/' + id(n), { json: cuerpo, respuesta: 'nada' });
      },
      async plantillaOficio(dependenciaId) {
        const b = await oVacio(
          c.pedir<ArrayBuffer | null>('GET', `/catalogos/dependencias/${id(dependenciaId)}/plantilla`, {
            respuesta: 'binario'
          }),
          null
        );
        // Sin plantilla el backend responde 204 (cuerpo vacío): null, igual que Supabase (VALIDACION_B50 H-1)
        return b && b.byteLength > 0 ? new Uint8Array(b) : null;
      },
      async subirPlantillaOficio(dependenciaId, archivo) {
        await c.pedir('PUT', `/catalogos/dependencias/${id(dependenciaId)}/plantilla`, {
          binario: {
            datos: await archivo.arrayBuffer(),
            tipo: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
          },
          respuesta: 'nada'
        });
      },
      dependenciasConPlantilla: () => oVacio(c.pedir<number[]>('GET', '/catalogos/plantillas'), [])
    },
    directorio: {
      organismos: () => c.pedir<Organismo[]>('GET', '/directorio/organismos'),
      responsables: () => c.pedir<Responsable[]>('GET', '/directorio/responsables'),
      async guardar(r) {
        exigirCelularVisible(r.telefono);
        await c.pedir('PUT', '/directorio/responsables', {
          json: {
            organismo: r.organismo,
            cargo: r.cargo,
            nombre: r.nombre,
            telefono: r.telefono,
            correo: r.correo
          },
          respuesta: 'nada'
        });
      }
    },
    historico: {
      // La lista COMPLETA, como hoy: todas las pantallas que la usan necesitan todas las vigencias (cifras de varios
      // meses, cruces entre años, llave `i`). Lo que se ahorra es volver a bajarla cuando no cambió.
      radicados: () =>
        c.pedir<HistoricoAlDia>('GET', '/historico/radicados', {
          condicional: true
        }),
      cargarVigencias: carga =>
        c.pedir<ResultadoCargaExcel>('POST', '/historico/cargas', {
          json: {
            vigencias: carga.vigencias,
            archivos: carga.archivos,
            corte: carga.corte,
            filas: carga.filas
          }
        })
    },
    auditoria: {
      eventos: () => c.pedir<EventoAuditoria[]>('GET', '/auditoria/eventos'),
      verificar: () => c.pedir<ResultadoVerificacion>('POST', '/auditoria/verificar', { repetible: true })
    },
    actividad: {
      perfiles: () => c.pedir<PerfilActividad[]>('GET', '/actividad/perfiles'),
      ultimosAccesos: () => oVacio(c.pedir<Record<string, string>>('GET', '/actividad/accesos'), {}),
      notificaciones: () => oVacio(c.pedir<Notificacion[]>('GET', '/actividad/notificaciones'), []),
      informes: () => oVacio(c.pedir('GET', '/actividad/informes'), []),
      async registrarNotificacion(n) {
        await c.pedir('POST', '/actividad/notificaciones', {
          json: {
            org: n.org,
            n: n.n,
            nombre: n.nombre ?? '',
            tel: celularOculto(n.tel) ? '' : (n.tel ?? ''),
            correo: n.correo ?? '',
            tpl: n.tpl ?? '',
            canal: n.canal ?? '',
            mensaje: n.mensaje ?? ''
          },
          respuesta: 'nada'
        });
      },
      async registrarInforme(e) {
        await c.pedir('POST', '/actividad/informes', {
          json: { alcance: e.alcance, vigencias: e.vigencias, corte: e.corte, n: e.n, huella: e.huella },
          respuesta: 'nada'
        });
      }
    },
    cruces: {
      temasManuales: () => oVacio(c.pedir<Record<string, TemaManual>>('GET', '/cruces/temas'), {}),
      revisiones: () => oVacio(c.pedir<Record<string, RevisionCruce>>('GET', '/cruces/revisiones'), {}),
      async guardarTema(llave, tema) {
        await c.pedir('PUT', '/cruces/temas', { json: { llave, tema }, respuesta: 'nada' });
      },
      async guardarRevision(clave, estado, nota = '') {
        await c.pedir('PUT', '/cruces/revisiones', { json: { clave, estado, nota }, respuesta: 'nada' });
      }
    },
    requerimientos: {
      lista: vigencia => c.pedir<Requerimiento[]>('GET', '/requerimientos', { consulta: { vigencia } }),
      async crear(r) {
        await c.pedir('POST', '/requerimientos', { json: r });
      },
      async cerrar(r, orfeo, fecha, archivo) {
        const x = await c.pedir<{ hash: string }>('POST', `/requerimientos/${id(r.id)}/cierre`, {
          sobre: {
            datos: { orfeo, fecha, tipo_archivo: 'application/pdf' },
            archivo: await archivo.arrayBuffer()
          }
        });
        return { hash: x.hash };
      },
      async escalar(n, canal) {
        await c.pedir('POST', `/requerimientos/${id(n)}/escalamientos`, {
          json: { canal },
          respuesta: 'nada'
        });
      },
      async corregir(n, x) {
        await c.pedir('POST', `/requerimientos/${id(n)}/correccion`, {
          json: {
            radicado: x.radicado,
            ente_id: x.ente_id,
            dependencia_id: x.dependencia_id,
            asunto: x.asunto,
            fecha_radicacion: x.fecha_radicacion,
            fecha_limite: x.fecha_limite,
            motivo: x.motivo
          },
          respuesta: 'nada'
        });
      },
      async reabrir(n, motivo) {
        await c.pedir('POST', `/requerimientos/${id(n)}/reapertura`, {
          json: { motivo },
          respuesta: 'nada'
        });
      },
      revisarCierreOrfeo: lineas =>
        c.pedir<RevisionCierreOrfeo>('POST', '/requerimientos/cierre-orfeo/revision', {
          json: { lineas },
          lectura: true
        }),
      cerrarConOrfeo: (lineas, motivo) =>
        c.pedir<CierreOrfeoHecho>('POST', '/requerimientos/cierre-orfeo', { json: { lineas, motivo } }),
      // «Conectar con ORFEO» (script 71)
      solicitarRevisionOrfeo: () =>
        c.pedir<SolicitudOrfeoPedida>('POST', '/requerimientos/orfeo/solicitudes', { json: {} }),
      async ultimaSolicitudOrfeo() {
        return (
          await c.pedir<{ solicitud: SolicitudOrfeo | null }>(
            'GET',
            '/requerimientos/orfeo/solicitudes/ultima'
          )
        ).solicitud;
      },
      async urlSoporte(path) {
        return (
          await c.pedir<{ url: string }>('POST', '/requerimientos/soportes/enlace', {
            json: { path },
            lectura: true
          })
        ).url;
      }
    },
    cuentas: {
      lista: () => c.pedir<Cuenta[]>('GET', '/cuentas'),
      async gestionar(accion, datos) {
        const r = await c.pedir<{ mensaje: string }>('POST', '/cuentas/acciones', {
          json: { accion, ...datos }
        });
        return { mensaje: r.mensaje };
      },
      async claveTemporal(n) {
        const r = await c.pedir<{ clave: string; mensaje: string }>(
          'POST',
          `/cuentas/${id(n)}/clave-temporal`
        );
        return { clave: r.clave, mensaje: r.mensaje };
      },
      async guardar({ id: n, ...cambio }) {
        await c.pedir('PATCH', '/cuentas/' + id(n), {
          json: { rol: cambio.rol, dependencia_id: cambio.dependencia_id, activo: cambio.activo },
          respuesta: 'nada'
        });
      }
    },
    sistema: {
      general: () => c.pedir<ConfiguracionGeneral>('GET', '/sistema/configuracion'),
      async registrarError(mensaje, detalle) {
        // Igual que Supabase: registrar un error nunca interrumpe (un error de negocio, p. ej. el límite por hora, se
        // ignora); repetirlo en Supabase si el backend falla no hace daño (repetible)
        await oVacio(
          c.pedir('POST', '/sistema/errores', {
            json: { mensaje, detalle },
            respuesta: 'nada',
            repetible: true
          }),
          undefined,
          () => true
        );
      },
      async guardar(cambios) {
        await c.pedir('PATCH', '/sistema/configuracion', { json: cambios, respuesta: 'nada' });
      },
      async probarResumen() {
        const r = await c.pedir<{ enviados: number }>('POST', '/sistema/resumen/prueba');
        return { enviados: Number(r.enviados ?? 0) };
      },
      vistaPreviaAvisos: () => c.pedir<VistaPreviaAvisos>('GET', '/sistema/avisos/vista-previa'),
      vistaPreviaAvisosRequerimientos: () =>
        c.pedir<VistaPreviaAvisosRequerimientos>('GET', '/sistema/avisos-requerimientos/vista-previa'),
      respaldos: () => c.pedir<ArchivoRespaldo[]>('GET', '/sistema/respaldos'),
      async crearRespaldo() {
        const r = await c.pedir<{ registros: number; kb: number }>('POST', '/sistema/respaldos');
        return { registros: Number(r.registros ?? 0), kb: Number(r.kb ?? 0) };
      },
      async urlRespaldo(nombre) {
        return (await c.pedir<{ url: string }>('GET', `/sistema/respaldos/${id(nombre)}/enlace`)).url;
      },
      eventos: () => c.pedir<EventoSistema[]>('GET', '/sistema/eventos'),
      async marcarRevisado(n) {
        await c.pedir('PATCH', '/sistema/eventos/' + id(n), { json: { revisado: true }, respuesta: 'nada' });
      },
      // null = «falta el script 16» (PantallaConfiguracion.tsx); sin permiso, Supabase devuelve la lista vacía (B-51)
      ultimasCargas: () =>
        oVacio(oVacio(c.pedir<CargaExcel[] | null>('GET', '/sistema/cargas'), [], sinPermiso), null)
    },
    planes: {
      datos: () => c.pedir<DatosPlanes>('GET', '/planes/datos'),
      async guardar(tipo, datos, n, version) {
        const ruta = RUTA_PLANES[tipo];
        // Ediciones a la vez (PR #254), igual que Supabase: con la versión que se abrió (plan, hallazgo o acción), el
        // backend responde 409 con MENSAJE_CONFLICTO si otra persona cambió el registro después (planes/api/rutas.py)
        const conVersion = !!version && (tipo === 'plan' || tipo === 'hall' || tipo === 'acc');
        const r = n
          ? await c.pedir<{ id: string }>('PUT', ruta + '/' + id(n), {
              json: datos,
              consulta: conVersion ? { version } : undefined
            })
          : await c.pedir<{ id: string }>('POST', ruta, { json: datos });
        return String(r.id);
      },
      async eliminar(tipo, n, motivo) {
        // Script 60: con motivo, POST …/eliminacion (el motivo va en el cuerpo, nunca en la dirección)
        if (motivo !== undefined && tipo !== 'tras')
          await c.pedir('POST', RUTA_PLANES[tipo] + '/' + id(n) + '/eliminacion', {
            json: { motivo },
            respuesta: 'nada'
          });
        else await c.pedir('DELETE', RUTA_PLANES[tipo] + '/' + id(n), { respuesta: 'nada' });
      },
      async eliminarPlan(n, motivo) {
        if (motivo !== undefined)
          await c.pedir('POST', '/planes/' + id(n) + '/eliminacion', { json: { motivo }, respuesta: 'nada' });
        else await c.pedir('DELETE', '/planes/' + id(n), { respuesta: 'nada' });
      },
      async reportar(a, o, archivo) {
        const r = await c.pedir<{ hash: string | null; id: string }>(
          'POST',
          `/planes/acciones/${id(a.id)}/avances`,
          {
            sobre: {
              datos: {
                fecha_corte: o.fecha_corte ?? '',
                cantidad: String(o.cantidad ?? ''),
                descripcion: o.descripcion ?? '',
                radicado_orfeo: o.radicado_orfeo || '',
                tipo_archivo: archivo ? 'application/pdf' : ''
              },
              archivo: archivo ? await archivo.arrayBuffer() : undefined
            }
          }
        );
        return { hash: r.hash ?? null };
      },
      async revisar(n, estado, observacion) {
        await c.pedir('POST', `/planes/avances/${id(n)}/revision`, {
          json: { estado, observacion: observacion || '' },
          respuesta: 'nada'
        });
      },
      async importar(carga) {
        return String((await c.pedir<{ id: string }>('POST', '/planes/importaciones', { json: carga })).id);
      },
      // Las mismas revisiones del navegador que hoy (tipo, tamaño y contenido); la huella y la ruta las pone el backend
      async subirDocumento(archivo, meta) {
        const nombre = meta.nombre || archivo.name || 'documento';
        const r = revisarDocumento(nombre, archivo.size);
        if ('error' in r) throw new ErrorDatos('otro', r.error);
        const buf = await archivo.arrayBuffer();
        const malo = contenidoNoCoincide(nombre, new Uint8Array(buf.slice(0, 4096)));
        if (malo) throw new ErrorDatos('otro', malo);
        const x = await c.pedir<{ id: string }>('POST', '/planes/documentos', {
          sobre: {
            datos: {
              nombre,
              tipo: meta.tipo || 'otro',
              plan_id: meta.plan_id || undefined,
              requerimiento_id: meta.requerimiento_id || undefined,
              radicado_orfeo: meta.radicado_orfeo || '',
              observaciones: meta.observaciones || ''
            },
            archivo: buf
          }
        });
        return String(x.id);
      },
      contenidoDocumento: d =>
        c.pedir<ArrayBuffer>('GET', `/planes/documentos/${id(d.id)}/contenido`, { respuesta: 'binario' }),
      async moverDocumento(n, aPapelera) {
        await c.pedir('PATCH', '/planes/documentos/' + id(n), {
          json: { papelera: aPapelera },
          respuesta: 'nada'
        });
      },
      async purgarDocumento(d) {
        await c.pedir('DELETE', '/planes/documentos/' + id(d.id), { respuesta: 'nada' });
      },
      async resolverProrroga(n, estado, radicado, fecha) {
        await c.pedir('POST', `/planes/prorrogas/${id(n)}/resolucion`, {
          json: { estado, radicado, fecha },
          respuesta: 'nada'
        });
      },
      inventarioArchivos: () => c.pedir<ArchivoInventario[]>('GET', '/planes/archivos/inventario'),
      // Como en Supabase: un archivo que no está es null (FALTA en el ZIP); si la descarga no se pudo registrar (script
      // 53), el error detiene el ZIP. Comprobar la huella («verificacion») no se registra y nunca falla.
      descargarArchivo: (it, uso = 'descarga') =>
        oVacio(
          c.pedir<ArrayBuffer | null>('POST', '/planes/archivos/contenido', {
            json: { deposito: it.deposito, path: it.path, uso },
            lectura: true,
            respuesta: 'binario'
          }),
          null,
          uso === 'verificacion' ? undefined : archivoNoExiste
        ),
      async enviarFormulacion(n) {
        await c.pedir('POST', `/planes/hallazgos/${id(n)}/envio`, { respuesta: 'nada' });
      },
      async revisarFormulacion(n, estado, observacion) {
        await c.pedir('POST', `/planes/hallazgos/${id(n)}/revision`, {
          json: { estado, observacion: observacion || '' },
          respuesta: 'nada'
        });
      },
      async marcarSia(planId, fecha) {
        const r = await c.pedir<{ hallazgos: number }>('POST', `/planes/${id(planId)}/sia`, {
          json: { fecha }
        });
        return Number(r.hallazgos ?? 0);
      },
      // Script 51: el ordenador del gasto y el PDF firmado viajan en el cuerpo; la ruta y la huella las pone el backend
      // (aplicacion/plan_firmado.py), que llama a pm_cargar_plan_firmado
      async cargarPlanFirmado(planId, archivo, ordenadorGasto) {
        const r = await c.pedir<{ id: string }>('POST', `/planes/${id(planId)}/plan-firmado`, {
          sobre: {
            datos: { ordenador_gasto: ordenadorGasto, tipo_archivo: 'application/pdf' },
            archivo: await archivo.arrayBuffer()
          }
        });
        return String(r.id);
      },
      async buscarInforme(contraloria, numero) {
        const filas = await oVacio(
          c.pedir<{ plan_id: string; ejercicio: string; creado_por: string }[]>(
            'POST',
            '/planes/informes/buscar',
            { json: { contraloria, numero }, lectura: true }
          ),
          []
        );
        return filas.map(r => ({
          plan_id: String(r.plan_id),
          ejercicio: String(r.ejercicio ?? ''),
          creado_por: String(r.creado_por ?? '')
        }));
      },
      async papelera() {
        const filas = await c.pedir<ElementoPapelera[]>('GET', '/planes/papelera');
        return filas.map(x => ({ ...x, audit_id: String(x.audit_id) }));
      },
      async restaurar(auditId) {
        return String(
          (await c.pedir<{ resumen: string }>('POST', `/planes/papelera/${id(auditId)}/restauracion`)).resumen
        );
      }
    }
  };
}
