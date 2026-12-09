// @vitest-environment jsdom
// Script 51: cuando Control Interno valida todos los hallazgos, el plan queda «En firmas (dependencia)»; la dependencia
// carga el PM_01 firmado por el ordenador del gasto y el Alcalde, y Control Interno ve las dos firmas y registra.
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { QueryClient } from '@tanstack/react-query';
import { App } from './App';
import { arrancar } from './arranque';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

// jsdom no trae Blob.arrayBuffer (los navegadores sí): se lee con FileReader, como en CargaAlertas.test.tsx
if (!('arrayBuffer' in Blob.prototype))
  Object.defineProperty(Blob.prototype, 'arrayBuffer', {
    value(this: Blob) {
      return new Promise<ArrayBuffer>(ok => {
        const r = new FileReader();
        r.onload = () => ok(r.result as ArrayBuffer);
        r.readAsArrayBuffer(this);
      });
    }
  });

const PLAN = 'Actuación especial de fiscalización a la contratación en salud (DATOS DE EJEMPLO)';

/** Demo con el plan en formulación (pm-demo-3) y sus hallazgos ya validados por Control Interno. */
function datosEnFirmas(extra: { ordenador?: string; conPdf?: boolean; v51?: boolean } = {}) {
  const datos = arrancar({});
  const original = datos.planes.datos.bind(datos.planes);
  vi.spyOn(datos.planes, 'datos').mockImplementation(async () => {
    const d = await original();
    const doc = {
      id: 'doc-firmado',
      plan_id: 'pm-demo-3',
      tipo: 'soporte',
      nombre: 'Plan de mejoramiento firmado.pdf',
      path: 'pm-demo-3/plan_firmado_1.pdf',
      mime: 'application/pdf',
      tamano: 1000,
      sha256: 'a'.repeat(64),
      subido_email: 'secretaria.demo@cali.gov.co',
      created_at: '2026-12-09T10:00:00Z'
    };
    return {
      ...d,
      v51: extra.v51 ?? true,
      planes: d.planes.map(p =>
        p.id === 'pm-demo-3'
          ? {
              ...p,
              ordenador_gasto: extra.ordenador ?? '',
              plan_firmado_doc_id: extra.conPdf ? doc.id : null
            }
          : p
      ),
      // El hallazgo 1 de la semilla no tiene acción: se le da una para que nada más bloquee el registro
      acciones: [
        ...d.acciones,
        ...d.acciones
          .filter(a => a.id === 'a-demo-3-1')
          .map(a => ({ ...a, id: 'a-demo-3-2', hallazgo_id: 'h-pm-demo-3-1' }))
      ],
      hallazgos: d.hallazgos.map(h =>
        h.plan_id === 'pm-demo-3' ? { ...h, formulacion_estado: 'validado' } : h
      ),
      documentos: [...(d.documentos ?? []), ...(extra.conPdf ? [doc] : [])]
    };
  });
  return datos;
}

