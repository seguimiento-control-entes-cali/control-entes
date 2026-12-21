#!/usr/bin/env node
/**
 * Cifra y abre la COPIA EXTERNA (copia_control_entes_AAAA-MM-DD.tar.gz.enc, .github/workflows/copia-externa.yml).
 *
 *   node scripts/cifrar-copia.mjs cifrar    <copia.tar.gz>     <copia.tar.gz.enc>
 *   node scripts/cifrar-copia.mjs descifrar <copia.tar.gz.enc> <copia.tar.gz>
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
const MARCA_ANTERIOR = Buffer.from('Salted__');
/** Límite prudente: Web Crypto y Node no manejan bien un solo bloque de 2 GB o más. */
export const MAX_BYTES = 1.5 * 1024 ** 3;

/** true si los bytes son de una copia anterior, hecha con openssl enc -salt. */
export const esFormatoAnterior = bytes =>
  bytes.length >= 8 && Buffer.from(bytes.subarray(0, 8)).equals(MARCA_ANTERIOR);

/** Abre una copia anterior (AES-256-CBC de openssl, sin autenticar) y comprueba que el .tar.gz esté entero. */
export function descifrarAnterior(bytes, frase) {
  const error = new Error(
    'No se pudo descifrar la copia anterior: la frase no es la de esta copia o el archivo está dañado.'
  );
  // «Salted__» (8) | sal (8) | texto cifrado. Clave (32) e iv (16) salen juntos de PBKDF2, como en openssl
  const material = crypto.pbkdf2Sync(frase, bytes.subarray(8, 16), ITERACIONES, 48, 'sha256');
  try {
    const d = crypto.createDecipheriv('aes-256-cbc', material.subarray(0, 32), material.subarray(32));
    const claro = Buffer.concat([d.update(bytes.subarray(16)), d.final()]);
    zlib.gunzipSync(claro, { maxOutputLength: 2 ** 32 }); // lanza si no es gzip, si está cortado o si no cuadra el CRC
    return claro;
  } catch {
    throw error;
  }
}

/** Abre una copia externa de cualquiera de los dos formatos. Devuelve { claro, autenticada }. */
export async function abrir(bytes, frase) {
  if (!frase) throw new Error(`La copia está cifrada: falta la frase (variable de entorno ${VARIABLE}).`);
  if (estaCifrado(bytes))
    return { claro: Buffer.from(await descifrar(new Uint8Array(bytes), frase)), autenticada: true };
  if (esFormatoAnterior(bytes)) return { claro: descifrarAnterior(bytes, frase), autenticada: false };
  throw new Error(
    'El archivo no es una copia externa cifrada (no empieza por CEAES1 ni por Salted__) o está dañado.'
  );
}

async function principal([orden, entrada, salida]) {
  if (!['cifrar', 'descifrar'].includes(orden) || !entrada || !salida)
    throw new Error('Uso: node scripts/cifrar-copia.mjs cifrar|descifrar <entrada> <salida>');
  if (path.resolve(entrada) === path.resolve(salida))
    throw new Error('La entrada y la salida no pueden ser el mismo archivo.');
  if (!fs.existsSync(entrada)) throw new Error(`No existe el archivo ${entrada}.`);
  if (fs.statSync(entrada).size > MAX_BYTES)
    throw new Error(
      'El archivo pasa de 1,5 GB y este programa lo cifra completo en memoria: hay que partirlo.'
    );
  const frase = process.env[VARIABLE] || '';
  const bytes = fs.readFileSync(entrada);

  if (orden === 'cifrar') {
    if (frase.length < LARGO_MINIMO_FRASE)
      throw new Error(`${VARIABLE} falta o tiene menos de ${LARGO_MINIMO_FRASE} caracteres.`);
    fs.writeFileSync(salida, await cifrar(new Uint8Array(bytes), frase));
    let igual = false;
    try {
      igual = (await abrir(fs.readFileSync(salida), frase)).claro.equals(bytes);
    } finally {
      if (!igual) fs.rmSync(salida, { force: true });
    }
    if (!igual) throw new Error('La copia recién cifrada no se pudo abrir de nuevo: no se guarda.');
    console.log(
      `✓ ${path.basename(salida)}: cifrada con AES-256-GCM (autenticado) y comprobada abriéndola de nuevo`
    );
    return;
  }
  const { claro, autenticada } = await abrir(bytes, frase);
  fs.writeFileSync(salida, claro);
  console.log(`✓ ${path.basename(salida)}: ${(claro.length / 1024).toFixed(0)} KB`);
  if (!autenticada)
    console.warn(
      'Aviso: es una copia del formato anterior (AES-256-CBC). Se abrió y está entera, pero ese formato no demuestra que nadie la haya cambiado.'
    );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  principal(process.argv.slice(2)).catch(e => {
    console.error('ERROR: ' + e.message);
    if (process.env.GITHUB_ACTIONS) console.log('::error::' + e.message.replace(/\r?\n/g, ' '));
    process.exit(1);
  });
