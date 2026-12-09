// Script 51: las dos firmas del PM_01 y el plan firmado que carga la dependencia. Mismos textos y reglas que la base
// (supabase/51_suscripcion_dos_firmas.sql: pm_planes_firmas_guard y pm_cargar_plan_firmado).
import { describe, expect, it } from 'vitest';
import type { DatosPlanes, DocumentoArchivo, Plan } from './planes';
import { columnasInstaladas } from './planes';
import {
  FALTA_PDF,
  TEXTO_EN_FIRMAS,
  bloqueosDosFirmas,
  enFirmas,
  errorOrdenador,
  errorPdfFirmado,
  etiquetaEstadoPlan,
  exigeDosFirmas,
  planFirmadoDe,
  puedeCargarPlanFirmado,
  rutaPlanFirmado
} from './plan-firmado';

const PLAN = 'p-51';
const plan = (o: Partial<Plan> = {}): Plan =>
  ({ id: PLAN, estado: 'formulacion', formato: 'PM_01_CGSC', ordenador_gasto: '', ...o }) as Plan;
const doc = (o: Partial<DocumentoArchivo> = {}): DocumentoArchivo => ({
  id: 'doc-1',
  plan_id: PLAN,
  tipo: 'soporte',
  nombre: 'Plan de mejoramiento firmado.pdf',
  path: `${PLAN}/plan_firmado_1.pdf`,
  mime: 'application/pdf',
  tamano: 1000,
  sha256: 'a'.repeat(64),
  created_at: '2026-12-09T10:00:00Z',
  ...o
});
const datos = (o: Partial<DatosPlanes> = {}, estados: (string | undefined)[] = ['validado', 'validado']) =>
  ({
    planes: [],
    hallazgos: estados.map((e, i) => ({
      id: 'h' + i,
      plan_id: PLAN,
      dependencia_id: 7,
      formulacion_estado: e
    })),
    acciones: [{ id: 'a1', plan_id: PLAN, dependencia_id: 8 }],
    avances: [],
    documentos: [],
    v28: true,
    v43: true,
    v51: true,
    ...o
  }) as unknown as DatosPlanes;

describe('«En firmas (dependencia)»: estado derivado, sin columna nueva', () => {
  it('en formulación con todos los hallazgos validados', () => {
    expect(enFirmas(plan(), datos())).toBe(true);
    expect(etiquetaEstadoPlan(plan(), datos())).toBe(TEXTO_EN_FIRMAS);
    expect(TEXTO_EN_FIRMAS).toBe('En firmas (dependencia)');
  });
  it('no, si falta validar un hallazgo, si no hay hallazgos o si el plan ya se suscribió', () => {
    expect(enFirmas(plan(), datos({}, ['validado', 'enviado']))).toBe(false);
    expect(enFirmas(plan(), datos({}, []))).toBe(false);
    expect(enFirmas(plan({ estado: 'en_ejecucion' }), datos())).toBe(false);
    expect(etiquetaEstadoPlan(plan({ estado: 'en_ejecucion' }), datos())).toBe('En ejecución');
  });
  it('sin el 28 (sin formulación por hallazgo) no hay estado «en firmas»', () => {
    expect(enFirmas(plan(), datos({ v28: false }))).toBe(false);
  });
});

describe('quién carga el plan firmado (pm_cargar_plan_firmado)', () => {
  it('la dependencia con un hallazgo o una acción del plan, y el Super administrador como respaldo', () => {
    expect(puedeCargarPlanFirmado(plan(), datos(), 'secretario', 7)).toBe(true);
    expect(puedeCargarPlanFirmado(plan(), datos(), 'enlace', 8)).toBe(true);
    expect(puedeCargarPlanFirmado(plan(), datos(), 'admin', null)).toBe(true);
  });
  it('quien creó el plan también (como en la base)', () => {
    expect(puedeCargarPlanFirmado({ ...plan(), created_by: 'u1' }, datos(), 'enlace', 99, 'u1')).toBe(true);
    expect(puedeCargarPlanFirmado({ ...plan(), created_by: null }, datos(), 'enlace', 99, '')).toBe(false);
  });
  it('no: Control Interno (lo revisa y registra), el Despacho, otra dependencia', () => {
    expect(puedeCargarPlanFirmado(plan(), datos(), 'control_interno', null)).toBe(false);
    expect(puedeCargarPlanFirmado(plan(), datos(), 'alcalde', null)).toBe(false);
    expect(puedeCargarPlanFirmado(plan(), datos(), 'secretario', 99)).toBe(false);
  });
  it('no antes de que Control Interno valide todo, ni sin el 51', () => {
    expect(puedeCargarPlanFirmado(plan(), datos({}, ['validado', 'devuelto']), 'secretario', 7)).toBe(false);
    expect(puedeCargarPlanFirmado(plan(), datos({ v51: false }), 'secretario', 7)).toBe(false);
  });
});

