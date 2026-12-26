#!/usr/bin/env node
/**
 * Cifra y abre la COPIA EXTERNA (copia_control_entes_AAAA-MM-DD.tar.gz.enc, .github/workflows/copia-externa.yml).
 *
 *   node scripts/cifrar-copia.mjs cifrar    <copia.tar.gz>     <copia.tar.gz.enc>
 *   node scripts/cifrar-copia.mjs descifrar <copia.tar.gz.enc> datos_privados/copia.tar.gz
 *
 * La frase va en la variable de entorno RESPALDO_CLAVE_CIFRADO, nunca en la línea de órdenes ni en archivos.
 *
 * Cifra SIEMPRE con el esquema de la función respaldo (supabase/functions/respaldo/cifrado.js: AES-256-GCM, PBKDF2-SHA-256
 * con 200.000 iteraciones, marca CEAES1): si el archivo cambió en un solo byte o la frase es otra, no se abre. Después de
 * cifrar vuelve a leer el archivo del disco, lo abre y lo compara: una copia que no se puede abrir no se guarda.
 *
 * Abre los dos formatos y los reconoce por el contenido, no por el nombre:
 *   CEAES1…    copias nuevas (autenticadas)
 *   Salted__…  copias anteriores a este script (openssl enc -aes-256-cbc -pbkdf2 -iter 200000). Ese formato NO comprueba
 *              que nadie lo cambió: aquí se revisa al menos que el .tar.gz esté entero (suma CRC de gzip) y sale un aviso.
 *
 * Protecciones al escribir (hallazgos H-1 a H-3 de docs/datic/VALIDACION_PR_256_258.md):
 *   - nunca reemplaza un archivo que ya existe (así no queda a mano la copia de otro día);
 *   - escribe primero <salida>.parcial y solo al terminar le pone el nombre definitivo (un corte no deja un .tar.gz a medias);
 *   - al ABRIR no escribe dentro de la carpeta del repositorio, salvo en datos_privados/ (ignorada por git): la copia abierta
 *     tiene datos reales sin cifrar y el repositorio es público.
 * Copias anteriores hechas a mano con el openssl nativo de Windows: ese openssl toma la frase en Windows-1252, no en UTF-8;
 * si la frase tiene tildes o ñ, se prueba también así (H-5). Las del flujo de GitHub (Linux) usan UTF-8.
 *
 * Todo el archivo pasa por la memoria. Sin paquetes adicionales (Node 20 o posterior).
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import {
  cifrar,
  descifrar,
  estaCifrado,
  ITERACIONES,
  LARGO_MINIMO_FRASE
} from '../supabase/functions/respaldo/cifrado.js';

export const VARIABLE = 'RESPALDO_CLAVE_CIFRADO';
/** Carpeta del repositorio (este archivo está en scripts/). */
export const RAIZ = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
export const SUFIJO_PARCIAL = '.parcial';
const MARCA_ANTERIOR = Buffer.from('Salted__');
/** Límite prudente: Web Crypto y Node no manejan bien un solo bloque de 2 GB o más. */
export const MAX_BYTES = 1.5 * 1024 ** 3;

/** true si los bytes son de una copia anterior, hecha con openssl enc -salt. */
export const esFormatoAnterior = bytes =>
  bytes.length >= 8 && Buffer.from(bytes.subarray(0, 8)).equals(MARCA_ANTERIOR);

// Bytes 0x80-0x9F de Windows-1252 (los demás coinciden con Latin-1). Los 5 sin carácter quedan como su control C1.
const CP1252_80_9F = '€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008dŽ\u008f\u0090‘’“”•–—˜™š›œ\u009džŸ';

