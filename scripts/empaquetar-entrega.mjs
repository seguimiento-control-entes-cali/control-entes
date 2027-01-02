#!/usr/bin/env node
/* =====================================================================
   PAQUETE DE ENTREGA PARA DATIC · arma, en una sola orden, todo lo que DATIC necesita para recibir la aplicación.

   Uso:
     node scripts/empaquetar-entrega.mjs                       → arma build/entrega-datic-<AAAAMMDD>-<commit>/ y su .zip
     node scripts/empaquetar-entrega.mjs --revisar-carpeta <c> → solo revisa una carpeta (secretos y archivos prohibidos)

   Qué contiene (detalle y orden de instalación en el LEEME_ENTREGA.md que se genera):
     1-codigo-fuente/      el código del commit, sacado con `git archive` (sin datos_privados/, pruebas-ramas/ ni .env)
     2-app-3.0/            la 3.0 construida (variante institucional), con la misma configuración que usa publicar.yml
     3-base-de-datos/      el instalador 00 regenerado y comparado con el del repositorio, el «como producción» y los
                           scripts que se ejecutan aparte (los que el 00 no trae)
     4-funciones-supabase/ las 4 funciones del servidor (Edge Functions)
     5-backend/            Dockerfile, .env.example y la referencia a la imagen publicada en ghcr.io
     6-documentos/         manuales y guías de instalación; el expediente (PDF), INSTALACION_Y_MIGRACION.md y
                           LIMITACIONES_Y_PENDIENTES.md SOLO si se indica una copia del repositorio PRIVADO
                           control-entes-documentos con la variable CE_DOCUMENTOS_PRIVADOS (ver DOCUMENTOS_PRIVADOS)
     LEEME_ENTREGA.md      orden de instalación para la opción (a) y la (b), y variables y secretos (SOLO NOMBRES)
     MANIFIESTO_SHA256.txt huella SHA-256 de cada archivo (se comprueba con `sha256sum -c` en Linux)
   y al lado, build/entrega-datic-<AAAAMMDD>-<commit>.zip.

   Se DETIENE (código 1) si:
     - el árbol de trabajo tiene cambios sin commit (lo empaquetado debe ser exactamente un commit);
     - encuentra un secreto (clave sb_secret_, JWT —p. ej. service_role—, contraseña dentro de una dirección,
       llave privada, token de GitHub o de AWS). Reutiliza las excepciones revisadas de .gitleaks.toml (clave publicable
       sb_publishable_ y JWT ficticios de las pruebas);
     - encuentra una copia de seguridad (.json.gz, .gz, .dump, .bak), un .env, datos_privados/, pruebas-ramas/, llaves
       (.pem, .key, .p12, .pfx), un Excel/CSV que no sea una de las plantillas vacías aprobadas (por su huella) o un
       comprimido o base de datos suelta (.zip, .7z, .tar, .tgz, .sqlite, .db…) que no esté aprobado por su huella;
     - el 00 regenerado no es idéntico al del repositorio;
     - el código usa una variable o secreto que el LEEME no sabe explicar (o el LEEME explica uno que ya no existe);
     - al final, el manifiesto o el .zip no coinciden con los archivos.

   Reproducible: el mismo commit da las mismas huellas en todo el código, la base, las funciones, el backend y los
   documentos; la fecha del nombre y de las entradas del .zip es la del commit, no la del día. Única diferencia conocida:
   la 3.0 lleva escrita la fecha del día en que se construye (frontend/vite.config.ts:10, __CE_CONSTRUIDO__), así que
   construida otro día cambian sus archivos, el manifiesto y el .zip. Mismo commit y mismo día → todo idéntico.
   Pruebas: tests/empaquetar-entrega.test.mjs. Guía: docs/datic/GUIA_PAQUETE_ENTREGA.md.
   ===================================================================== */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const RAIZ_REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const REPOSITORIO_GITHUB = 'seguimiento-control-entes-cali/control-entes';

export const CARPETAS = {
  fuente: '1-codigo-fuente',
  app: '2-app-3.0',
  base: '3-base-de-datos',
  funciones: '4-funciones-supabase',
  backend: '5-backend',
  documentos: '6-documentos'
};
export const LEEME = 'LEEME_ENTREGA.md';
export const MANIFIESTO = 'MANIFIESTO_SHA256.txt';

/* Lo que nunca entra desde git archive (aunque estuviera en el repositorio). */
const EXCLUIR_FUENTE = [/^datos_privados(\/|$)/, /^pruebas-ramas(\/|$)/, /(^|\/)\.env(\.(?!example$)[^/]*)?$/];

/* Plantillas vacías aprobadas (Excel). Se aceptan por su huella SHA-256, estén donde estén (la 3.0 construida las copia
   con otro nombre). Cualquier otro Excel o CSV detiene el empaquetado. Si una plantilla cambia a propósito, se actualiza
   su huella aquí (la prueba tests/empaquetar-entrega.test.mjs compara esta lista con los archivos del repositorio). */
/* Comprimidos que no se abren para revisarlos (podrían llevar una copia o un Excel con datos): solo se aceptan por huella. */
export const COMPRIMIDOS_PERMITIDOS = {
  '8dc73fc3b00203e72d176e85b50938627c7b086e607c682e8d3c22c02bb99fe8': 'vendor/npm/xlsx-0.20.3.tgz (SheetJS para las pruebas en Node; huella en vendor/web/LEEME.md)'
};
export const EXCEL_PERMITIDOS = {
  '83102a4854c44038b6cc44dd72d5651ce3c40371570713017d9f58b30b5dc725': 'frontend/plantillas/FORMATO_202001_PM_CGSC_base.xlsx (plantilla oficial PM_01 vacía)',
  '76481f6dbcd97234cf444a099bd7a10bb21664e70f8e3c927117156f282bce46': 'frontend/plantillas/MEDE01.05.02.P019.F002_base.xlsx (plantilla vacía)',
  d4f7d7dcfe013ea140e2ed163436c6bd37aa638e6150a9e0abc916a4c528f4d5: 'tests/fixtures/plantilla_cgr_f14.xls (plantilla F14 vacía de las pruebas)'
};

/* ---------------------------------------------------------------- utilidades */
export const sha256 = buf => crypto.createHash('sha256').update(buf).digest('hex');
const aPosix = p => p.split(path.sep).join('/');

function git(raiz, args, opciones = {}) {
  const r = spawnSync('git', args, { cwd: raiz, maxBuffer: 1 << 30, ...opciones });
  if (r.error) throw r.error;
  if (r.status !== 0) throw new Error(`git ${args.join(' ')} falló: ${String(r.stderr || '').trim()}`);
  return r.stdout;
}

/* Lista recursiva de archivos (rutas relativas con /), en orden estable. */
export function listarArchivos(dir) {
  const salida = [];
  const recorrer = rel => {
    const abs = path.join(dir, rel);
    for (const e of fs.readdirSync(abs, { withFileTypes: true })) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) recorrer(r);
      else if (e.isFile()) salida.push(r);
      else throw new Error(`Entrada que no es archivo ni carpeta (enlace u otro): ${r}`);
    }
  };
  recorrer('');
  return salida.sort(compararRutas);
}
export const compararRutas = (a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b));

function copiar(origen, destino) {
  fs.mkdirSync(path.dirname(destino), { recursive: true });
  fs.copyFileSync(origen, destino);
}
function copiarCarpeta(origen, destino) {
  for (const r of listarArchivos(origen)) copiar(path.join(origen, r), path.join(destino, r));
}

/* ---------------------------------------------------------------- 1. árbol limpio */
export function arbolLimpio(raiz) {
  const cambios = git(raiz, ['status', '--porcelain', '--untracked-files=all']).toString('utf8').split('\n').filter(Boolean);
  return { limpio: cambios.length === 0, cambios };
}

