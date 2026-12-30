// Módulo operativo: requerimientos vivos de la vigencia. Copia de la 2.x: decorate y counts de
// src/js/05-reglas-de-negocio.js, diasTxt de 02-utilidades.js, y vTablero, renderReqRows y saveReq de
// 07-vistas-operacion.js. Paridad comprobada en pruebas/paridad-requerimientos.test.ts.
import { calcularSemaforo, ETIQUETA_SEMAFORO, type Semaforo } from './semaforo';
import { normalizarTexto } from './temas';

/** Fila de public.v_requerimientos (la vista agrega ente, sigla y dependencia). */
export interface Requerimiento {
  id: string;
  radicado: string;
  vigencia: number;
  ente_id: number;
  dependencia_id: number;
  asunto: string;
  fecha_radicacion: string;
  fecha_limite: string;
  estado: 'abierto' | 'cerrado';
  orfeo_salida: string | null;
  fecha_cierre: string | null;
  soporte_path: string | null;
  soporte_hash: string | null;
  escalado_at: string | null;
  ente?: string | null;
  ente_sigla?: string | null;
  dependencia?: string | null;
}
export interface RequerimientoVivo extends Requerimiento {
  dias: number;
  sem: Semaforo;
  venc: boolean;
  /** Nombre y sigla del ente y nombre de la dependencia, resueltos con los catálogos. */
  ente_n: string;
  ente_s: string;
  dep_n: string;
}

/** decorate de la 2.x. `hoy` es la fecha de Colombia; `diasRojo`, el umbral de Configuración. */
export function decorar(
  r: Requerimiento,
  hoy: string,
  diasRojo: number,
  entes: readonly { id: number; nombre: string; sigla?: string | null }[],
  deps: readonly { id: number; nombre: string }[]
): RequerimientoVivo {
  const s = calcularSemaforo({ estado: r.estado, fechaLimite: r.fecha_limite }, hoy, diasRojo);
  const e = entes.find(x => x.id === r.ente_id);
  return {
    ...r,
    dias: s.dias,
    sem: s.semaforo,
    venc: s.vencido,
    ente_n: e?.nombre || r.ente || '—',
    ente_s: e?.sigla || r.ente_sigla || '',
    dep_n: deps.find(d => d.id === r.dependencia_id)?.nombre || r.dependencia || '—'
  };
}

export interface Conteo {
  total: number;
  rojo: number;
  amarillo: number;
  verde: number;
}
export const conteos = (lista: readonly RequerimientoVivo[]): Conteo =>
  lista.reduce<Conteo>(
    (a, r) => {
      a.total++;
      a[r.sem]++;
      return a;
    },
    { total: 0, rojo: 0, amarillo: 0, verde: 0 }
  );

/** diasTxt de la 2.x. */
export const textoDias = (d: number) =>
  d < 0 ? `Vencido hace ${-d} d` : d === 0 ? 'Vence hoy' : d === 1 ? 'Vence mañana' : `En ${d} días`;

// ---------- Tablero y métricas (vTablero) ----------
export interface ResumenTablero {
  k: Conteo;
  /** Porcentaje cerrado (redondeado). */
  pct: number;
  porEnte: [string, Conteo][];
  proximos: RequerimientoVivo[];
  porDependencia: [string, { n: number; rojo: number }][];
}
export function resumenTablero(lista: readonly RequerimientoVivo[]): ResumenTablero {
  const k = conteos(lista),
    pct = k.total ? Math.round((k.verde * 100) / k.total) : 0;
  const byEnte: Record<string, RequerimientoVivo[]> = {};
  for (const r of lista) (byEnte[r.ente_n] = byEnte[r.ente_n] ?? []).push(r);
  const porEnte = Object.entries(byEnte)
    .sort((a, b) => b[1].length - a[1].length)
    .map(([n, l]) => [n, conteos(l)] as [string, Conteo]);
  const abiertos = lista.filter(r => r.estado === 'abierto');
  const proximos = abiertos
    .slice()
    .sort((a, b) => a.dias - b.dias)
    .slice(0, 6);
  const byDep: Record<string, { n: number; rojo: number }> = {};
  for (const r of abiertos) {
    const o = (byDep[r.dep_n] = byDep[r.dep_n] ?? { n: 0, rojo: 0 });
    o.n++;
    if (r.sem === 'rojo') o.rojo++;
  }
  const porDependencia = Object.entries(byDep)
    .sort((a, b) => b[1].rojo - a[1].rojo || b[1].n - a[1].n)
    .slice(0, 6);
  return { k, pct, porEnte, proximos, porDependencia };
}

