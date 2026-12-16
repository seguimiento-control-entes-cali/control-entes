// Registro de descargas (script 53, hallazgo S-3): cada archivo guardado que sale al equipo de la persona llama antes a
// public.registrar_descarga con su depósito y su ruta; si la base responde error, no se descarga. Supabase simulado.
import { describe, expect, it, vi } from 'vitest';
import { crearDatos } from '../src/datos/index';
import { CLAVE_DEMO, CODIGO_DEMO } from '../src/datos/demo';
import { datosSupabase } from '../src/datos/supabase';
import type { ArchivoInventario } from '../src/dominio/respaldo-archivos';
import type { DocumentoArchivo } from '../src/dominio/planes';

const NO_ACCESO = { code: '42501', message: 'No tiene acceso a ese archivo.' };
const INACTIVA = { code: '42501', message: 'Sesión no válida o cuenta inactiva.' };
const SIN_FUNCION = { code: 'PGRST202', message: 'Could not find the function' };

type ErrorBase = { code: string; message: string };
/** Cliente simulado que anota, en orden, el registro y la descarga. `errorRegistro` hace fallar la función de la base. */
function cliente(o: { errorRegistro?: ErrorBase; existe?: boolean } = {}) {
  const llamadas: string[] = [];
  const noEsta = o.existe === false ? { message: 'Object not found' } : null;
  const sb = {
    rpc: (f: string, a: unknown) => {
      llamadas.push(`rpc ${f} ${JSON.stringify(a)}`);
      return Promise.resolve(
        o.errorRegistro ? { data: null, error: o.errorRegistro } : { data: 1, error: null }
      );
    },
    storage: {
      from: (b: string) => ({
        download: (p: string) => {
          llamadas.push(`download ${b} ${p}`);
          return Promise.resolve({
            data: noEsta ? null : { arrayBuffer: () => Promise.resolve(new ArrayBuffer(3)) },
            error: noEsta
          });
        },
        createSignedUrl: (p: string) => {
          llamadas.push(`url ${b} ${p}`);
          return Promise.resolve({ data: { signedUrl: 'https://ejemplo.invalid/' + p }, error: null });
        }
      })
    }
  };
  return { d: datosSupabase(sb as unknown as Parameters<typeof datosSupabase>[0]), llamadas };
}
const registro = (deposito: string, ruta: string) =>
  `rpc registrar_descarga ${JSON.stringify({ p_deposito: deposito, p_ruta: ruta })}`;

const doc = { id: 'd1', path: 'pm-1/2026/a-Oficio.pdf' } as DocumentoArchivo;
const archivo: ArchivoInventario = {
  deposito: 'soportes',
  path: '2026/R-1_1.pdf',
  nombre: 'Respuesta R-1.pdf',
  sha256: '',
  origen: 'Respuesta de requerimiento'
};
type Cliente = ReturnType<typeof cliente>['d'];
const casos: [string, (d: Cliente) => Promise<unknown>, string, string, string][] = [
  ['documento del archivo', d => d.planes.contenidoDocumento(doc), 'archivo', doc.path, 'download'],
  [
    'archivo del ZIP (soportes)',
    d => d.planes.descargarArchivo(archivo),
    'soportes',
    archivo.path,
    'download'
  ],
  [
    'archivo del ZIP (archivo)',
    d => d.planes.descargarArchivo({ ...archivo, deposito: 'archivo' }),
    'archivo',
    archivo.path,
    'download'
  ],
  [
    'copia de seguridad',
    d => d.sistema.urlRespaldo('respaldo_2026-12-11_0133.json.gz'),
    'respaldos',
    'respaldo_2026-12-11_0133.json.gz',
    'url'
  ],
  [
    'soporte de la respuesta',
    d => d.requerimientos.urlSoporte('2026/R-1_1.pdf'),
    'soportes',
    '2026/R-1_1.pdf',
    'url'
  ]
];

describe('registro de descargas · Supabase simulado', () => {
  it.each(casos)('%s: registra antes, con el depósito y la ruta exactos', async (_, f, dep, ruta, accion) => {
    const { d, llamadas } = cliente();
    expect(await f(d)).toBeTruthy();
    expect(llamadas).toEqual([registro(dep, ruta), `${accion} ${dep} ${ruta}`]);
  });

  it.each(casos)('%s: si no queda registrada, no se descarga y se explica', async (_, f, dep, ruta) => {
    const a = cliente({ errorRegistro: INACTIVA });
    await expect(f(a.d)).rejects.toMatchObject({ codigo: 'sin_permiso', message: INACTIVA.message });
    expect(a.llamadas).toEqual([registro(dep, ruta)]);
    const b = cliente({ errorRegistro: SIN_FUNCION });
    await expect(f(b.d)).rejects.toThrow(
      'No se pudo registrar la descarga y por eso no se entregó el archivo: Could not find the function'
    );
    expect(b.llamadas).toEqual([registro(dep, ruta)]);
  });

  it('sin acceso al archivo: se muestra el mensaje de la base; en el ZIP queda como FALTA (null), sin descargar', async () => {
    for (const f of [
      (d: Cliente) => d.planes.contenidoDocumento(doc),
      (d: Cliente) => d.sistema.urlRespaldo('x'),
      (d: Cliente) => d.requerimientos.urlSoporte('x')
    ]) {
      const { d, llamadas } = cliente({ errorRegistro: NO_ACCESO });
      await expect(f(d)).rejects.toMatchObject({ codigo: 'sin_permiso', message: NO_ACCESO.message });
      expect(llamadas).toHaveLength(1);
    }
    const z = cliente({ errorRegistro: NO_ACCESO });
    expect(await z.d.planes.descargarArchivo(archivo)).toBeNull();
    expect(z.llamadas).toEqual([registro('soportes', archivo.path)]);
  });

  it('lecturas internas, sin registro: verificar la huella y abrir la plantilla del oficio', async () => {
    const v = cliente();
    expect(await v.d.planes.descargarArchivo(archivo, 'verificacion')).not.toBeNull();
    expect(v.llamadas).toEqual([`download soportes ${archivo.path}`]);
    const p = cliente();
    expect(await p.d.catalogos.plantillaOficio(3)).toHaveLength(3);
    expect(p.llamadas).toEqual(['download plantillas oficio/dep-3.docx']);
    expect(await cliente({ existe: false }).d.catalogos.plantillaOficio(3)).toBeNull();
  });
});

describe('registro de descargas · demostración', () => {
  it('la demo descarga sin llamar a ningún servidor', async () => {
    const red = vi.spyOn(globalThis as unknown as { fetch: () => Promise<unknown> }, 'fetch');
    const d = crearDatos({ variante: 'demo', supabaseUrl: '', supabaseAnonKey: '' });
    await d.auth.ingresar('admin.demo@cali.gov.co', CLAVE_DEMO);
    await d.auth.verificarCodigo(CODIGO_DEMO);
    const buf = Uint8Array.from('%PDF-x', c => c.charCodeAt(0)).buffer;
    await d.planes.subirDocumento(
      { name: 'Oficio.pdf', size: buf.byteLength, arrayBuffer: () => Promise.resolve(buf) },
      { plan_id: 'pm-demo-1', tipo: 'oficio' }
    );
    const [it0] = await d.planes.inventarioArchivos();
    expect(await d.planes.descargarArchivo(it0 as ArchivoInventario)).not.toBeNull();
    expect(red).not.toHaveBeenCalled();
    red.mockRestore();
  });
});
