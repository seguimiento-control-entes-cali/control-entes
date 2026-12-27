/* Copias DAÑADAS a propósito (ensayo de recuperación, docs/backend/ENSAYO_RECUPERACION.md, «Daños provocados»), en un
   PostgreSQL real (PGlite), sin Supabase y con datos ficticios (tests/sql/datos_ficticios_respaldo.sql).
   Pregunta que responde: si la copia llega cortada, cambiada, sin una tabla, con una fila de menos o con un dato que la base
   no acepta, ¿scripts/restaurar-respaldo.mjs y el restaurar.sql que genera se detienen con un mensaje claro y SIN dejar la
   base a medias? Y si alguien cambió la auditoría dentro de la copia, ¿lo nota tests/sql/verificar_respaldo.sql?
   Cada caso comprueba: salida distinta de 0 (o error del SQL), el mensaje, que no queda restaurar.sql ni .parcial, y que
   la huella de TODAS las tablas de la base sigue igual a la de antes.
   La copia se arma como la función respaldo (respaldo_lote del 23 en lotes; tests/copia-descargas-56.test.mjs comprueba
   con el código real de la función que da lo mismo). Se omite si no se indica CE_PGLITE, como rls.test.mjs. */
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawnSync } from 'node:child_process';
import { abrirPglite, leerScript, RAIZ } from './ayuda-pglite.mjs';
import { cifrar } from '../supabase/functions/respaldo/cifrado.js';

const db = await abrirPglite('copias dañadas: restaurar se detiene sin dejar datos a medias');
if (!db) process.exit(0);
let n = 0;
const ok = (c, m) => {
  assert.ok(c, m);
  n++;
};
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ce-copia-danada-'));
const RESTAURAR = path.join(RAIZ, 'scripts', 'restaurar-respaldo.mjs');
const FRASE = 'frase ficticia de la prueba de copias dañadas';
const funcionTs = fs.readFileSync(path.join(RAIZ, 'supabase', 'functions', 'respaldo', 'index.ts'), 'utf8');
const TABLAS = [
  ...funcionTs
    .slice(funcionTs.indexOf('const TABLAS'), funcionTs.indexOf('];', funcionTs.indexOf('const TABLAS')))
    .matchAll(/\['(\w+)', '(\w+)'\]/g)
].map(m => [m[1], m[2]]);
const VERIFICAR = fs.readFileSync(path.join(RAIZ, 'tests', 'sql', 'verificar_respaldo.sql'), 'utf8');

