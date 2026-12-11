// Único punto de entrada a la capa de datos (D-24, plan §7.2): entrega la implementación según la variante.
// B-50: si la publicación trae la dirección del backend (VITE_BACKEND_URL), cada módulo de los cuatro grupos del
// bloque E puede ir por el backend cuando su interruptor (leído en tiempo de ejecución) está encendido. Sin
// dirección, el resultado es EXACTAMENTE el de antes: el mismo objeto de datos/supabase, sin ninguna llamada nueva.
import type { Datos } from './contratos';
import type { Entorno } from '../config/entorno';
import { ALMACEN_SESION } from '../config/sesion';
import { datosDemo } from './demo';
import {
  crearClienteSupabase,
  datosSupabase,
  tokenDeAcceso,
  type AlmacenSesion,
  type ClienteSupabase
} from './supabase';
import { crearClienteApi, type Pedidor } from './api/cliente';
import { datosApi } from './api';
import { conInterruptor, crearAvisador } from './api/combinar';
import { crearInterruptor } from './api/interruptor';

export function crearDatos(entorno: Entorno): Datos {
  const remitente = entorno.remitente ?? '';
  if (entorno.variante === 'demo') return { ...datosDemo(), remitente };
  // institucional y privada: la base real. leerEntorno ya validó la dirección y que la clave sea la publicable.
  return armarDatos(
    crearClienteSupabase(entorno.supabaseUrl, entorno.supabaseAnonKey, almacenSesion(ALMACEN_SESION)),
    entorno
  );
}

/**
 * sessionStorage si se eligió guardar la sesión solo en la pestaña; si no, o si el navegador lo bloquea, undefined
 * (supabase-js usa entonces su almacén de siempre). Con 'local' ni siquiera se toca sessionStorage.
 */
export function almacenSesion(
  eleccion: 'local' | 'pestana',
  pestana: () => AlmacenSesion | undefined = () =>
    (globalThis as { sessionStorage?: AlmacenSesion }).sessionStorage
): AlmacenSesion | undefined {
  if (eleccion !== 'pestana') return undefined;
  try {
    return pestana() ?? undefined;
  } catch {
    return undefined;
  }
}

/** Separado para probarlo con un cliente simulado: con o sin backend, según la dirección. */
export function armarDatos(sb: ClienteSupabase, entorno: Entorno, pedidor?: Pedidor): Datos {
  const directo: Datos = { ...datosSupabase(sb), remitente: entorno.remitente ?? '' };
  if (!entorno.backendUrl) return directo;
  const api = datosApi(crearClienteApi(entorno.backendUrl, () => tokenDeAcceso(sb), pedidor));
  const interruptor = crearInterruptor({ base: entorno.backendUrl, pedidor });
  const avisar = crearAvisador((m, d) => directo.sistema.registrarError(m, d));
  return conInterruptor(directo, api, interruptor, avisar);
}

export type { Datos } from './contratos';