/* ---------------------------------------------------------------- 2. git archive (tar) → carpeta */
function textoTar(buf, inicio, largo) {
  const trozo = buf.subarray(inicio, inicio + largo);
  const fin = trozo.indexOf(0);
  return trozo.subarray(0, fin < 0 ? largo : fin).toString('utf8');
}
function leerPax(buf) {
  const campos = {};
  let i = 0;
  while (i < buf.length) {
    const espacio = buf.indexOf(0x20, i);
    if (espacio < 0) break;
    const largo = parseInt(buf.subarray(i, espacio).toString('utf8'), 10);
    if (!largo) break;
    const registro = buf.subarray(espacio + 1, i + largo - 1).toString('utf8');
    const igual = registro.indexOf('=');
    campos[registro.slice(0, igual)] = registro.slice(igual + 1);
    i += largo;
  }
  return campos;
}
export function rutaSegura(ruta) {
  return !(!ruta || ruta.startsWith('/') || /^[A-Za-z]:/.test(ruta) || ruta.includes('\\') || ruta.split('/').some(p => p === '..'));
}
/* Extrae un tar de `git archive` (ustar + pax) sin depender del tar del sistema. Devuelve lo escrito y lo excluido. */
export function extraerTar(buf, destino, excluir = EXCLUIR_FUENTE) {
  const escritos = [];
  const excluidos = [];
  let off = 0;
  let paxRuta = null;
  while (off + 512 <= buf.length) {
    const cab = buf.subarray(off, off + 512);
    if (cab.every(b => b === 0)) break;
    const nombre = textoTar(buf, off, 100);
    const tam = parseInt(textoTar(buf, off + 124, 12).trim() || '0', 8);
    const tipo = String.fromCharCode(cab[156] || 0x30);
    const prefijo = textoTar(buf, off + 345, 155);
    const datos = buf.subarray(off + 512, off + 512 + tam);
    off += 512 + Math.ceil(tam / 512) * 512;
    if (tipo === 'g') continue; // cabecera global de git archive (trae el commit)
    if (tipo === 'x') {
      paxRuta = leerPax(datos).path ?? null;
      continue;
    }
    const ruta = (paxRuta ?? (prefijo ? `${prefijo}/${nombre}` : nombre)).replace(/\/+$/, '');
    paxRuta = null;
    if (tipo === '5') continue;
    if (!rutaSegura(ruta)) throw new Error(`Ruta insegura en el archivo tar: ${ruta}`);
    if (tipo !== '0') throw new Error(`Tipo de entrada no admitido en el tar («${tipo}») para ${ruta} (enlaces y submódulos no se empaquetan)`);
    if (excluir.some(re => re.test(ruta))) {
      excluidos.push(ruta);
      continue;
    }
    const abs = path.join(destino, ...ruta.split('/'));
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, datos);
    escritos.push(ruta);
  }
  return { escritos, excluidos };
}

/* ---------------------------------------------------------------- 3. archivos prohibidos */
export function revisarArchivosProhibidos(rutas, leer, excelPermitidos = EXCEL_PERMITIDOS) {
  const problemas = [];
  for (const r of rutas) {
    const nombre = r.split('/').pop();
    if (/(^|\/)datos_privados(\/|$)/.test(r)) problemas.push(`${r}: carpeta de datos privados`);
    else if (/(^|\/)pruebas-ramas(\/|$)/.test(r)) problemas.push(`${r}: carpeta de trabajo pruebas-ramas`);
    else if (/(^|\/)node_modules(\/|$)/.test(r)) problemas.push(`${r}: dependencias instaladas (node_modules)`);
    else if (/^\.env(\.(?!example$).*)?$/.test(nombre)) problemas.push(`${r}: archivo .env (variables y claves locales)`);
    else if (/\.json\.gz$/i.test(nombre) || /^respaldo_.*\.json/i.test(nombre)) problemas.push(`${r}: copia de seguridad (.json.gz)`);
    else if (/\.(gz|dump|backup|bak)$/i.test(nombre)) problemas.push(`${r}: copia o volcado comprimido`);
    else if (/\.(zip|7z|rar|tar|tgz|tbz2?|txz|xz|bz2|zst|lz4|sqlite3?|db|mdb|accdb)$/i.test(nombre)) {
      const huella = sha256(leer(r));
      if (!COMPRIMIDOS_PERMITIDOS[huella]) problemas.push(`${r}: comprimido o base de datos que no se puede revisar por dentro (SHA-256 ${huella.slice(0, 12)}…)`);
    } else if (/\.(pem|key|p12|pfx|jks|keystore)$/i.test(nombre)) problemas.push(`${r}: archivo de llave o certificado privado`);
    else if (/^cuentas_.*\.json$/i.test(nombre) || /^importar-listo.*\.sql$/i.test(nombre))
      problemas.push(`${r}: archivo del traslado de cuentas (huellas de contraseñas y semillas TOTP)`);
    else if (/\.(xlsx|xlsm|xlsb|xls|ods|csv|tsv)$/i.test(nombre)) {
      const huella = sha256(leer(r));
      if (!excelPermitidos[huella]) problemas.push(`${r}: Excel/CSV que no es una plantilla vacía aprobada (SHA-256 ${huella.slice(0, 12)}…)`);
    }
  }
  return problemas;
}

