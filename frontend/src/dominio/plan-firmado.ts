// Planes de mejoramiento · script 51: la suscripción de un PM_01 (CGSC) se registra con las DOS firmas y el plan firmado
// (decisión de Erika del 8-dic-2026; dictamen docs/datic/FLUJO_FIRMA_PLAN_MEJORAMIENTO.md).
// Cuando Control Interno valida todos los hallazgos, el plan VUELVE A LA DEPENDENCIA («En firmas (dependencia)»): la
// dependencia imprime el PM_01, lo firman el secretario (ordenador del gasto) y el Alcalde (representante legal), y la
// dependencia carga el PDF firmado. Después Control Interno (o el Super administrador como respaldo) registra la
// suscripción. Planes de la CGR (F14) y «OTRO»: se suscriben en SIRECI y basta el representante legal (script 43).
// Mismas reglas y textos que la base (supabase/51_suscripcion_dos_firmas.sql): aquí se muestran antes de intentarlo.
import { estadoDe } from './formulacion';
import { ESTADO_PLAN, type DatosPlanes, type DocumentoArchivo, type Plan } from './planes';

/** Texto del estado derivado (sin columna nueva): plan en formulación con todos los hallazgos validados. */
export const TEXTO_EN_FIRMAS = 'En firmas (dependencia)';

/** ¿El plan está «en firmas»? En formulación, con al menos un hallazgo y todos validados por Control Interno. */
export function enFirmas(p: Pick<Plan, 'id' | 'estado'>, d: Pick<DatosPlanes, 'hallazgos' | 'v28'>): boolean {
  if (p.estado !== 'formulacion' || !d.v28) return false;
  const hall = d.hallazgos.filter(h => h.plan_id === p.id);
  return hall.length > 0 && hall.every(h => estadoDe(h) === 'validado');
}

/** Estado que se muestra en la lista y en la ficha del plan. */
export function etiquetaEstadoPlan(
  p: Pick<Plan, 'id' | 'estado'>,
  d: Pick<DatosPlanes, 'hallazgos' | 'v28'>
): string {
  return enFirmas(p, d) ? TEXTO_EN_FIRMAS : ESTADO_PLAN[p.estado] || p.estado;
}

/** El PM_01 de la CGSC lleva dos firmas; el F14 de la CGR (y «OTRO»), una (la del representante legal). */
export const exigeDosFirmas = (p: Pick<Plan, 'formato'>) => p.formato === 'PM_01_CGSC';

/** Ruta del PDF firmado en el depósito «archivo» (la misma que exige la base: <plan>/plan_firmado_<ms>.pdf). */
export const rutaPlanFirmado = (planId: string, marca: number) => `${planId}/plan_firmado_${marca}.pdf`;

/** Documento del plan firmado vigente (enlazado al plan y fuera de la papelera), si la cuenta lo ve. */
export function planFirmadoDe(
  p: Pick<Plan, 'plan_firmado_doc_id'>,
  d: Pick<DatosPlanes, 'documentos'>
): DocumentoArchivo | null {
  if (!p.plan_firmado_doc_id) return null;
  return (d.documentos ?? []).find(x => x.id === p.plan_firmado_doc_id && !x.eliminado_at) ?? null;
}

/** Mensaje de la base cuando falta el plan firmado al registrar la suscripción. */
export const FALTA_PDF =
  'Falta el plan firmado (PDF con las dos firmas): la dependencia debe cargarlo antes de registrar la suscripción';

/** Nombre del ordenador del gasto: 5 a 200 caracteres sin contar espacios al principio y al final (como la base). */
export function errorOrdenador(nombre: string | null | undefined): string | null {
  const n = (nombre ?? '').trim();
  if (n.length < 5)
    return 'Indique el nombre del ordenador del gasto que firmó el plan (segunda firma del PM_01)';
  if (n.length > 200) return 'El nombre del ordenador del gasto admite hasta 200 caracteres';
  return null;
}

/** El PDF que se carga: PDF de verdad («%PDF-» al principio) y de hasta 10 MB (igual que un soporte de avance). */
export function errorPdfFirmado(
  archivo: { nombre: string; tipo: string; tamano: number; cabecera: string } | null
) {
  if (!archivo) return 'Adjunte el PDF del plan firmado';
  if (archivo.tipo && archivo.tipo !== 'application/pdf' && !/\.pdf$/i.test(archivo.nombre))
    return 'El plan firmado debe ser un archivo PDF';
  if (archivo.tamano <= 0) return 'El archivo está vacío';
  if (archivo.tamano > 10 * 1024 * 1024) return 'El PDF supera 10 MB';
  if (archivo.cabecera !== '%PDF-') return 'El archivo no parece ser un PDF válido';
  return null;
}

/**
 * ¿Esta cuenta puede cargar el plan firmado? La dependencia que participa en el plan (secretario o enlace con un
 * hallazgo o una acción de su dependencia, o que creó el plan) o el Super administrador (respaldo), con el plan «en
 * firmas». Control Interno no lo carga: lo revisa y registra. La base lo vuelve a comprobar (pm_cargar_plan_firmado).
 */
export function puedeCargarPlanFirmado(
  p: Pick<Plan, 'id' | 'estado'> & { created_by?: string | null },
  d: Pick<DatosPlanes, 'hallazgos' | 'acciones' | 'v28' | 'v51'>,
  rol: string,
  depPropia: number | null,
  uid = ''
): boolean {
  if (!d.v51 || !enFirmas(p, d)) return false;
  if (rol === 'admin') return true;
  if (rol !== 'secretario' && rol !== 'enlace') return false;
  return (
    (!!uid && p.created_by === uid) ||
    (depPropia != null &&
      (d.hallazgos.some(h => h.plan_id === p.id && Number(h.dependencia_id) === Number(depPropia)) ||
        d.acciones.some(a => a.plan_id === p.id && Number(a.dependencia_id) === Number(depPropia))))
  );
}

/**
 * Lo que impide REGISTRAR la suscripción por las dos firmas (además de la regla H1 y del firmante del 43). Solo con el
 * script 51 y en un PM_01. Mismos textos que la base, en el mismo orden (primero el ordenador, después el PDF).
 */
export function bloqueosDosFirmas(p: Plan, d: Pick<DatosPlanes, 'documentos' | 'v51'>): string[] {
  if (!d.v51 || !exigeDosFirmas(p)) return [];
  const b: string[] = [];
  const errO = errorOrdenador(p.ordenador_gasto);
  if (errO) b.push(errO);
  if (!planFirmadoDe(p, d)) b.push(FALTA_PDF);
  return b;
}
