// Vigencias (años) que muestran las pantallas, en UN solo lugar: las que traen los datos más el año en curso de
// Colombia. Nada de años escritos a mano: el 1 de enero aparece el año nuevo y siguen visibles los anteriores
// (revisión por roles del 20-dic-2026, fallas 3 y 4).
import { fechaColombia, partes } from './fechas';

/** Año en curso en Colombia (no el del reloj del equipo en UTC). */
export const anioActual = (ahora: Date = new Date()): number => partes(fechaColombia(ahora)).anio;

/** Vigencias válidas de los datos (sin repetir), de la más reciente a la más antigua. */
export function vigenciasDeDatos(datos: Iterable<number | null | undefined>): number[] {
  const s = new Set<number>();
  for (const v of datos) if (typeof v === 'number' && Number.isInteger(v) && v > 1900 && v < 10000) s.add(v);
  return [...s].sort((a, b) => b - a);
}

/** Vigencias para elegir: las de los datos más el año en curso, de la más reciente a la más antigua. */
export const vigenciasConActual = (datos: Iterable<number | null | undefined>, ahora: Date = new Date()) =>
  vigenciasDeDatos([...datos, anioActual(ahora)]);

/**
 * Vigencia que se muestra primero en las pantallas del histórico: la más reciente que tiene datos (el 1 de enero,
 * mientras no se cargue el Excel del año nuevo, sigue la del año anterior); sin datos, el año en curso.
 */
export const vigenciaPorDefecto = (datos: Iterable<number | null | undefined>, ahora: Date = new Date()) =>
  vigenciasDeDatos(datos)[0] ?? anioActual(ahora);

/** «2024, 2025 y 2026» (de la más antigua a la más reciente). */
export function textoVigencias(vigs: readonly number[]): string {
  const a = [...vigs].sort((x, y) => x - y).map(String);
  return a.length < 2 ? (a[0] ?? '') : a.slice(0, -1).join(', ') + ' y ' + a[a.length - 1];
}

/** «2024 - 2026» (o un solo año). */
export function rangoVigencias(vigs: readonly number[], sep = ' - '): string {
  if (!vigs.length) return '';
  const min = Math.min(...vigs),
    max = Math.max(...vigs);
  return min === max ? String(min) : `${min}${sep}${max}`;
}

/**
 * Vigencias en las que se buscan requerimientos ABIERTOS fuera de la elegida (Alertas, Cargar respuesta ORFEO y el
 * aviso de Tablero y Requerimientos): el año en curso y los cinco anteriores. La base guarda cada requerimiento con su
 * vigencia y la lista se pide por vigencia (índice idx_req_vigencia del script 01), así que se consultan una a una.
 */
export const ANIOS_ATRAS_ABIERTOS = 5;
export const vigenciasAbiertos = (ahora: Date = new Date()): number[] => {
  const a = anioActual(ahora);
  return Array.from({ length: ANIOS_ATRAS_ABIERTOS + 1 }, (_, i) => a - i);
};

/**
 * Vigencias en las que se buscan los requerimientos para enlazar el OFICIO DE REMISIÓN de un plan de mejoramiento
 * (Planes: formulario del plan, importar, norma y tarjeta del oficio): el año en curso y el anterior. El informe final
 * de una auditoría llega en un año y el plan se formula, importa o suscribe semanas después, muchas veces ya en el año
 * nuevo: en enero el oficio es casi siempre del año anterior (y el 1 de enero aún no hay requerimientos del año nuevo).
 */
export const vigenciasOficios = (ahora: Date = new Date()): number[] => {
  const a = anioActual(ahora);
  return [a, a - 1];
};
