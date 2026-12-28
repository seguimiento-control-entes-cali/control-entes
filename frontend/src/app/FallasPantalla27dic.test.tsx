// @vitest-environment jsdom
// Fallas de pantalla que vio Erika el 27-dic-2026 en producción con su cuenta de Super administrador:
// (1) en el Histórico un ORFEO largo se montaba sobre la columna «Organismo»;
// (2) «Actividad y cambios» decía «Cambios registrados: 300» aunque la auditoría tiene más filas (la consulta trae
//     solo las 300 más recientes);
// (3) la tarjeta del aviso diario pedía «ejecute en Supabase el script 24», que producción no tiene a propósito.
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { QueryClient } from '@tanstack/react-query';
import { App } from './App';
import { arrancar } from './arranque';
import type { Datos } from '../datos';
import type { EventoAuditoria } from '../dominio/auditoria';
import { indicadorCambios, TOPE_EVENTOS_AUDITORIA } from '../dominio/actividad';
import { NotaAvisosSinInstalar } from '../features/configuracion/PantallaConfiguracion';
import fuenteConfiguracion from '../features/configuracion/PantallaConfiguracion.tsx?raw';

afterEach(cleanup);

// Vitest vacía los .css (también con ?raw): la hoja se lee del disco. jsdom reemplaza URL, por eso se pasa la ruta como
// texto (en Windows sin la barra inicial de «/C:/…»).
async function leerDelDisco(relativo: string): Promise<string> {
  const fs = (await import(/* @vite-ignore */ 'node:' + 'fs')) as {
    readFileSync: (ruta: string, codificacion: string) => string;
  };
  const ruta = decodeURIComponent(new URL(relativo, import.meta.url).pathname).replace(
    /^\/([A-Za-z]:)/,
    '$1'
  );
  return fs.readFileSync(ruta, 'utf8');
}

const montar = (datos: Datos = arrancar({})) => {
  window.location.hash = '';
  sessionStorage.setItem('ce_mfa_aviso', '1');
  return render(
    <App datos={datos} cliente={new QueryClient({ defaultOptions: { queries: { retry: false } } })} />
  );
};
const escribir = (etiqueta: RegExp, valor: string) =>
  fireEvent.change(screen.getByLabelText(etiqueta), { target: { value: valor } });
const menu = () => within(screen.getByRole('navigation', { name: 'Menú principal' }));
async function entrar(correo: string) {
  await screen.findByLabelText(/correo institucional/i);
  escribir(/correo institucional/i, correo);
  escribir(/contraseña/i, 'demo');
  fireEvent.click(screen.getByRole('button', { name: 'Ingresar' }));
  await screen.findByRole('navigation', { name: 'Menú principal' });
}

describe('falla 1 · Histórico: el ORFEO largo no tapa «Organismo»', () => {
  it('las celdas de radicado y ORFEO se recortan dentro de su columna y muestran el número completo al pasar el cursor', async () => {
    montar();
    await entrar('despacho.demo@cali.gov.co');
    fireEvent.click(menu().getByRole('link', { name: 'Histórico de radicados' }));
    await screen.findByRole('heading', { name: 'Histórico de radicados', level: 2 });
    await screen.findByText(/registros · estados al /);
    const filas = screen.getAllByRole('row').slice(1);
    expect(filas.length).toBeGreaterThan(0);
    let conOrfeo = 0;
    for (const fila of filas) {
      const celdas = fila.querySelectorAll('td');
      // columnas: Vig. · N.º radicación ente · ORFEO entrada · Organismo · … · ORFEO respuesta (8.ª)
      for (const i of [1, 2, 7]) {
        const td = celdas[i] as HTMLTableCellElement;
        expect(td.classList.contains('celda-recortada'), `columna ${i}`).toBe(true);
        const texto = td.textContent ?? '';
        if (texto !== '—') {
          expect(td.title).toBe(texto);
          if (i !== 1) conOrfeo++;
        }
      }
    }
    expect(conOrfeo).toBeGreaterThan(0);
  });

  it('la regla de estilos recorta con «…» y oculta lo que no cabe (sin ella el texto se sale a la columna vecina)', async () => {
    const css = await leerDelDisco('../styles/base.css');
    expect(css.length).toBeGreaterThan(0);
    const regla = /\.tbl td\.celda-recortada\s*\{([^}]*)\}/.exec(css)?.[1] ?? '';
    expect(regla).toMatch(/overflow:\s*hidden/);
    expect(regla).toMatch(/text-overflow:\s*ellipsis/);
    expect(regla).toMatch(/white-space:\s*nowrap/);
    expect(regla).toMatch(/max-width:/);
  });
});

