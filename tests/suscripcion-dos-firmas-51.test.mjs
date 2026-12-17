/* Script 51 (la suscripción de un plan PM_01 se registra con las DOS firmas y el plan firmado; decisión de Erika del
   8-dic-2026, dictamen docs/datic/FLUJO_FIRMA_PLAN_MEJORAMIENTO.md) en un PostgreSQL real (PGlite), sin Supabase y con
   datos inventados.
     antes : el instalador SIN el 51 (la base con el 43): se REPRODUCE la brecha (Control Interno registra un PM_01 con un
             solo firmante, sin el ordenador del gasto ni el plan firmado);
     con51 : el instalador completo: la dependencia del plan carga el PDF (y nadie más, salvo el Super administrador),
             reglas del PDF (ajeno, inexistente, fuera de formato, de otro plan, repetido), el plan «en firmas» (todo
             validado), Control Interno registra con las dos firmas y el PDF, F14 (CGR) con un solo firmante, orden de los
             mensajes (H1, 43, 51), planes de antes, papelera y purga, funciones del módulo y SQL Editor.
   Además: verificación, repetición (idempotente), reversa y volver a aplicar, verificaciones del 40 y del 43 siguen en
   true, mutación (sin el disparador la batería falla), protecciones que detienen el script sin cambiar nada y lectura
   previa. Roles simulados como en tests/registrar-suscripcion-43.test.mjs. Se omite si no se indica CE_PGLITE. */
import assert from 'node:assert';
import { abrirPglite, instaladorSin, leerScript, leerConsulta, ejecutarYVerificar } from './ayuda-pglite.mjs';

const probe = await abrirPglite('script 51 (suscripción con dos firmas)');
if (!probe) process.exit(0);
await probe.close();

let n = 0;
const ok = (cond, msg) => {
  assert.ok(cond, msg);
  n++;
};
const eq = (real, esperado, msg) => {
  assert.deepStrictEqual(real, esperado, msg);
  n++;
};

const U = {
  admin: ['00000000-0000-4000-8000-0000000051a1', 'admin', null],
  ci: ['00000000-0000-4000-8000-0000000051a2', 'control_interno', null],
  secA: ['00000000-0000-4000-8000-0000000051a3', 'secretario', 'A'],
  enlA: ['00000000-0000-4000-8000-0000000051a4', 'enlace', 'A'],
  secB: ['00000000-0000-4000-8000-0000000051a5', 'secretario', 'B'],
  alc: ['00000000-0000-4000-8000-0000000051a6', 'alcalde', null]
};
const PLAN = '00000000-0000-4000-8000-0000000051b1'; // PM_01 en formulación, todo validado («en firmas»), dependencia A
const PLAN2 = '00000000-0000-4000-8000-0000000051b2'; // PM_01 en formulación, hallazgo sin validar, dependencia A
const F14 = '00000000-0000-4000-8000-0000000051b3'; // F14 (CGR) en formulación, todo validado, dependencia A
const LEG = '00000000-0000-4000-8000-0000000051b4'; // PM_01 de antes: ya en ejecución, sin plan firmado
const SCRIPT_51 = leerScript('51_suscripcion_dos_firmas.sql');
const DESHACER_51 = leerConsulta('deshacer_51.sql');
const LECTURA_51 = leerConsulta('lectura_previa_51.sql');
const VERIF_40 = leerScript('40_suscribir_y_autovalidacion.sql').split(/\ncommit;\n/).pop();
const VERIF_43 = leerScript('43_registrar_suscripcion.sql').split(/\ncommit;\n/).pop();
const HUELLA = String.raw`md5(regexp_replace(replace(prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g'))`;
const HUELLAS_51 = { pm_planes_firmas_guard: 'bdb42f8902d91eae3d6222ae3ac4a3c7', pm_cargar_plan_firmado: '75100d2bedd0d5f8c3023729b3e80813' };
const NOMBRE = 'Nombre Ficticio del Alcalde';
const CARGO = 'Alcalde Distrital (ficticio)';
const ORDENADOR = 'Nombre Ficticio del Secretario';
const SHA = 'c'.repeat(64);

/* ---- Bases ---- */
async function nuevaBase(modo) {
  const d = await abrirPglite('script 51 (' + modo + ')');
  await d.exec(modo === 'antes' ? instaladorSin(['51', '55']) : modo === 'sin43' ? instaladorSin(['43', '51', '55']) : leerScript('00_instalar_todo.sql'));
  const deps = (await d.query('select id from public.dependencias order by id limit 2')).rows;
  d.DEP = { A: deps[0].id, B: deps[1].id };
  for (const [clave, [uid, rol, dep]] of Object.entries(U)) {
    await d.query('insert into auth.users (id, email) values ($1, $2)', [uid, `${clave.toLowerCase()}.ficticio@cali.gov.co`]);
    await d.query('update public.profiles set rol = $2, dependencia_id = $3, activo = true where id = $1', [uid, rol, dep ? d.DEP[dep] : null]);
  }
  return d;
}