// ---------- Requerimientos (renderReqRows) ----------
export interface FiltroRequerimientos {
  q: string;
  sem: '' | Semaforo;
  /** id del ente como texto, o vacío. */
  ente: string;
  dep: string;
}
const ORDEN_SEM: Readonly<Record<Semaforo, number>> = { rojo: 0, amarillo: 1, verde: 2 };
export function filtrarRequerimientos(
  lista: readonly RequerimientoVivo[],
  f: FiltroRequerimientos
): RequerimientoVivo[] {
  const q = f.q.toLowerCase().trim();
  return lista
    .filter(
      r =>
        (!f.sem || r.sem === f.sem) &&
        (!f.ente || String(r.ente_id) === f.ente) &&
        (!f.dep || String(r.dependencia_id) === f.dep) &&
        (!q ||
          [r.radicado, r.asunto, r.ente_n, r.dep_n, r.orfeo_salida].some(x =>
            String(x || '')
              .toLowerCase()
              .includes(q)
          ))
    )
    .sort((a, b) => ORDEN_SEM[a.sem] - ORDEN_SEM[b.sem] || a.dias - b.dias);
}

// ---------- Nuevo requerimiento (saveReq) ----------
/**
 * Formatos aceptados del radicado de entrada de un requerimiento registrado a mano, en UN solo lugar (decisión de
 * Erika del 20-dic-2026: además de 2026EE004812 llegan «E-2026-123456» y 16 dígitos seguidos sin letras). Para
 * aceptar otro formato se agrega aquí y en los otros dos lugares que lo exigen: el backend
 * (backend/src/control_entes/modules/requerimientos/dominio/modelos.py, FORMATOS_RADICADO) y la base (restricción
 * requerimientos_radicado_fmt, supabase/12_operativo_desde_historico.sql:24-25). Los casos que vienen del histórico
 * (con hist_key) aceptan cualquier texto.
 */
export const FORMATOS_RADICADO: readonly { rx: RegExp; ejemplo: (vigencia: number) => string }[] = [
  { rx: /^[0-9]{4}[A-Z]{2}[0-9]{4,10}$/, ejemplo: v => v + 'EE004812' },
  { rx: /^E-[0-9]{4}-[0-9]{6}$/, ejemplo: v => 'E-' + v + '-123456' },
  { rx: /^[0-9]{16}$/, ejemplo: () => '16 dígitos seguidos' }
];
/** ¿El radicado (ya sin espacios y en mayúsculas) tiene uno de los formatos aceptados? */
export const radicadoValido = (rad: string) => FORMATOS_RADICADO.some(f => f.rx.test(rad));
/** «2026EE004812, E-2026-123456 o 16 dígitos seguidos». */
export const ejemplosRadicado = (vigencia: number) => {
  const e = FORMATOS_RADICADO.map(f => f.ejemplo(vigencia));
  return e.length < 2 ? (e[0] ?? '') : e.slice(0, -1).join(', ') + ' o ' + e[e.length - 1];
};
export interface NuevoRequerimiento {
  radicado: string;
  asunto: string;
  fechaRadicacion: string;
  fechaLimite: string;
}
/** Validaciones de saveReq, en el mismo orden y con los mismos textos. Devuelve el error o null. */
export function validarNuevo(
  n: NuevoRequerimiento,
  vigencia: number,
  existentes: readonly { radicado: string }[]
): string | null {
  const rad = n.radicado.trim().toUpperCase(),
    asu = n.asunto.trim();
  if (!radicadoValido(rad)) return 'Radicado inválido. Formatos aceptados: ' + ejemplosRadicado(vigencia);
  if (asu.length < 4) return 'Escribe el asunto del requerimiento';
  if (!n.fechaRadicacion || !n.fechaLimite) return 'Completa las fechas';
  if (n.fechaLimite < n.fechaRadicacion) return 'La fecha límite no puede ser anterior a la radicación';
  if (existentes.some(r => r.radicado === rad)) return 'Ese radicado ya existe en esta vigencia';
  return null;
}

// ---------- Corregir un requerimiento mal registrado (script 62; decisión de Erika del 27-dic-2026) ----------
/**
 * Lo que se corrige: SOLO estos datos (radicado, ente, dependencia, asunto, fecha de recibo y fecha de vencimiento),
 * todos con su valor nuevo, y el motivo. El estado de cierre, quién cerró, el ORFEO de salida, el PDF de soporte y la
 * vigencia NO se corrigen (la base los protege: req_cierre_guard del 39 y trg_req_z62_correccion del 62). La tabla
 * requerimientos no tiene «tipo» (supabase/01_schema.sql:89-117): no hay tipo que corregir.
 */
