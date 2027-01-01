// @vitest-environment jsdom
// Falla vista el 28-dic-2026: en Requerimientos un radicado largo («oficio 1060.15.00.26C755») se montaba sobre la
// columna «Ente». Causa: `.tbl td.mono` limita la celda a 20ch y no parte la línea (src/css/03-componentes.css y
// src/css/14-planes-de-mejoramiento.css), así que el texto se sale a la columna vecina. Es el mismo arreglo del
// Histórico (PR #267): clase `celda-recortada` (frontend/src/styles/base.css) con «…» y el número completo en title.
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { QueryClient } from '@tanstack/react-query';
import { App } from './App';
import { arrancar } from './arranque';
import fuenteCumplimiento from '../features/cumplimiento/PantallaCumplimiento.tsx?raw';
import fuenteExpediente from '../features/dependencia/PantallaExpediente.tsx?raw';
import fuenteMemoria from '../features/planes/Memoria.tsx?raw';
import fuenteRequerimientos from '../features/requerimientos/PantallaRequerimientos.tsx?raw';
import fuenteHistorico from '../features/historico/PantallaHistorico.tsx?raw';
import fuenteEvaluacion from '../features/planes/Evaluacion.tsx?raw';
import fuenteImportar from '../features/planes/Importar.tsx?raw';
import fuenteNorma from '../features/planes/Norma.tsx?raw';

// Fecha fija (solo Date; los temporizadores siguen reales): la semilla de la demo radica sus requerimientos entre 2 y
// 60 días antes de «hoy», así que en los primeros días de enero quedaban en el año anterior y estas pruebas, que
// esperan los de la vigencia en curso, fallaban (publicación del 1-ene-2027). El cambio de año lo prueba aparte
// src/app/VigenciaCambioDeAnio.test.tsx.
vi.useFakeTimers({ toFake: ['Date'] });
vi.setSystemTime(new Date('2026-07-15T17:00:00Z'));
afterAll(() => vi.useRealTimers());

afterEach(cleanup);

const montar = () => {
  window.location.hash = '';
  sessionStorage.setItem('ce_mfa_aviso', '1');
  return render(
    <App datos={arrancar({})} cliente={new QueryClient({ defaultOptions: { queries: { retry: false } } })} />
  );
};
const escribir = (etiqueta: RegExp, valor: string) =>
  fireEvent.change(screen.getByLabelText(etiqueta), { target: { value: valor } });
const menu = () => within(screen.getByRole('navigation', { name: 'Menú principal' }));

describe('radicado largo · Requerimientos', () => {
  it('la celda del radicado se recorta dentro de su columna y muestra el número completo al pasar el cursor', async () => {
    montar();
    await screen.findByLabelText(/correo institucional/i);
    escribir(/correo institucional/i, 'despacho.demo@cali.gov.co');
    escribir(/contraseña/i, 'demo');
    fireEvent.click(screen.getByRole('button', { name: 'Ingresar' }));
    await screen.findByRole('navigation', { name: 'Menú principal' });
    fireEvent.click(menu().getByRole('link', { name: 'Requerimientos' }));
    const tabla = await screen.findByRole('table', { name: 'Requerimientos de la vigencia' });
    const encabezados = within(tabla)
      .getAllByRole('columnheader')
      .map(th => th.textContent);
    const col = encabezados.indexOf('Radicado');
    expect(col).toBe(1);
    expect(encabezados[col + 1]).toBe('Ente');
    const filas = within(tabla).getAllByRole('row').slice(1);
    expect(filas.length).toBeGreaterThan(0);
    for (const fila of filas) {
      const td = fila.querySelectorAll('td')[col] as HTMLTableCellElement;
      expect(td.classList.contains('celda-recortada')).toBe(true);
      expect(td.classList.contains('mono')).toBe(true);
      expect(td.title).toBe(td.textContent);
      expect(td.title.length).toBeGreaterThan(0);
    }
  });
});