/* ---------------------------------------------------------------- 4. secretos */
export const PATRONES_SECRETOS = [
  { regla: 'clave-secreta-supabase', re: /sb_secret_[A-Za-z0-9_-]{8,}/g },
  { regla: 'jwt', re: /eyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g },
  // Usuario y contraseña dentro de una dirección: postgresql://usuario:CONTRASEÑA@servidor
  { regla: 'contrasena-en-direccion', re: /\b[a-zA-Z][a-zA-Z0-9+.-]*:\/\/[^\s:@/'"`<>()[\]]+:([^\s@/'"`<>]+)@[^\s'"`<>]+/g },
  { regla: 'llave-privada', re: /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----/g },
  { regla: 'token-github', re: /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{50,})\b/g },
  { regla: 'llave-aws', re: /\bAKIA[0-9A-Z]{16}\b/g }
];
/* Contraseñas de ejemplo en direcciones de la documentación y de contenedores de prueba que se destruyen solos: son
   marcadores, no secretos. Se aceptan SOLO estos valores exactos (o marcadores evidentes como <…>, ${…}, {…}, ***). */
export const CONTRASENAS_DE_EJEMPLO = new Set(['prueba-ficticia', 'clave-ficticia', 'ficticia', 'clave', 'x', 'LA_CONTRASENA', 'CONTRASEÑA', 'CONTRASENA']);
const MARCADOR = /^(<[^>]*>|\$?\{[A-Za-z_][A-Za-z0-9_]*\}|\*{3,}|x{3,}|X{3,})$/;
/* Excepciones por archivo, revisadas una por una: valores ficticios que las pruebas usan a propósito (casi todos para
   comprobar que el código RECHAZA una clave secreta). ruta = ruta dentro del código fuente; texto = valor exacto. Cada
   una omite SOLO ese valor en ese archivo; cualquier otro hallazgo, aunque sea del mismo archivo, se sigue detectando. */
export const PERMITIDOS_POR_ARCHIVO = [
  // Comentario que describe las claves falsas de tests/mantener-activo.test.mjs
  { ruta: '.gitleaksignore', texto: 'sb_secret_ABCDEF123456' },
  // mantener-activo debe RECHAZAR estas claves falsas
  { ruta: 'tests/mantener-activo.test.mjs', texto: 'sb_secret_ABCDEF123456' },
  { ruta: 'tests/mantener-activo.test.mjs', texto: 'sb_secret_conespacio' },
  // La configuración del backend debe RECHAZAR una clave secreta en cualquier variable CE_
  { ruta: 'backend/tests/unit/test_config.py', texto: 'sb_secret_abcdefghijklmnop' },
  { ruta: 'backend/tests/unit/test_config.py', texto: 'sb_secret_loquesea' },
  // El ensayo de conexión local debe RECHAZAR una clave secreta (armarVariables, tests/ensayo-conexion-local.test.mjs:39)
  { ruta: 'tests/ensayo-conexion-local.test.mjs', texto: 'sb_secret_abcdefghijklmn' },
  // El robot E2E de la app real debe RECHAZAR una clave secreta (revisarConfiguracion, tests/e2e-app-real.test.mjs:42)
  { ruta: 'tests/e2e-app-real.test.mjs', texto: 'sb_secret_noDebeUsarseNunca123' },
  // Direcciones ficticias con clave de una letra (c o k) para probar las guardas de la prueba de carga y de la prueba real
  { ruta: 'backend/tests/unit/test_carga_b44.py', texto: 'postgresql://u:c@h/%78nerfqmjgunqddpwpoep' },
  { ruta: 'backend/tests/unit/test_carga_b44.py', texto: 'postgresql://u:c@db.XNERFQMJGUNQDDPWPOEP.supabase.co/postgres' },
  { ruta: 'backend/tests/unit/test_carga_b44.py', texto: 'postgresql://u:c@h/%58NERFQMJGUNQDDPWPOEP' },
  { ruta: 'backend/tests/unit/test_flujo_prueba_real.py', texto: 'postgresql://ce_app.otro:k@h:6543/postgres' },
  // Prueba del enmascarado de una clave con %40 (arroba codificada); el usuario lleva {REF_PRUEBA} de Python
  { ruta: 'backend/tests/unit/test_flujo_prueba_real.py', texto: 'postgresql://ce_app.{REF_PRUEBA}:ab%40cd@aws-0.pooler.supabase.com:6543/postgres?sslmode=require' }
];
const ESTE_PROGRAMA = 'scripts/empaquetar-entrega.mjs';
/* ¿El archivo revisado (ruta dentro del paquete o de la carpeta; «x.docx → parte.xml» si es interno) es `base`? */
const esDeLaRuta = (ruta, base) => {
  const archivo = ruta.split(' → ')[0];
  return archivo === base || archivo.endsWith(`/${base}`);
};

/* Reutiliza las excepciones de .gitleaks.toml (regexTarget = "match"): la clave publicable y los JWT ficticios. */
export function leerPermitidosGitleaks(texto) {
  const res = [];
  for (const bloque of texto.matchAll(/regexes\s*=\s*\[([\s\S]*?)\]\s*$/gm)) {
    for (const m of bloque[1].matchAll(/'''([\s\S]*?)'''/g)) res.push(new RegExp(m[1]));
  }
  return res;
}

function payloadJwt(jwt) {
  try {
    return JSON.parse(Buffer.from(jwt.split('.')[1], 'base64url').toString('utf8'));
  } catch {
    return null;
  }
}

const EXT_CONTENEDOR_ZIP = /\.(docx|xlsx|xlsm|pptx|odt|ods)$/i;
const EXT_BINARIA = /\.(pdf|png|jpe?g|gif|webp|ico|woff2?|ttf|otf|eot|tgz|zip|xls|mp3|mp4|wav)$/i;

function esBinario(buf) {
  return buf.subarray(0, 8000).includes(0);
}

/* Busca secretos en un texto. Devuelve [{regla, linea, muestra}] (la muestra nunca muestra el valor completo). */
export function secretosEnTexto(texto, ruta, permitidosGitleaks = []) {
  const hallazgos = [];
  for (const { regla, re } of PATRONES_SECRETOS) {
    re.lastIndex = 0;
    for (const m of texto.matchAll(re)) {
      const valor = m[0];
      // Las excepciones de .gitleaks.toml (publicable, JWT ficticio) comparan TODO el texto hallado: no se aplican a una
      // dirección con contraseña, porque bastaría con que la dirección llevara «sb_publishable_…» en la consulta.
      if (regla !== 'contrasena-en-direccion' && permitidosGitleaks.some(p => p.test(valor))) continue;
      // Cada excepción vale en su archivo y en este programa, que la escribe (siempre el valor exacto)
      if (PERMITIDOS_POR_ARCHIVO.some(p => (esDeLaRuta(ruta, p.ruta) || esDeLaRuta(ruta, ESTE_PROGRAMA)) && p.texto === valor)) continue;
      let detalle = '';
      if (regla === 'contrasena-en-direccion') {
        const clave = m[1];
        if (CONTRASENAS_DE_EJEMPLO.has(clave) || MARCADOR.test(clave)) continue;
      }
      if (regla === 'jwt') {
        const p = payloadJwt(valor);
        if (p && p.role) detalle = ` (rol ${p.role})`;
      }
      const linea = texto.slice(0, m.index).split('\n').length;
      hallazgos.push({ regla: regla + detalle, linea, muestra: `${valor.slice(0, 6)}…` });
    }
  }
  return hallazgos;
}

/* Revisa todos los archivos de una carpeta. Los .docx/.xlsx se abren y se revisa su XML; PDF, imágenes y fuentes no
   tienen texto revisable (se cuentan aparte). */
export function buscarSecretos(dir, { permitidosGitleaks = [], archivos = listarArchivos(dir) } = {}) {
  const hallazgos = [];
  const sinRevisar = [];
  for (const r of archivos) {
    const buf = fs.readFileSync(path.join(dir, r));
    if (EXT_CONTENEDOR_ZIP.test(r)) {
      let entradas;
      try {
        entradas = leerZip(buf);
      } catch {
        sinRevisar.push(r);
        continue;
      }
      for (const e of entradas) {
        if (esBinario(e.datos)) continue;
        for (const h of secretosEnTexto(e.datos.toString('utf8'), r, permitidosGitleaks)) hallazgos.push({ archivo: `${r} → ${e.nombre}`, ...h });
      }
      continue;
    }
    if (EXT_BINARIA.test(r) || esBinario(buf)) {
      sinRevisar.push(r);
      continue;
    }
    for (const h of secretosEnTexto(buf.toString('utf8'), r, permitidosGitleaks)) hallazgos.push({ archivo: r, ...h });
  }
  return { hallazgos, sinRevisar };
}

/* ---------------------------------------------------------------- 5. manifiesto */
export function escribirManifiesto(dir) {
  const lineas = listarArchivos(dir)
    .filter(r => r !== MANIFIESTO)
    .map(r => `${sha256(fs.readFileSync(path.join(dir, r)))}  ${r}`);
  fs.writeFileSync(path.join(dir, MANIFIESTO), lineas.join('\n') + '\n');
  return lineas.length;
}
export function verificarManifiesto(dir) {
  const errores = [];
  const esperado = new Map();
  for (const l of fs.readFileSync(path.join(dir, MANIFIESTO), 'utf8').split('\n').filter(Boolean)) {
    const m = /^([0-9a-f]{64}) {2}(.+)$/.exec(l);
    if (!m) {
      errores.push(`línea mal formada en el manifiesto: ${l.slice(0, 40)}`);
      continue;
    }
    esperado.set(m[2], m[1]);
  }
  const reales = listarArchivos(dir).filter(r => r !== MANIFIESTO);
  for (const r of reales) {
    if (!esperado.has(r)) errores.push(`archivo que no está en el manifiesto: ${r}`);
    else if (esperado.get(r) !== sha256(fs.readFileSync(path.join(dir, r)))) errores.push(`huella distinta: ${r}`);
  }
  for (const r of esperado.keys()) if (!reales.includes(r)) errores.push(`falta el archivo: ${r}`);
  return { ok: errores.length === 0, errores, archivos: reales.length };
}

/* ---------------------------------------------------------------- 6. zip reproducible (sin programas externos) */
function fechaDos(fecha) {
  const a = Math.max(1980, fecha.getUTCFullYear());
  return {
    hora: (fecha.getUTCHours() << 11) | (fecha.getUTCMinutes() << 5) | Math.floor(fecha.getUTCSeconds() / 2),
    dia: ((a - 1980) << 9) | ((fecha.getUTCMonth() + 1) << 5) | fecha.getUTCDate()
  };
}
let TABLA_CRC = null;
export function crc32(buf) {
  if (typeof zlib.crc32 === 'function') return zlib.crc32(buf) >>> 0;
  if (!TABLA_CRC) {
    TABLA_CRC = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      TABLA_CRC[n] = c >>> 0;
    }
  }
  let c = 0xffffffff;
  for (const b of buf) c = TABLA_CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
/* Arma un .zip con las entradas en orden fijo, todas con la misma fecha (la del commit): mismo contenido → mismo .zip. */
export function crearZip(entradas, fecha) {
  const { hora, dia } = fechaDos(fecha);
  const partes = [];
  const central = [];
  let desplazamiento = 0;
  for (const { nombre, datos } of entradas) {
    const n = Buffer.from(nombre, 'utf8');
    const comprimido = zlib.deflateRawSync(datos, { level: 9 });
    const usarDeflate = comprimido.length < datos.length;
    const cuerpo = usarDeflate ? comprimido : datos;
    const crc = crc32(datos);
    if (datos.length > 0xfffffffe || desplazamiento > 0xfffffffe) throw new Error('El paquete supera 4 GB: el .zip no admite ese tamaño');
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6); // nombres en UTF-8
    local.writeUInt16LE(usarDeflate ? 8 : 0, 8);
    local.writeUInt16LE(hora, 10);
    local.writeUInt16LE(dia, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(cuerpo.length, 18);
    local.writeUInt32LE(datos.length, 22);
    local.writeUInt16LE(n.length, 26);
    local.writeUInt16LE(0, 28);
    partes.push(local, n, cuerpo);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0);
    c.writeUInt16LE(20, 4);
    c.writeUInt16LE(20, 6);
    c.writeUInt16LE(0x0800, 8);
    c.writeUInt16LE(usarDeflate ? 8 : 0, 10);
    c.writeUInt16LE(hora, 12);
    c.writeUInt16LE(dia, 14);
    c.writeUInt32LE(crc, 16);
    c.writeUInt32LE(cuerpo.length, 20);
    c.writeUInt32LE(datos.length, 24);
    c.writeUInt16LE(n.length, 28);
    c.writeUInt32LE(desplazamiento, 42);
    central.push(c, n);
    desplazamiento += 30 + n.length + cuerpo.length;
  }
  if (entradas.length > 0xfffe) throw new Error('Demasiados archivos para un .zip sin ZIP64');
  const tamCentral = central.reduce((s, b) => s + b.length, 0);
  const fin = Buffer.alloc(22);
  fin.writeUInt32LE(0x06054b50, 0);
  fin.writeUInt16LE(entradas.length, 8);
  fin.writeUInt16LE(entradas.length, 10);
  fin.writeUInt32LE(tamCentral, 12);
  fin.writeUInt32LE(desplazamiento, 16);
  return Buffer.concat([...partes, ...central, fin]);
}
/* Lee un .zip (lo usa la verificación final y la revisión de .docx/.xlsx). */
export function leerZip(buf) {
  let fin = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      fin = i;
      break;
    }
  }
  if (fin < 0) throw new Error('No es un archivo .zip válido');
  const total = buf.readUInt16LE(fin + 10);
  let p = buf.readUInt32LE(fin + 16);
  const salida = [];
  for (let k = 0; k < total; k++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('Directorio central del .zip dañado');
    const metodo = buf.readUInt16LE(p + 10);
    const crc = buf.readUInt32LE(p + 16);
    const tamC = buf.readUInt32LE(p + 20);
    const largoN = buf.readUInt16LE(p + 28);
    const largoExtra = buf.readUInt16LE(p + 30);
    const largoCom = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const nombre = buf.subarray(p + 46, p + 46 + largoN).toString('utf8');
    p += 46 + largoN + largoExtra + largoCom;
    const ini = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const cuerpo = buf.subarray(ini, ini + tamC);
    let datos;
    if (metodo === 0) datos = Buffer.from(cuerpo);
    else if (metodo === 8) datos = zlib.inflateRawSync(cuerpo);
    else throw new Error(`Método de compresión no admitido (${metodo}) en ${nombre}`);
    salida.push({ nombre, datos, crcOk: crc32(datos) === crc });
  }
  return salida;
}

/* ---------------------------------------------------------------- 7. variables y secretos (solo nombres) */
/* Cada nombre que el código usa en las funciones, la bóveda (Vault) y GitHub Actions debe estar aquí: si aparece uno
   nuevo sin explicar, o este cuadro explica uno que ya no existe, el empaquetado se detiene. */
export const DOC_SECRETOS = {
  funciones: {
    SUPABASE_URL: ['Dirección del proyecto', 'No', 'Supabase la pone sola'],
    SUPABASE_SERVICE_ROLE_KEY: ['Clave de servicio (salta la RLS)', 'Sí', 'Supabase la pone sola; nunca se copia a otro lugar'],
    RESUMEN_CLAVE: ['Clave que deben traer las tareas programadas (cabecera x-cron-clave)', 'Sí', 'Administrador del proyecto Supabase (Edge Functions → Secrets)'],
    RESPALDO_CLAVE: ['Frase con la que se cifran las copias diarias; sin ella no se pueden abrir', 'Sí', 'Administrador del proyecto Supabase; guardar una copia fuera del equipo con un segundo custodio'],
    SITIO_URL: ['Dirección de la 3.0 a la que llevan los enlaces de los correos', 'No (sensible)', 'Administrador del proyecto Supabase'],
    SMTP_USER: ['Cuenta de correo que envía resumen y avisos (hoy sin configurar)', 'No', 'DATIC (correo institucional)'],
    SMTP_PASS: ['Contraseña de esa cuenta de correo (hoy sin configurar)', 'Sí', 'DATIC (correo institucional)']
  },
  boveda: {
    ce_proyecto_url: ['Dirección del proyecto para las tareas de pg_cron (script 21)', 'No', 'Administrador, en el SQL Editor (vault.create_secret)'],
    ce_resumen_clave: ['Copia de RESUMEN_CLAVE para las tareas de pg_cron (script 21)', 'Sí', 'Administrador, en el SQL Editor; debe ser IGUAL a RESUMEN_CLAVE'],
    ce_clave_celular: ['Clave del cifrado del celular (script 42); sin ella no se leen los celulares', 'Sí', 'Administrador, en el SQL Editor (gen_random_bytes); guardar una copia fuera del equipo']
  },
  github: {
    GITHUB_TOKEN: ['Permiso de cada ejecución (publicar la imagen en ghcr.io)', 'Sí', 'GitHub lo entrega solo'],
    SUPABASE_SERVICE_ROLE_KEY: ['Copia externa semanal: descargar los datos', 'Sí', 'Administrador del repositorio (Settings → Secrets → Actions)'],
    RESPALDO_CLAVE_CIFRADO: ['Copia externa semanal: frase de cifrado (20 caracteres o más)', 'Sí', 'Administrador del repositorio'],
    CE_PRUEBA_BD_URL: ['Pruebas reales y de carga del backend, y robot de la app con backend, contra la base de prueba (rol ce_app)', 'Sí', 'Administrador del repositorio'],
    CE_E2E_CLAVE_ADMIN: ['Robot E2E de la app real: contraseña de la cuenta ficticia e2e.admin (Super administrador)', 'Sí', 'Administrador del repositorio (solo cuentas ficticias de control-entes-prueba; repositorio privado control-entes-documentos, docs/backend/PRUEBAS_APP_REAL.md)'],
    CE_E2E_TOTP_ADMIN: ['Robot E2E: semilla TOTP del segundo factor de e2e.admin', 'Sí', 'Administrador del repositorio (solo cuentas ficticias de control-entes-prueba; repositorio privado control-entes-documentos, docs/backend/PRUEBAS_APP_REAL.md)'],
    CE_E2E_CLAVE_ALCALDE: ['Robot E2E: contraseña de la cuenta ficticia e2e.alcalde', 'Sí', 'Administrador del repositorio (solo cuentas ficticias de control-entes-prueba; repositorio privado control-entes-documentos, docs/backend/PRUEBAS_APP_REAL.md)'],
    CE_E2E_CLAVE_CI: ['Robot E2E: contraseña de la cuenta ficticia e2e.ci (Control Interno)', 'Sí', 'Administrador del repositorio (solo cuentas ficticias de control-entes-prueba; repositorio privado control-entes-documentos, docs/backend/PRUEBAS_APP_REAL.md)'],
    CE_E2E_CLAVE_SECRETARIO: ['Robot E2E: contraseña de la cuenta ficticia e2e.secretario', 'Sí', 'Administrador del repositorio (solo cuentas ficticias de control-entes-prueba; repositorio privado control-entes-documentos, docs/backend/PRUEBAS_APP_REAL.md)'],
    CE_E2E_CLAVE_ENLACE: ['Robot E2E: contraseña de la cuenta ficticia e2e.enlace', 'Sí', 'Administrador del repositorio (solo cuentas ficticias de control-entes-prueba; repositorio privado control-entes-documentos, docs/backend/PRUEBAS_APP_REAL.md)'],
    CE_E2E_CLAVE_OBJETIVO: ['Robot E2E: contraseña de la cuenta ficticia e2e.objetivo (la que se desactiva y activa)', 'Sí', 'Administrador del repositorio (solo cuentas ficticias de control-entes-prueba; repositorio privado control-entes-documentos, docs/backend/PRUEBAS_APP_REAL.md)'],
    CE_RENDER_URLS: ['Servidores de Render que vigila «Render al día»: lista completa, separada por comas; vacía = solo el de prueba', 'No', 'Administrador del repositorio (variable, opcional; repositorio privado control-entes-documentos, docs/backend/GUIA_RENDER_DESPLIEGUE_EN_VERDE.md)'],
    CE_CARGA_RENDER_CUENTAS: ['Prueba de carga contra el servidor de prueba en Render (opcional): cuentas ficticias extra en JSON [{correo, clave}], solo @ficticio.test', 'Sí', 'Administrador del repositorio (solo cuentas ficticias de control-entes-prueba; repositorio privado control-entes-documentos, docs/backend/PRUEBA_CARGA_B44.md §12)'],
    CE_PRUEBA_URL: ['Variable (no secreta): mantener activo el proyecto de prueba', 'No', 'Administrador del repositorio (Variables)'],
    CE_PRUEBA_CLAVE_PUBLICABLE: ['Variable (no secreta): clave publicable del proyecto de prueba', 'No', 'Administrador del repositorio (Variables)']
  }
};
const SECRETOS_BACKEND = new Set(['CE_BD_URL']);

function buscarNombres(dir, archivos, re) {
  const vistos = new Map();
  for (const r of archivos) {
    const lineas = fs.readFileSync(path.join(dir, r), 'utf8').split('\n');
    lineas.forEach((l, i) => {
      for (const m of l.matchAll(re)) if (!vistos.has(m[1])) vistos.set(m[1], `${r}:${i + 1}`);
    });
  }
  return vistos;
}
/* Lee del código (de la carpeta del código fuente del paquete) los nombres de variables y secretos. */
export function listarVariables(fuente, todos = listarArchivos(fuente)) {
  const de = re => todos.filter(r => re.test(r));
  const funciones = buscarNombres(fuente, de(/^supabase\/functions\/.+\.(ts|js)$/), /Deno\.env\.get\(\s*['"]([A-Z0-9_]+)['"]\s*\)/g);
  const boveda = buscarNombres(fuente, de(/^supabase\/(?!00_)\d\d_.+\.sql$/), /\bname\s*=\s*'(ce_[a-z0-9_]+)'/g);
  const github = buscarNombres(fuente, de(/^\.github\/workflows\/.+\.ya?ml$/), /\$\{\{\s*(?:secrets|vars)\.([A-Z0-9_]+)\s*\}\}/g);
  const backend = buscarNombres(fuente, de(/^backend\/(\.env\.example|src\/.+\.py)$/), /\b((?:CE|RENDER)_[A-Z0-9_]*[A-Z0-9])\b/g);
  const frontend = buscarNombres(fuente, de(/^frontend\/(\.env\.example|vite\.config\.ts|src\/(?!.*\.test\.).+\.tsx?)$/), /\b(VITE_[A-Z0-9_]*[A-Z0-9])\b/g);
  return { funciones, boveda, github, backend, frontend };
}
export function revisarDocumentacionVariables(vars, doc = DOC_SECRETOS) {
  const problemas = [];
  for (const grupo of ['funciones', 'boveda', 'github']) {
    for (const [n, donde] of vars[grupo]) if (!doc[grupo][n]) problemas.push(`${grupo}: ${n} (${donde}) no está explicado en DOC_SECRETOS`);
    for (const n of Object.keys(doc[grupo])) if (!vars[grupo].has(n)) problemas.push(`${grupo}: ${n} está en DOC_SECRETOS pero el código ya no lo usa`);
  }
  return problemas;
}

/* ---------------------------------------------------------------- 8. LEEME_ENTREGA.md */
function tabla(cabeza, filas) {
  return [`| ${cabeza.join(' | ')} |`, `|${cabeza.map(() => '---').join('|')}|`, ...filas.map(f => `| ${f.join(' | ')} |`)].join('\n');
}
/* Frase del LEEME sobre los documentos del repositorio privado (incluidos o no). */
export function textoPrivados(p = { incluidos: false, commit: '' }) {
  const lista = DOCUMENTOS_PRIVADOS.map(f => `\`${path.posix.basename(f)}\``).join(', ');
  return p && p.incluidos
    ? `Incluye también, desde el repositorio privado \`${REPOSITORIO_DOCUMENTOS}\`${p.commit ? ` (commit \`${p.commit}\`)` : ''}: ${lista}.`
    : `**No incluye** ${lista}: están en el repositorio privado \`${REPOSITORIO_DOCUMENTOS}\` (misma ruta \`docs/datic/…\`); se piden a la responsable de la aplicación.`;
}

export function generarLeeme(d) {
  const filasGrupo = (grupo, donde) =>
    [...d.vars[grupo].entries()].sort(([a], [b]) => compararRutas(a, b)).map(([n, f]) => {
      const [para, secreto, quien] = DOC_SECRETOS[grupo][n];
      return [`\`${n}\``, donde, para, secreto, quien, `\`${f}\``];
    });
  const filasLibres = (grupo, donde, quien, esSecreto) =>
    [...d.vars[grupo].entries()].sort(([a], [b]) => compararRutas(a, b)).map(([n, f]) => [`\`${n}\``, donde, esSecreto(n) ? 'Sí' : 'No', quien, `\`${f}\``]);
  return `# Paquete de entrega · Control de Entes · Alcaldía de Santiago de Cali

- **Commit:** \`${d.commit}\` (rama de origen: la que se empaquetó; fecha del commit: ${d.fechaCommit})
- **Generado por:** \`node scripts/empaquetar-entrega.mjs\` (no se edita a mano).
- **Comprobar la integridad:** en Linux, dentro de esta carpeta, \`sha256sum -c ${MANIFIESTO}\`; en Windows,
  \`Get-FileHash -Algorithm SHA256 <archivo>\` y comparar con la línea del manifiesto.
- **Este paquete NO trae datos reales, contraseñas, claves secretas ni copias de seguridad.** Los secretos se crean en
  cada instalación (cuadro de la sección 4); aquí solo van sus NOMBRES.

## 1. Qué hay en cada carpeta

| Carpeta | Contenido |
|---|---|
| \`${CARPETAS.fuente}/\` | El código completo del commit (\`git archive\`), sin \`datos_privados/\`, \`pruebas-ramas/\` ni archivos \`.env\`. ${d.excluidos.length} archivo(s) excluido(s): ${d.excluidos.length ? d.excluidos.map(e => `\`${e}\``).join(', ') : 'ninguno'}. |
| \`${CARPETAS.app}/\` | La 3.0 construida (variante institucional), lista para copiar a un servidor web estático. Apunta al proyecto de Supabase de \`configuracion.json\` (\`${d.supabaseUrl}\`) con su clave **publicable** (pública por diseño). Para otro servidor se reconstruye (sección 3). Fecha de construcción escrita dentro: ${d.construido}. |
| \`${CARPETAS.base}/\` | \`00_instalar_todo.sql\` (regenerado y comparado byte a byte con el del repositorio: idéntico), \`instalar_como_produccion.sql\` (sin el 24, como está producción) y \`aparte/\` con los scripts que el 00 no trae porque se ejecutan aparte. |
| \`${CARPETAS.funciones}/\` | Las funciones del servidor (Edge Functions de Supabase, Deno): ${d.funciones.map(f => `\`${f}\``).join(', ')}. |
| \`${CARPETAS.backend}/\` | \`Dockerfile\`, \`.env.example\` y \`IMAGEN_CONTENEDOR.md\` (dónde está la imagen publicada). El código del backend está en \`${CARPETAS.fuente}/backend/\`. |
| \`${CARPETAS.documentos}/\` | Manuales (Word y PDF) y las guías de despliegue, del servidor, de respaldos y de este paquete. ${textoPrivados(d.privados)} |

### 1.1 El instalador de la base

El 00 contiene, en orden: ${d.scriptsEn00.join(', ')}.

Scripts que se ejecutan aparte (en \`${CARPETAS.base}/aparte/\`), con el motivo:

${tabla(['Script', 'Motivo (de scripts/generar-instalador.mjs)'], d.aparte.map(([f, m]) => [`\`${f}\``, m]))}

