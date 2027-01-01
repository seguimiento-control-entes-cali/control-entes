// Piezas comunes del módulo operativo: la vigencia elegida en la barra superior (S.vigencia y #selVigencia de la 2.x)
// y la lista de requerimientos de esa vigencia con su semáforo (reload + decorate).
import { useQueries, useQuery } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { fechaColombia } from '../../dominio/fechas';
import {
  decorar,
  vigenciasSelector,
  type Requerimiento,
  type RequerimientoVivo
} from '../../dominio/requerimientos';
import { ETIQUETA_SEMAFORO, type Semaforo } from '../../dominio/semaforo';
import { anioActual, vigenciaPorDefecto, vigenciasAbiertos, vigenciasDeDatos } from '../../dominio/vigencias';
import { Icono } from '../../shared/ui';
import { useDatos } from '../sesion/contexto';

const ContextoVigencia = createContext<{
  vigencia: number;
  cambiar: (v: number) => void;
  /** true mientras se averigua con qué vigencia se abre (todavía no se eligió ninguna en el selector). */
  decidiendo: boolean;
} | null>(null);

/** Años que tienen al menos un requerimiento (función fija para useQueries, igual que unirListas). */
const aniosConDatos = (rs: readonly { data?: Requerimiento[]; isPending: boolean }[]) => ({
  anios: rs.flatMap(r => (r.data ?? []).map(x => x.vigencia)),
  pendiente: rs.some(r => r.isPending)
});

/**
 * Vigencia elegida en la barra superior. Se abre en la vigencia MÁS RECIENTE QUE TIENE REQUERIMIENTOS
 * (`vigenciaPorDefecto`, la misma regla del histórico): el 1 de enero, mientras no se registre ni se cargue nada del
 * año nuevo, Tablero, Requerimientos y Reportes siguen en el año anterior en vez de abrir vacíos; el año en curso
 * sigue en el selector (`SelectorVigencia`). Para saberlo usa las mismas listas por vigencia que ya pide la barra
 * superior (`useAbiertosTodasLasVigencias`, misma llave ['requerimientos', año]): ni peticiones nuevas ni cambios en
 * el contrato del backend. Se decide UNA vez: si después llegan datos de un año más nuevo, la pantalla no salta sola
 * (el aviso «Hay N abiertos de …» ofrece cambiar).
 */
export function ProveedorVigencia({ children, activa = true }: { children: ReactNode; activa?: boolean }) {
  const { requerimientos } = useDatos();
  const anios = useMemo(() => vigenciasAbiertos(), []);
  const [elegida, cambiar] = useState<number | null>(null);
  const [inicial, fijarInicial] = useState<number | null>(null);
  // Las listas se piden SOLO mientras falta decidir y en una pantalla con vigencia (`activa`, la pone el Marco con
  // VISTAS_CON_VIGENCIA): el proveedor envuelve TODA la aplicación, así que sin esto el Centro de mando, Planes o
  // Directorio pedirían las 6 listas al entrar y otra vez cada vez que se vuelve a la ventana (validación PR #292).
  const listas = useQueries({
    queries: anios.map(v => ({
      queryKey: ['requerimientos', v],
      queryFn: () => requerimientos.lista(v),
      enabled: activa && inicial === null && elegida === null
    })),
    combine: aniosConDatos
  });
  // Se fija durante el render, una sola vez, cuando ya respondieron todas las listas (con datos o con error)
  if (inicial === null && !listas.pendiente) fijarInicial(vigenciaPorDefecto(listas.anios));
  const decidiendo = elegida === null && inicial === null && listas.pendiente;
  const vigencia = elegida ?? inicial ?? anioActual();
  const valor = useMemo(() => ({ vigencia, cambiar, decidiendo }), [vigencia, decidiendo]);
  return <ContextoVigencia.Provider value={valor}>{children}</ContextoVigencia.Provider>;
}
export function useVigencia() {
  const v = useContext(ContextoVigencia);
  if (!v) throw new Error('useVigencia se usó fuera de <ProveedorVigencia>');
  return v;
}

/** Selector de la barra superior: la vigencia actual, las dos anteriores y toda vigencia con requerimientos abiertos. */
export function SelectorVigencia() {
  const { vigencia, cambiar } = useVigencia();
  const { porVigencia } = useAbiertosTodasLasVigencias();
  const opciones = vigenciasDeDatos([...vigenciasSelector(anioActual()), ...porVigencia.keys(), vigencia]);
  return (
    <select
      id="selVigencia"
      title="Vigencia"
      aria-label="Vigencia"
      value={vigencia}
      onChange={e => cambiar(+e.target.value)}
    >
      {opciones.map(v => (
        <option key={v} value={v}>
          Vigencia {v}
        </option>
      ))}
    </select>
  );
}

/** Catálogos y umbral con que se decora cada requerimiento (semáforo, ente y dependencia). */
function useDecoracion() {
  const { catalogos } = useDatos();
  const entes = useQuery({ queryKey: ['entes'], queryFn: () => catalogos.entes() });
  const deps = useQuery({ queryKey: ['dependencias'], queryFn: () => catalogos.dependencias() });
  const config = useQuery({ queryKey: ['configuracion'], queryFn: () => catalogos.configuracion() });
  const diasRojo = config.data?.diasRojo ?? 5;
  const decorarTodos = useCallback(
    (filas: readonly Requerimiento[]) => {
      const hoy = fechaColombia(new Date());
      return filas.map(r => decorar(r, hoy, diasRojo, entes.data ?? [], deps.data ?? []));
    },
    [entes.data, deps.data, diasRojo]
  );
  return {
    decorarTodos,
    entes: entes.data ?? [],
    deps: deps.data ?? [],
    diasRojo,
    correoDisciplinario: config.data?.correoDisciplinario ?? '',
    cargando: entes.isPending || deps.isPending
  };
}

