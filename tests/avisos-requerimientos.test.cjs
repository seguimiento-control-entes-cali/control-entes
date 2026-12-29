/* Pruebas del aviso diario de vencimiento de REQUERIMIENTOS (supabase/functions/avisos-requerimientos/reglas.js, la
   función y los scripts 66 y 67). Sin base de datos ni correo: `node tests/avisos-requerimientos.test.cjs`. La parte
   con PostgreSQL real está en tests/avisos-requerimientos-66.test.mjs (PGlite). Fechas inventadas sobre el calendario
   real de Colombia (2-nov-2026 y 16-nov-2026 son festivos; 8 y 25-dic-2026 también; 1-ene y 11-ene-2027 también). */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
let n = 0; const ok = () => { n++; };

const RAIZ = path.join(__dirname, '..');
const leer = f => fs.readFileSync(path.join(RAIZ, f), 'utf8');

(async () => {
  const R = await import(pathToFileURL(path.join(RAIZ, 'supabase', 'functions', 'avisos-requerimientos', 'reglas.js')).href);
  const P = await import(pathToFileURL(path.join(RAIZ, 'supabase', 'functions', 'avisos-planes', 'reglas.js')).href);

  // --- 1. Calendario idéntico al de la app (src/js/02-utilidades.js) y al de avisos-planes, día por día de 2024 a 2031
  {
    const A = require('./cargar-app.cjs')(['esHabil']);
    let dias = 0, distintosApp = 0, distintosPlanes = 0;
    for (let d = new Date(2024, 0, 1); d.getFullYear() <= 2031; d.setDate(d.getDate() + 1)) {
      const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      if (R.esHabil(iso) !== A.esHabil(new Date(d))) distintosApp++;
      if (R.esHabil(iso) !== P.esHabil(iso)) distintosPlanes++;
      dias++;
    }
    assert.strictEqual(dias, 2922); ok();
    assert.strictEqual(distintosApp, 0, 'días hábiles distintos a los de la app'); ok();
    assert.strictEqual(distintosPlanes, 0, 'días hábiles distintos a los de avisos-planes'); ok();
  }

  // --- 2. Días hábiles entre hoy y la fecha límite
  assert.strictEqual(R.habilesHasta('2026-11-04', '2026-11-06'), 2); ok(); // mié → vie: jue y vie
  assert.strictEqual(R.habilesHasta('2026-11-05', '2026-11-09'), 2); ok(); // jue → lun: salta el fin de semana
  assert.strictEqual(R.habilesHasta('2026-10-29', '2026-11-03'), 2); ok(); // jue → mar: viernes 30 y martes 3 (lunes 2 festivo)
  assert.strictEqual(R.habilesHasta('2026-10-30', '2026-11-03'), 1); ok(); // vie → mar: solo el martes
  assert.strictEqual(R.habilesHasta('2026-11-12', '2026-11-18'), 3); ok(); // jue → mié: vie 13, mar 17, mié 18 (lunes 16 festivo)
  assert.strictEqual(R.habilesHasta('2026-12-23', '2026-12-28'), 2); ok(); // mié → lun: jue 24 y lun 28 (25 festivo)
  assert.strictEqual(R.habilesHasta('2026-12-30', '2027-01-04'), 2); ok(); // cambio de año: jue 31 y lun 4 (1-ene festivo)
  assert.strictEqual(R.habilesHasta('2026-11-06', '2026-11-06'), 0); ok(); // vence hoy
  assert.strictEqual(R.habilesHasta('2026-11-06', '2026-11-04'), 0); ok(); // ya venció
  assert.strictEqual(R.habilesHasta('2026-11-04', '2026-11-07'), 2); ok(); // vence un sábado: cuentan jue y vie
  assert.ok(!R.debeCorrer('2026-11-02') && !R.debeCorrer('2026-11-07') && !R.debeCorrer('2026-12-25')); ok();
  assert.ok(R.debeCorrer('2026-11-03') && R.debeCorrer('2026-12-24')); ok();
  assert.strictEqual(R.hoyColombia(new Date('2026-10-31T04:00:00Z')), '2026-10-30'); ok(); // 11:00 p. m. del 30 en Cali
  assert.strictEqual(R.desdeFecha('2026-11-10'), '2026-11-03'); ok();
  // La ventana de lectura (15 días corridos) siempre alcanza para 2 días hábiles, todos los días de 2024 a 2031
  for (let d = new Date(Date.UTC(2024, 0, 1)); d.getUTCFullYear() <= 2031; d.setUTCDate(d.getUTCDate() + 1)) {
    const hoy = d.toISOString().slice(0, 10);
    assert.ok(R.habilesHasta(hoy, R.hastaFecha(hoy)) > R.HABILES_ANTES, 'ventana corta el ' + hoy);
  }
  ok();

  // --- 3. Qué requerimientos se avisan y a cuáles va la copia a Control Interno
  const req = (id, fecha_limite, extra = {}) => ({ id, radicado: '2026EE00' + id.length, asunto: 'Asunto inventado ' + id, fecha_limite,
    ente_id: 1, dependencia_id: 10, estado: 'abierto', ...extra });
  const elegir = (hoy, l, enviados = new Set()) => R.elegirAvisos({ hoy, requerimientos: l, enviados });
  const ids = l => l.map(r => r.id).sort();
  {
    // Miércoles 4-nov-2026: vie 6 está a 2 hábiles; jue 5 a 1; lun 9 a 3; mar 10 lejos
    const L = [req('vie6', '2026-11-06'), req('jue5', '2026-11-05'), req('lun9', '2026-11-09'), req('hoy', '2026-11-04')];
    const r = elegir('2026-11-04', L);
    assert.deepStrictEqual(ids(r.previo), ['hoy', 'jue5', 'vie6']); ok(); // 2 hábiles o menos: aviso previo
    assert.deepStrictEqual(ids(r.copiaCi), ['vie6']); ok(); // copia SOLO de lo que vence en exactamente 2 hábiles
    assert.deepStrictEqual(r.vencido, []); ok();
    // Jueves 5: lun 9 entra a los 2 hábiles (salta el fin de semana)
    assert.deepStrictEqual(ids(elegir('2026-11-05', [req('lun9', '2026-11-09')]).copiaCi), ['lun9']); ok();
    assert.deepStrictEqual(ids(elegir('2026-11-04', [req('lun9', '2026-11-09')]).previo), []); ok(); // aún no (3 hábiles)
    // Festivo: el martes 3-nov está a 2 hábiles el jueves 29-oct (lunes 2 festivo), no el viernes 30
    assert.deepStrictEqual(ids(elegir('2026-10-29', [req('mar3', '2026-11-03')]).copiaCi), ['mar3']); ok();
    assert.deepStrictEqual(ids(elegir('2026-10-28', [req('mar3', '2026-11-03')]).previo), []); ok();
    const v30 = elegir('2026-10-30', [req('mar3', '2026-11-03')]);
    assert.deepStrictEqual([ids(v30.previo), ids(v30.copiaCi)], [['mar3'], []]); ok(); // 1 hábil: aviso sí, copia no
    // Navidad: el lunes 28-dic está a 2 hábiles el miércoles 23 (jue 24 y lun 28; 25 festivo)
    assert.deepStrictEqual(ids(elegir('2026-12-23', [req('lun28', '2026-12-28')]).copiaCi), ['lun28']); ok();
    // Fin de semana: un requerimiento que vence el sábado 7-nov recibe la copia el miércoles 4
    assert.deepStrictEqual(ids(elegir('2026-11-04', [req('sab7', '2026-11-07')]).copiaCi), ['sab7']); ok();
  }
  {
    // Nunca dos veces: ni el aviso ni la copia
    const L = [req('vie6', '2026-11-06')];
    const ya = new Set([R.claveAviso('vie6', 'previo', '2026-11-06'), R.claveAviso('vie6', 'copia_ci', '2026-11-06')]);
    const r = elegir('2026-11-04', L, ya);
    assert.deepStrictEqual([r.previo.length, r.copiaCi.length], [0, 0]); ok();
    // Ya avisado el miércoles: el jueves no se repite
    assert.deepStrictEqual(ids(elegir('2026-11-05', L, ya).previo), []); ok();
    // Si el miércoles no salió, el jueves sale el aviso (1 hábil) pero ya no la copia (no es exactamente 2)
    const j = elegir('2026-11-05', L);
    assert.deepStrictEqual([ids(j.previo), ids(j.copiaCi)], [['vie6'], []]); ok();
    // Fecha límite corregida (script 62): se avisa de nuevo con la fecha nueva
    assert.deepStrictEqual(ids(elegir('2026-11-10', [req('vie6', '2026-11-12')], ya).copiaCi), ['vie6']); ok();
    // La fecha puede venir con hora: se usa solo el día
    assert.deepStrictEqual(ids(elegir('2026-11-04', [req('conhora', '2026-11-06T00:00:00')]).copiaCi), ['conhora']); ok();
  }
  {
    // Vencidos: desde el primer día hábil después de la fecha límite, solo los de los últimos 7 días
    const L = [req('mar3', '2026-11-03'), req('sab7', '2026-11-07')];
    assert.deepStrictEqual(ids(elegir('2026-11-04', L).vencido), ['mar3']); ok();
    assert.ok(!elegir('2026-11-08', L).vencido.some(r => r.id === 'sab7')); ok(); // domingo: aún no es el primer hábil
    assert.deepStrictEqual(ids(elegir('2026-11-09', L).vencido), ['mar3', 'sab7']); ok();
    assert.deepStrictEqual(ids(elegir('2026-11-10', L).vencido), ['mar3', 'sab7']); ok(); // 3-nov está a 7 días: entra
    assert.deepStrictEqual(ids(elegir('2026-11-11', L).vencido), ['sab7']); ok(); // pasó de 7 días: sale
    assert.deepStrictEqual(ids(elegir('2026-11-04', L, new Set([R.claveAviso('mar3', 'vencido', '2026-11-03')])).vencido), []); ok();
    assert.deepStrictEqual(ids(elegir('2026-11-04', L).copiaCi), ['sab7']); ok(); // el del sábado (2 hábiles) sí; el vencido no
    assert.deepStrictEqual(elegir('2026-11-05', [req('mar3', '2026-11-03')]).copiaCi, []); ok(); // los vencidos NUNCA van en la copia
  }
  {
    // Cerrados y sin fecha: nunca. Sin dependencia: no se avisa a nadie por dependencia, pero se cuenta; la copia sí
    const L = [req('cerrado', '2026-11-06', { estado: 'cerrado' }), req('sinfecha', null), req('huerfano', '2026-11-06', { dependencia_id: null })];
    const r = elegir('2026-11-04', L);
    assert.deepStrictEqual([r.previo.length, r.vencido.length], [0, 0]); ok();
    assert.deepStrictEqual(r.sinDependencia.map(x => [x.id, x.tipo]), [['huerfano', 'previo']]); ok();
    assert.deepStrictEqual(ids(r.copiaCi), ['huerfano']); ok();
  }

  // --- 4. Destinatarios: dependencia (titular) + Super administradores; Control Interno aparte
  {
    const dir = [
      { organismo: 'Secretaría Inventada', cargo: 'Profesional', nombre: 'Persona Uno', correo: 'uno@cali.gov.co' },
      { organismo: 'Secretaría Inventada', cargo: 'Secretario(a)', nombre: 'Persona Dos', correo: 'DOS@cali.gov.co' },
      { organismo: 'Secretaría Inventada', cargo: 'Secretaria', nombre: 'Persona Tres', correo: 'tres@gmail.com' }
    ];
    assert.strictEqual(R.titularDe(dir, 'Secretaría Inventada').nombre, 'Persona Dos'); ok();
    assert.strictEqual(R.titularDe([dir[2]], 'Secretaría Inventada'), null); ok(); // solo @cali.gov.co
    const perfiles = [
      { email: 'Admin.Uno@cali.gov.co', rol: 'admin', activo: true },
      { email: 'admin.uno@cali.gov.co', rol: 'admin', activo: true }, // repetido
      { email: 'inactivo@cali.gov.co', rol: 'admin', activo: false },
      { email: 'ci@cali.gov.co', rol: 'control_interno', activo: true },
      { email: 'fuera@gmail.com', rol: 'admin', activo: true },
      { email: null, rol: 'admin', activo: true }
    ];
    const admins = R.correosAdministradores(perfiles);
    assert.deepStrictEqual(admins, ['admin.uno@cali.gov.co']); ok();
    const t = R.titularDe(dir, 'Secretaría Inventada');
    assert.deepStrictEqual(R.destinatarios({ titular: t, dependenciaActiva: true, administradores: admins }),
      { para: ['dos@cali.gov.co'], copia: ['admin.uno@cali.gov.co'], sinTitular: false }); ok();
    // Sin titular o dependencia inactiva: el aviso va solo al Super administrador (nada se queda sin aviso)
    assert.deepStrictEqual(R.destinatarios({ titular: null, dependenciaActiva: true, administradores: admins }),
      { para: ['admin.uno@cali.gov.co'], copia: [], sinTitular: true }); ok();
    assert.deepStrictEqual(R.destinatarios({ titular: t, dependenciaActiva: false, administradores: admins }).sinTitular, true); ok();
    assert.strictEqual(R.destinatarios({ titular: null, dependenciaActiva: true, administradores: [] }), null); ok();
    // Si el titular es el mismo administrador, no se repite en copia
    assert.deepStrictEqual(R.destinatarios({ titular: { correo: 'admin.uno@cali.gov.co' }, dependenciaActiva: true, administradores: admins }).copia, []); ok();
    assert.ok(R.copiaValida('') && R.copiaValida('enlace.ci@cali.gov.co') && R.copiaValida(' Enlace.CI@CALI.gov.co ')); ok();
    assert.ok(!R.copiaValida('alguien@gmail.com') && !R.copiaValida('x@cali.gov.co.otro.com')); ok();
  }

  // --- 5. Los correos
  {
    const entes = new Map([[1, 'Contraloría General de Santiago de Cali']]);
    const c = R.armarCorreo({ dependencia: 'Secretaría Inventada', titular: { nombre: 'Persona <b>Dos</b>' }, sinTitular: false,
      previo: [req('a', '2026-11-06')], vencido: [req('b', '2026-11-03', { asunto: 'Asunto <script>x</script>' })], entes,
      sitio: 'https://ejemplo.invalido/control-entes/', hoy: '2026-11-04' });
    assert.ok(/^[\x20-\x7e]+$/.test(c.asunto) && c.asunto.length < 75); ok(); // sin tildes y corto (denomailer)
    assert.strictEqual(c.n, 2); ok();
    assert.ok(c.texto.includes('Requerimientos que vencen en los próximos 2 días hábiles (1)') && c.texto.includes('Requerimientos vencidos sin respuesta registrada (1)')); ok();
    assert.ok(c.texto.includes('Contraloría General de Santiago de Cali, radicado') && c.texto.includes('fecha límite 6 nov 2026')); ok();
    assert.ok(c.texto.startsWith('Respetado(a) Persona <b>Dos</b>:') && c.texto.includes('https://ejemplo.invalido/control-entes/')); ok();
    assert.ok(!c.html.includes('<script>') && c.html.includes('&lt;script&gt;') && !c.html.includes('<b>Dos</b>')); ok(); // escapado
    const s = R.armarCorreo({ dependencia: 'D', titular: null, sinTitular: true, previo: [req('a', '2026-11-06')], vencido: [], entes, sitio: '', hoy: '2026-11-04' });
    assert.ok(s.texto.startsWith('Respetado(a) secretario(a) o director(a):') && s.texto.includes('Nota para el Super administrador')); ok();
    const ci = R.armarCopiaCi({ requerimientos: [req('a', '2026-11-06'), req('b', '2026-11-06', { dependencia_id: 20 }), req('c', '2026-11-06', { dependencia_id: null })],
      dependencias: new Map([[10, { nombre: 'Secretaría Uno' }], [20, { nombre: 'Departamento Dos' }]]), entes, sitio: '', hoy: '2026-11-04' });
    assert.ok(/^[\x20-\x7e]+$/.test(ci.asunto) && ci.asunto.length < 75); ok();
    assert.strictEqual(ci.n, 3); ok();
    assert.ok(ci.texto.includes('Departamento Dos (1)') && ci.texto.includes('Secretaría Uno (1)') && ci.texto.includes('Sin dependencia asignada (1)')); ok();
    assert.ok(ci.texto.indexOf('Departamento Dos') < ci.texto.indexOf('Secretaría Uno')); ok(); // en orden alfabético
    assert.ok(ci.texto.includes('vencen dentro de 2 días hábiles') && !/vencid/i.test(ci.texto)); ok();
  }

  // --- 6. La función: apagada no exige el correo, reserva antes de enviar, libera si falla, copia aparte
  {
    const f = leer('supabase/functions/avisos-requerimientos/index.ts');
    const i = s => { const k = f.indexOf(s); assert.ok(k >= 0, 'falta en la función: ' + s); return k; };
    assert.ok(i('!cfg?.avisos_req_activo') < i("Deno.env.get('SMTP_USER')")); ok(); // la casilla se revisa antes que los secretos
    assert.ok(i('debeCorrer(hoy)') < i("Deno.env.get('SMTP_USER')")); ok();
    assert.ok(i("onConflict: 'requerimiento_id,tipo,fecha_limite', ignoreDuplicates: true") < i('await smtp.send(')); ok();
    assert.ok(i('await smtp.send(') < i(".from('req_avisos').delete()")); ok(); // si falla, libera
    assert.ok(i('if (vistaPrevia) {') < i('await smtp.send(') && /vista_previa: true/.test(f)); ok(); // la vista previa no envía
    assert.ok(f.includes("tipo: 'copia_ci'") && f.includes('to: copiaCi,') && !/cc: copiaCi/.test(f)); ok(); // copia en correo aparte
    assert.ok(f.includes("from './reglas.js'") && !/pm_avisos|pm_acciones/.test(f)); ok(); // no depende del 24 ni de planes
    assert.ok(f.includes(".eq('estado', 'abierto')")); ok();
    // avisos-planes no cambió: sin copia nueva a Control Interno
    assert.ok(!/avisos_req|copia_ci/.test(leer('supabase/functions/avisos-planes/index.ts'))); ok();
  }

  // --- 7. Scripts 66 y 67
  {
    const s66 = leer('supabase/66_avisos_requerimientos.sql'), s67 = leer('supabase/67_programar_avisos_requerimientos.sql');
    const codigo66 = s66.replace(/--.*$/gm, '');
    assert.ok(/avisos_req_activo boolean not null default false/.test(s66)); ok(); // apagado por defecto
    assert.ok(/avisos_req_copia_ci text not null default ''/.test(s66)); ok(); // sin correo en el código
    assert.ok(!/hervin|@cali\.gov\.co'/i.test(codigo66)); ok(); // ningún correo escrito
    assert.ok(/constraint req_avisos_unico unique \(requerimiento_id, tipo, fecha_limite\)/.test(s66)); ok();
    assert.ok(/check \(tipo in \('previo', 'vencido', 'copia_ci'\)\)/.test(s66)); ok();
    assert.ok(/revoke all on public\.req_avisos from public, anon, authenticated;/.test(s66) && /grant select on public\.req_avisos to authenticated;/.test(s66)); ok();
    assert.ok(!/\bdrop\b|\btruncate\b/i.test(s66) && !/\bdrop\b/i.test(s67)); ok(); // sin palabras que el conector rechaza
    // no depende del 24 ni programa tareas: pm_avisos solo aparece como nombre en la lista de tablas de la copia (respaldo_lote,
    // que devuelve null si la tabla no existe)
    const sinListaCopia = codigo66.replace(/p_tabla <> all \(array\[[\s\S]*?\]\)/, '');
    assert.ok(sinListaCopia !== codigo66 && !/pm_avisos/.test(sinListaCopia) && !/cron\.|vault\./.test(s66)); ok();
    // la copia de seguridad trae req_avisos (como pm_motivos con el 60) y la función respaldo la nombra con su script
    assert.ok(/'pm_motivos',\s*'req_avisos'/.test(s66)); ok();
    const fnRespaldo = leer('supabase/functions/respaldo/index.ts');
    assert.ok(/\['req_avisos', 'id'\]/.test(fnRespaldo) && /req_avisos: 'supabase\/66_avisos_requerimientos\.sql'/.test(fnRespaldo)); ok();
    const codigo67 = s67.replace(/--.*$/gm, '');
    assert.ok(/'5 12 \* \* 1-5'/.test(codigo67) && /active := false\)/.test(codigo67) && !/active := true/.test(codigo67)); ok(); // siempre apagada
    assert.ok(/vault\.decrypted_secrets/.test(s67) && !/https?:\/\/[a-z]/.test(codigo67)); ok(); // sin dirección escrita
    const { EXCLUIDOS } = await import(pathToFileURL(path.join(RAIZ, 'scripts', 'generar-instalador.mjs')).href);
    assert.ok('67' in EXCLUIDOS && !('66' in EXCLUIDOS)); ok(); // el 66 va en el instalador; el 67 aparte
  }

  // --- 8. La versión para pegar en el panel une los dos archivos y sigue siendo código válido
  {
    const { unir } = await import(pathToFileURL(path.join(RAIZ, 'scripts', 'funcion-para-pegar.mjs')).href);
    const unido = unir('avisos-requerimientos');
    assert.ok(!/from '\.\/reglas\.js'/.test(unido) && unido.includes('inicio de ./reglas.js')); ok();
    assert.ok(!/^export /m.test(unido)); ok();
    for (const f of ['elegirAvisos', 'armarCorreo', 'armarCopiaCi', 'claveAviso', 'copiaValida', 'correosAdministradores', 'debeCorrer',
      'desdeFecha', 'destinatarios', 'hastaFecha', 'hoyColombia', 'porDependencia', 'titularDe'])
      assert.ok(new RegExp(`^(const|function) ${f}\\b`, 'm').test(unido), `falta ${f}`), ok();
    const m = require('module');
    if (typeof m.stripTypeScriptTypes === 'function') {
      const os = require('os'), { spawnSync } = require('child_process');
      const tmp = path.join(os.tmpdir(), `avisos-req-unido-${process.pid}.mjs`);
      fs.writeFileSync(tmp, m.stripTypeScriptTypes(unido));
      const r = spawnSync(process.execPath, ['--check', tmp], { encoding: 'utf8' });
      fs.unlinkSync(tmp);
      assert.strictEqual(r.status, 0, r.stderr); ok();
    }
  }

  // --- 9. Script 68 (decisión de Erika del 29-dic-2026): por ahora SOLO al enlace de Control Interno
  {
    // Solo true exacto envía a las dependencias; false, ausente (68 sin ejecutar), null o texto: no
    assert.strictEqual(R.enviarADependencias({ avisos_req_a_dependencias: true }), true); ok();
    for (const c of [{ avisos_req_a_dependencias: false }, { avisos_req_a_dependencias: null }, {}, null, undefined, { avisos_req_a_dependencias: 'true' }, { avisos_req_a_dependencias: 1 }])
      assert.strictEqual(R.enviarADependencias(c), false, JSON.stringify(c)), ok();
    // El error de PostgREST por la columna que falta se reconoce; otro error no
    assert.ok(R.faltaColumna68({ code: '42703', message: 'column config.avisos_req_a_dependencias does not exist' })); ok();
    assert.ok(!R.faltaColumna68({ code: '42703', message: 'column config.avisos_req_activo does not exist' })); ok();
    assert.ok(!R.faltaColumna68(null) && !R.faltaColumna68({ message: 'permission denied for table config' })); ok();
    // planEnvio: con false, sin grupos de dependencia (ni previo ni vencido) y solo la copia a CI
    const L = [req('vie6', '2026-11-06'), req('mar3', '2026-11-03'), req('jue5', '2026-11-05', { dependencia_id: 20 })];
    const el = elegir('2026-11-04', L);
    const soloCi = R.planEnvio({ elegidos: el, aDependencias: false, copiaCi: 'enlace.ci@cali.gov.co' });
    assert.deepStrictEqual([soloCi.grupos.size, ids(soloCi.copia), soloCi.nota], [0, ['vie6'], '']); ok();
    const todos = R.planEnvio({ elegidos: el, aDependencias: true, copiaCi: 'enlace.ci@cali.gov.co' });
    assert.deepStrictEqual([[...todos.grupos.keys()].sort(), ids(todos.copia), todos.nota], [[10, 20], ['vie6'], '']); ok(); // como hoy
    assert.deepStrictEqual(ids(todos.grupos.get(10).vencido), ['mar3']); ok();
    // false y sin correo del enlace: nada, con nota
    const nada = R.planEnvio({ elegidos: el, aDependencias: false, copiaCi: '' });
    assert.ok(nada.grupos.size === 0 && nada.copia.length === 0 && /no hay correo del enlace/.test(nada.nota)); ok();
    // false y hoy nada a 2 hábiles exactos: nada, con nota
    const vacia = R.planEnvio({ elegidos: elegir('2026-11-04', [req('mar3', '2026-11-03')]), aDependencias: false, copiaCi: 'enlace.ci@cali.gov.co' });
    assert.ok(vacia.grupos.size === 0 && vacia.copia.length === 0 && /exactamente 2 días hábiles/.test(vacia.nota)); ok();
    // true y sin copia: grupos sí, copia no, sin nota
    const sinCopia = R.planEnvio({ elegidos: el, aDependencias: true, copiaCi: '' });
    assert.deepStrictEqual([sinCopia.grupos.size, sinCopia.copia.length, sinCopia.nota], [2, 0, '']); ok();
    // El correo a CI no dice que las dependencias recibieron el aviso cuando no lo recibieron
    const entes = new Map([[1, 'Contraloría Inventada']]);
    const deps = new Map([[10, { nombre: 'Secretaría Uno' }]]);
    const c1 = R.armarCopiaCi({ requerimientos: [req('a', '2026-11-06')], dependencias: deps, entes, sitio: '', hoy: '2026-11-04', aDependencias: false });
    assert.ok(!c1.texto.includes('A cada dependencia se le envió el aviso') && c1.texto.includes('solo a usted')); ok();
    const c2 = R.armarCopiaCi({ requerimientos: [req('a', '2026-11-06')], dependencias: deps, entes, sitio: '', hoy: '2026-11-04', aDependencias: true });
    assert.ok(c2.texto.includes('A cada dependencia se le envió el aviso') && !c2.texto.includes('solo a usted')); ok();
    // La función usa la regla y no arma grupos de dependencia por fuera de planEnvio para enviar
    const f = leer('supabase/functions/avisos-requerimientos/index.ts');
    assert.ok(f.includes('enviarADependencias(cfg)') && f.includes('planEnvio({ elegidos, aDependencias, copiaCi })') && f.includes('const grupos = plan.grupos;')); ok();
    assert.ok(f.includes('faltaColumna68(eCfg)') && f.includes('a_dependencias: aDependencias')); ok();
    // El script 68
    const s68 = leer('supabase/68_avisos_solo_control_interno.sql');
    const codigo68 = s68.replace(/--.*$/gm, '');
    assert.ok(/add column if not exists avisos_req_a_dependencias boolean not null default false;/.test(codigo68)); ok();
    assert.ok(/comment on column public\.config\.avisos_req_a_dependencias/.test(codigo68)); ok();
    assert.ok(!/\bdrop\b|\btruncate\b/i.test(s68) && !/hervin|@cali\.gov\.co/i.test(codigo68)); ok();
    assert.ok(/^begin;$/m.test(s68) && /^commit;$/m.test(s68) && (s68.match(/^begin;$/gm) || []).length === 1); ok();
    const { EXCLUIDOS } = await import(pathToFileURL(path.join(RAIZ, 'scripts', 'generar-instalador.mjs')).href);
    assert.ok(!('68' in EXCLUIDOS)); ok(); // va en el instalador
    const { unir } = await import(pathToFileURL(path.join(RAIZ, 'scripts', 'funcion-para-pegar.mjs')).href);
    const unido = unir('avisos-requerimientos');
    for (const fn of ['enviarADependencias', 'faltaColumna68', 'planEnvio'])
      assert.ok(new RegExp(`^(const|function) ${fn}\\b`, 'm').test(unido), `falta ${fn}`), ok();
  }

  console.log(`OK: ${n} verificaciones del aviso de vencimiento de requerimientos`);
})().catch(e => {
  console.error(e);
  process.exit(1);
});