## 2. Opción (a): seguir con Supabase en la nube + backend en Render (como hoy)

Es la única opción que funciona hoy sin desarrollo (\`INSTALACION_Y_MIGRACION.md\` §2; dónde está: fila \`${CARPETAS.documentos}/\` de la sección 1).
Orden para montar una instalación NUEVA igual a la actual (detalle paso a paso en \`INSTALACION_Y_MIGRACION.md\` §3):

1. Crear el proyecto de Supabase (región us-east-1 como hoy) y **en un proyecto vacío** ejecutar
   \`${CARPETAS.base}/00_instalar_todo.sql\` en el SQL Editor (o \`instalar_como_produccion.sql\` para quedar igual a producción).
   Verificación final: \`tablas_faltantes = 0\` y \`funciones_ok = true\` (§3.2).
2. Crear en la bóveda (Vault) los secretos de la sección 4 y ejecutar los scripts de \`aparte/\` en el orden de su número,
   cuando corresponda (§3.2 y §3.6). El 42 se detiene si falta \`ce_clave_celular\`.
3. Depósitos de archivos (§3.3) y autenticación (§3.4: registro público cerrado, Site URL y Redirect URLs de la dirección
   de la 3.0, segundo factor TOTP).
4. Desplegar las funciones de \`${CARPETAS.funciones}/\` con su configuración (§3.5) y crear sus secretos (sección 4).
5. Publicar la 3.0 (§3.7): copiar \`${CARPETAS.app}/\` a la dirección elegida, o reconstruirla si cambia el proyecto.
6. Backend (opcional; hoy no da servicio a los usuarios): servicio Docker en Render con raíz \`backend\`, o la imagen de
   \`${CARPETAS.backend}/IMAGEN_CONTENEDOR.md\` (\`docs/backend/INSTALACION_SERVIDOR.md\` §3-§4).
7. Primer ingreso y cuentas (§3.9); traslado de datos y cuentas desde la instalación actual: §5.

## 3. Opción (b): instalar en un servidor de la Alcaldía

Hay dos caminos (\`INSTALACION_Y_MIGRACION.md\` §2); **ninguno se ha ensayado todavía** y ambos necesitan desarrollo:

- **B1 · Supabase autoalojado:** mismo orden de la sección 2 sobre el Supabase de la Alcaldía, PERO antes hay que cambiar
  el código para que la 3.0, los scripts y el backend acepten una dirección que no sea \`*.supabase.co\` (L-54) y
  reconstruir la 3.0 con \`VITE_SUPABASE_URL\` y \`VITE_SUPABASE_ANON_KEY\` del servidor nuevo.
- **B2 · PostgreSQL propio + backend propio:** base con \`${CARPETAS.fuente}/scripts/trasladar-cuentas/esquema_minimo_sin_supabase.sql\` y
  luego el 00; backend con Docker (\`docs/backend/INSTALACION_SERVIDOR.md\`). Falta quien valide contraseñas y emita
  tokens, y conectar la 3.0 al backend (\`INSTALACION_Y_MIGRACION.md\` §5.2, «Servidor propio sin Supabase»).

Lo que falta para la opción (b), con su fuente, está en \`${CARPETAS.documentos}/GUIA_PAQUETE_ENTREGA.md\` §5.

## 4. Variables y secretos (SOLO NOMBRES; los valores nunca van en el paquete)

Leídos del código de este commit por el empaquetador (la columna «Dónde aparece» es la primera línea donde se usa).
Las rutas que no empiezan por una carpeta numerada (como \`supabase/…\`, \`backend/…\` o \`docs/…\`) están dentro de \`${CARPETAS.fuente}/\`.

### 4.1 Secretos de las funciones del servidor (Edge Functions)

${tabla(['Nombre', 'Dónde se pone', 'Para qué', '¿Secreto?', 'Quién lo crea', 'Dónde aparece'], filasGrupo('funciones', 'Supabase → Edge Functions → Secrets'))}

### 4.2 Bóveda de la base (Vault)

${tabla(['Nombre', 'Dónde se pone', 'Para qué', '¿Secreto?', 'Quién lo crea', 'Dónde aparece'], filasGrupo('boveda', 'Vault (SQL Editor)'))}

### 4.3 GitHub Actions

${tabla(['Nombre', 'Dónde se pone', 'Para qué', '¿Secreto?', 'Quién lo crea', 'Dónde aparece'], filasGrupo('github', 'GitHub → Settings → Secrets and variables → Actions'))}

### 4.4 Construcción de la 3.0 (no son secretos: quedan dentro de la app publicada)

${tabla(['Nombre', 'Dónde se pone', '¿Secreto?', 'Quién lo pone', 'Dónde aparece'], filasLibres('frontend', 'Entorno al construir (\`frontend/.env.example\`)', 'Quien construye la 3.0', () => false))}

Al publicar solo se admite la clave publicable (\`sb_publishable_…\`; la 3.0 acepta además una clave anónima antigua en
formato JWT) y la 3.0 rechaza al arrancar una clave secreta
(\`frontend/src/config/entorno.ts\`). \`publicar.yml\` toma estos valores de \`configuracion.json\`.

### 4.5 Backend (entorno del contenedor)

${tabla(['Nombre', 'Dónde se pone', '¿Secreto?', 'Quién lo pone', 'Dónde aparece'], filasLibres('backend', 'Entorno del servidor (nunca en el repositorio)', 'Administrador del servidor', n => SECRETOS_BACKEND.has(n)))}

Significado y valores por defecto de cada una: \`${CARPETAS.backend}/.env.example\` y \`docs/backend/INSTALACION_SERVIDOR.md\` §3.
\`RENDER_GIT_COMMIT\` lo pone Render solo; en otro servidor se usa \`CE_GIT_COMMIT\`.

### 4.6 Contraseñas que no son variables

La contraseña del rol \`ce_app\` del backend (va dentro de \`CE_BD_URL\`), la del rol \`postgres\` para restaurar copias y
las de las cuentas de administración las crea DATIC o la persona administradora en cada instalación. Nunca se envían
por correo ni se guardan en el repositorio.

## 5. Reproducibilidad

El mismo commit da las mismas huellas en todo, salvo la 3.0 construida otro día: lleva escrita la fecha de construcción
(\`frontend/vite.config.ts:10\`), por lo que cambian sus archivos, el manifiesto y el .zip. Las entradas del .zip
llevan la fecha del commit, no la del día.
`;
}

