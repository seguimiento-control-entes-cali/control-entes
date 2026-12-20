// Cliente HTTP del backend FastAPI (B-50; contrato en backend/openapi.json, errores RFC 9457 de
// backend/src/control_entes/core/errores.py). Distingue dos clases de fallo:
//  · ErrorDatos: el backend RESPONDIÓ con una regla de negocio o de permisos (403, 404 de un registro, 409, 422 de
//    negocio, 429): se muestra al usuario igual que hoy, sin volver a Supabase (Supabase diría lo mismo).
//  · FalloBackend: el backend no respondió, respondió mal o no pudo atender (red, tiempo agotado, 5xx, 401, ruta
//    inexistente, contrato distinto). Quien lo recibe (combinar.ts) apaga el módulo y vuelve a Supabase directo.
//    `seguroReintentar` dice si la operación se puede repetir en Supabase sin riesgo de hacerla dos veces.
import { ErrorDatos, type CodigoError } from '../contratos';
import {
  conTiempo,
  consultaUrl,
  datosYArchivo,
  leerCuerpo,
  leerJson,
  pedidorDelNavegador,
  RespuestaDetenida,
  TIPO_DATOS_Y_ARCHIVO,
  type Pedidor,
  type RespuestaHttp
} from './http';
import { sinEspera, type EsperarSiSeVa } from './pagina';

export type { Pedidor } from './http';

/**
 * El backend frenó la petición por exceso de solicitudes (429; AD-36, core/limite_peticiones.py) y NO la ejecutó. Es un
 * ErrorDatos: se muestra su texto («espere N segundos…») y ni se repite en Supabase ni apaga el módulo. Se distingue para
 * que ninguna lectura lo convierta en una lista vacía o en un archivo que «falta».
 */
export class ErrorDemasiadas extends ErrorDatos {}

export class FalloBackend extends Error {
  /** true: el backend con seguridad NO hizo la operación (o es una lectura): se puede repetir en Supabase. */
  readonly seguroReintentar: boolean;
  /** Estado HTTP (0 si no hubo respuesta). */
  readonly estado: number;
  /** false solo cuando no es culpa del backend (p. ej. no hay sesión): ese caso no apaga el módulo. */
  readonly apagaModulo: boolean;
  constructor(motivo: string, estado: number, seguroReintentar: boolean, apagaModulo = true) {
    super(motivo);
    this.name = 'FalloBackend';
    this.estado = estado;
    this.seguroReintentar = seguroReintentar;
    this.apagaModulo = apagaModulo;
  }
}

export type MetodoHttp = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export interface OpcionesPedido {
  /**
   * Parámetros de la dirección (?a=1&b=2); los null o undefined se omiten. Solo números, fechas o identificadores: un
   * texto (nombre, radicado, búsqueda, ruta de un archivo) va en el cuerpo (AD-34).
   */
  consulta?: Record<string, string | number | null | undefined>;
  /** Cuerpo JSON. */
  json?: unknown;
  /** Cuerpo binario (PDF, Word, documento del archivo) y su tipo. */
  binario?: { datos: ArrayBuffer; tipo: string };
  /** Datos y, si hay, un archivo, juntos en el cuerpo (http.ts, datosYArchivo). */
  sobre?: { datos: Record<string, unknown>; archivo?: ArrayBuffer };
  /** Qué se espera de vuelta (por defecto JSON). */
  respuesta?: 'json' | 'binario' | 'nada';
  /**
   * La operación se puede repetir sin efecto doble aunque no sea GET (p. ej. verificar la cadena o registrar un error
   * del navegador). Las lecturas (GET) siempre lo son.
   */
  repetible?: boolean;
  /**
   * Lectura condicional (solo GET): la última respuesta queda en la MEMORIA de la pestaña con su ETag y, al volver a
   * pedirla, el backend contesta 304 sin cuerpo si no cambió nada para esta cuenta. Siempre se pregunta: nunca se
   * muestra algo viejo. Para respuestas grandes que cambian poco (el histórico; RENDIMIENTO_X100.md §6).
   */
  condicional?: boolean;
  /** Un POST que solo LEE (lleva la búsqueda o la ruta en el cuerpo): se trata como un GET. */
  lectura?: boolean;
}