try {
  await db.exec(leerScript('00_instalar_todo.sql'));
  await db.exec(fs.readFileSync(path.join(RAIZ, 'tests', 'sql', 'datos_ficticios_respaldo.sql'), 'utf8'));
  await db.exec(`insert into public.historico_requerimientos (vigencia, organismo, ente, oportunidad, asunto)
    select 2026, 'Secretaría de Cultura', 'Ente ficticio', 'A tiempo', 'PRUEBA ' || g from generate_series(1, 7) g;`);

  /** Huella de cada tabla de la base (filas y contenido completo): la base «no cambió» si esto es igual. */
  const huellaBase = async () => {
    const h = {};
    for (const [t, orden] of TABLAS) {
      const e = (await db.query(`select to_regclass('public.${t}') is not null as e`)).rows[0].e;
      if (e)
        h[t] = (
          await db.query(
            `select count(*)::int as c, md5(coalesce(string_agg(to_jsonb(x)::text, '|' order by x.${orden}), '')) as m from public.${t} x`
          )
        ).rows[0];
    }
    return JSON.stringify(h);
  };
  const verificar = async () => {
    const r = await db.exec(VERIFICAR);
    return r[r.length - 1].rows[0];
  };

  // La copia, como la función respaldo en formato 3 (lotes de 4 filas, para que se unan varios)
  const copia = {
    formato: 'control-entes-respaldo',
    version: 3,
    creado: '2026-12-26T12:00:00Z',
    creado_por: 'prueba'
  };
  copia.orden_restauracion = TABLAS.map(([t]) => t);
  copia.conteo = {};
  copia.tablas_texto = {};
  await db.exec(
    'grant all on all tables in schema public to service_role; grant usage on all sequences in schema public to service_role; set role service_role'
  );
  try {
    for (const [t, orden] of TABLAS) {
      const partes = [];
      let filas = 0,
        existe = true;
      for (let desde = 0; ; desde += 4) {
        const data = (
          await db.query('select public.respaldo_lote($1, $2, $3, $4) as r', [t, orden, desde, 4])
        ).rows[0].r;
        if (data === null) {
          existe = false;
          break;
        }
        const lote = JSON.parse(data);
        if (lote.length) partes.push(data.trim().slice(1, -1));
        filas += lote.length;
        if (lote.length < 4) break;
      }
      copia.conteo[t] = filas;
      if (existe) copia.tablas_texto[t] = '[' + partes.join(',') + ']';
    }
  } finally {
    await db.exec('reset role');
  }
  ok(
    copia.conteo.audit_log > 20 &&
      copia.conteo.historico_requerimientos >= 7 &&
      copia.conteo.requerimientos > 0,
    'la copia trae datos'
  );
  const ANTES = await huellaBase();
  const auditoriaAntes = await verificar();
  ok(
    Number(auditoriaAntes.huellas_distintas) === 0 && Number(auditoriaAntes.eslabones_rotos) === 0,
    'auditoría íntegra antes'
  );

  const gz = c => zlib.gzipSync(Buffer.from(typeof c === 'string' ? c : JSON.stringify(c)));
  const otra = cambiar => {
    const c = structuredClone(copia);
    cambiar(c);
    return gz(c);
  };
  let k = 0;
  /** Genera restaurar.sql con esos bytes. Devuelve { status, stderr, salida }. */
  const generar = (bytes, frase = '') => {
    const archivo = path.join(tmp, `copia-${++k}.json.gz`),
      salida = path.join(tmp, `restaurar-${k}.sql`);
    fs.writeFileSync(archivo, bytes);
    const r = spawnSync(process.execPath, [RESTAURAR, archivo, '--salida', salida], {
      encoding: 'utf8',
      env: { ...process.env, RESPALDO_CLAVE: frase }
    });
    return { status: r.status, stderr: r.stderr, salida };
  };

  // --- A. Daños que se detienen ANTES de escribir el SQL: mensaje claro, sin archivo y sin tocar la base
  const bueno = gz(copia);
  const cifrada = Buffer.from(await cifrar(new Uint8Array(bueno), FRASE));
  const bitCambiado = Buffer.from(cifrada);
  bitCambiado[bitCambiado.length >> 1] ^= 1;
  const sinUnaFila = c => {
    const t = c.tablas_texto.historico_requerimientos;
    c.tablas_texto.historico_requerimientos = '[' + t.slice(t.indexOf('},') + 2).trimStart();
  };
  const casosA = [
    ['copia cortada (.gz)', bueno.subarray(0, bueno.length - 40), '', /dañada o incompleta: el comprimido/],
    ['cifrada con un bit cambiado', bitCambiado, FRASE, /No se pudo descifrar/],
    ['cifrada con otra frase', cifrada, FRASE + '.', /No se pudo descifrar/],
    ['cifrada sin la frase', cifrada, '', /falta la frase/],
    ['cifrada y cortada', cifrada.subarray(0, 30), FRASE, /incompleta/],
    ['JSON cortado', gz(JSON.stringify(copia).slice(0, 5000)), '', /no es un JSON completo/],
    ['no es una copia', gz({ hola: 1 }), '', /no es una copia de seguridad/],
    ['sin orden de restauración', otra(c => delete c.orden_restauracion), '', /orden de restauración/],
    [
      'falta una tabla con datos',
      otra(c => delete c.tablas_texto.requerimientos),
      '',
      /no trae sus datos: requerimientos/
    ],
    [
      'texto de una tabla cortado',
      otra(
        c => (c.tablas_texto.historico_requerimientos = c.tablas_texto.historico_requerimientos.slice(0, 200))
      ),
      '',
      /tabla historico_requerimientos está cortado/
    ],
    [
      'una fila de menos (conteo)',
      otra(sinUnaFila),
      '',
      /historico_requerimientos trae \d+ filas y su conteo dice \d+/
    ],
    // Validación del 26-dic: filas de MÁS y basura al final del texto también se detienen (mutaciones N3, N4 y N8)
    [
      'una fila de más (repetida)',
      otra(c => {
        const t = c.tablas_texto.historico_requerimientos;
        c.tablas_texto.historico_requerimientos = '[' + t.slice(1, t.indexOf('},') + 1) + ',' + t.slice(1);
      }),
      '',
      /historico_requerimientos trae \d+ filas y su conteo dice \d+/
    ],
    [
      'texto con un cierre de más al final',
      otra(c => (c.tablas_texto.historico_requerimientos += ']')),
      '',
      /tabla historico_requerimientos está cortado o cambiado/
    ],
    [
      'texto con una comilla suelta al final',
      otra(c => (c.tablas_texto.historico_requerimientos += '"')),
      '',
      /tabla historico_requerimientos está cortado o cambiado/
    ],
    [
      'una fila que no es un objeto',
      otra(c => {
        c.tablas_texto.historico_requerimientos = '[[1, 2]]';
        c.conteo.historico_requerimientos = 1;
      }),
      '',
      /tabla historico_requerimientos está cortado o cambiado \(fila que no es un objeto\)/
    ],
    [
      'nombre de tabla inválido',
      otra(c => {
        c.orden_restauracion.push('x; delete from public.config; --');
        c.tablas_texto['x; delete from public.config; --'] = '[]';
      }),
      '',
      /nombre de tabla inválido/
    ],
    [
      'tabla fuera del orden',
      otra(c => (c.tablas_texto.tabla_sin_orden = '[]')),
      '',
      /no están en su orden: tabla_sin_orden/
    ]
  ];
  for (const [que, bytes, frase, mensaje] of casosA) {
    const r = generar(bytes, frase);
    ok(r.status === 1 && mensaje.test(r.stderr), `${que}: salida ${r.status}, «${r.stderr.trim()}»`);
    ok(!/\n\s+at /.test(r.stderr), `${que}: mensaje claro, sin traza de programa`);
    ok(!fs.existsSync(r.salida) && !fs.existsSync(r.salida + '.parcial'), `${que}: no deja restaurar.sql`);
  }
  // La copia buena, cifrada, sí genera (la prueba compara contra algo que funciona)
  const buena = generar(cifrada, FRASE);
  ok(
    buena.status === 0 && fs.existsSync(buena.salida) && !fs.existsSync(buena.salida + '.parcial'),
    buena.stderr
  );

  // --- B. Daños que solo nota la base: el SQL se detiene y la transacción deshace TODO (también lo ya borrado)
  /** Ejecuta un restaurar.sql que debe fallar; devuelve el mensaje de error. */
  const ejecutarFalla = async sql => {
    let error = null;
    try {
      await db.exec(sql);
    } catch (e) {
      error = e.message;
    }
    await db.exec('rollback;'); // PGlite deja la transacción abortada abierta; psql con ON_ERROR_STOP la cierra al salir
    return error;
  };
  const sqlDe = bytes => {
    const r = generar(bytes);
    assert.strictEqual(r.status, 0, r.stderr);
    return fs.readFileSync(r.salida, 'utf8');
  };
  const casosB = [
    [
      'tabla que la base no tiene',
      otra(c => {
        c.orden_restauracion.push('tabla_inventada');
        c.tablas_texto.tabla_inventada = '[{"id":1}]';
        c.conteo.tabla_inventada = 1;
      }),
      /faltan tablas que vienen en la copia: tabla_inventada/
    ],
    [
      'columna que la base no tiene',
      otra(c => {
        c.tablas_texto.entes = c.tablas_texto.entes.replace('{', '{"columna_inventada":1,');
      }),
      /faltan columnas que vienen en la copia: entes\.columna_inventada/
    ],
    [
      // audit_log es la penúltima tabla: para entonces ya se borró e insertó casi todo. Debe deshacerse igual
      'dato que la base no acepta, casi al final',
      otra(c => {
        // la columna created_at de la fila va justo después de hash (01_schema.sql:162-163); la de dentro de payload no sirve: es jsonb
        const antes = c.tablas_texto.audit_log;
        c.tablas_texto.audit_log = antes.replace(
          /("hash":\s*"[0-9a-f]{64}",\s*"created_at":\s*")[^"]+"/,
          '$1no es una fecha"'
        );
        assert.notStrictEqual(c.tablas_texto.audit_log, antes, 'el daño se aplicó');
      }),
      /invalid input syntax for type timestamp|sintaxis de entrada no válida/i
    ]
  ];
  for (const [que, bytes, mensaje] of casosB) {
    const error = await ejecutarFalla(sqlDe(bytes));
    ok(error && mensaje.test(error), `${que}: ${error}`);
    ok((await huellaBase()) === ANTES, `${que}: la base quedó exactamente como estaba`);
  }

  // --- C. Daños que el SQL deja pasar pero la comprobación posterior nota (verificar_respaldo.sql)
  const casosC = [
    [
      'huella de un eslabón de la auditoría cambiada',
      otra(c => {
        const antes = c.tablas_texto.audit_log;
        c.tablas_texto.audit_log = antes.replace(
          /"hash":\s*"([0-9a-f])/,
          (m, d) => m.slice(0, -1) + (d === '0' ? '1' : '0')
        );
        assert.notStrictEqual(c.tablas_texto.audit_log, antes, 'el daño se aplicó');
      })
    ],
    [
      'un dato guardado en la auditoría cambiado',
      otra(c => {
        // la columna tabla va segunda en la fila (01_schema.sql:155), antes de payload
        const antes = c.tablas_texto.audit_log;
        c.tablas_texto.audit_log = antes.replace(/("id":\s*\d+,\s*"tabla":\s*")(\w+)"/, '$1$2_cambiada"');
        assert.notStrictEqual(c.tablas_texto.audit_log, antes, 'el daño se aplicó');
      })
    ]
  ];
  for (const [que, bytes] of casosC) {
    await db.exec(sqlDe(bytes));
    const v = await verificar();
    ok(
      Number(v.huellas_distintas) + Number(v.eslabones_rotos) > 0,
      `${que}: verificar_respaldo.sql lo nota (${v.huellas_distintas} huellas distintas, ${v.eslabones_rotos} eslabones rotos)`
    );
    ok((await huellaBase()) !== ANTES, `${que}: la base sí cambió (por eso hay que verificar después)`);
  }

  // --- D. La copia buena devuelve la base exacta de antes y la auditoría íntegra
  await db.exec(fs.readFileSync(buena.salida, 'utf8'));
  ok((await huellaBase()) === ANTES, 'la copia buena deja la base igual que antes');
  ok(
    JSON.stringify(await verificar()) === JSON.stringify(auditoriaAntes),
    'auditoría con las mismas huellas'
  );
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
console.log(`restaurar-copia-danada: ${n} verificaciones correctas`);