/* Planes ficticios (sin usuario, como el SQL Editor), dentro de la transacción de cada flujo. */
const preparar = d => [
  ['sql', `insert into public.pm_planes (id, formato, contraloria, ejercicio, fecha_suscripcion, estado)
           values ('${PLAN}', 'PM_01_CGSC', 'Contraloría ficticia', 'Ejercicio ficticio del 51', '2026-01-15', 'formulacion'),
                  ('${PLAN2}', 'PM_01_CGSC', 'Contraloría ficticia', 'Ejercicio ficticio del 51 (2)', '2026-01-15', 'formulacion'),
                  ('${F14}', 'F14_CGR', 'Contraloría ficticia', 'Ejercicio ficticio del 51 (F14)', '2026-01-15', 'formulacion'),
                  ('${LEG}', 'PM_01_CGSC', 'Contraloría ficticia', 'Ejercicio ficticio de antes', '2025-06-01', 'en_ejecucion')`],
  ['sql', `insert into public.pm_hallazgos (plan_id, numero, descripcion, dependencia_id)
           select p, '1', 'Hallazgo ficticio', ${d.DEP.A} from unnest(array['${PLAN}', '${PLAN2}', '${F14}', '${LEG}']::uuid[]) p`],
  ['sql', `update public.pm_hallazgos set formulacion_estado = 'validado' where plan_id in ('${PLAN}', '${F14}', '${LEG}')`],
  ['sql', `insert into public.pm_acciones (plan_id, hallazgo_id, accion, fecha_inicio, fecha_fin, dependencia_id)
           select h.plan_id, h.id, 'Acción ficticia', '2026-02-01', '2026-12-31', ${d.DEP.A} from public.pm_hallazgos h
            where h.plan_id in ('${PLAN}', '${PLAN2}', '${F14}', '${LEG}')`]
];

/* ---- Pasos: [quien, sql]. quien = clave de U o 'sql' (postgres, sin usuario). Todo en UNA transacción que se deshace;
        cada paso en su savepoint. ---- */
async function flujo(d, pasos) {
  const prep = preparar(d);
  const res = [];
  await d.exec('begin');
  try {
    for (const [quien, sql] of [...prep, ...pasos]) {
      await d.exec('savepoint paso');
      try {
        const uid = U[quien]?.[0] ?? '';
        await d.query(`select set_config('request.jwt.claim.sub', $1, true)`, [uid]);
        await d.query(`select set_config('request.jwt.claims', $1, true)`, [uid ? JSON.stringify({ aal: 'aal2' }) : '']);
        if (uid) await d.exec('set local role authenticated');
        const r = await d.query(sql);
        res.push({ filas: r.rows, cambiadas: r.affectedRows ?? 0 });
        await d.exec('reset role');
        await d.exec('release savepoint paso');
      } catch (e) {
        await d.exec('rollback to savepoint paso');
        await d.exec('reset role');
        res.push({ error: e.message, codigo: e.code });
      }
    }
  } finally {
    await d.exec('rollback');
  }
  for (let i = 0; i < prep.length; i++) assert.ok(!res[i].error, `preparar ${i}: ${res[i].error}`);
  return res.slice(prep.length);
}

let modoBase = 'con51';
function chk(nombre, r, esp) {
  const bien =
    esp === 'ok'
      ? !r.error
      : esp instanceof RegExp
        ? !!r.error && esp.test(r.error)
        : typeof esp === 'function'
          ? !!esp(r)
          : false;
  assert.ok(bien, `[${modoBase}] ${nombre}: se esperaba ${esp} y se obtuvo ${JSON.stringify(r)}`);
  n++;
}
const valor = v => r => !r.error && JSON.stringify(Object.values(r.filas[0] ?? {})[0]) === JSON.stringify(v);
const cambio = k => r => !r.error && r.cambiadas === k;
const esUuid = r => !r.error && /^[0-9a-f-]{36}$/.test(String(Object.values(r.filas[0] ?? {})[0]));
const campo = (id, c) => `select ${c} as v from public.pm_planes where id = '${id}'`;
const ruta = (plan, ms) => `${plan}/plan_firmado_${ms}.pdf`;
/* El archivo en el depósito «archivo» (como lo deja Storage al subir con la sesión de esa cuenta: owner = la cuenta). */
const subir = (quien, path) => ['sql', `insert into storage.objects (bucket_id, name, owner) values ('archivo', '${path}', '${U[quien][0]}')`];
const cargar = (plan, path, ord = ORDENADOR, sha = SHA, tam = 1234) =>
  `select public.pm_cargar_plan_firmado('${plan}', ${path === null ? 'null' : `'${path}'`}, '${sha}', ${tam}, '${ord}') as v`;
const registrar = (id, extra = '') =>
  `update public.pm_planes set estado = 'en_ejecucion', suscrito_nombre = '${NOMBRE}', suscrito_cargo = '${CARGO}'${extra} where id = '${id}'`;

