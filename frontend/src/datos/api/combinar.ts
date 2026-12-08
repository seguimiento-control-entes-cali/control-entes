// Une la implementación de Supabase y la del backend según el interruptor (B-50). Por cada llamada:
//  1. módulo apagado (o sin implementación en el backend, o escritura con el modo «solo_lectura") → Supabase directo,
//     exactamente la misma función de hoy;
//  2. módulo encendido → backend; si el backend FALLA (FalloBackend), el módulo se apaga en esta pestaña
//     (ENFRIAMIENTO_MS), se registra el hecho y:
//       · lectura u operación que el backend con seguridad no hizo → se repite en Supabase y el usuario no lo nota;
//       · escritura sin respuesta (no se sabe si quedó hecha) → NO se repite sola (evita cierres o registros dobles):
//         se muestra «no se pudo confirmar» y el siguiente intento ya va directo a Supabase.
//  Los errores de negocio del backend (ErrorDatos) se muestran igual que hoy, sin volver a Supabase.
import { ErrorDatos, type Datos } from '../contratos';
import { FalloBackend } from './cliente';
import { ESCRITURAS, type DatosApi } from './index';
import { MODULOS_CONECTABLES, type Interruptor, type ModuloConectable } from './interruptor';
import { avisoEnConsola } from './http';

/** Qué se registra cuando un módulo vuelve a Supabase (sin datos personales: módulo, operación y motivo). */
export interface AvisoVuelta {
  modulo: ModuloConectable;
  operacion: string;
  motivo: string;
  estado: number;
  repetidaEnSupabase: boolean;
}

export const MENSAJE_SIN_CONFIRMAR =
  'No se pudo confirmar si la operación quedó guardada (el servidor no respondió). La aplicación volvió a la ' +
  'conexión directa: revise si el cambio aparece antes de repetirlo.';

type Metodo = (...a: unknown[]) => Promise<unknown>;

export function conInterruptor(
  supabase: Datos,
  api: DatosApi,
  interruptor: Interruptor,
  avisar: (a: AvisoVuelta) => void
): Datos {
  const salida: Datos = { ...supabase };
  for (const modulo of MODULOS_CONECTABLES) {
    const directo = supabase[modulo] as unknown as Record<string, unknown>;
    const porApi = api[modulo] as unknown as Record<string, unknown>;
    const envuelto: Record<string, unknown> = { ...directo };
    for (const [operacion, f] of Object.entries(directo)) {
      if (typeof f !== 'function') continue;
      const deSupabase = f as Metodo;
      const delBackend = porApi[operacion] as Metodo | undefined;
      const escribe = ESCRITURAS[modulo].includes(operacion);
      envuelto[operacion] = async (...args: unknown[]) => {
        const modo = await interruptor.modo(modulo);
        if (!modo || typeof delBackend !== 'function' || (escribe && modo === 'solo_lectura'))
          return deSupabase.apply(directo, args);
        try {
          return await delBackend.apply(porApi, args);
        } catch (e) {
          if (!(e instanceof FalloBackend)) throw e;
          if (e.apagaModulo) {
            interruptor.apagarPorFallo(modulo);
            avisar({
              modulo,
              operacion,
              motivo: e.message,
              estado: e.estado,
              repetidaEnSupabase: e.seguroReintentar
            });
          }
          if (e.seguroReintentar) return deSupabase.apply(directo, args);
          throw new ErrorDatos('red', MENSAJE_SIN_CONFIRMAR);
        }
      };
    }
    (salida as unknown as Record<string, unknown>)[modulo] = envuelto;
  }
  return salida;
}

/**
 * Registro de las vueltas a Supabase: en la consola y en «Configuración → Salud del sistema» (registrar_error_app del
 * script 17, por Supabase DIRECTO porque el backend puede estar caído). Una vez por módulo cada `cadaMs`.
 */
export function crearAvisador(
  registrar: (mensaje: string, detalle: Record<string, unknown>) => Promise<void>,
  ahora: () => number = () => Date.now(),
  cadaMs = 5 * 60_000
): (a: AvisoVuelta) => void {
  const ultimo = new Map<ModuloConectable, number>();
  return a => {
    const antes = ultimo.get(a.modulo);
    if (antes !== undefined && ahora() - antes < cadaMs) return;
    ultimo.set(a.modulo, ahora());
    avisoEnConsola(`[backend] ${a.modulo}.${a.operacion}: ${a.motivo}; vuelve a Supabase directo`);
    registrar(`Backend: el módulo ${a.modulo} volvió a Supabase directo`, {
      origen: 'backend-b50',
      modulo: a.modulo,
      operacion: a.operacion,
      motivo: a.motivo,
      estado: a.estado,
      repetida_en_supabase: a.repetidaEnSupabase
    }).catch(() => undefined);
  };
}
