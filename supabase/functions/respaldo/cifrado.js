// =====================================================================
// Cifrado de la copia de seguridad (función respaldo) y su descifrado (scripts/restaurar-respaldo.mjs).
// JavaScript puro con Web Crypto (globalThis.crypto.subtle): corre igual en Deno (Supabase Edge Functions) y en Node 20+.
//
// Esquema: AES-256-GCM (cifra y autentica: si el archivo o la frase no coinciden, falla; no devuelve basura) con una
// clave derivada de la frase del secreto RESPALDO_CLAVE por PBKDF2-SHA-256 con 200.000 iteraciones (las mismas que la
// copia externa de GitHub, .github/workflows/copia-externa.yml:12) y sal aleatoria de 16 bytes por copia.
// Formato del archivo (todo binario):
//   «CEAES1» (6 bytes ASCII) | sal (16) | iv (12) | texto cifrado del .json.gz + etiqueta GCM (16)
// La marca «CEAES1» va además como dato asociado (AAD) de GCM: cambiarla invalida el archivo.
// El nombre del archivo sigue siendo respaldo_AAAA-MM-DD_HHMM.json.gz para no romper las listas de la 3.0, la 2.6.2,
// el backend y la conservación de 14 copias, que reconocen las copias por ese nombre; el contenido se distingue por la
// marca (un .json.gz sin cifrar empieza por 1f 8b).
// =====================================================================

export const MARCA = 'CEAES1';
export const ITERACIONES = 200000;
export const LARGO_MINIMO_FRASE = 20; // igual que la copia externa (copia-externa.yml:39)

const BYTES_MARCA = new TextEncoder().encode(MARCA);
const CABECERA = BYTES_MARCA.length + 16 + 12;

/** true si los bytes empiezan por la marca de una copia cifrada. */
export function estaCifrado(bytes) {
  if (!bytes || bytes.length < BYTES_MARCA.length) return false;
  for (let i = 0; i < BYTES_MARCA.length; i++) if (bytes[i] !== BYTES_MARCA[i]) return false;
  return true;
}

/** Motivo por el que una frase no sirve, o '' si sirve. */
export function problemaFrase(frase) {
  if (typeof frase !== 'string' || frase.length === 0) return 'falta el secreto RESPALDO_CLAVE';
  if (frase.length < LARGO_MINIMO_FRASE) return `RESPALDO_CLAVE tiene menos de ${LARGO_MINIMO_FRASE} caracteres`;
  return '';
}

async function derivar(frase, sal, usos) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(frase), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: sal, iterations: ITERACIONES },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    usos
  );
}

/** Cifra los bytes con la frase. Devuelve un Uint8Array con el formato de arriba. */
export const cifrar = async (bytes, frase) => {
  const p = problemaFrase(frase);
  if (p) throw new Error('No se puede cifrar: ' + p);
  const sal = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const clave = await derivar(frase, sal, ['encrypt']);
  const cifrado = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: BYTES_MARCA }, clave, bytes));
  const salida = new Uint8Array(CABECERA + cifrado.length);
  salida.set(BYTES_MARCA, 0);
  salida.set(sal, BYTES_MARCA.length);
  salida.set(iv, BYTES_MARCA.length + 16);
  salida.set(cifrado, CABECERA);
  return salida;
};

/** Descifra un archivo hecho por cifrar(). Lanza un error claro si no es una copia cifrada o la frase no coincide. */
export const descifrar = async (bytes, frase) => {
  if (!estaCifrado(bytes)) throw new Error('El archivo no es una copia cifrada (no empieza por ' + MARCA + ').');
  if (typeof frase !== 'string' || frase.length === 0) throw new Error('La copia está cifrada: falta la frase (RESPALDO_CLAVE).');
  if (bytes.length < CABECERA + 16) throw new Error('La copia cifrada está incompleta.');
  const sal = bytes.slice(BYTES_MARCA.length, BYTES_MARCA.length + 16);
  const iv = bytes.slice(BYTES_MARCA.length + 16, CABECERA);
  const clave = await derivar(frase, sal, ['decrypt']);
  try {
    return new Uint8Array(
      await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData: BYTES_MARCA }, clave, bytes.slice(CABECERA))
    );
  } catch {
    throw new Error('No se pudo descifrar: la frase no es la de esta copia o el archivo está dañado.');
  }
};