describe('textos y validaciones iguales a la base', () => {
  it('ordenador del gasto: 5 a 200 caracteres sin espacios de los extremos', () => {
    const m = 'Indique el nombre del ordenador del gasto que firmó el plan (segunda firma del PM_01)';
    expect(errorOrdenador('')).toBe(m);
    expect(errorOrdenador('  Ana  ')).toBe(m);
    expect(errorOrdenador('Ana M')).toBeNull();
    expect(errorOrdenador('N'.repeat(201))).toBe(
      'El nombre del ordenador del gasto admite hasta 200 caracteres'
    );
  });
  it('ruta del PDF con el formato que exige la base', () => {
    expect(rutaPlanFirmado(PLAN, 123)).toBe('p-51/plan_firmado_123.pdf');
    expect(/^p-51\/plan_firmado_[0-9]+[.]pdf$/.test(rutaPlanFirmado(PLAN, Date.now()))).toBe(true);
  });
  it('el PDF: obligatorio, PDF de verdad, no vacío, hasta 10 MB', () => {
    const ok = { nombre: 'f.pdf', tipo: 'application/pdf', tamano: 100, cabecera: '%PDF-' };
    expect(errorPdfFirmado(null)).toBe('Adjunte el PDF del plan firmado');
    expect(errorPdfFirmado(ok)).toBeNull();
    expect(errorPdfFirmado({ ...ok, nombre: 'f.docx', tipo: 'application/msword' })).toMatch(/PDF/);
    expect(errorPdfFirmado({ ...ok, tamano: 0 })).toBe('El archivo está vacío');
    expect(errorPdfFirmado({ ...ok, tamano: 10 * 1024 * 1024 + 1 })).toBe('El PDF supera 10 MB');
    expect(errorPdfFirmado({ ...ok, cabecera: 'PK\u0003\u0004\u0014' })).toBe(
      'El archivo no parece ser un PDF válido'
    );
  });
});

describe('registrar la suscripción: las dos firmas (bloqueosDosFirmas)', () => {
  it('PM_01 sin ordenador ni PDF: primero el ordenador, después el PDF (orden de la base)', () => {
    expect(bloqueosDosFirmas(plan(), datos())).toEqual([
      'Indique el nombre del ordenador del gasto que firmó el plan (segunda firma del PM_01)',
      FALTA_PDF
    ]);
  });
  it('PM_01 con ordenador y PDF vigente: nada lo impide', () => {
    const d = datos({ documentos: [doc()] });
    expect(
      bloqueosDosFirmas(plan({ ordenador_gasto: 'Ordenador Ficticio', plan_firmado_doc_id: 'doc-1' }), d)
    ).toEqual([]);
  });
  it('el PDF en la papelera no cuenta', () => {
    const d = datos({ documentos: [doc({ eliminado_at: '2026-12-09T11:00:00Z' })] });
    const p = plan({ ordenador_gasto: 'Ordenador Ficticio', plan_firmado_doc_id: 'doc-1' });
    expect(planFirmadoDe(p, d)).toBeNull();
    expect(bloqueosDosFirmas(p, d)).toEqual([FALTA_PDF]);
  });
  it('F14 de la CGR (SIRECI) y «OTRO»: solo el representante legal (script 43)', () => {
    expect(exigeDosFirmas(plan({ formato: 'F14_CGR' }))).toBe(false);
    expect(bloqueosDosFirmas(plan({ formato: 'F14_CGR' }), datos())).toEqual([]);
    expect(bloqueosDosFirmas(plan({ formato: 'OTRO' }), datos())).toEqual([]);
  });
  it('sin el 51 instalado la 3.0 funciona como antes', () => {
    expect(bloqueosDosFirmas(plan(), datos({ v51: false }))).toEqual([]);
  });
});

describe('columnasInstaladas: plan_firmado_doc_id nunca se envía directo (lo pone pm_cargar_plan_firmado)', () => {
  it('se quita aunque venga en el plan', () => {
    const o = columnasInstaladas(
      { estado: 'formulacion', plan_firmado_doc_id: 'doc-1' },
      { v19: true, v20: true, v28: true, v43: true }
    );
    expect('plan_firmado_doc_id' in o).toBe(false);
  });
});
