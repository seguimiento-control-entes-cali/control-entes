// Descarga en Excel (.xlsx) con formato, con las MISMAS filas del CSV (decisión de Erika del 20-dic-2026). SheetJS se
// carga solo al pedirlo, igual que al leer el Excel de control (leer-excel.ts).
import { archivoExcel, libroConFormato, MIME_XLSX, type OpcionesExcel } from '../../dominio/excel-descarga';
import { descargarBytes } from '../../shared/lib';
import { cargarSheetJS } from './leer-excel';

/** Arma el libro con las filas del CSV y lo descarga con el nombre del CSV terminado en .xlsx. */
export async function descargarExcel(
  nombreCsv: string,
  filas: readonly (readonly unknown[])[],
  opciones: OpcionesExcel
): Promise<void> {
  const X = await cargarSheetJS();
  descargarBytes(archivoExcel(nombreCsv), libroConFormato(X, filas, opciones), MIME_XLSX);
}