const NO_DEP = /^Solo la dependencia del plan carga el plan firmado$/;
const PDF_MALO = /^El PDF del plan firmado no es válido: vuelva a cargarlo desde la aplicación$/;
const SIN_ORD = /^Indique el nombre del ordenador del gasto que firmó el plan \(segunda firma del PM_01\)$/;
const SIN_PDF = /^Falta el plan firmado \(PDF con las dos firmas\): la dependencia debe cargarlo antes de registrar la suscripción$/;
const DIRECTO = /^El plan firmado lo carga la dependencia desde la aplicación$/;

async function bateria(d) {
  // 1. Quién carga el plan firmado: la dependencia del plan (secretario o enlace) y el Super administrador (respaldo)
  {
    const r = await flujo(d, [
      subir('secA', ruta(PLAN, 1)),
      ['secA', cargar(PLAN, ruta(PLAN, 1), `  ${ORDENADOR} `)],
      ['sql', campo(PLAN, 'ordenador_gasto')],
      ['sql', `select d.tipo || '|' || d.mime || '|' || (d.subido_por = '${U.secA[0]}') || '|' || d.subido_email || '|' || d.sha256
               as v from public.pm_planes p join public.archivo_documentos d on d.id = p.plan_firmado_doc_id where p.id = '${PLAN}'`],
      ['sql', `select (cambios -> 'plan_firmado_doc_id' ->> 'a') is not null as v from public.audit_log
               where tabla = 'pm_planes' and registro_id = '${PLAN}' and accion = 'UPDATE' order by id desc limit 1`],
      ['secA', `select count(*)::int as v from public.archivo_documentos where plan_id = '${PLAN}'`],
      subir('enlA', ruta(PLAN, 2)),
      ['enlA', cargar(PLAN, ruta(PLAN, 2))],
      subir('admin', ruta(PLAN, 3)),
      ['admin', cargar(PLAN, ruta(PLAN, 3))],
      subir('secB', ruta(PLAN, 4)),
      ['secB', cargar(PLAN, ruta(PLAN, 4))],
      subir('ci', ruta(PLAN, 5)),
      ['ci', cargar(PLAN, ruta(PLAN, 5))],
      subir('alc', ruta(PLAN, 6)),
      ['alc', cargar(PLAN, ruta(PLAN, 6))],
      ['secA', cargar('00000000-0000-4000-8000-0000000051ff', ruta('00000000-0000-4000-8000-0000000051ff', 7))]
    ]);
    chk('el secretario de la dependencia carga el plan firmado', r[1], esUuid);
    chk('la carga guarda el ordenador del gasto sin espacios sobrantes', r[2], valor(ORDENADOR));
    chk('el documento queda como soporte PDF de quien lo cargó, con su huella', r[3], valor(`soporte|application/pdf|true|seca.ficticio@cali.gov.co|${SHA}`));
    chk('la auditoría del plan guarda qué documento quedó enlazado', r[4], valor(true));
    chk('la dependencia ve el documento que cargó', r[5], valor(1));
    chk('el enlace de la dependencia también lo carga', r[7], esUuid);
    chk('el Super administrador lo carga (respaldo)', r[9], esUuid);
    chk('otra dependencia no lo carga', r[11], NO_DEP);
    chk('Control Interno no lo carga (lo revisa y registra)', r[13], NO_DEP);
    chk('el alcalde no lo carga (el Despacho solo consulta)', r[15], NO_DEP);
    chk('plan que no existe: el mismo mensaje', r[16], NO_DEP);
  }
  // 2. Cuándo y con qué: el plan «en firmas», el ordenador del gasto y el PDF (reglas del 47)
  {
    const r = await flujo(d, [
      subir('secA', ruta(PLAN2, 1)),
      ['secA', cargar(PLAN2, ruta(PLAN2, 1))],
      subir('secA', ruta(LEG, 1)),
      ['secA', cargar(LEG, ruta(LEG, 1))],
      subir('secA', ruta(PLAN, 1)),
      ['secA', cargar(PLAN, ruta(PLAN, 1), '')],
      ['secA', cargar(PLAN, ruta(PLAN, 1), 'Ana')],
      ['secA', cargar(PLAN, ruta(PLAN, 1), 'O'.repeat(201))],
      subir('secB', ruta(PLAN, 2)),
      ['secA', cargar(PLAN, ruta(PLAN, 2))], // ajeno: lo subió otra cuenta
      ['secA', cargar(PLAN, ruta(PLAN, 3))], // no existe en el depósito
      subir('secA', `${PLAN}/2026/abc-plan.pdf`),
      ['secA', cargar(PLAN, `${PLAN}/2026/abc-plan.pdf`)], // fuera de formato
      subir('secA', ruta(PLAN2, 9)),
      ['secA', cargar(PLAN, ruta(PLAN2, 9))], // carpeta de otro plan
      ['secA', cargar(PLAN, null)],
      ['secA', cargar(PLAN, ruta(PLAN, 1), ORDENADOR, 'no-es-huella')],
      ['secA', cargar(PLAN, ruta(PLAN, 1), ORDENADOR, SHA, 0)],
      ['secA', cargar(PLAN, ruta(PLAN, 1))], // ahora sí
      ['secA', cargar(PLAN, ruta(PLAN, 1))], // la misma ruta otra vez: ya usada
      subir('secA', ruta(F14, 1)),
      ['secA', cargar(F14, ruta(F14, 1), '')], // F14: el ordenador del gasto no se exige
      ['sql', campo(PLAN, 'plan_firmado_doc_id is not null')]
    ]);
    chk('hallazgo sin validar: no se carga (aún no está en firmas)', r[1], /^El plan se imprime y se firma cuando Control Interno haya validado todos los hallazgos$/);
    chk('plan ya en ejecución: no se carga', r[3], /^El plan ya no está en formulación/);
    chk('PM_01 sin ordenador del gasto: rechazado', r[5], SIN_ORD);
    chk('ordenador del gasto de menos de 5 caracteres: rechazado', r[6], SIN_ORD);
    chk('ordenador del gasto de más de 200 caracteres: rechazado', r[7], /hasta 200 caracteres/);
    chk('PDF ajeno (lo subió otra cuenta): rechazado', r[9], PDF_MALO);
    chk('PDF que no existe en el depósito: rechazado', r[10], PDF_MALO);
    chk('PDF con ruta fuera de formato: rechazado', r[12], PDF_MALO);
    chk('PDF en la carpeta de otro plan: rechazado', r[14], PDF_MALO);
    chk('sin ruta: rechazado', r[15], PDF_MALO);
    chk('huella inválida: rechazada', r[16], /^La huella o el tamaño del PDF no son válidos/);
    chk('tamaño cero: rechazado', r[17], /^La huella o el tamaño del PDF no son válidos/);
    chk('con todo en regla: se carga', r[18], esUuid);
    chk('la misma ruta dos veces: rechazada (un PDF, un registro)', r[19], PDF_MALO);
    chk('F14 (CGR): se carga sin ordenador del gasto', r[21], esUuid);
    chk('el plan queda con su plan firmado', r[22], valor(true));
  }
  // 3. Registrar la suscripción de un PM_01: Control Interno, con las dos firmas y el PDF; orden de los mensajes
  {
    const r = await flujo(d, [
      ['ci', `update public.pm_planes set estado = 'en_ejecucion' where id = '${PLAN}'`],
      ['ci', registrar(PLAN)],
      ['ci', registrar(PLAN, `, ordenador_gasto = '${ORDENADOR}'`)],
      ['ci', registrar(PLAN2, `, ordenador_gasto = '${ORDENADOR}'`)],
      subir('secA', ruta(PLAN, 1)),
      ['secA', cargar(PLAN, ruta(PLAN, 1))],
      ['secA', registrar(PLAN)],
      ['alc', registrar(PLAN)],
      ['sql', campo(PLAN, 'estado')],
      ['ci', `update public.pm_planes set estado = 'en_ejecucion', formato = 'F14_CGR', suscrito_nombre = '${NOMBRE}',
              suscrito_cargo = '${CARGO}', ordenador_gasto = '' where id = '${PLAN}'`],
      ['ci', registrar(PLAN)],
      ['sql', campo(PLAN, 'estado')],
      ['sql', campo(PLAN, 'suscripcion_registrada_uid')],
      // ya suscrito: corregir el ordenador del gasto sí; dejarlo vacío no; el PDF no se cambia ni se borra
      ['ci', `update public.pm_planes set ordenador_gasto = 'Otro Nombre Ficticio' where id = '${PLAN}'`],
      ['admin', `update public.pm_planes set ordenador_gasto = '  ' where id = '${PLAN}'`],
      ['ci', `update public.pm_planes set plan_firmado_doc_id = null where id = '${PLAN}'`],
      ['ci', `update public.archivo_documentos set eliminado_at = now()
              where id = (select plan_firmado_doc_id from public.pm_planes where id = '${PLAN}')`],
      ['admin', `delete from public.archivo_documentos where id = (select plan_firmado_doc_id from public.pm_planes where id = '${PLAN}')`],
      ['sql', campo(PLAN, 'plan_firmado_doc_id is not null')]
    ]);
    chk('H1 y 43 van primero: sin firmante, el mensaje es el del 43', r[0], /^Indique el nombre de quien firmó el plan/);
    chk('con firmante y sin ordenador del gasto: rechazado', r[1], SIN_ORD);
    chk('con las dos firmas y sin plan firmado: rechazado', r[2], SIN_PDF);
    chk('H1 va primero: hallazgo sin validar, el mensaje es el de H1', r[3], /^Faltan 1 hallazgo\(s\) por validar/);
    chk('la dependencia no registra la suscripción (0 filas)', r[6], cambio(0));
    chk('el alcalde no la registra (0 filas)', r[7], cambio(0));
    chk('el plan sigue en formulación', r[8], valor('formulacion'));
    chk('cambiar el formato a F14 en el mismo paso no salta las dos firmas', r[9], SIN_ORD);
    chk('Control Interno registra la suscripción con las dos firmas y el PDF', r[10], cambio(1));
    chk('el plan queda en ejecución', r[11], valor('en_ejecucion'));
    chk('la base anota que lo registró Control Interno (43)', r[12], valor(U.ci[0]));
    chk('corregir el ordenador del gasto de un plan suscrito', r[13], cambio(1));
    chk('dejar vacío el ordenador del gasto de un plan suscrito: rechazado', r[14], SIN_ORD);
    chk('quitar el plan firmado directamente: rechazado', r[15], DIRECTO);
    chk('enviar el PDF a la papelera (se puede restaurar)', r[16], cambio(1));
    chk('purgar el PDF de un plan suscrito: rechazado', r[17], /^El plan firmado de un plan suscrito no se puede borrar$/);
    chk('el plan sigue con su plan firmado', r[18], valor(true));
  }
  // 4. El PDF tiene que seguir en regla al registrar; el Super administrador registra (respaldo); F14 con un firmante
  {
    const r = await flujo(d, [
      subir('secA', ruta(PLAN, 1)),
      ['secA', cargar(PLAN, ruta(PLAN, 1))],
      ['ci', `update public.archivo_documentos set eliminado_at = now()
              where id = (select plan_firmado_doc_id from public.pm_planes where id = '${PLAN}')`],
      ['ci', registrar(PLAN)],
      ['ci', `update public.archivo_documentos set eliminado_at = null
              where id = (select plan_firmado_doc_id from public.pm_planes where id = '${PLAN}')`],
      ['sql', `update storage.objects set owner = '${U.secB[0]}' where name = '${ruta(PLAN, 1)}'`],
      ['ci', registrar(PLAN)],
      ['sql', `update storage.objects set owner = '${U.secA[0]}' where name = '${ruta(PLAN, 1)}'`],
      ['admin', registrar(PLAN)],
      ['sql', campo(PLAN, 'suscripcion_registrada_uid')],
      ['ci', `update public.pm_planes set estado = 'en_ejecucion' where id = '${F14}'`],
      ['ci', registrar(F14)],
      ['sql', campo(F14, 'estado')]
    ]);
    chk('PDF en la papelera: falta el plan firmado', r[3], SIN_PDF);
    chk('restaurar el PDF de la papelera', r[4], cambio(1));
    chk('el archivo del depósito ya no es de quien lo registró: falta el plan firmado', r[6], SIN_PDF);
    chk('el Super administrador registra la suscripción (respaldo)', r[8], cambio(1));
    chk('la base anota al Super administrador', r[9], valor(U.admin[0]));
    chk('F14 sin firmante: el mensaje del 43', r[10], /^Indique el nombre de quien firmó el plan/);
    chk('F14 (CGR): se registra con un solo firmante, sin ordenador ni PDF', r[11], cambio(1));
    chk('F14 queda en ejecución', r[12], valor('en_ejecucion'));
  }
  // 5. Planes de antes, purga en formulación, altas, funciones del módulo y SQL Editor
  {
    const r = await flujo(d, [
      // plan de antes (PM_01 en ejecución sin PDF): se edita, se cierra y se reabre con el firmante, sin PDF
      ['ci', `update public.pm_planes set observaciones = 'Editado', ordenador_gasto = '' where id = '${LEG}'`],
      ['ci', `update public.pm_planes set estado = 'cerrado' where id = '${LEG}'`],
      ['ci', registrar(LEG)],
      // en formulación, purgar el PDF deja el plan sin plan firmado (y hay que volver a cargarlo)
      subir('secA', ruta(PLAN, 1)),
      ['secA', cargar(PLAN, ruta(PLAN, 1))],
      ['ci', `update public.archivo_documentos set eliminado_at = now()
              where id = (select plan_firmado_doc_id from public.pm_planes where id = '${PLAN}')`],
      ['admin', `delete from public.archivo_documentos where id = (select plan_firmado_doc_id from public.pm_planes where id = '${PLAN}')`],
      ['sql', campo(PLAN, 'plan_firmado_doc_id')],
      // alta con usuario: nace sin plan firmado aunque lo traiga
      ['sql', `insert into public.archivo_documentos (id, plan_id, tipo, nombre, path, sha256)
               values ('00000000-0000-4000-8000-0000000051d1', '${PLAN}', 'soporte', 'x', '${ruta(PLAN, 77)}', '${SHA}')`],
      ['admin', `insert into public.pm_planes (formato, contraloria, ejercicio, fecha_suscripcion, estado, plan_firmado_doc_id)
                 values ('PM_01_CGSC', 'Contraloría ficticia', 'Plan nuevo ficticio', '2026-03-01', 'formulacion',
                         '00000000-0000-4000-8000-0000000051d1') returning plan_firmado_doc_id is null as v`],
      // SQL Editor (sin usuario) y funciones del módulo (pm.interno) no pasan por la regla
      ['sql', `update public.pm_planes set estado = 'en_ejecucion' where id = '${PLAN}'`],
      ['ci', `update public.pm_planes set estado = 'formulacion' where id = '${PLAN}'`],
      ['ci', `update public.pm_planes set estado = 'en_ejecucion', suscrito_nombre = '${NOMBRE}', suscrito_cargo = '${CARGO}'
              where id = '${PLAN}' and (select set_config('pm.interno', '1', true)) = '1'`],
      ['sql', `select set_config('pm.interno', '', true) as v`]
    ]);
    chk('plan de antes: se edita con el ordenador del gasto vacío sin cambiarlo', r[0], cambio(1));
    chk('plan de antes: se cierra', r[1], cambio(1));
    chk('plan de antes: se reabre con el firmante, sin pedir el PDF', r[2], cambio(1));
    chk('en formulación: el Super administrador purga el PDF de la papelera', r[6], cambio(1));
    chk('en formulación: el plan queda sin plan firmado', r[7], valor(null));
    chk('alta con usuario: el plan nace sin plan firmado', r[9], valor(true));
    chk('SQL Editor (sin usuario) pasa sin PDF', r[10], cambio(1));
    chk('función del módulo (pm.interno) pasa sin PDF', r[12], cambio(1));
  }
  // 6. (Validador del PR #162) Regla H3 del 40: quien cargó el plan firmado no registra su suscripción; y el PDF
  //    enlazado tiene que ser DE ESE plan (aunque una función del módulo lo hubiera enlazado a otro).
  {
    const r = await flujo(d, [
      subir('admin', ruta(PLAN, 1)),
      ['admin', cargar(PLAN, ruta(PLAN, 1))],
      ['admin', registrar(PLAN)],
      ['sql', campo(PLAN, 'estado')],
      ['ci', registrar(PLAN)],
      ['sql', campo(PLAN, 'suscripcion_registrada_uid')]
    ]);
    chk('H3: el Super administrador no registra la suscripción del plan firmado que él cargó', r[2], /^Quien cargó el plan firmado no registra su suscripción: la registra Control Interno$/);
    chk('H3: el plan sigue en formulación', r[3], valor('formulacion'));
    chk('H3: Control Interno sí la registra', r[4], cambio(1));
    chk('H3: la base anota a Control Interno', r[5], valor(U.ci[0]));
  }
  {
    const r = await flujo(d, [
      subir('secA', ruta(F14, 1)),
      ['secA', cargar(F14, ruta(F14, 1), ORDENADOR)],
      ['sql', `select set_config('pm.interno', '1', true) as v`],
      ['sql', `update public.pm_planes set plan_firmado_doc_id = (select plan_firmado_doc_id from public.pm_planes where id = '${F14}'),
               ordenador_gasto = '${ORDENADOR}' where id = '${PLAN}'`],
      ['sql', `select set_config('pm.interno', '', true) as v`],
      ['ci', registrar(PLAN)],
      ['sql', campo(PLAN, 'estado')]
    ]);
    chk('PDF de otro plan enlazado por una función del módulo: se enlaza', r[3], cambio(1));
    chk('PDF de otro plan: no sirve para registrar la suscripción', r[5], SIN_PDF);
    chk('PDF de otro plan: el plan sigue en formulación', r[6], valor('formulacion'));
  }
  {
    // Control Interno con una dependencia en su perfil (la de los hallazgos del plan): igual no carga el plan firmado
    const r = await flujo(d, [
      ['sql', `update public.profiles set dependencia_id = ${d.DEP.A} where id = '${U.ci[0]}'`],
      subir('ci', ruta(PLAN, 1)),
      ['ci', cargar(PLAN, ruta(PLAN, 1))]
    ]);
    chk('Control Interno con dependencia en su perfil tampoco carga el plan firmado', r[2], NO_DEP);
  }
}