export function textoImagen(d) {
  return `# Imagen del backend (contenedor)

GitHub Actions publica la imagen en el registro de GitHub (\`.github/workflows/backend.yml\`, trabajo \`publicar\`) solo
cuando un cambio llega a \`main\` y toca el backend o lo que sus pruebas leen, y después de pasar calidad y contenedor.
Etiquetas: \`sha-<7 primeras letras del commit>\` y \`latest\`.

- Imagen de ESTE commit: \`ghcr.io/${REPOSITORIO_GITHUB}/backend:sha-${d.commit.slice(0, 7)}\` — **por verificar**: solo
  existe si este commit llegó a \`main\` y cambió el backend.
- Último commit de este historial que cambió \`backend/\`: \`${d.ultimoBackend}\` → imagen probable
  \`ghcr.io/${REPOSITORIO_GITHUB}/backend:sha-${d.ultimoBackend.slice(0, 7)}\` — **por verificar** con
  \`docker pull\` (el flujo «Paquete de entrega» lo comprueba y lo anota en su resumen, sin cambiar el paquete).
- Si no está disponible, se construye con el \`Dockerfile\` de esta carpeta desde \`${CARPETAS.fuente}/backend/\`:
  \`docker build -t control-entes-backend ${CARPETAS.fuente}/backend\` (las imágenes base van fijadas por huella).

Instalación, variables y vuelta atrás: \`docs/backend/INSTALACION_SERVIDOR.md\`. Hoy el backend no da servicio a los
usuarios: la 3.0 habla directamente con Supabase.
`;
}

