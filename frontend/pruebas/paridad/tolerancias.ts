// B-51: lo ÚNICO que se acepta distinto entre los dos caminos, con su motivo (docs/backend/B51_PARIDAD.md §4 y §5).
// `tolerada`: no le quita nada al usuario ni cambia un dato. `abierta`: diferencia REAL que espera una decisión; el
// programa la muestra siempre y no la cuenta como igual. Lo que no esté aquí hace fallar la comparación.

export interface Regla {
  id: string;
  clase: 'tolerada' | 'abierta';
  /** módulo.método (y opcionalmente el detalle y el perfil) a los que aplica. */
  operacion: RegExp;
  detalle?: RegExp;
  perfil?: RegExp;
  /** Qué resultado de la comparación explica. */
  resultado: 'mensaje' | 'negacion' | 'valor';
  /** Lo que debe decir cada camino (en `valor`, la ruta de CADA diferencia debe cumplir `ruta`). */
  directo?: RegExp;
  api?: RegExp;
  ruta?: RegExp;
  motivo: string;
}

export const REGLAS: readonly Regla[] = [];