/* ---- 1. La base de hoy (con el 43, sin el 51): se reproduce la brecha ---- */
{
  const d = await nuevaBase('antes');
  modoBase = 'antes';
  const r = await flujo(d, [
    ['ci', registrar(PLAN)],
    ['sql', campo(PLAN, 'estado')],
    ['sql', `select count(*)::int as v from information_schema.columns
             where table_schema = 'public' and table_name = 'pm_planes' and column_name = 'plan_firmado_doc_id'`]
  ]);
  chk('antes: Control Interno registra un PM_01 con un solo firmante, sin ordenador del gasto ni PDF', r[0], cambio(1));
  chk('antes: queda en ejecución', r[1], valor('en_ejecucion'));
  chk('antes: pm_planes no tiene dónde enlazar el plan firmado', r[2], valor(0));

  /* ---- 2. El 51 sobre esa base: lectura previa, verificación, repetición, reversa y volver a aplicar ---- */
  await d.exec(LECTURA_51);
  ok(true, 'lectura previa antes del 51 sin error');
  const cuenta = async t => (await d.query(`select count(*)::int as c from public.${t}`)).rows[0].c;
  const [p0, a0, doc0] = [await cuenta('pm_planes'), await cuenta('audit_log'), await cuenta('archivo_documentos')];
  const v1 = await ejecutarYVerificar(d, SCRIPT_51);
  eq(Object.values(v1).every(x => x === true), true, `51: todas las columnas de la verificación en true (${JSON.stringify(v1)})`);
  eq(Object.keys(v1).length, 10, '51: la verificación trae 10 columnas');
  for (const [f, h] of Object.entries(HUELLAS_51))
    eq((await d.query(`select ${HUELLA} as m from pg_proc where proname = '${f}'`)).rows[0].m, h, `51: huella de ${f}`);
  const v2 = await ejecutarYVerificar(d, SCRIPT_51);
  eq(Object.values(v2).every(x => x === true), true, 'repetir el 51: la verificación sigue en true');
  eq((await d.query(`select count(*)::int as c from pg_trigger where tgname = 'trg_pm_suscripcion_registro_firmas'`)).rows[0].c, 1, 'repetir el 51: un solo disparador');
  eq([await cuenta('pm_planes'), await cuenta('audit_log'), await cuenta('archivo_documentos')], [p0, a0, doc0], 'el 51 no deja planes, auditoría ni documentos (las autopruebas se deshacen)');
  eq((await d.query(`select count(*)::int as c from public.pm_planes where ejercicio like 'AUTOPRUEBA%'`)).rows[0].c, 0, 'sin restos de AUTOPRUEBA');
  eq((await d.query(`select current_setting('request.jwt.claim.sub', true) || current_setting('pm.interno', true) as s`)).rows[0].s || '', '', 'la autoprueba deja la sesión sin usuario ni pm.interno');
  const v40 = (await d.query(VERIF_40)).rows[0];
  eq([v40.disparador_suscribir, v40.orden_de_disparadores], [true, true], `la verificación del 40 (H1 y su orden) sigue en true con el 51 (${JSON.stringify(v40)})`);
  const v43 = (await d.query(VERIF_43)).rows[0];
  eq(Object.values(v43).every(x => x === true), true, `la verificación del 43 sigue en true con el 51 (${JSON.stringify(v43)})`);
  await d.exec(LECTURA_51);
  ok(true, 'lectura previa después del 51 sin error');
  modoBase = 'aplicado';
  await bateria(d);

  // Reversa: registrar un PM_01 vuelve a pedir solo lo del 43; la dependencia ya no carga el PDF
  const vd = await ejecutarYVerificar(d, DESHACER_51);
  eq(Object.values(vd).every(x => x === true), true, `deshacer_51: verificación en true (${JSON.stringify(vd)})`);
  modoBase = 'deshecho';
  {
    const r = await flujo(d, [['ci', registrar(PLAN)], subir('secA', ruta(PLAN2, 1)), ['secA', cargar(PLAN2, ruta(PLAN2, 1))]]);
    chk('deshecho: Control Interno registra un PM_01 con un solo firmante', r[0], cambio(1));
    chk('deshecho: la dependencia ya no puede cargar el plan firmado (sin permiso)', r[2], /permission denied|permiso denegado/);
  }
  const vd2 = await ejecutarYVerificar(d, DESHACER_51);
  eq(Object.values(vd2).every(x => x === true), true, 'deshacer_51 repetido: verificación en true');
  const v3 = await ejecutarYVerificar(d, SCRIPT_51);
  eq(Object.values(v3).every(x => x === true), true, 'volver a aplicar el 51 tras la reversa: verificación en true');
  modoBase = 'reaplicado';
  await bateria(d);
  await d.close();
}