async function entrar(datos: ReturnType<typeof arrancar>, correo: string) {
  window.location.hash = '';
  sessionStorage.setItem('ce_mfa_aviso', '1');
  render(
    <App demo datos={datos} cliente={new QueryClient({ defaultOptions: { queries: { retry: false } } })} />
  );
  fireEvent.change(await screen.findByLabelText(/correo institucional/i), { target: { value: correo } });
  fireEvent.change(screen.getByLabelText(/contraseña/i), { target: { value: 'demo' } });
  fireEvent.click(screen.getByRole('button', { name: 'Ingresar' }));
  const cod = await screen.findByLabelText(/código de 6 dígitos/i, {}, { timeout: 1500 }).catch(() => null);
  if (cod) {
    fireEvent.change(cod, { target: { value: '123456' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ingresar' }));
  }
  const menu = within(await screen.findByRole('navigation', { name: 'Menú principal' }, { timeout: 8000 }));
  fireEvent.click(menu.getByRole('link', { name: /Planes de mejoramiento|Mis acciones de mejora/ }));
  // Supervisión: desde la lista de planes. Dependencia: desde «Planes para firmar» en Mis acciones de mejora (51)
  const nombres = ['Abrir ' + PLAN, 'Abrir el plan para firmar ' + PLAN];
  fireEvent.click(await screen.findByRole('button', { name: n => nombres.includes(n) }, { timeout: 8000 }));
}

it('la dependencia ve «En firmas (dependencia)» y carga el plan firmado con el ordenador del gasto', async () => {
  const datos = datosEnFirmas();
  const cargar = vi.spyOn(datos.planes, 'cargarPlanFirmado').mockResolvedValue('doc-nuevo');
  await entrar(datos, 'secretaria.demo@cali.gov.co');
  expect((await screen.findAllByText('En firmas (dependencia)')).length).toBeGreaterThan(0);
  expect(screen.getByText(/recoge la firma del ordenador del gasto/)).toBeTruthy();
  expect(screen.getByText(/Plan firmado: aún no se ha cargado/)).toBeTruthy();
  // La dependencia no registra la suscripción (eso lo hace Control Interno)
  expect(screen.queryByRole('button', { name: /Registrar la suscripción/ })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: /Cargar el plan firmado/ }));
  const v = await screen.findByRole('dialog', { name: /Cargar el plan firmado/ });
  // Sin PDF no se envía
  fireEvent.change(within(v).getByLabelText(/Nombre del ordenador del gasto que firmó/), {
    target: { value: 'Ordenador Ficticio de Salud' }
  });
  fireEvent.click(within(v).getByRole('button', { name: /Cargar el plan firmado/ }));
  expect(await screen.findByText('Adjunte el PDF del plan firmado')).toBeTruthy();
  expect(cargar).not.toHaveBeenCalled();
  // Un archivo que no es PDF tampoco
  const falso = new File(['PK no es pdf'], 'plan.pdf', { type: 'application/pdf' });
  fireEvent.change(within(v).getByLabelText(/Plan firmado en PDF/), { target: { files: [falso] } });
  fireEvent.click(within(v).getByRole('button', { name: /Cargar el plan firmado/ }));
  expect(await screen.findByText('El archivo no parece ser un PDF válido')).toBeTruthy();
  expect(cargar).not.toHaveBeenCalled();
  const pdf = new File(['%PDF-1.4 plan firmado'], 'plan.pdf', { type: 'application/pdf' });
  fireEvent.change(within(v).getByLabelText(/Plan firmado en PDF/), { target: { files: [pdf] } });
  fireEvent.click(within(v).getByRole('button', { name: /Cargar el plan firmado/ }));
  expect(
    await screen.findByText('Plan firmado cargado: Control Interno ya puede registrar la suscripción')
  ).toBeTruthy();
  expect(cargar).toHaveBeenCalledWith('pm-demo-3', pdf, 'Ordenador Ficticio de Salud');
});

it('Control Interno ve las dos firmas; sin ordenador ni PDF no puede registrar la suscripción', async () => {
  const datos = datosEnFirmas();
  await entrar(datos, 'control.interno.demo@cali.gov.co');
  expect((await screen.findAllByText('En firmas (dependencia)')).length).toBeGreaterThan(0);
  // Control Interno no carga el plan firmado: lo revisa y registra
  expect(screen.queryByRole('button', { name: /Cargar el plan firmado/ })).toBeNull();
  fireEvent.click(await screen.findByRole('button', { name: /Registrar la suscripción/ }));
  const a = await screen.findByRole('dialog', { name: /Registrar la suscripción del plan/ });
  expect(within(a).getByText(/Firma 1 · Representante legal/)).toBeTruthy();
  expect(within(a).getByText(/Firma 2 · Ordenador del gasto/)).toBeTruthy();
  expect(
    within(a).getByText(
      'Indique el nombre del ordenador del gasto que firmó el plan (segunda firma del PM_01)'
    )
  ).toBeTruthy();
  expect(
    within(a).getByText(
      'Falta el plan firmado (PDF con las dos firmas): la dependencia debe cargarlo antes de registrar la suscripción'
    )
  ).toBeTruthy();
  expect(
    (within(a).getByRole('button', { name: /Registrar la suscripción/ }) as HTMLButtonElement).disabled
  ).toBe(true);
});

it('con el ordenador y el PDF cargados, Control Interno puede registrar la suscripción', async () => {
  const datos = datosEnFirmas({ ordenador: 'Ordenador Ficticio de Salud', conPdf: true });
  await entrar(datos, 'control.interno.demo@cali.gov.co');
  fireEvent.click(await screen.findByRole('button', { name: /Registrar la suscripción/ }, { timeout: 8000 }));
  const a = await screen.findByRole('dialog', { name: /Registrar la suscripción del plan/ });
  expect(within(a).getByText('Ordenador Ficticio de Salud')).toBeTruthy();
  expect(within(a).queryByText(/Falta el plan firmado/)).toBeNull();
  expect(
    (within(a).getByRole('button', { name: /Registrar la suscripción/ }) as HTMLButtonElement).disabled
  ).toBe(false);
});

// Validador del PR #162: la 3.0 publicada conecta a una base que puede no tener el 51 (producción hoy). Sin él no se pide
// cargar el PDF ni se exige la segunda firma; Control Interno registra como con el 43.
it('sin el script 51: «En firmas» sin pedir el PDF y Control Interno registra como con el 43', async () => {
  const datos = datosEnFirmas({ v51: false });
  const cargar = vi.spyOn(datos.planes, 'cargarPlanFirmado');
  await entrar(datos, 'control.interno.demo@cali.gov.co');
  expect((await screen.findAllByText('En firmas (dependencia)')).length).toBeGreaterThan(0);
  expect(screen.queryByText(/carga aquí el PDF firmado/)).toBeNull();
  expect(screen.queryByText(/Plan firmado:/)).toBeNull();
  expect(screen.queryByRole('button', { name: /Cargar el plan firmado/ })).toBeNull();
  fireEvent.click(await screen.findByRole('button', { name: /Registrar la suscripción/ }));
  const a = await screen.findByRole('dialog', { name: /Registrar la suscripción del plan/ });
  expect(within(a).queryByText(/Firma 2 · Ordenador del gasto/)).toBeNull();
  expect(within(a).queryByText(/Falta el plan firmado/)).toBeNull();
  expect(
    (within(a).getByRole('button', { name: /Registrar la suscripción/ }) as HTMLButtonElement).disabled
  ).toBe(false);
  expect(cargar).not.toHaveBeenCalled();
});

it('«Editar plan» no ofrece «En ejecución» a un PM_01 sin el plan firmado (script 51)', async () => {
  const datos = datosEnFirmas();
  await entrar(datos, 'control.interno.demo@cali.gov.co');
  fireEvent.click(await screen.findByRole('button', { name: /Editar plan/ }, { timeout: 8000 }));
  const v = await screen.findByRole('dialog', { name: /Editar plan de mejoramiento/ });
  expect(within(v).getByText(/Para pasar a «En ejecución» antes:/)).toBeTruthy();
  expect(within(v).getByText(/^Falta el plan firmado \(PDF con las dos firmas\)/)).toBeTruthy();
  const estado = within(v).getByLabelText('Estado') as HTMLSelectElement;
  expect([...estado.options].map(o => o.value)).not.toContain('en_ejecucion');
});