/** La frase en Windows-1252, como la toma el openssl nativo de Windows; null si tiene caracteres que esa página no tiene. */
export function bytesWindows1252(frase) {
  const salida = [];
  for (const c of frase) {
    const k = c.codePointAt(0);
    const i = CP1252_80_9F.indexOf(c);
    if (i >= 0) salida.push(0x80 + i);
    else if (k < 0x80 || (k >= 0xa0 && k <= 0xff)) salida.push(k);
    else return null;
  }
  return Buffer.from(salida);
}

/** Formas de la frase que se prueban con las copias anteriores: UTF-8 y, si es distinta, Windows-1252. */
export function formasDeLaFrase(frase) {
  const formas = [{ bytes: Buffer.from(frase, 'utf8'), nombre: 'UTF-8' }];
  const w = bytesWindows1252(frase);
  if (w && !w.equals(formas[0].bytes)) formas.push({ bytes: w, nombre: 'Windows-1252' });
  return formas;
}

/**
 * Abre una copia anterior (AES-256-CBC de openssl, sin autenticar) y comprueba que el .tar.gz esté entero.
 * Devuelve { claro, forma } (forma = cómo se leyó la frase: UTF-8 o Windows-1252).
 */
export function descifrarAnterior(bytes, frase) {
  // «Salted__» (8) | sal (8) | texto cifrado. Clave (32) e iv (16) salen juntos de PBKDF2, como en openssl
  for (const { bytes: clave, nombre } of formasDeLaFrase(frase)) {
    const material = crypto.pbkdf2Sync(clave, bytes.subarray(8, 16), ITERACIONES, 48, 'sha256');
    try {
      const d = crypto.createDecipheriv('aes-256-cbc', material.subarray(0, 32), material.subarray(32));
      const claro = Buffer.concat([d.update(bytes.subarray(16)), d.final()]);
      zlib.gunzipSync(claro, { maxOutputLength: 2 ** 32 }); // lanza si no es gzip, si está cortado o si no cuadra el CRC
      return { claro, forma: nombre };
    } catch {
      // se prueba la forma siguiente de la frase
    }
  }
  throw new Error(
    'No se pudo descifrar la copia anterior: la frase no es la de esta copia o el archivo está dañado.'
  );
}

/** Abre una copia externa de cualquiera de los dos formatos. Devuelve { claro, autenticada, forma }. */
export async function abrir(bytes, frase) {
  if (!frase) throw new Error(`La copia está cifrada: falta la frase (variable de entorno ${VARIABLE}).`);
  if (estaCifrado(bytes))
    return {
      claro: Buffer.from(await descifrar(new Uint8Array(bytes), frase)),
      autenticada: true,
      forma: 'UTF-8'
    };
  if (esFormatoAnterior(bytes)) return { ...descifrarAnterior(bytes, frase), autenticada: false };
  throw new Error(
    'El archivo no es una copia externa cifrada (no empieza por CEAES1 ni por Salted__) o está dañado.'
  );
}

/**
 * true si la ruta queda dentro del repositorio pero fuera de datos_privados/ (ahí la copia abierta podría subirse).
 * «Fuera» es solo «..» o «../…»: un nombre que empieza por dos puntos («..copia.tar.gz») sigue dentro. Las mayúsculas solo
 * se ignoran donde git también las ignora (Windows y macOS); en Linux, DATOS_PRIVADOS/ no está en .gitignore.
 */
export function expuestaEnElRepositorio(ruta, raiz = RAIZ, plataforma = process.platform) {
  const rel = path.relative(path.resolve(raiz), path.resolve(ruta));
  if (rel === '' || rel === '..' || rel.startsWith('..' + path.sep) || path.isAbsolute(rel)) return false;
  const primera = rel.split(path.sep)[0];
  return (plataforma === 'linux' ? primera : primera.toLowerCase()) !== 'datos_privados';
}

/**
 * Escribe en <salida>.parcial, lo comprueba (si se pide) y solo entonces le pone el nombre definitivo.
 * Si algo falla, borra el .parcial y no deja nada.
 */