/* ---- 3. Instalación completa (00 con el 51) y mutaciones: sin el disparador o sin las reglas, la batería falla ---- */
{
  const d = await nuevaBase('con51');
  modoBase = 'con51';
  await bateria(d);
  await d.exec('alter table public.pm_planes disable trigger trg_pm_suscripcion_registro_firmas');
  modoBase = 'sin-disparador';
  let fallo = null;
  try {
    await bateria(d);
  } catch (e) {
    fallo = e.message;
  }
  ok(fallo && /rechazado|cambio|se esperaba/.test(fallo), `sin el disparador la batería falla (${fallo?.slice(0, 110)})`);
  await d.exec('alter table public.pm_planes enable trigger trg_pm_suscripcion_registro_firmas');
  // Mutación de la función de carga: sin la regla del dueño del archivo (owner), la batería falla
  const src = (await d.query(`select prosrc from pg_proc where proname = 'pm_cargar_plan_firmado'`)).rows[0].prosrc;
  const mutada = src.replace('and o.owner = v_uid', '');
  ok(mutada !== src, 'la mutación cambia la función de carga');
  await d.exec(`create or replace function public.pm_cargar_plan_firmado(p_plan uuid, p_path text, p_sha256 text, p_tamano bigint,
    p_ordenador_gasto text) returns uuid language plpgsql security definer set search_path = '' as $cuerpo$${mutada}$cuerpo$;`);
  modoBase = 'sin-regla-del-dueno';
  fallo = null;
  try {
    await bateria(d);
  } catch (e) {
    fallo = e.message;
  }
  ok(fallo && /PDF ajeno/.test(fallo), `sin la regla del dueño la batería falla en «PDF ajeno» (${fallo?.slice(0, 110)})`);
  // con la función mutada, el 51 se detiene (no es la suya) sin cambiar nada
  let error = null;
  try {
    await d.exec(SCRIPT_51);
  } catch (e) {
    error = e.message;
  }
  await d.exec('rollback');
  ok(error && /Ya existe public.pm_cargar_plan_firmado y no es la de este script/.test(error), `el 51 no reemplaza una función ajena (${error})`);
  // Variante con CRLF y espacios al final de línea (como suelen quedar en producción): el 51 acepta su función
  await d.exec(`create or replace function public.pm_cargar_plan_firmado(p_plan uuid, p_path text, p_sha256 text, p_tamano bigint,
    p_ordenador_gasto text) returns uuid language plpgsql security definer set search_path = '' as $cuerpo$${src.replace(/\n/g, ' \r\n')}$cuerpo$;`);
  const v = await ejecutarYVerificar(d, SCRIPT_51);
  eq(Object.values(v).every(x => x === true), true, `el 51 acepta su función con CRLF y espacios al final (${JSON.stringify(v)})`);
  modoBase = 'con51-crlf';
  await bateria(d);
  await d.close();
}