describe('falla 2 · Actividad y cambios: el indicador no hace creer que son todos', () => {
  it('por debajo del tope dice «Cambios registrados»; al llegar al tope dice que son los más recientes', () => {
    expect(TOPE_EVENTOS_AUDITORIA).toBe(300);
    expect(indicadorCambios(120)).toEqual({ etiqueta: 'Cambios registrados', llegoAlTope: false });
    const tope = indicadorCambios(300);
    expect(tope.llegoAlTope).toBe(true);
    expect(tope.etiqueta).toBe('Últimos cambios (de los 300 registros más recientes)');
    expect(indicadorCambios(301).llegoAlTope).toBe(true);
  });

  it('el tope de la pantalla es el mismo que piden Supabase y el backend (si uno cambia, el indicador mentiría)', async () => {
    // Validador del PR #267: sin esta prueba, cambiar .limit(300) en el adaptador no hacía fallar nada.
    const supa = await leerDelDisco('../datos/supabase/index.ts');
    const bloque = /auditoria:\s*\{\s*async eventos\(\)\s*\{([\s\S]*?)\n\s{6}\},/.exec(supa)?.[1] ?? '';
    expect(bloque).toMatch(/from\('audit_log'\)/);
    expect(/\.limit\((\d+)\)/.exec(bloque)?.[1]).toBe(String(TOPE_EVENTOS_AUDITORIA));
    const py = await leerDelDisco('../../../backend/src/control_entes/modules/auditoria/dominio/modelos.py');
    expect(/^MAXIMO_EVENTOS: Final = (\d+)$/m.exec(py)?.[1]).toBe(String(TOPE_EVENTOS_AUDITORIA));
  });

  it('en pantalla: con 300 eventos leídos (los más recientes de 585) no dice «Cambios registrados» y explica dónde está el resto', async () => {
    const base = arrancar({});
    // 300 eventos, como devuelve la base cuando la auditoría tiene 585 filas (ids 585 a 286)
    const eventos: EventoAuditoria[] = Array.from({ length: 300 }, (_, k) => ({
      id: 585 - k,
      tabla: 'directorio',
      accion: 'UPDATE',
      registro_id: String(k + 1),
      usuario: 'despacho.demo@cali.gov.co',
      payload: { organismo: 'Secretaría de Turismo' },
      cambios: null,
      prev_hash: '0'.repeat(64),
      hash: '1'.repeat(64),
      created_at: '2026-12-27T15:00:00Z'
    }));
    const datos: Datos = { ...base, auditoria: { ...base.auditoria, eventos: async () => eventos } };
    montar(datos);
    await entrar('despacho.demo@cali.gov.co');
    fireEvent.click(menu().getByRole('link', { name: 'Actividad y cambios' }));
    await screen.findByRole('heading', { name: 'Actividad y cambios', level: 2 });
    expect(await screen.findByText('Últimos cambios (de los 300 registros más recientes)')).toBeTruthy();
    expect(screen.queryByText('Cambios registrados')).toBeNull();
    expect(
      screen.getByText(/Se muestran los cambios de los 300 registros más recientes de la auditoría/)
    ).toBeTruthy();
  });
});

describe('falla 3 · Configuración: la tarjeta del aviso diario no pide ejecutar scripts', () => {
  it('explica que está desactivado hasta tener cuenta de correo (SMTP), sin nombrar el script 24', () => {
    const { container } = render(<NotaAvisosSinInstalar />);
    const texto = container.textContent ?? '';
    expect(texto).toMatch(/desactivado/);
    expect(texto).toMatch(/SMTP/);
    expect(texto).not.toMatch(/ejecute|24_avisos|script/i);
  });

  it('el código de la tarjeta ya no tiene la orden de ejecutar el 24', () => {
    const fuente = fuenteConfiguracion;
    expect(fuente).not.toMatch(/ejecute en Supabase el script <Mono>24_avisos_planes/);
  });
});