export interface ClienteApi {
  pedir<T>(metodo: MetodoHttp, ruta: string, o?: OpcionesPedido): Promise<T>;
}
/** El cliente real, que además recuerda respuestas (opción `condicional`). */
export interface ClienteConMemoria extends ClienteApi {
  /** Borra lo recordado: al salir no debe quedar nada de la cuenta (equipo compartido). */
  olvidar(): void;
}

/** Tiempo máximo de una lectura y de una escritura (subir un PDF o cargar el Excel del histórico tarda más). */
export const TIEMPO_LECTURA_MS = 15_000;
export const TIEMPO_ESCRITURA_MS = 120_000;
/** Cuánto se espera sin recibir nada cuando la respuesta ya empezó a llegar (no es un tope de la descarga completa). */
export const TIEMPO_SIN_RECIBIR_MS = 15_000;

/** Texto exacto del 404 del enrutador del backend cuando la RUTA no existe (AD-41, core/errores.py). */
const RUTA_INEXISTENTE = 'La dirección solicitada no existe.';

const CODIGOS_DE_LA_3_0: readonly CodigoError[] = [
  'credenciales',
  'codigo',
  'sin_permiso',
  'cuenta_inactiva',
  'red',
  'otro'
];
/** Código del backend → código que ya conoce la interfaz (los propios del backend se tratan como «otro»). */
const codigoDe = (c: unknown): CodigoError =>
  CODIGOS_DE_LA_3_0.includes(c as CodigoError) ? (c as CodigoError) : 'otro';

/**
 * Decide si una respuesta con error es una regla de negocio (ErrorDatos) o un fallo del backend (FalloBackend).
 * Se marcan «seguras de repetir» las respuestas que el backend da ANTES de ejecutar nada: 401 (no pudo validar la
 * sesión), 404/405 de una RUTA que no existe, 413 (tope del cuerpo, se rechaza antes de leerlo), 422 de validación del
 * contrato (trae la lista `errores`) y 503 DEL PROPIO BACKEND (no pudo tomar la base, el almacén o el servicio, o el
 * monitor apagó el grupo). Un 503 sin su código lo pone un intermediario (proxy) y pudo darse cuando la petición ya
 * había llegado: ese, un 500, un 504 u otra respuesta rara en una escritura NO son seguros de repetir (B-55).
 */
export function clasificar(
  estado: number,
  cuerpo: Record<string, unknown> | null,
  lectura: boolean
): ErrorDatos | FalloBackend {
  const detalle = typeof cuerpo?.detail === 'string' ? cuerpo.detail : '';
  const rutaInexistente = (estado === 404 && detalle === RUTA_INEXISTENTE) || estado === 405;
  const validacion = estado === 422 && Array.isArray(cuerpo?.errores);
  const noAtendida = estado === 503 && cuerpo?.codigo === 'red';
  if (estado === 401 || rutaInexistente || estado === 413 || validacion || noAtendida)
    return new FalloBackend(`estado ${estado}`, estado, true);
  // 502 «otro» con texto: el backend está bien; la función de Supabase que llamó se ejecutó y falló (p. ej. el correo del
  // resumen; core/funciones_supabase.py). Se muestra ese texto, como hoy, sin apagar el módulo ni repetir (B-51)
  if (estado === 502 && cuerpo?.codigo === 'otro' && detalle) return new ErrorDatos('otro', detalle);
  if (estado === 429 && detalle) return new ErrorDemasiadas('otro', detalle);
  if (estado >= 500 || estado < 400 || !cuerpo || !detalle)
    return new FalloBackend(`estado ${estado}`, estado, lectura);
  return new ErrorDatos(codigoDe(cuerpo.codigo), detalle);
}

