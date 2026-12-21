// ¿Hay una carga o descarga de archivos en curso? La sesión no se cierra por inactividad mientras tanto
// (app/inactividad.tsx): cortar un PDF o el Excel de control a la mitad perdería el trabajo de la persona.
import type { Datos } from '../datos/contratos';

type Operaciones = { [M in keyof Datos]?: readonly (keyof NonNullable<Datos[M]>)[] };

/** Operaciones que pueden tardar: suben o bajan archivos, o mandan muchos registros de una vez. */
export const OPERACIONES_LARGAS = {
  catalogos: ['subirPlantillaOficio'],
  historico: ['cargarVigencias'],
  requerimientos: ['cerrar'],
  planes: [
    'reportar',
    'importar',
    'subirDocumento',
    'cargarPlanFirmado',
    'contenidoDocumento',
    'descargarArchivo'
  ],
  sistema: ['crearRespaldo']
} satisfies Operaciones;

export interface DatosVigilados {
  datos: Datos;
  /** true si alguna operación larga que empezó hace menos de `topeMs` sigue sin terminar (una colgada deja de contar). */
  enCurso: (topeMs: number) => boolean;
}

/** Los mismos datos, contando las operaciones largas sin terminar. Todo lo demás pasa sin tocarse. */
export function vigilarCargas(datos: Datos): DatosVigilados {
  const inicios = new Set<{ desde: number }>();
  const salida: Datos = { ...datos };
  for (const [modulo, nombres] of Object.entries(OPERACIONES_LARGAS)) {
    const original = (datos as unknown as Record<string, object>)[modulo];
    if (!original) continue;
    (salida as unknown as Record<string, unknown>)[modulo] = new Proxy(original, {
      get(objeto, nombre) {
        const f: unknown = Reflect.get(objeto, nombre);
        if (typeof f !== 'function' || !(nombres as readonly unknown[]).includes(nombre)) return f;
        return async (...args: unknown[]) => {
          const inicio = { desde: Date.now() };
          inicios.add(inicio);
          try {
            return await (f as (...a: unknown[]) => Promise<unknown>).apply(objeto, args);
          } finally {
            inicios.delete(inicio);
          }
        };
      }
    });
  }
  return { datos: salida, enCurso: tope => [...inicios].some(i => Date.now() - i.desde < tope) };
}
