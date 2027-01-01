// @vitest-environment jsdom
// Módulo operativo en la demo: Tablero y métricas, selector de vigencia, Requerimientos (filtros, detalle y Nuevo).
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient } from '@tanstack/react-query';
import { App } from './App';
import { arrancar } from './arranque';
import { anioActual } from '../dominio/vigencias';

// Fecha fija (solo Date; los temporizadores siguen reales): la semilla de la demo radica sus requerimientos entre 2 y
// 60 días antes de «hoy», así que en los primeros días de enero quedaban en el año anterior y estas pruebas, que
// esperan los de la vigencia en curso, fallaban (publicación del 1-ene-2027). El cambio de año lo prueba aparte
// src/app/VigenciaCambioDeAnio.test.tsx.
vi.useFakeTimers({ toFake: ['Date'] });
vi.setSystemTime(new Date('2026-07-15T17:00:00Z'));
afterAll(() => vi.useRealTimers());

const montar = () => {
  window.location.hash = '';
  sessionStorage.setItem('ce_mfa_aviso', '1');
  return render(
    <App datos={arrancar({})} cliente={new QueryClient({ defaultOptions: { queries: { retry: false } } })} />
  );
};
const escribir = (etiqueta: RegExp | string, valor: string) =>
  fireEvent.change(screen.getByLabelText(etiqueta), { target: { value: valor } });
const ingresar = () => fireEvent.click(screen.getByRole('button', { name: 'Ingresar' }));
const menu = () => within(screen.getByRole('navigation', { name: 'Menú principal' }));
async function entrar(correo: string) {
  await screen.findByLabelText(/correo institucional/i);
  escribir(/correo institucional/i, correo);
  escribir(/contraseña/i, 'demo');
  ingresar();
  if (correo.startsWith('admin')) {
    fireEvent.change(await screen.findByLabelText(/código de 6 dígitos/i), { target: { value: '123456' } });
    ingresar();
  }
  await screen.findByRole('navigation', { name: 'Menú principal' });
}
// Año en curso en Colombia, el mismo que usa la app (con new Date().getFullYear() fallaba en la zona UTC entre las
// 7 p. m. y la medianoche del 31 de diciembre)
const Y = anioActual();
const kpi = (n: string) => Number(screen.getByText(n).nextElementSibling?.textContent ?? 'NaN');

afterEach(cleanup);