export interface CorreccionRequerimiento {
  radicado: string;
  ente_id: number;
  dependencia_id: number;
  asunto: string;
  fecha_radicacion: string;
  fecha_limite: string;
  motivo: string;
}
/** Texto de la base (corregir_requerimiento, script 62) para un requerimiento que vino del Excel de control. */
export const MENSAJE_DEL_EXCEL =
  'Este requerimiento viene del Excel de control: corríjalo en el Excel y vuelva a cargarlo.';
/** Límites del motivo: los mismos de la base (corregir_requerimiento, supabase/62_corregir_requerimiento.sql). */
export const MOTIVO_CORRECCION = { minimo: 10, maximo: 1000 } as const;
/**
 * Revisiones de la ventana «Corregir requerimiento», en este orden (el backend las repite con los mismos textos:
 * validar_correccion en backend/…/requerimientos/dominio/modelos.py): que sea uno registrado en la app, las de
 * validarNuevo (sin la de «ya existe», que decide la base entre todas las vigencias), que haya algún cambio y el
 * motivo. Devuelve el error o null.
 * «Registrado en la app»: la vista no trae hist_key (supabase/22_fecha_colombia.sql:69-73), pero la base obliga a que
 * todo requerimiento sin hist_key tenga un radicado con formato (requerimientos_radicado_fmt, script 61); uno con el
 * radicado fuera de formato viene, sin duda, del Excel. Uno del Excel con radicado de formato válido lo rechaza la
 * base con el mismo texto.
 */
export function validarCorreccion(
  c: CorreccionRequerimiento,
  antes: Pick<
    Requerimiento,
    'radicado' | 'vigencia' | 'ente_id' | 'dependencia_id' | 'asunto' | 'fecha_radicacion' | 'fecha_limite'
  >
): string | null {
  if (!radicadoValido(antes.radicado)) return MENSAJE_DEL_EXCEL;
  const e = validarNuevo(
    {
      radicado: c.radicado,
      asunto: c.asunto,
      fechaRadicacion: c.fecha_radicacion,
      fechaLimite: c.fecha_limite
    },
    antes.vigencia,
    []
  );
  if (e) return e;
  const igual =
    c.radicado.trim().toUpperCase() === antes.radicado &&
    c.ente_id === antes.ente_id &&
    c.dependencia_id === antes.dependencia_id &&
    c.asunto.trim() === antes.asunto &&
    c.fecha_radicacion === antes.fecha_radicacion &&
    c.fecha_limite === antes.fecha_limite;
  if (igual) return 'No hay cambios para guardar.';
  const m = c.motivo.trim();
  if (m.length < MOTIVO_CORRECCION.minimo)
    return 'Escriba el motivo de la corrección (mínimo 10 caracteres).';
  if (m.length > MOTIVO_CORRECCION.maximo) return 'El motivo de la corrección admite hasta 1000 caracteres.';
  return null;
}

// ---------- Reabrir un requerimiento cerrado por error (script 63; decisión de Erika del 27-dic-2026) ----------
/** Límites del motivo: los mismos de la base (reabrir_requerimiento, supabase/63_reabrir_requerimiento.sql). */
export const MOTIVO_REAPERTURA = { minimo: 10, maximo: 1000 } as const;
/**
 * Revisiones de la ventana «Reabrir requerimiento», en este orden (el backend las repite con los mismos textos:
 * validar_reapertura en backend/…/requerimientos/dominio/modelos.py), el mismo orden de la base: el motivo (sin contar
 * los espacios de los lados) y que esté cerrado. Quién puede (solo el Super administrador con su código) lo decide la
 * base. Devuelve el error o null.
 */
export function validarReapertura(motivo: string, antes: Pick<Requerimiento, 'estado'>): string | null {
  const m = motivo.trim();
  if (m.length < MOTIVO_REAPERTURA.minimo)
    return 'Escriba el motivo de la reapertura (mínimo 10 caracteres).';
  if (m.length > MOTIVO_REAPERTURA.maximo) return 'El motivo de la reapertura admite hasta 1000 caracteres.';
  if (antes.estado !== 'cerrado') return 'Este requerimiento no está cerrado: no hay nada que reabrir.';
  return null;
}

