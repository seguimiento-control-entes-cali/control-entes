// B-51: lo ÚNICO que se acepta distinto entre los dos caminos, con su motivo (docs/backend/B51_PARIDAD.md §4 y §5).
// `tolerada`: no le quita nada al usuario ni cambia un dato. `abierta`: diferencia REAL que espera una decisión o un
// cambio antes de encender el grupo; el programa la muestra siempre y no la cuenta como igual. Lo que no esté aquí hace
// fallar la comparación.
import type { Resultado } from './ejecutar';

export interface Regla {
  id: string;
  clase: 'tolerada' | 'abierta';
  /** módulo.método (y opcionalmente el detalle y el perfil) a los que aplica. */
  operacion: RegExp;
  detalle?: RegExp;
  perfil?: RegExp;
  /** Qué resultado de la comparación explica. */
  resultado: Resultado | readonly Resultado[];
  /** Lo que debe decir cada camino. */
  directo?: RegExp;
  api?: RegExp;
  /** La ruta de CADA diferencia debe cumplirla. */
  ruta?: RegExp;
  motivo: string;
}

/** Lo que responde el backend cuando el permiso se niega en la ruta (core/permisos.py), antes de tocar la base. */
const SIN_PERMISO =
  /^\[(sin_permiso\] (Su rol no tiene permiso para esta operación\.|La sesión no tiene rol efectivo: falta la verificación en dos pasos\.)|cuenta_inactiva\] La cuenta está inactiva\.)$/;
const TODAS = /./;

export const REGLAS: readonly Regla[] = [
  {
    id: 'T-01',
    clase: 'tolerada',
    operacion: TODAS,
    resultado: 'mensaje',
    directo:
      /permiso|Solo |Tu rol|Sesión no válida|row-level security|Control Interno|dependencia responsable|La dependencia/i,
    api: SIN_PERMISO,
    motivo: 'Los dos niegan el permiso; solo cambia la frase'
  },
  {
    id: 'T-02',
    clase: 'tolerada',
    operacion: TODAS,
    resultado: 'negacion',
    api: SIN_PERMISO,
    motivo: 'Sin permiso, el directo entrega una lista vacía (RLS) y el backend lo dice'
  }
];

/** Pasos con varios perfiles en los que lo correcto es que NADIE pueda (o que la función simulada falle). */
export const SOLO_RECHAZOS: readonly RegExp[] = [/^sistema\.probarResumen: /];
