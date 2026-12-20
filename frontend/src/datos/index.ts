// Único punto de entrada a la capa de datos (D-24, plan §7.2): entrega la implementación según la variante.
// B-50: si la publicación trae la dirección del backend (VITE_BACKEND_URL), cada módulo de los cuatro grupos del
// bloque E puede ir por el backend cuando su interruptor (leído en tiempo de ejecución) está encendido. Sin
// dirección, el resultado es EXACTAMENTE el de antes: el mismo objeto de datos/supabase, sin ninguna llamada nueva.
import type { Datos } from './contratos';
import type { Entorno } from '../config/entorno';
import { datosDemo } from './demo';
import { crearClienteSupabase, datosSupabase, tokenDeAcceso, type ClienteSupabase } from './supabase';
import { crearClienteApi, type Pedidor } from './api/cliente';
import { datosApi } from './api';
import { conInterruptor, crearAvisador } from './api/combinar';
import { crearInterruptor } from './api/interruptor';
import { vigilarPagina, type VentanaConEventos } from './api/pagina';

export function crearDatos(entorno: Entorno): Datos {
  const remitente = entorno.remitente ?? '';
  if (entorno.variante === 'demo') return { ...datosDemo(), remitente };
  // institucional y privada: la base real. leerEntorno ya validó la dirección y que la clave sea la publicable.
  return armarDatos(crearClienteSupabase(entorno.supabaseUrl, entorno.supabaseAnonKey), entorno);
}

/** Separado para probarlo con un cliente simulado: con o sin backend, según la dirección. */
export function armarDatos(
  sb: ClienteSupabase,
  entorno: Entorno,
  pedidor?: Pedidor,
  ventana?: VentanaConEventos
): Datos {
  const directo: Datos = { ...datosSupabase(sb), remitente: entorno.remitente ?? '' };
  if (!entorno.backendUrl) return directo;
  const esperarSiSeVa = vigilarPagina(ventana);
  const cliente = crearClienteApi(entorno.backendUrl, () => tokenDeAcceso(sb), pedidor, esperarSiSeVa);
  const api = datosApi(cliente);
  const interruptor = crearInterruptor({ base: entorno.backendUrl, pedidor, esperarSiSeVa });
  const avisar = crearAvisador((m, d) => directo.sistema.registrarError(m, d));
  const datos = conInterruptor(directo, api, interruptor, avisar);
  return {
    ...datos,
    auth: { ...directo.auth, salir: olvidandoAlSalir(directo.auth.salir, cliente.olvidar) }
  };
}

/**
 * Olvida antes y después de salir: lo que una pantalla alcance a pedir mientras se cierra la sesión tampoco queda en
 * memoria. Pasa los argumentos tal cual (si `salir` llega a recibir alguno, no se pierde en silencio).
 */
export function olvidandoAlSalir<A extends unknown[]>(
  salir: (...a: A) => Promise<void>,
  olvidar: () => void
): (...a: A) => Promise<void> {
  return async (...a) => {
    olvidar();
    try {
      await salir(...a);
    } finally {
      olvidar();
    }
  };
}

export type { Datos } from './contratos';