export async function escribirSinMedias(salida, bytes, comprobar = async () => {}) {
  const parcial = salida + SUFIJO_PARCIAL;
  fs.mkdirSync(path.dirname(path.resolve(salida)), { recursive: true });
  fs.rmSync(parcial, { force: true }); // un .parcial viejo es de un intento que no terminó
  try {
    const fd = fs.openSync(parcial, 'wx');
    try {
      fs.writeSync(fd, bytes);
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    await comprobar(parcial);
    if (fs.existsSync(salida)) throw new Error(`Ya existe ${salida}: no se reemplaza.`);
    fs.renameSync(parcial, salida);
  } catch (e) {
    fs.rmSync(parcial, { force: true });
    throw e;
  }
}

/** Lee del disco la copia recién cifrada, la abre y la compara con el original; si no es igual, lanza y no se guarda. */
export async function comprobarCifrada(parcial, original, frase) {
  let igual = false;
  try {
    igual = (await abrir(fs.readFileSync(parcial), frase)).claro.equals(original);
  } catch {
    igual = false;
  }
  if (!igual) throw new Error('La copia recién cifrada no se pudo abrir de nuevo: no se guarda.');
}

async function principal([orden, entrada, salida]) {
  if (!['cifrar', 'descifrar'].includes(orden) || !entrada || !salida)
    throw new Error('Uso: node scripts/cifrar-copia.mjs cifrar|descifrar <entrada> <salida>');
  if (path.resolve(entrada) === path.resolve(salida))
    throw new Error('La entrada y la salida no pueden ser el mismo archivo.');
  if (!fs.existsSync(entrada)) throw new Error(`No existe el archivo ${entrada}.`);
  if (fs.existsSync(salida))
    throw new Error(
      `Ya existe ${salida}: no se reemplaza (podría ser la copia de otro día). Bórrelo o use otro nombre.`
    );
  if (orden === 'descifrar' && expuestaEnElRepositorio(salida))
    throw new Error(
      `No se abre dentro del repositorio (${salida}): la copia abierta tiene datos reales sin cifrar y el ` +
        'repositorio es público. Use datos_privados/ (por ejemplo datos_privados/copia.tar.gz) o una carpeta fuera del repositorio.'
    );
  if (fs.statSync(entrada).size > MAX_BYTES)
    throw new Error(
      'El archivo pasa de 1,5 GB y este programa lo cifra completo en memoria: hay que partirlo.'
    );
  const frase = process.env[VARIABLE] || '';
  const bytes = fs.readFileSync(entrada);

  if (orden === 'cifrar') {
    if (frase.length < LARGO_MINIMO_FRASE)
      throw new Error(`${VARIABLE} falta o tiene menos de ${LARGO_MINIMO_FRASE} caracteres.`);
    await escribirSinMedias(salida, await cifrar(new Uint8Array(bytes), frase), parcial =>
      comprobarCifrada(parcial, bytes, frase)
    );
    console.log(
      `✓ ${path.basename(salida)}: cifrada con AES-256-GCM (autenticado) y comprobada abriéndola de nuevo`
    );
    return;
  }
  const { claro, autenticada, forma } = await abrir(bytes, frase);
  await escribirSinMedias(salida, claro);
  console.log(`✓ ${path.basename(salida)}: ${(claro.length / 1024).toFixed(0)} KB`);
  if (!autenticada)
    console.warn(
      'Aviso: es una copia del formato anterior (AES-256-CBC). Se abrió y está entera, pero ese formato no demuestra que nadie la haya cambiado.' +
        (forma === 'Windows-1252'
          ? ' La frase se leyó en Windows-1252: la copia se hizo con el openssl nativo de Windows.'
          : '')
    );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  principal(process.argv.slice(2)).catch(e => {
    console.error('ERROR: ' + e.message);
    if (process.env.GITHUB_ACTIONS) console.log('::error::' + e.message.replace(/\r?\n/g, ' '));
    process.exit(1);
  });