export function crearClienteApi(
  base: string,
  token: () => Promise<string | null>,
  pedidor: Pedidor = pedidorDelNavegador,
  /** Si la página se está yendo, el corte no es culpa del backend (pagina.ts). */
  esperarSiSeVa: EsperarSiSeVa = sinEspera
): ClienteConMemoria {
  const raiz = base.replace(/\/+$/, '') + '/api/v1';
  const memoria = new Map<string, { etag: string; datos: unknown }>();
  // Cambia cada vez que se olvida: una respuesta pedida ANTES de salir que llega después ya no se guarda.
  let turno = 0;
  const olvidar = () => {
    turno++;
    memoria.clear();
  };
  return {
    olvidar,
    async pedir<T>(metodo: MetodoHttp, ruta: string, o: OpcionesPedido = {}): Promise<T> {
      const soloLee = metodo === 'GET' || !!o.lectura;
      const lectura = soloLee || !!o.repetible;
      const url = raiz + ruta + consultaUrl(o.consulta);
      const miTurno = turno;
      const t = await token();
      // Sin sesión no se pregunta al backend (respondería 401): Supabase decide igual que hoy, sin apagar el módulo.
      if (!t) {
        olvidar();
        await esperarSiSeVa(); // renovar la sesión también se corta al irse la página
        throw new FalloBackend('sin sesión', 0, true, false);
      }
      const recordada = o.condicional ? memoria.get(url) : undefined;
      const cabeceras: Record<string, string> = { Authorization: 'Bearer ' + t, Accept: 'application/json' };
      if (recordada) cabeceras['If-None-Match'] = recordada.etag;
      let cuerpo: string | ArrayBuffer | undefined;
      if (o.json !== undefined) {
        cabeceras['Content-Type'] = 'application/json';
        cuerpo = JSON.stringify(o.json);
      } else if (o.binario) {
        cabeceras['Content-Type'] = o.binario.tipo;
        cuerpo = o.binario.datos;
      } else if (o.sobre) {
        cabeceras['Content-Type'] = TIPO_DATOS_Y_ARCHIVO;
        cuerpo = datosYArchivo(o.sobre.datos, o.sobre.archivo);
      }
      let r: RespuestaHttp;
      try {
        // no-store: ni el navegador ni el service worker guardan respuestas del backend (igual que con Supabase)
        r = await conTiempo(soloLee ? TIEMPO_LECTURA_MS : TIEMPO_ESCRITURA_MS, signal =>
          pedidor(url, {
            method: metodo,
            headers: cabeceras,
            body: cuerpo,
            cache: 'no-store',
            credentials: 'omit',
            signal
          })
        );
      } catch (e) {
        await esperarSiSeVa();
        // Sin respuesta: en una escritura no se sabe si el backend alcanzó a hacerla → no se repite sola
        throw new FalloBackend(
          (e as Error)?.name === 'AbortError' ? 'tiempo agotado' : 'sin respuesta',
          0,
          lectura
        );
      }
      if (r.status === 304 && recordada) return recordada.datos as T;
      if (!r.ok) {
        let problema: Record<string, unknown> | null = null;
        try {
          const j = await leerJson(r, TIEMPO_SIN_RECIBIR_MS);
          problema = j && typeof j === 'object' ? (j as Record<string, unknown>) : null;
        } catch {
          await esperarSiSeVa();
          problema = null;
        }
        throw clasificar(r.status, problema, lectura);
      }
      const espera = o.respuesta ?? 'json';
      if (espera === 'nada') return undefined as T;
      try {
        if (espera === 'binario') return (await leerCuerpo(r, TIEMPO_SIN_RECIBIR_MS)) as T;
        const datos = (await leerJson(r, TIEMPO_SIN_RECIBIR_MS)) as T;
        const etag = o.condicional ? r.headers?.get('ETag') : null;
        if (etag && miTurno === turno) memoria.set(url, { etag, datos });
        return datos;
      } catch (e) {
        await esperarSiSeVa(); // la página pudo irse a mitad de la descarga
        const motivo = e instanceof RespuestaDetenida ? 'respuesta detenida' : 'respuesta ilegible';
        throw new FalloBackend(motivo, r.status, lectura);
      }
    }
  };
}