/* ---------------------------------------------------------------- 9. la 3.0 construida */
export function construirApp3(raiz, destino) {
  const cfg = JSON.parse(fs.readFileSync(path.join(raiz, 'configuracion.json'), 'utf8'));
  // Mismas reglas que .github/workflows/publicar.yml (paso «Versión 3.0 · construir»)
  const clave = String(cfg.supabaseAnonKey || '');
  if (!clave.startsWith('sb_publishable_')) throw new Error('configuracion.json no tiene una clave publicable (sb_publishable_): no se empaqueta');
  const backendUrl = String(cfg.backendUrl || '');
  if (backendUrl && !backendUrl.startsWith('https://')) throw new Error('configuracion.json: backendUrl debe empezar por https:// (o quedar vacío)');
  const frontend = path.join(raiz, 'frontend');
  if (!fs.existsSync(path.join(frontend, 'node_modules'))) throw new Error('Faltan las dependencias de la 3.0: ejecute «npm ci» en frontend/');
  fs.rmSync(path.join(frontend, 'dist'), { recursive: true, force: true });
  const env = {
    ...process.env,
    VITE_VARIANTE: 'institucional',
    VITE_SUPABASE_URL: String(cfg.supabaseUrl || ''),
    VITE_SUPABASE_ANON_KEY: clave,
    VITE_REMITENTE: String(cfg.remitente || ''),
    VITE_BACKEND_URL: backendUrl
  };
  const r = spawnSync('npm', ['run', 'build'], { cwd: frontend, env, stdio: 'inherit', shell: process.platform === 'win32' });
  if (r.status !== 0) throw new Error('La construcción de la 3.0 falló');
  copiarCarpeta(path.join(frontend, 'dist'), destino);
  return { supabaseUrl: env.VITE_SUPABASE_URL, construido: new Date(Date.now() - 5 * 3600_000).toISOString().slice(0, 10) };
}