/** Requerimientos de la vigencia elegida, con su semáforo (la base ya limita a secretario y enlace por RLS). */
export function useRequerimientosVivos() {
  const { requerimientos } = useDatos();
  const { vigencia, decidiendo } = useVigencia();
  const lista = useQuery({
    queryKey: ['requerimientos', vigencia],
    queryFn: () => requerimientos.lista(vigencia)
  });
  const { decorarTodos, cargando, ...resto } = useDecoracion();
  const vivos = useMemo<RequerimientoVivo[]>(
    () => decorarTodos(lista.data ?? []),
    [lista.data, decorarTodos]
  );
  return {
    vigencia,
    vivos,
    ...resto,
    cargando: decidiendo || lista.isPending || cargando,
    error: lista.error as Error | null
  };
}

/** Une las listas de cada vigencia (función fija: así useQueries solo la recalcula cuando cambia alguna lista). */
const unirListas = (rs: readonly { data?: Requerimiento[]; isPending: boolean; error: Error | null }[]) => ({
  filas: rs.flatMap(r => r.data ?? []),
  pendiente: rs.some(r => r.isPending),
  error: rs.find(r => r.error)?.error ?? null
});

/**
 * Requerimientos de TODAS las vigencias recientes (el año en curso y los cinco anteriores, `vigenciasAbiertos`), con
 * su semáforo. Lo usan Alertas y Cargar respuesta ORFEO, que deben mostrar los abiertos de cualquier año: el 1 de
 * enero los vencidos del año anterior no pueden desaparecer. Comparte la caché de cada vigencia con
 * `useRequerimientosVivos` (misma llave ['requerimientos', año]).
 */
export function useAbiertosTodasLasVigencias() {
  const { requerimientos } = useDatos();
  const anios = useMemo(() => vigenciasAbiertos(), []);
  const listas = useQueries({
    queries: anios.map(v => ({ queryKey: ['requerimientos', v], queryFn: () => requerimientos.lista(v) })),
    combine: unirListas
  });
  const { decorarTodos, cargando, ...resto } = useDecoracion();
  const vivos = useMemo<RequerimientoVivo[]>(() => decorarTodos(listas.filas), [listas.filas, decorarTodos]);
  const porVigencia = useMemo(() => {
    const m = new Map<number, number>();
    for (const r of vivos) if (r.estado === 'abierto') m.set(r.vigencia, (m.get(r.vigencia) ?? 0) + 1);
    return m;
  }, [vivos]);
  return {
    vivos,
    porVigencia,
    ...resto,
    cargando: listas.pendiente || cargando,
    error: listas.error
  };
}

/**
 * Anotación de Tablero y Requerimientos (pedido de Erika, 1-ene-2027): si la vigencia elegida es el año en curso y
 * todavía no tiene requerimientos, pero el año anterior sí, explica por qué está vacía y dónde consultar el anterior.
 * El selector de la barra superior se llama «Vigencia» (SelectorVigencia: title y aria-label «Vigencia», opciones
 * «Vigencia AAAA»). Mismo diseño que el aviso de otras vigencias (banner).
 */
export function AvisoAnioNuevoSinDatos() {
  const { vigencia, vivos, cargando, error } = useRequerimientosVivos();
  const todas = useAbiertosTodasLasVigencias();
  const anterior = vigencia - 1;
  const hayAnterior = todas.vivos.some(r => r.vigencia === anterior);
  if (vigencia !== anioActual() || cargando || error || vivos.length || todas.cargando || !hayAnterior)
    return null;
  return (
    <div className="banner" role="note" id="avisoAnioNuevo">
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        <Icono nombre="fa-circle-info" />
        <span>
          Por ser año nuevo, aún no hay requerimientos de {vigencia}. Para consultar {anterior}, elíjalo en el
          selector <b>Vigencia</b> de la parte de arriba.
        </span>
      </div>
    </div>
  );
}

/**
 * Aviso de Tablero y Requerimientos: «Hay N abiertos de 2026 · Ver vigencia 2026» por cada vigencia distinta de la
 * elegida que tiene requerimientos abiertos.
 */
export function AvisoAbiertosOtrasVigencias() {
  const { vigencia, cambiar } = useVigencia();
  const { porVigencia } = useAbiertosTodasLasVigencias();
  const otras = [...porVigencia.entries()].filter(([v]) => v !== vigencia).sort((a, b) => b[0] - a[0]);
  if (!otras.length) return null;
  return (
    <div className="banner" role="status" id="avisoOtrasVigencias">
      {otras.map(([v, n]) => (
        <div key={v} style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <Icono nombre="fa-triangle-exclamation" />
          <span>
            Hay <b>{n}</b> {n === 1 ? 'requerimiento abierto' : 'requerimientos abiertos'} de {v}
          </span>
          <button className="btn sm" type="button" onClick={() => cambiar(v)}>
            Ver vigencia {v}
          </button>
        </div>
      ))}
    </div>
  );
}

/** Píldora del semáforo (pill de la 2.x). */
export function PildoraSemaforo({ sem }: { sem: Semaforo }) {
  return (
    <span className={'pill ' + sem}>
      <i />
      {ETIQUETA_SEMAFORO[sem].toUpperCase()}
    </span>
  );
}

export const PUEDE_REGISTRAR = ['admin', 'enlace'];
export const PUEDE_CERRAR = ['admin', 'secretario', 'enlace'];
export const PUEDE_ESCALAR = ['admin', 'alcalde', 'control_interno', 'enlace'];