describe('3.0 · Tablero y Requerimientos (demo)', () => {
  it('Super administrador: tablero, cambio de vigencia, lista, detalle y nuevo requerimiento', async () => {
    montar();
    await entrar('admin.demo@cali.gov.co');
    fireEvent.click(menu().getByRole('link', { name: 'Tablero y métricas' }));
    await screen.findByText('Total solicitudes');
    const total = kpi('Total solicitudes');
    expect(total).toBeGreaterThan(0);
    expect(kpi('Críticas') + kpi('En término') + kpi('Cerradas')).toBe(total);
    expect(screen.getByText('Umbral crítico: 5 días o menos')).toBeTruthy();
    // Vigencia anterior: los requerimientos de años anteriores de la demo (cerrados)
    const sel = screen.getByRole('combobox', { name: 'Vigencia' });
    fireEvent.change(sel, { target: { value: String(Y - 1) } });
    await waitFor(() => expect(kpi('Cerradas')).toBeGreaterThan(0));
    expect(kpi('Críticas')).toBe(0);
    fireEvent.change(sel, { target: { value: String(Y) } });

    fireEvent.click(menu().getByRole('link', { name: 'Requerimientos' }));
    const tabla = await screen.findByRole('table', { name: 'Requerimientos de la vigencia' });
    const filas = () => within(tabla).getAllByRole('row').length - 1;
    expect(filas()).toBe(total);
    expect(screen.getByText(`${total} de ${total} requerimientos · vigencia ${Y}`)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Estado'), { target: { value: 'verde' } });
    expect(within(tabla).queryAllByText('CRÍTICO')).toHaveLength(0);
    fireEvent.change(screen.getByLabelText('Estado'), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('Buscar'), { target: { value: 'señalización' } });
    expect(filas()).toBe(1);
    fireEvent.click(within(tabla).getAllByRole('row')[1] as HTMLElement);
    const det = await screen.findByRole('dialog');
    expect(within(det).getByText('Seguimiento a plan de acción sobre señalización vial.')).toBeTruthy();
    fireEvent.click(within(det).getByRole('button', { name: 'Cerrar' }));
    fireEvent.change(screen.getByLabelText('Buscar'), { target: { value: '' } });

    fireEvent.click(screen.getByRole('button', { name: /Nuevo/ }));
    const nuevo = await screen.findByRole('dialog');
    fireEvent.change(within(nuevo).getByLabelText('Radicado de entrada'), { target: { value: 'abc' } });
    fireEvent.click(within(nuevo).getByRole('button', { name: /Guardar/ }));
    expect(
      await within(nuevo).findByText(
        `Radicado inválido. Formatos aceptados: ${Y}EE004812, E-${Y}-123456 o 16 dígitos seguidos`
      )
    ).toBeTruthy();
    fireEvent.change(within(nuevo).getByLabelText('Radicado de entrada'), {
      target: { value: `${Y}ee777001` }
    });
    fireEvent.change(within(nuevo).getByLabelText('Asunto'), {
      target: { value: 'Solicitud de prueba de la demo' }
    });
    // Las listas empiezan en «Seleccione…»: sin elegir no se guarda (falla 9 de la revisión del 20-dic-2026)
    const enteSel = within(nuevo).getByLabelText('Ente de control') as HTMLSelectElement;
    const depSel = within(nuevo).getByLabelText('Dependencia responsable') as HTMLSelectElement;
    expect(enteSel.value).toBe('');
    expect(depSel.value).toBe('');
    fireEvent.click(within(nuevo).getByRole('button', { name: /Guardar/ }));
    expect(await within(nuevo).findByText('Elija el ente de control')).toBeTruthy();
    fireEvent.change(enteSel, { target: { value: enteSel.options[1]?.value } });
    fireEvent.click(within(nuevo).getByRole('button', { name: /Guardar/ }));
    expect(await within(nuevo).findByText('Elija la dependencia responsable')).toBeTruthy();
    fireEvent.change(depSel, { target: { value: depSel.options[1]?.value } });
    // El término recalcula la fecha límite en días hábiles
    const fl = within(nuevo).getByLabelText('Fecha límite de respuesta') as HTMLInputElement;
    const antes = fl.value;
    fireEvent.change(within(nuevo).getByLabelText(/Término para responder/), { target: { value: '15' } });
    expect(fl.value > antes).toBe(true);
    fireEvent.click(within(nuevo).getByRole('button', { name: /Guardar/ }));
    expect(await screen.findByText(`Requerimiento ${Y}EE777001 registrado`)).toBeTruthy();
    await waitFor(() => expect(filas()).toBe(total + 1));
  });

  it('Super administrador: «Corregir» pide el motivo y guarda el asunto corregido (script 62)', async () => {
    montar();
    await entrar('admin.demo@cali.gov.co');
    fireEvent.click(menu().getByRole('link', { name: 'Requerimientos' }));
    const tabla = await screen.findByRole('table', { name: 'Requerimientos de la vigencia' });
    fireEvent.change(screen.getByLabelText('Buscar'), { target: { value: 'señalización' } });
    fireEvent.click(within(tabla).getAllByRole('row')[1] as HTMLElement);
    const det = await screen.findByRole('dialog');
    fireEvent.click(within(det).getByRole('button', { name: /Corregir/ }));
    const ventana = await screen.findByRole('dialog');
    expect(within(ventana).getByText(/El estado, la respuesta ORFEO y el PDF/)).toBeTruthy();
    fireEvent.click(within(ventana).getByRole('button', { name: /Guardar corrección/ }));
    expect(await within(ventana).findByText('No hay cambios para guardar.')).toBeTruthy();
    fireEvent.change(within(ventana).getByLabelText('Asunto'), {
      target: { value: 'Seguimiento a plan de acción sobre señalización vial (corregido).' }
    });
    fireEvent.click(within(ventana).getByRole('button', { name: /Guardar corrección/ }));
    expect(
      await within(ventana).findByText('Escriba el motivo de la corrección (mínimo 10 caracteres).')
    ).toBeTruthy();
    fireEvent.change(within(ventana).getByLabelText(/Motivo de la corrección/), {
      target: { value: 'El asunto se registró incompleto' }
    });
    fireEvent.click(within(ventana).getByRole('button', { name: /Guardar corrección/ }));
    expect(await screen.findByText(/corregido\. El motivo quedó en la auditoría\./)).toBeTruthy();
    await waitFor(() =>
      expect(
        within(tabla).getByText('Seguimiento a plan de acción sobre señalización vial (corregido).')
      ).toBeTruthy()
    );
  });

  it('Super administrador: «Reabrir» pide el motivo y deja abierto un requerimiento cerrado (script 63)', async () => {
    montar();
    await entrar('admin.demo@cali.gov.co');
    // Vigencia anterior: siempre trae requerimientos cerrados en la demo
    fireEvent.click(menu().getByRole('link', { name: 'Tablero y métricas' }));
    await screen.findByText('Total solicitudes');
    fireEvent.change(screen.getByRole('combobox', { name: 'Vigencia' }), {
      target: { value: String(Y - 1) }
    });
    await waitFor(() => expect(kpi('Cerradas')).toBeGreaterThan(0));
    fireEvent.click(menu().getByRole('link', { name: 'Requerimientos' }));
    const tabla = await screen.findByRole('table', { name: 'Requerimientos de la vigencia' });
    fireEvent.change(screen.getByLabelText('Buscar'), {
      target: { value: 'contractual de la vigencia anterior' }
    });
    await waitFor(() => expect(within(tabla).getAllByRole('row')).toHaveLength(2));
    fireEvent.click(within(tabla).getAllByRole('row')[1] as HTMLElement);
    const det = await screen.findByRole('dialog');
    expect(within(det).getByText('Cerrado')).toBeTruthy();
    fireEvent.click(within(det).getByRole('button', { name: /Reabrir/ }));
    const ventana = await screen.findByRole('dialog');
    expect(within(ventana).getByText(/El PDF no se borra/)).toBeTruthy();
    fireEvent.click(within(ventana).getByRole('button', { name: /Reabrir/ }));
    expect(
      await within(ventana).findByText('Escriba el motivo de la reapertura (mínimo 10 caracteres).')
    ).toBeTruthy();
    fireEvent.change(within(ventana).getByLabelText(/Motivo de la reapertura/), {
      target: { value: 'Se cerró con el ORFEO de otro requerimiento' }
    });
    fireEvent.click(within(ventana).getByRole('button', { name: /Reabrir/ }));
    expect(await screen.findByText(/reabierto\. El motivo quedó en la auditoría\./)).toBeTruthy();
    // Queda abierto: el detalle ya no ofrece «Reabrir» y sí «Registrar respuesta»
    fireEvent.click(within(tabla).getAllByRole('row')[1] as HTMLElement);
    const otra = await screen.findByRole('dialog');
    await waitFor(() => expect(within(otra).getByText('Abierto')).toBeTruthy());
    expect(within(otra).queryByRole('button', { name: /Reabrir/ })).toBeNull();
    expect(within(otra).getByRole('button', { name: /Registrar respuesta/ })).toBeTruthy();
  });

  it('Super administrador: «Cerrar con ORFEO» revisa la lista pegada y cierra sin PDF con motivo (script 70)', async () => {
    montar();
    await entrar('admin.demo@cali.gov.co');
    fireEvent.click(menu().getByRole('link', { name: 'Requerimientos' }));
    const tabla = await screen.findByRole('table', { name: 'Requerimientos de la vigencia' });
    await waitFor(() => expect(within(tabla).getAllByRole('row').length).toBeGreaterThan(1));
    const abierta = within(tabla)
      .getAllByRole('row')
      .slice(1)
      .find(f => /Límite/.test(f.textContent ?? ''));
    const radicado = abierta?.children[1]?.textContent ?? '';
    expect(radicado).not.toBe('');
    fireEvent.click(screen.getByRole('button', { name: /^Cerrar con ORFEO$/ }));
    const ventana = await screen.findByRole('dialog');
    // Datos ficticios: el radicado de la demo, un ORFEO que no existe, un comentario y una línea mal escrita
    fireEvent.change(within(ventana).getByLabelText(/Lista: ORFEO de entrada/), {
      target: {
        value: '# comentario\n' + radicado + '\t202699999900000001\nNOEXISTE-1 202699999900000002\nMALA 12'
      }
    });
    fireEvent.click(within(ventana).getByRole('button', { name: /Revisar/ }));
    expect(await within(ventana).findByText(/1 línea mal escrita/)).toBeTruthy();
    const previa = await within(ventana).findByRole('table', { name: 'Vista previa del cierre con ORFEO' });
    expect(within(previa).getByText(/^Sí · /)).toBeTruthy();
    expect(within(previa).getByText(/No encontrado/)).toBeTruthy();
    const cerrar = within(ventana).getByRole('button', { name: /Cerrar 1 requerimiento/ });
    fireEvent.click(cerrar);
    expect(
      await within(ventana).findByText('Escriba el motivo del cierre con ORFEO (mínimo 10 caracteres).')
    ).toBeTruthy();
    fireEvent.change(within(ventana).getByLabelText(/Motivo del cierre con ORFEO/), {
      target: { value: 'La respuesta ya está radicada en ORFEO' }
    });
    fireEvent.click(cerrar);
    expect(
      await screen.findByText(/^1 requerimiento cerrado con ORFEO\. El motivo quedó en la auditoría\.$/)
    ).toBeTruthy();
  });

  it('Super administrador: en el detalle de un abierto ve «Cerrar con radicado ORFEO (sin PDF)»', async () => {
    montar();
    await entrar('admin.demo@cali.gov.co');
    fireEvent.click(menu().getByRole('link', { name: 'Requerimientos' }));
    const tabla = await screen.findByRole('table', { name: 'Requerimientos de la vigencia' });
    await waitFor(() => expect(within(tabla).getAllByRole('row').length).toBeGreaterThan(1));
    const abierta = within(tabla)
      .getAllByRole('row')
      .slice(1)
      .find(f => /Límite/.test(f.textContent ?? ''));
    fireEvent.click(abierta as HTMLElement);
    const det = await screen.findByRole('dialog');
    fireEvent.click(within(det).getByRole('button', { name: /Cerrar con radicado ORFEO \(sin PDF\)/ }));
    const ventana = await screen.findByRole('dialog');
    expect(within(ventana).getByLabelText('Radicado ORFEO de respuesta')).toBeTruthy();
  });

  it('Control Interno: en un requerimiento CERRADO no ve «Reabrir» (solo Super administrador, script 63)', async () => {
    // Validador del PR #266: la prueba del enlace abre un requerimiento abierto, donde el botón nunca sale; aquí se
    // abre uno cerrado con un rol que lo ve todo, para que mostrar «Reabrir» a otro rol no pase inadvertido.
    montar();
    await entrar('control.interno.demo@cali.gov.co');
    fireEvent.click(menu().getByRole('link', { name: 'Tablero y métricas' }));
    await screen.findByText('Total solicitudes');
    fireEvent.change(screen.getByRole('combobox', { name: 'Vigencia' }), {
      target: { value: String(Y - 1) }
    });
    await waitFor(() => expect(kpi('Cerradas')).toBeGreaterThan(0));
    fireEvent.click(menu().getByRole('link', { name: 'Requerimientos' }));
    const tabla = await screen.findByRole('table', { name: 'Requerimientos de la vigencia' });
    fireEvent.change(screen.getByLabelText('Buscar'), {
      target: { value: 'contractual de la vigencia anterior' }
    });
    await waitFor(() => expect(within(tabla).getAllByRole('row')).toHaveLength(2));
    fireEvent.click(within(tabla).getAllByRole('row')[1] as HTMLElement);
    const det = await screen.findByRole('dialog');
    expect(within(det).getByText('Cerrado')).toBeTruthy();
    expect(within(det).queryByRole('button', { name: /Reabrir/ })).toBeNull();
    // «Cerrar con ORFEO» sí lo tiene Control Interno desde el script 71 (pedido de Erika del 30-dic-2026)
    expect(screen.getByRole('button', { name: /^Cerrar con ORFEO$/ })).toBeTruthy();
  });

  it('Control Interno: «Cerrar con ORFEO» revisa y cierra con motivo, y el detalle lo ofrece (script 71)', async () => {
    montar();
    await entrar('control.interno.demo@cali.gov.co');
    fireEvent.click(menu().getByRole('link', { name: 'Requerimientos' }));
    const tabla = await screen.findByRole('table', { name: 'Requerimientos de la vigencia' });
    const abierto = within(tabla)
      .getAllByRole('row')
      .slice(1)
      .find(f => !/Cerrado/.test(f.textContent ?? ''));
    expect(abierto).toBeTruthy();
    fireEvent.click(abierto as HTMLElement);
    const det = await screen.findByRole('dialog');
    expect(within(det).getByRole('button', { name: /Cerrar con radicado ORFEO \(sin PDF\)/ })).toBeTruthy();
    // Sigue sin «Corregir» ni «Reabrir»: esos son solo del Super administrador
    expect(within(det).queryByRole('button', { name: /Corregir/ })).toBeNull();
  });

  it('Enlace: solo ve su dependencia y no puede registrar en otra', async () => {
    montar();
    await entrar('enlace.demo@cali.gov.co');
    fireEvent.click(menu().getByRole('link', { name: 'Requerimientos' }));
    const tabla = await screen.findByRole('table', { name: 'Requerimientos de la vigencia' });
    const deps = within(tabla)
      .getAllByRole('row')
      .slice(1)
      .map(f => f.children[3]?.textContent);
    expect(new Set(deps)).toEqual(new Set(['Secretaría de Salud Pública']));
    // «Corregir» es solo del Super administrador (script 62)
    fireEvent.click(within(tabla).getAllByRole('row')[1] as HTMLElement);
    const det = await screen.findByRole('dialog');
    expect(within(det).queryByRole('button', { name: /Corregir/ })).toBeNull();
    // «Reabrir» también es solo del Super administrador (script 63)
    expect(within(det).queryByRole('button', { name: /Reabrir/ })).toBeNull();
    // y «Cerrar con ORFEO» (script 70), en la lista y en el detalle de un abierto
    expect(within(det).queryByRole('button', { name: /Cerrar con radicado ORFEO/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Cerrar con ORFEO$/ })).toBeNull();
    fireEvent.click(within(det).getByRole('button', { name: 'Cerrar' }));
    fireEvent.click(screen.getByRole('button', { name: /Nuevo/ }));
    const nuevo = await screen.findByRole('dialog');
    expect(
      (within(nuevo).getByLabelText('Dependencia responsable') as HTMLSelectElement).selectedOptions[0]
        ?.textContent
    ).toBe('Secretaría de Salud Pública');
    fireEvent.change(within(nuevo).getByLabelText('Dependencia responsable'), {
      target: {
        value: (within(nuevo).getByRole('option', { name: 'Secretaría de Cultura' }) as HTMLOptionElement)
          .value
      }
    });
    fireEvent.change(within(nuevo).getByLabelText('Radicado de entrada'), {
      target: { value: `${Y}EE777002` }
    });
    fireEvent.change(within(nuevo).getByLabelText('Asunto'), { target: { value: 'Otra dependencia' } });
    const enteEnlace = within(nuevo).getByLabelText('Ente de control') as HTMLSelectElement;
    fireEvent.change(enteEnlace, { target: { value: enteEnlace.options[1]?.value } });
    fireEvent.click(within(nuevo).getByRole('button', { name: /Guardar/ }));
    expect(await within(nuevo).findByText('Tu rol no tiene permiso para esta operación')).toBeTruthy();
  });
});