/* ---------------------------------------------------------------- 10. todo junto */
let importaciones = 0;
const DOCUMENTOS = [
  'docs/datic/GUIA_PAQUETE_ENTREGA.md',
  'docs/backend/INSTALACION_SERVIDOR.md',
  'docs/DESPLIEGUE.md',
  'docs/RESPALDOS.md',
  'supabase/README.md',
  'backend/README.md'
];
/* Documentos que desde el 2-ene-2027 están en el repositorio PRIVADO seguimiento-control-entes-cali/control-entes-documentos,
   con la misma ruta. No están en el público, así que el paquete solo los lleva si se le da la carpeta de una copia local
   de ese repositorio (opción documentosPrivados o variable CE_DOCUMENTOS_PRIVADOS). Sin ella, el paquete se arma igual y
   el LEEME dice dónde están. Con ella, deben estar los tres (si falta uno, se detiene) y pasan por la misma revisión de
   secretos y archivos prohibidos que todo lo demás. El flujo de GitHub (paquete-entrega.yml) no la da: el artefacto de un
   repositorio público no debe llevar documentos privados. */
export const REPOSITORIO_DOCUMENTOS = 'seguimiento-control-entes-cali/control-entes-documentos';
export const DOCUMENTOS_PRIVADOS = [
  'docs/datic/Control de Entes - Documentacion tecnica para DATIC.pdf',
  'docs/datic/INSTALACION_Y_MIGRACION.md',
  'docs/datic/LIMITACIONES_Y_PENDIENTES.md'
];

