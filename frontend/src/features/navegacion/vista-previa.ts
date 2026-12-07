// Vista previa por rol (src/js/18-acciones.js de la 2.x: vpAplicar, vpBloquear): el Super administrador ve la app como
// la vería otro rol o una dependencia. Se filtra en el navegador lo mismo que la base filtraría para esa persona y es
// de solo lectura: cualquier intento de guardar, cargar o enviar se rechaza antes de llegar a la base.
import type { Datos } from '../../datos/contratos';
import { claveOrganismo } from '../../dominio/directorio';
import { alcanceOrganismo } from '../../dominio/historico';
import { vistaPorDependencia } from '../../dominio/planes';
import type { Rol } from '../../dominio/roles';

export const AVISO_VISTA_PREVIA =
  'Vista previa por rol: es solo de lectura. Vuelva a "Mi vista" para hacer cambios.';

export interface VistaPrevia {
  rol: Rol;
  dependenciaId: number | null;
}

export const conDependencia = (rol: Rol) => rol === 'secretario' || rol === 'enlace';

/** Lo único que se puede llamar durante la vista previa: lecturas. Lo demás (y lo que se agregue) queda bloqueado. */
const LECTURAS: Readonly<Record<string, readonly string[]>> = {
  auth: ['sesionActual', 'tieneVerificacion', 'celularesVerificados', 'salir'],
  identidad: ['miPerfil'],
  catalogos: ['entes', 'dependencias', 'configuracion'],
  directorio: ['organismos', 'responsables'],
  historico: ['radicados'],
  auditoria: ['eventos', 'verificar'],
  actividad: ['perfiles', 'ultimosAccesos', 'notificaciones', 'informes'],
  cruces: ['temasManuales', 'revisiones'],
  requerimientos: ['lista', 'urlSoporte'],
  cuentas: ['lista'],
  sistema: ['general', 'vistaPreviaAvisos', 'respaldos', 'urlRespaldo', 'eventos', 'ultimasCargas'],
  planes: ['datos', 'contenidoDocumento', 'inventarioArchivos', 'descargarArchivo', 'papelera']
};

const bloqueado = () => Promise.reject(new Error(AVISO_VISTA_PREVIA));

function soloLectura<T extends object>(repo: T, lecturas: readonly string[], propias: Partial<T>): T {
  return new Proxy(repo, {
    get(t, k, r) {
      if (typeof k === 'string' && k in propias) return propias[k as keyof T];
      const v = Reflect.get(t, k, r) as unknown;
      if (typeof v !== 'function') return v;
      return typeof k === 'string' && lecturas.includes(k)
        ? (v as (...a: unknown[]) => unknown).bind(t)
        : bloqueado;
    }
  });
}

/** Los mismos datos, de solo lectura y, para secretaría y enlace, limitados a la dependencia elegida. */
export function datosVistaPrevia(datos: Datos, vp: VistaPrevia): Datos {
  const dep = conDependencia(vp.rol) ? vp.dependenciaId : null;
  const nombreDep = async () =>
    (await datos.catalogos.dependencias()).find(d => d.id === dep)?.nombre ?? null;
  const filtros: { [K in keyof Datos]?: Partial<Datos[K]> } =
    dep === null
      ? {}
      : {
          // RLS req_read: solo los de su dependencia (reload de la 2.x durante la vista previa)
          requerimientos: {
            lista: async (v: number) =>
              (await datos.requerimientos.lista(v)).filter(r => r.dependencia_id === dep)
          },
          // pmDemoView y pmLoad de la 2.x: sus acciones; sin traslados, prórrogas, informes ni documentos
          planes: {
            datos: async () => {
              const d = await datos.planes.datos();
              return {
                ...vistaPorDependencia(d, dep),
                traslados: [],
                v19: d.v19,
                v20: d.v20,
                prorrogas: [],
                informes: [],
                documentos: []
              };
            }
          },
          // HIST.rows y NOTIF de la 2.x: solo los de la dependencia
          historico: {
            radicados: async () => {
              const [h, n] = await Promise.all([datos.historico.radicados(), nombreDep()]);
              const org = alcanceOrganismo(vp.rol, n, h.filas);
              return { ...h, filas: h.filas.filter(f => f.org === org) };
            }
          },
          actividad: {
            notificaciones: async () => {
              const [l, n] = await Promise.all([datos.actividad.notificaciones(), nombreDep()]);
              const k = claveOrganismo(n);
              return l.filter(x => claveOrganismo(x.org) === k);
            }
          }
        };
  const salida: Record<string, unknown> = { ...datos };
  for (const [clave, repo] of Object.entries(datos)) {
    if (repo && typeof repo === 'object')
      salida[clave] = soloLectura(
        repo as object,
        LECTURAS[clave] ?? [],
        (filtros[clave as keyof Datos] ?? {}) as Partial<object>
      );
  }
  return salida as unknown as Datos;
}