// Las demás tablas con radicado u ORFEO en una celda `mono` (20ch sin partir): cada una debe llevar la clase y el title
// con el mismo valor que muestra. Se revisa el código porque esas pantallas piden pasos previos (abrir un organismo,
// un plan con documentos) que la demo no siempre trae.
const CAMPOS = /\{(r\.rad|r\.orfE|r\.orfR|r\.radicado|x\.radicado_orfeo)\b/;
function celdasDeRadicado(fuente: string): string[] {
  const celdas: string[] = [];
  const re = /<td\b[^>]*>[\s\S]*?<\/td>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(fuente))) {
    const apertura = /<td\b[^>]*>/.exec(m[0])?.[0] ?? '';
    const contenido = m[0].slice(apertura.length);
    // Solo celdas cuyo contenido es directamente el número (no botones, ni textos con el radicado dentro)
    if (/^\s*\{(r\.rad|r\.orfE|r\.orfR|r\.radicado|x\.radicado_orfeo)\b[^}]*\}\s*<\/td>$/.test(contenido))
      celdas.push(m[0]);
  }
  return celdas;
}

describe('radicado largo · demás tablas de la 3.0', () => {
  const casos: [string, string, number][] = [
    ['Requerimientos', fuenteRequerimientos, 1],
    ['Histórico', fuenteHistorico, 3],
    ['Cumplimiento (incumplidos)', fuenteCumplimiento, 2],
    ['Expediente de dependencia', fuenteExpediente, 1],
    ['Memoria del plan (documentos)', fuenteMemoria, 1]
  ];
  for (const [pantalla, fuente, esperadas] of casos) {
    it(`${pantalla}: cada celda de radicado/ORFEO se recorta y lleva el número completo en title`, () => {
      const celdas = celdasDeRadicado(fuente);
      expect(celdas.length, 'celdas encontradas').toBe(esperadas);
      for (const c of celdas) {
        expect(c, c).toMatch(/className="[^"]*\bmono\b[^"]*\bcelda-recortada\b/);
        const campo = CAMPOS.exec(c.replace(/^<td\b[^>]*>/, ''))?.[1];
        expect(c, c).toContain(`title={${campo} || undefined}`);
      }
    });
  }
});

// Validador del PR #272: el número del hallazgo es texto libre (sin maxLength en Formularios.tsx:641 ni límite de largo
// en la base, supabase/13_planes_mejoramiento.sql:47) y la importación conserva el texto si pasa de 20 caracteres y no
// encuentra un número (dominio/planes-importar.ts:777-783). En una celda `mono` (20ch sin partir) se montaba igual sobre
// «Calificación», «Incidencia» o «Acción». Mismo arreglo.
function celdasDeHallazgo(fuente: string): string[] {
  const celdas: string[] = [];
  const re = /<td\b[^>]*>[\s\S]*?<\/td>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(fuente))) {
    const apertura = /<td\b[^>]*>/.exec(m[0])?.[0] ?? '';
    const contenido = m[0].slice(apertura.length);
    if (/^\s*\{h(?: \? h)?\.numero\b[^}]*\}\s*<\/td>$/.test(contenido)) celdas.push(m[0]);
  }
  return celdas;
}

describe('número de hallazgo largo · tablas de planes', () => {
  const casos: [string, string, number][] = [
    ['Evaluación de la Contraloría', fuenteEvaluacion, 1],
    ['Importar (hallazgos y acciones)', fuenteImportar, 2],
    ['Nuevo plan (acciones)', fuenteNorma, 1]
  ];
  for (const [pantalla, fuente, esperadas] of casos) {
    it(`${pantalla}: cada celda del número de hallazgo se recorta y lleva el número completo en title`, () => {
      const celdas = celdasDeHallazgo(fuente);
      expect(celdas.length, 'celdas encontradas').toBe(esperadas);
      for (const c of celdas) {
        expect(c, c).toMatch(/className="[^"]*\bmono\b[^"]*\bcelda-recortada\b/);
        expect(c, c).toMatch(/title=\{h\??\.numero \|\| undefined\}/);
      }
    });
  }
});