export async function empaquetar({
  raiz = RAIZ_REPO,
  construirApp = construirApp3,
  registrar = console.log,
  documentosPrivados = process.env.CE_DOCUMENTOS_PRIVADOS || ''
} = {}) {
  const fallar = (titulo, lista) => {
    const e = new Error(`${titulo}:\n  - ${lista.join('\n  - ')}`);
    e.lista = lista;
    throw e;
  };
  // 1. Árbol limpio
  const estado = arbolLimpio(raiz);
  if (!estado.limpio) fallar('El árbol de trabajo tiene cambios sin commit (haga commit o descártelos antes de empaquetar)', estado.cambios.slice(0, 20));
  const commit = git(raiz, ['rev-parse', 'HEAD']).toString().trim();
  const fechaIso = git(raiz, ['log', '-1', '--format=%cI', commit]).toString().trim();
  const fechaCommit = new Date(fechaIso);
  const nombre = `entrega-datic-${fechaIso.slice(0, 10).replace(/-/g, '')}-${commit.slice(0, 7)}`;
  const carpetaBuild = path.join(raiz, 'build');
  const dir = path.join(carpetaBuild, nombre);
  const archivoZip = path.join(carpetaBuild, `${nombre}.zip`);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.rmSync(archivoZip, { force: true });
  fs.mkdirSync(dir, { recursive: true });
  registrar(`Empaquetando el commit ${commit} en ${aPosix(path.relative(raiz, dir))}/`);

  // 2. Código fuente con git archive
  const fuente = path.join(dir, CARPETAS.fuente);
  const tar = git(raiz, ['archive', '--format=tar', commit]);
  const { escritos, excluidos } = extraerTar(tar, fuente);
  registrar(`  código fuente: ${escritos.length} archivos (${excluidos.length} excluidos)`);

  // 3. Base de datos: el 00 regenerado debe ser idéntico al del repositorio
  const base = path.join(dir, CARPETAS.base);
  const gen = await import(`${pathToFileURL(path.join(fuente, 'scripts', 'generar-instalador.mjs')).href}?paquete=${++importaciones}`);
  const t00 = gen.generar();
  const r00 = fs.readFileSync(path.join(fuente, 'supabase', '00_instalar_todo.sql'), 'utf8');
  if (t00 !== r00) fallar('El instalador 00 del repositorio no está al día', ['ejecute «node scripts/generar-instalador.mjs», haga commit y vuelva a empaquetar']);
  fs.mkdirSync(base, { recursive: true });
  fs.writeFileSync(path.join(base, '00_instalar_todo.sql'), t00);
  fs.writeFileSync(path.join(base, 'instalar_como_produccion.sql'), gen.generar({ comoProduccion: true }));
  const sqls = fs.readdirSync(path.join(fuente, 'supabase')).filter(f => /^\d{2}_.+\.sql$/.test(f) && !f.startsWith('00_')).sort();
  const aparte = sqls.filter(f => f.slice(0, 2) in gen.EXCLUIDOS && !['11', '15'].includes(f.slice(0, 2))).map(f => [f, gen.EXCLUIDOS[f.slice(0, 2)]]);
  for (const [f] of aparte) copiar(path.join(fuente, 'supabase', f), path.join(base, 'aparte', f));
  const scriptsEn00 = sqls.filter(f => !(f.slice(0, 2) in gen.EXCLUIDOS)).map(f => f.slice(0, 2));
  registrar(`  base de datos: 00 idéntico al del repositorio (${scriptsEn00.length} scripts) y ${aparte.length} aparte`);

  // 4. Funciones del servidor
  const dirFunciones = path.join(fuente, 'supabase', 'functions');
  copiarCarpeta(dirFunciones, path.join(dir, CARPETAS.funciones));
  const funciones = fs.readdirSync(dirFunciones, { withFileTypes: true }).filter(e => e.isDirectory()).map(e => e.name).sort();

  // 5. Backend
  const ultimoBackend = git(raiz, ['log', '-1', '--format=%H', commit, '--', 'backend']).toString().trim() || commit;
  for (const f of ['Dockerfile', '.env.example']) copiar(path.join(fuente, 'backend', f), path.join(dir, CARPETAS.backend, f));
  fs.writeFileSync(path.join(dir, CARPETAS.backend, 'IMAGEN_CONTENEDOR.md'), textoImagen({ commit, ultimoBackend }));

  // 6. Documentos y manuales
  const faltan = DOCUMENTOS.filter(f => !fs.existsSync(path.join(fuente, f)));
  if (faltan.length) fallar('Faltan documentos que el paquete debe llevar', faltan);
  for (const f of DOCUMENTOS) copiar(path.join(fuente, f), path.join(dir, CARPETAS.documentos, path.basename(f) === 'README.md' ? `${f.split('/')[0]}-README.md` : path.basename(f)));
  let privados = { incluidos: false, commit: '' };
  if (documentosPrivados) {
    const carpetaPrivada = path.resolve(documentosPrivados);
    const faltanPrivados = DOCUMENTOS_PRIVADOS.filter(f => !fs.existsSync(path.join(carpetaPrivada, f)));
    if (faltanPrivados.length) fallar(`Faltan documentos en la copia del repositorio privado (${carpetaPrivada})`, faltanPrivados);
    for (const f of DOCUMENTOS_PRIVADOS) copiar(path.join(carpetaPrivada, f), path.join(dir, CARPETAS.documentos, path.basename(f)));
    let commitPrivado = '';
    try {
      commitPrivado = git(carpetaPrivada, ['rev-parse', 'HEAD']).toString().trim();
    } catch {
      commitPrivado = '';
    }
    privados = { incluidos: true, commit: commitPrivado };
    registrar(`  documentos privados: ${DOCUMENTOS_PRIVADOS.length} de ${REPOSITORIO_DOCUMENTOS}${commitPrivado ? ` (commit ${commitPrivado.slice(0, 7)})` : ''}`);
  } else {
    registrar(`  documentos privados: no incluidos (dé CE_DOCUMENTOS_PRIVADOS con la carpeta de ${REPOSITORIO_DOCUMENTOS} para incluirlos)`);
  }
  const manuales = path.join(fuente, 'docs', 'manuales');
  if (!fs.existsSync(manuales) || !fs.readdirSync(manuales).length) fallar('Faltan los manuales', ['docs/manuales/']);
  copiarCarpeta(manuales, path.join(dir, CARPETAS.documentos, 'manuales'));

  // 7. Variables y secretos (solo nombres)
  const vars = listarVariables(fuente);
  const sinDoc = revisarDocumentacionVariables(vars);
  if (sinDoc.length) fallar('Variables o secretos sin explicar en el LEEME (actualice DOC_SECRETOS en scripts/empaquetar-entrega.mjs)', sinDoc);

  // 8. La 3.0 construida (el árbol debe seguir limpio después)
  const app = await construirApp(raiz, path.join(dir, CARPETAS.app));
  if (!fs.existsSync(path.join(dir, CARPETAS.app, 'index.html'))) fallar('La 3.0 construida no tiene index.html', [CARPETAS.app]);
  const despues = arbolLimpio(raiz);
  if (!despues.limpio) fallar('Construir la 3.0 cambió archivos del repositorio', despues.cambios.slice(0, 20));
  registrar(`  3.0 construida: ${listarArchivos(path.join(dir, CARPETAS.app)).length} archivos`);

  // 9. LEEME
  fs.writeFileSync(
    path.join(dir, LEEME),
    generarLeeme({ commit, fechaCommit: fechaIso, excluidos, supabaseUrl: app.supabaseUrl, construido: app.construido, scriptsEn00, aparte, funciones, vars, privados })
  );

  // 10. Revisiones de seguridad sobre TODO el paquete
  const rutas = listarArchivos(dir);
  const prohibidos = revisarArchivosProhibidos(rutas, r => fs.readFileSync(path.join(dir, r)));
  if (prohibidos.length) fallar('El paquete tiene archivos que no se pueden entregar', prohibidos);
  const gl = path.join(fuente, '.gitleaks.toml');
  const permitidosGitleaks = fs.existsSync(gl) ? leerPermitidosGitleaks(fs.readFileSync(gl, 'utf8')) : [];
  const { hallazgos, sinRevisar } = buscarSecretos(dir, { permitidosGitleaks });
  if (hallazgos.length) fallar('Posibles secretos en el paquete (el valor no se muestra)', hallazgos.map(h => `${h.archivo}:${h.linea} ${h.regla} ${h.muestra}`));
  registrar(`  secretos: ninguno en ${rutas.length} archivos (${sinRevisar.length} binarios sin texto revisable: PDF, imágenes, fuentes)`);

  // 11. Manifiesto y verificación
  const n = escribirManifiesto(dir);
  const v = verificarManifiesto(dir);
  if (!v.ok) fallar('El manifiesto no coincide', v.errores);

  // 12. Zip reproducible y su verificación contra el manifiesto
  const entradas = listarArchivos(dir).map(r => ({ nombre: `${nombre}/${r}`, datos: fs.readFileSync(path.join(dir, r)) }));
  const zip = crearZip(entradas, fechaCommit);
  fs.writeFileSync(archivoZip, zip);
  const erroresZip = verificarZip(fs.readFileSync(archivoZip), dir, nombre);
  if (erroresZip.length) {
    fs.rmSync(archivoZip, { force: true }); // un .zip que no coincide no se deja para entregar
    fallar('El .zip no coincide con el manifiesto', erroresZip);
  }
  const huellaZip = sha256(zip);
  registrar(`  manifiesto: ${n} archivos verificados; .zip verificado (${(zip.length / 1048576).toFixed(1)} MB)`);
  registrar(`Listo: ${aPosix(path.relative(raiz, archivoZip))}\n  SHA-256 del .zip: ${huellaZip}`);
  return { dir, archivoZip, huellaZip, commit, archivos: n, sinRevisar, excluidos };
}

/* Compara el .zip con la carpeta y su manifiesto: mismas entradas, CRC bien y cada huella igual. Devuelve la lista de errores. */
export function verificarZip(bufZip, dir, nombre) {
  const leidas = leerZip(bufZip);
  const n = listarArchivos(dir).filter(r => r !== MANIFIESTO).length;
  const manifiesto = new Map(
    fs.readFileSync(path.join(dir, MANIFIESTO), 'utf8').split('\n').filter(Boolean).map(l => [l.slice(66), l.slice(0, 64)])
  );
  const erroresZip = [];
  if (leidas.length !== n + 1) erroresZip.push(`el .zip tiene ${leidas.length} entradas y el paquete ${n + 1}`);
  for (const e of leidas) {
    const rel = e.nombre.slice(nombre.length + 1);
    if (!e.crcOk) erroresZip.push(`CRC distinto en ${rel}`);
    if (rel === MANIFIESTO) {
      if (!e.datos.equals(fs.readFileSync(path.join(dir, MANIFIESTO)))) erroresZip.push('el manifiesto del .zip es distinto');
    } else if (manifiesto.get(rel) !== sha256(e.datos)) erroresZip.push(`huella distinta dentro del .zip: ${rel}`);
  }
  return erroresZip;
}

/* ---------------------------------------------------------------- uso por línea de órdenes */
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  try {
    if (args[0] === '--revisar-carpeta' && args[1]) {
      const dir = path.resolve(args[1]);
      const rutas = listarArchivos(dir);
      const gl = path.join(RAIZ_REPO, '.gitleaks.toml');
      const permitidosGitleaks = fs.existsSync(gl) ? leerPermitidosGitleaks(fs.readFileSync(gl, 'utf8')) : [];
      const problemas = revisarArchivosProhibidos(rutas, r => fs.readFileSync(path.join(dir, r)));
      const { hallazgos, sinRevisar } = buscarSecretos(dir, { permitidosGitleaks });
      for (const p of problemas) console.error(`PROHIBIDO ${p}`);
      for (const h of hallazgos) console.error(`SECRETO ${h.archivo}:${h.linea} ${h.regla} ${h.muestra}`);
      console.log(`${rutas.length} archivos revisados; ${sinRevisar.length} binarios sin texto revisable; ${problemas.length} prohibidos; ${hallazgos.length} posibles secretos.`);
      process.exit(problemas.length || hallazgos.length ? 1 : 0);
    } else if (args.length === 0) {
      await empaquetar();
    } else {
      console.error('Uso: node scripts/empaquetar-entrega.mjs  |  --revisar-carpeta <carpeta>');
      process.exit(2);
    }
  } catch (e) {
    console.error(`\nNO SE EMPAQUETÓ. ${e.message}`);
    process.exit(1);
  }
}