/* ---- 4. Protecciones: si algo no coincide, el script se detiene SIN cambiar nada ---- */
const estado = async d =>
  (
    await d.query(`select (select string_agg(tgname || ':' || tgenabled::text, ',' order by tgname) from pg_trigger
                            where tgrelid = 'public.pm_planes'::regclass) as t,
                          (select string_agg(column_name || ':' || data_type, ',' order by column_name)
                             from information_schema.columns
                            where table_schema = 'public' and table_name = 'pm_planes') as c,
                          (select count(*)::int from pg_proc where proname in ('pm_planes_firmas_guard', 'pm_cargar_plan_firmado')) as f`)
  ).rows[0];
async function debeDetenerse(d, sql, patron, nombre) {
  const antes = await estado(d);
  let error = null;
  try {
    await d.exec(sql);
  } catch (e) {
    error = e.message;
  }
  await d.exec('rollback');
  ok(error && patron.test(error), `${nombre}: se detiene (${error})`);
  eq(await estado(d), antes, `${nombre}: disparadores, columnas y funciones sin cambios`);
}
{
  // 4a. Sin el 43
  const d = await nuevaBase('sin43');
  await debeDetenerse(d, SCRIPT_51, /Falta el script 43/, '4a (sin el 43)');
  await d.close();
}
{
  const d = await nuevaBase('antes');
  // 4b. La reversa se detiene si el 51 no está aplicado
  await debeDetenerse(d, DESHACER_51, /el 51 no está aplicado/, '4b (reversa sin el 51)');
  // 4c. La columna nueva ya existe con otro tipo
  await d.exec('alter table public.pm_planes add column plan_firmado_doc_id text');
  await debeDetenerse(d, SCRIPT_51, /La columna pm_planes.plan_firmado_doc_id ya existe con el tipo text/, '4c (columna con otro tipo)');
  await d.exec('alter table public.pm_planes drop column plan_firmado_doc_id');
  // 4d. Ya existe un disparador con ese nombre que usa otra función
  await d.exec(`create function public.otra_guarda() returns trigger language plpgsql as $$ begin return new; end $$;
                create trigger trg_pm_suscripcion_registro_firmas before update on public.pm_planes
                  for each row execute function public.otra_guarda();`);
  await debeDetenerse(d, SCRIPT_51, /Ya existe un disparador trg_pm_suscripcion_registro_firmas/, '4d (disparador ajeno)');
  await d.exec('alter trigger trg_pm_suscripcion_registro_firmas on public.pm_planes rename to trg_ajeno');
  // 4e. Ya existe una guarda con ese nombre y otro código
  await d.exec(`create function public.pm_planes_firmas_guard() returns trigger language plpgsql as $$ begin return new; end $$;`);
  await debeDetenerse(d, SCRIPT_51, /Ya existe public.pm_planes_firmas_guard y no es la de este script/, '4e (guarda ajena)');
  await d.close();
}
{
  // 4f. La reversa se detiene si la guarda no es la del 51
  const d = await nuevaBase('con51');
  await d.exec(`create or replace function public.pm_planes_firmas_guard() returns trigger language plpgsql as $$ begin return new; end $$;`);
  await debeDetenerse(d, DESHACER_51, /no son las del script 51/, '4f (reversa con la guarda cambiada)');
  await d.close();
}

console.log(`suscripcion-dos-firmas-51.test.mjs: ${n} verificaciones OK`);