// ---------- Cerrar con el radicado ORFEO de respuesta, sin PDF (script 70; decisión de Erika del 29-dic-2026) ----------
/** Límites del motivo: los mismos de la base (cerrar_con_orfeo, supabase/70_cerrar_con_radicado_orfeo.sql). */
export const MOTIVO_CIERRE_ORFEO = { minimo: 10, maximo: 1000 } as const;
/**
 * Motivo de «Cerrar con ORFEO» (sin contar los espacios de los lados). El backend lo repite con los mismos textos
 * (validar_motivo_cierre_orfeo en backend/…/requerimientos/dominio/modelos.py). Devuelve el error o null.
 */
export function validarMotivoCierreOrfeo(motivo: string): string | null {
  const m = motivo.trim();
  if (m.length < MOTIVO_CIERRE_ORFEO.minimo)
    return 'Escriba el motivo del cierre con ORFEO (mínimo 10 caracteres).';
  if (m.length > MOTIVO_CIERRE_ORFEO.maximo)
    return 'El motivo del cierre con ORFEO admite hasta 1000 caracteres.';
  return null;
}

// ---------- Cargar respuesta ORFEO (vCarga) ----------
/** Búsqueda del caso en la carga ORFEO (sin tildes ni mayúsculas, como nrmTxt de la 2.x). */
export const coincideCaso = (r: RequerimientoVivo, q: string) => {
  const t = normalizarTexto(q).trim();
  return !t || [r.radicado, r.ente_n, r.ente_s, r.dep_n, r.asunto].some(v => normalizarTexto(v).includes(t));
};

/**
 * Caso que se cierra en «Cargar respuesta ORFEO»: el elegido si está entre los visibles; si no, el primero visible.
 * Si la búsqueda no deja ninguno visible, NINGUNO (antes se tomaba el primero de todos y se cerraba un caso que no
 * estaba a la vista: revisión por roles del 20-dic-2026, falla 2).
 */
export const casoACerrar = <T extends { id: string }>(
  visibles: readonly T[],
  elegido: string | null
): T | undefined => visibles.find(r => r.id === elegido) ?? visibles[0];

/**
 * Vistas que muestran el selector de vigencia de la barra superior (VISTAS_CON_VIGENCIA de la 2.x, sin «carga» ni
 * «alertas»: esas dos muestran los abiertos de todas las vigencias; revisión por roles del 20-dic-2026, falla 3).
 */
export const VISTAS_CON_VIGENCIA = ['tablero', 'requerimientos', 'reportes'] as const;
/** Vigencias del selector: la actual y las dos anteriores. */
export const vigenciasSelector = (anio: number) => [anio, anio - 1, anio - 2];

/** Validaciones de "Guardar y marcar en verde" (vCarga), en el mismo orden y con los mismos textos. */
export function validarCarga(
  d: {
    orfeo: string;
    fecha: string;
    archivo: { nombre: string; tipo: string; tamano: number; cabecera: string } | null;
  },
  r: Pick<Requerimiento, 'fecha_radicacion'>,
  hoy: string,
  existentes: readonly Pick<Requerimiento, 'orfeo_salida'>[],
  fechaCorta: (f: string) => string
): string | null {
  if (!/^[0-9]{10,20}$/.test(d.orfeo)) return 'El radicado ORFEO debe tener entre 10 y 20 dígitos';
  if (orfeoRepetido(d.orfeo, existentes)) return 'Este radicado ORFEO ya está asociado a otro requerimiento';
  if (!d.fecha) return 'Indica la fecha de envío';
  if (d.fecha > hoy) return 'La fecha de envío no puede ser futura';
  if (d.fecha < r.fecha_radicacion)
    return 'La fecha de envío no puede ser anterior a la radicación (' + fechaCorta(r.fecha_radicacion) + ')';
  const a = d.archivo;
  if (!a) return 'Adjunta el soporte en PDF';
  if (a.tipo !== 'application/pdf' && !/\.pdf$/i.test(a.nombre)) return 'El soporte debe ser un archivo PDF';
  if (a.tamano > 10 * 1024 * 1024) return 'El PDF supera los 10 MB';
  if (a.cabecera !== '%PDF-') return 'El archivo no parece ser un PDF válido';
  return null;
}
/** ¿El ORFEO ya está en otro requerimiento de la vigencia? (DEMO_or_loaded de la 2.x). */
export const orfeoRepetido = (v: string, existentes: readonly Pick<Requerimiento, 'orfeo_salida'>[]) =>
  existentes.some(r => r.orfeo_salida === v);

