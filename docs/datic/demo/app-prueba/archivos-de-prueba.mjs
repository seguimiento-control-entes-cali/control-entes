// Genera la carpeta «Archivos de prueba» de la App de prueba por roles (entrega DATIC, 9-dic-2026).
// TODO es ficticio: ningún nombre, radicado, cédula ni dato real. Uso:
//   node docs/datic/demo/app-prueba/archivos-de-prueba.mjs <carpeta-de-salida> [plan-cgsc.xlsx]
// - Soporte de ejemplo.pdf y Plan firmado de ejemplo.pdf: PDF de una página escritos aquí, con el aviso «DATOS FICTICIOS».
// - Excel de control de ejemplo - Vigencia 2026.xlsx: hoja CONTROL con los encabezados del formato 2026 que lee la app
//   (frontend/src/dominio/excel-control/lectura.ts, ENCABEZADOS_2026 e inicio(); estado «Cerrado» o «Abierto», :469) y 6 filas inventadas.
// - Plantilla de oficio de ejemplo.docx: copia de frontend/plantillas/oficio_respuesta_ejemplo.docx (plantilla vacía).
// - Plan de ejemplo CGSC.xlsx: si se indica, copia del PM_01 que la propia app de prueba exportó de su plan ficticio.
import { createRequire } from 'node:module';
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const AQUI = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(AQUI, '../../../..');
const SALIDA = resolve(process.argv[2] || join(REPO, '..', 'archivos-de-prueba'));
mkdirSync(SALIDA, { recursive: true });
const XLSX = createRequire(join(REPO, 'frontend', 'package.json'))('xlsx');

// PDF mínimo válido (cabecera %PDF-, tabla xref con desplazamientos exactos) con líneas de texto en Helvetica
function pdf(lineas) {
  const esc = s => s.replace(/[\\()]/g, m => '\\' + m);
  const contenido = 'BT /F1 14 Tf 72 740 Td 18 TL ' + lineas.map(l => '(' + esc(l) + ') Tj T*').join(' ') + ' ET';
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
    '<< /Length ' + Buffer.byteLength(contenido, 'latin1') + ' >>\nstream\n' + contenido + '\nendstream',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'
  ];
  let s = '%PDF-1.4\n';
  const pos = [];
  objs.forEach((o, i) => { pos.push(Buffer.byteLength(s, 'latin1')); s += (i + 1) + ' 0 obj\n' + o + '\nendobj\n'; });
  const xref = Buffer.byteLength(s, 'latin1');
  s += 'xref\n0 ' + (objs.length + 1) + '\n0000000000 65535 f \n' + pos.map(p => String(p).padStart(10, '0') + ' 00000 n \n').join('');
  s += 'trailer\n<< /Size ' + (objs.length + 1) + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF\n';
  return Buffer.from(s, 'latin1');
}

const escribir = (nombre, datos) => { writeFileSync(join(SALIDA, nombre), datos); console.log('Escrito: ' + nombre + ' · ' + datos.length + ' bytes'); };

escribir('Soporte de ejemplo.pdf', pdf([
  'DOCUMENTO DE EJEMPLO - DATOS FICTICIOS',
  'App de prueba de Control de Entes (Alcaldía de Santiago de Cali)',
  '',
  'Soporte de ejemplo para practicar: cargar una respuesta ORFEO',
  'o reportar el avance de una acción de mejora.',
  'No corresponde a ningún trámite real.'
]));
escribir('Plan firmado de ejemplo.pdf', pdf([
  'PLAN DE MEJORAMIENTO FIRMADO - EJEMPLO (DATOS FICTICIOS)',
  'Formato PM_01 CGSC - documento de práctica',
  '',
  'Firma 1 - Representante legal: NOMBRE DE EJEMPLO',
  'Firma 2 - Ordenador del gasto: NOMBRE DE EJEMPLO',
  '',
  'Este archivo solo sirve para practicar la carga del plan firmado',
  'en la app de prueba. No tiene firmas reales.'
]));

// Excel de control, formato 2026 (fila 1 = encabezados que exige inicio(); datos desde la fila 2)
const encabezados = ['No. Orden', 'Radicado ente', 'Ente externo', 'Radicación en ORFEO', 'Fecha radicación', 'Clase', 'Organismo',
  'Asunto', 'Días hábiles', 'Fecha máxima', 'ORFEO', 'Fecha de respuesta', 'Estado', 'Observaciones'];
const f = (a, m, d) => new Date(Date.UTC(a, m - 1, d, 12));
const filas = [
  [1, 'EJ-2026-9001', 'Contraloría General de Santiago de Cali', '202699900000001', f(2026, 10, 1), 'Solicitud de información', 'Secretaría de Salud Pública', 'Solicitud de información de ejemplo (DATOS FICTICIOS)', 10, f(2026, 10, 16), '202699900000101', f(2026, 10, 14), 'Cerrado', 'Ejemplo'],
  [2, 'EJ-2026-9002', 'Personería Distrital de Santiago de Cali', '202699900000002', f(2026, 10, 6), 'Derecho de petición', 'Secretaría de Educación', 'Petición de ejemplo (DATOS FICTICIOS)', 15, f(2026, 10, 28), '202699900000102', f(2026, 11, 4), 'Cerrado', 'Ejemplo: respondido tarde'],
  [3, 'EJ-2026-9003', 'Procuraduría Provincial de Cali', '202699900000003', f(2026, 10, 20), 'Requerimiento', 'Secretaría de Gobierno', 'Requerimiento de ejemplo (DATOS FICTICIOS)', 5, f(2026, 10, 27), '', '', 'Abierto', 'Ejemplo: sin respuesta'],
  [4, 'EJ-2026-9004', 'Contraloría General de la República', '202699900000004', f(2026, 11, 3), 'Solicitud de información', 'Secretaría de Infraestructura', 'Solicitud de ejemplo (DATOS FICTICIOS)', 10, f(2026, 11, 18), '202699900000104', f(2026, 11, 13), 'Cerrado', 'Ejemplo'],
  [5, 'EJ-2026-9005', 'Defensoría del Pueblo', '202699900000005', f(2026, 11, 10), 'Solicitud de información', 'Secretaría de Bienestar Social', 'Solicitud de ejemplo (DATOS FICTICIOS)', 10, f(2026, 11, 25), '', '', 'Abierto', 'Ejemplo'],
  [6, 'EJ-2026-9006', 'Contraloría General de Santiago de Cali', '202699900000006', f(2026, 11, 24), 'Requerimiento', 'Secretaría de Movilidad', 'Requerimiento de ejemplo (DATOS FICTICIOS)', 15, f(2026, 12, 16), '', '', 'Abierto', 'Ejemplo: en término']
];
const hoja = XLSX.utils.aoa_to_sheet([encabezados, ...filas], { cellDates: true });
const libro = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(libro, hoja, 'CONTROL');
escribir('Excel de control de ejemplo - Vigencia 2026.xlsx', XLSX.write(libro, { type: 'buffer', bookType: 'xlsx' }));

copyFileSync(join(REPO, 'frontend', 'plantillas', 'oficio_respuesta_ejemplo.docx'), join(SALIDA, 'Plantilla de oficio de ejemplo.docx'));
console.log('Copiado: Plantilla de oficio de ejemplo.docx');
if (process.argv[3]) {
  copyFileSync(resolve(process.argv[3]), join(SALIDA, 'Plan de ejemplo CGSC.xlsx'));
  console.log('Copiado: Plan de ejemplo CGSC.xlsx (desde ' + process.argv[3] + ')');
}
console.log('Carpeta: ' + SALIDA);
