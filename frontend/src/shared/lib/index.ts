// Utilidades sin reglas de negocio.
export { aplicarTema, guardarTema, leerTema, NOMBRE_TEMA, siguienteTema, type Tema } from './tema';
export { descargarCsv, textoCsv } from './csv';
export { descargarBytes } from './descargar';
export { FECHA_CONSTRUCCION, VERSION_APP } from './construccion';
export {
  hayEscritura,
  hayVentanaAbierta,
  recargaSegura,
  reiniciarEscritura,
  vigilarEscritura
} from './escritura';
