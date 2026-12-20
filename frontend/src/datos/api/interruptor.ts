// Interruptor por módulo leído EN TIEMPO DE EJECUCIÓN (B-50; decisión P-22 en docs/backend/DISENO_BACKEND.md §25).
// La 3.0 pregunta al backend qué grupos del bloque E están encendidos (GET /api/v1/interruptor, sin sesión y sin
// caché). Lo decide la configuración del SERVIDOR del backend (CE_GRUPOS_API), no la base ni la pantalla de
// Configuración: ningún administrador de la app puede encender un módulo. Valor seguro: si no se puede leer, si la
// respuesta no es la esperada o si el backend no responde, TODO APAGADO (la 3.0 sigue directo a Supabase).
import { conTiempo, pedidorDelNavegador, type Pedidor } from './http';
import { sinEspera, type EsperarSiSeVa } from './pagina';

/** Los cuatro grupos de la conexión en semana y media (CONVIVENCIA_SIN_RIESGO.md §4.3). */
export type Grupo = 'lectura' | 'requerimientos' | 'planes' | 'sistema_cuentas';
/** Contratos que se pueden pasar al backend. `auth` (al final, P-02) e `identidad` (sin grupo, P-24) nunca. */
export type ModuloConectable =
  | 'catalogos'
  | 'auditoria'
  | 'directorio'
  | 'historico'
  | 'actividad'
  | 'cruces'
  | 'requerimientos'
  | 'planes'
  | 'sistema'
  | 'cuentas';
/**
 * completo: lecturas y escrituras del módulo van al backend (opción A de P-24).
 * solo_lectura: solo las lecturas; las escrituras siguen directo a Supabase (opción B de P-24).
 */
export type Modo = 'completo' | 'solo_lectura';

export const GRUPOS: Readonly<Record<Grupo, readonly ModuloConectable[]>> = {
  lectura: ['catalogos', 'auditoria', 'directorio', 'historico', 'actividad', 'cruces'],
  requerimientos: ['requerimientos'],
  planes: ['planes'],
  sistema_cuentas: ['sistema', 'cuentas']
};
export const MODULOS_CONECTABLES: readonly ModuloConectable[] = Object.values(GRUPOS).flat();

/** Cada cuánto se vuelve a leer, cuánto se espera la respuesta y cuánto queda apagado un módulo que falló. */
export const VIGENCIA_MS = 60_000;
export const ESPERA_MS = 3_000;
export const ENFRIAMIENTO_MS = 5 * 60_000;

/**
 * Valida la respuesta del backend: `{ "grupos": { "lectura": "completo", ... } }`. Cualquier otra forma, un grupo
 * desconocido o un modo desconocido se ignoran (nunca encienden nada).
 */
export function leerRespuesta(j: unknown): Map<ModuloConectable, Modo> {
  const out = new Map<ModuloConectable, Modo>();
  const grupos = (j as { grupos?: unknown } | null)?.grupos;
  if (!grupos || typeof grupos !== 'object' || Array.isArray(grupos)) return out;
  for (const [g, m] of Object.entries(grupos as Record<string, unknown>)) {
    if (!Object.prototype.hasOwnProperty.call(GRUPOS, g)) continue;
    if (m !== 'completo' && m !== 'solo_lectura') continue;
    for (const modulo of GRUPOS[g as Grupo]) out.set(modulo, m);
  }
  return out;
}

export interface Interruptor {
  /** Modo del módulo ahora (null = apagado: directo a Supabase). Lee de nuevo si la lectura anterior venció. */
  modo(modulo: ModuloConectable): Promise<Modo | null>;
  /**
   * Apaga el módulo en ESTA pestaña durante ENFRIAMIENTO_MS (el backend falló): vuelve a Supabase directo. La próxima
   * llamada de cualquier módulo lee de nuevo el interruptor: si el monitor apagó el grupo (B-53), los demás módulos del
   * grupo lo saben sin esperar a que venza la lectura anterior ni fallar uno por uno.
   */
  apagarPorFallo(modulo: ModuloConectable): void;
}

export function crearInterruptor(o: {
  base: string;
  pedidor?: Pedidor;
  ahora?: () => number;
  vigenciaMs?: number;
  esperaMs?: number;
  enfriamientoMs?: number;
  /** Si la página se está yendo, la lectura cortada no apaga nada (pagina.ts). */
  esperarSiSeVa?: EsperarSiSeVa;
}): Interruptor {
  const url = o.base.replace(/\/+$/, '') + '/api/v1/interruptor';
  const pedidor: Pedidor = o.pedidor ?? pedidorDelNavegador;
  const ahora = o.ahora ?? (() => Date.now());
  const vigencia = o.vigenciaMs ?? VIGENCIA_MS;
  const espera = o.esperaMs ?? ESPERA_MS;
  const esperarSiSeVa = o.esperarSiSeVa ?? sinEspera;
  const enfriamiento = o.enfriamientoMs ?? ENFRIAMIENTO_MS;
  let estado = new Map<ModuloConectable, Modo>();
  let leidoEn = -Infinity;
  let enCurso: Promise<void> | null = null;
  const apagados = new Map<ModuloConectable, number>();

  async function leer(): Promise<void> {
    let nuevo = new Map<ModuloConectable, Modo>();
    try {
      nuevo = await conTiempo(espera, async signal => {
        // Sin sesión ni cookies, y sin caché (ni del navegador ni del service worker)
        const r = await pedidor(url, {
          method: 'GET',
          headers: { Accept: 'application/json' },
          cache: 'no-store',
          credentials: 'omit',
          signal
        });
        return r.ok ? leerRespuesta(await r.json()) : new Map<ModuloConectable, Modo>();
      });
    } catch {
      await esperarSiSeVa();
      nuevo = new Map(); // sin respuesta, tiempo agotado o respuesta ilegible: todo apagado
    }
    estado = nuevo;
    leidoEn = ahora();
  }

  return {
    async modo(modulo) {
      if (ahora() - leidoEn >= vigencia) {
        enCurso ??= leer().finally(() => {
          enCurso = null;
        });
        await enCurso;
      }
      const hasta = apagados.get(modulo);
      if (hasta !== undefined) {
        if (ahora() < hasta) return null;
        apagados.delete(modulo);
      }
      return estado.get(modulo) ?? null;
    },
    apagarPorFallo(modulo) {
      apagados.set(modulo, ahora() + enfriamiento);
      leidoEn = -Infinity;
    }
  };
}