/** Ruta del PDF en el depósito soportes: el radicado sin tildes ni símbolos (closeReq de la 2.x). */
export function rutaSoporte(r: Pick<Requerimiento, 'radicado' | 'vigencia'>, ahora: number): string {
  const seguro = String(r.radicado)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9._-]+/g, '_')
    .slice(0, 60);
  return `${r.vigencia}/${seguro}_${ahora}.pdf`;
}

// ---------- Alertas y escalamiento (vAlertas y waLink) ----------
/** Requerimientos en rojo (los más urgentes primero), cuántos vencidos y cuántos sin escalar. */
export function alertas(lista: readonly RequerimientoVivo[]) {
  const rojos = lista.filter(r => r.sem === 'rojo').sort((a, b) => a.dias - b.dias);
  return { rojos, vencidos: rojos.filter(r => r.venc), pendientes: rojos.filter(r => !r.escalado_at) };
}
/** Mensaje y enlaces de WhatsApp y correo de una alerta (waLink). */
export function mensajeAlerta(
  r: RequerimientoVivo,
  celular: string,
  correoDependencia: string,
  fechaCorta: (f: string) => string
) {
  const msg =
    `Cordial saludo. Se informa que el requerimiento ${r.radicado} del ente ${r.ente_n}, a cargo de ${r.dep_n}, ` +
    (r.dias < 0
      ? `se encuentra vencido desde el ${fechaCorta(r.fecha_limite)}. `
      : `vence el ${fechaCorta(r.fecha_limite)} (${textoDias(r.dias).toLowerCase()}). `) +
    `Asunto: ${r.asunto} Se solicita dar respuesta de manera prioritaria y registrar el radicado ORFEO de salida en el sistema Control de Entes.`;
  return {
    msg,
    wa: 'https://wa.me/' + celular + '?text=' + encodeURIComponent(msg),
    mail:
      'mailto:' +
      encodeURIComponent(correoDependencia) +
      '?subject=' +
      encodeURIComponent('Alerta de cumplimiento ' + r.radicado) +
      '&body=' +
      encodeURIComponent(msg)
  };
}
/** Enlace al correo de Control Disciplinario para un vencido. */
export const enlaceDisciplinario = (correo: string, r: Pick<Requerimiento, 'radicado'>, msg: string) =>
  'mailto:' +
  correo +
  '?subject=' +
  encodeURIComponent('Requerimiento vencido ' + r.radicado) +
  '&body=' +
  encodeURIComponent(msg);

// ---------- Reportes y exportación (vReportes y exportCsv) ----------
/**
 * Consolidado por ente (en el orden en que aparecen) y total de la vigencia. `pct` es el «% cerrados» (cerrados ÷
 * total); no es el cumplimiento de «Cumplimiento por secretaría», que mide la respuesta a tiempo.
 */
export function consolidado(lista: readonly RequerimientoVivo[]) {
  const k = conteos(lista);
  const byEnte: Record<string, RequerimientoVivo[]> = {};
  for (const r of lista) (byEnte[r.ente_n] = byEnte[r.ente_n] ?? []).push(r);
  return {
    k,
    pct: k.total ? Math.round((k.verde * 100) / k.total) : 0,
    porEnte: Object.entries(byEnte).map(([n, l]) => {
      const q = conteos(l);
      return { ente: n, ...q, pct: Math.round((q.verde * 100) / q.total) };
    })
  };
}
export const archivoCsvRequerimientos = (vigencia: number) => `control_entes_${vigencia}.csv`;
/** Filas de control_entes_<vigencia>.csv (exportCsv de la 2.x). */
export function filasCsvRequerimientos(lista: readonly RequerimientoVivo[]): unknown[][] {
  return [
    [
      'Radicado',
      'Vigencia',
      'Ente',
      'Dependencia',
      'Asunto',
      'Radicación',
      'Límite',
      'Estado',
      'Semáforo',
      'ORFEO salida',
      'Fecha cierre',
      'SHA-256 soporte'
    ],
    ...lista.map(r => [
      r.radicado,
      r.vigencia,
      r.ente_n,
      r.dep_n,
      r.asunto,
      r.fecha_radicacion,
      r.fecha_limite,
      r.estado,
      ETIQUETA_SEMAFORO[r.sem],
      r.orfeo_salida,
      r.fecha_cierre,
      r.soporte_hash
    ])
  ];
}
