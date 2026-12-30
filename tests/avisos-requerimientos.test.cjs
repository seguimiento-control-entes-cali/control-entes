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
    assert.deepStrictEqual(elegir('2026-11-05', [req('mar3', '2026-11-03')]).copiaCi, []); ok(); // la parte de 2 hábiles no trae vencidos (van aparte, en copiaCiVencido: script 69)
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
    assert.ok(f.includes("filasDe(plan.copia, 'copia_ci')") && f.includes('to: copiaCi,') && !/cc: copiaCi/.test(f)); ok(); // copia en correo aparte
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
    assert.ok(/'0 13 \* \* 1-5'/.test(codigo67) && /active := false\)/.test(codigo67) && !/active := true/.test(codigo67)); ok(); // siempre apagada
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
      'desdeFecha', 'destinatarios', 'hastaFecha', 'hoyColombia', 'porDependencia', 'titularDe', 'desdeVencidosCi', 'desdeLectura', 'diasVencido',
      'textoVencido', 'faltaRestriccion69', 'orfeoDe', 'excluidaDeCopiaCi', 'normalizarNombre', 'elegirRespondidos', 'desdeRespondidos',
      'claveHistorico', 'textoRespondido', 'msDe', 'marcaLectura', 'armarResumenCi', 'esDiaResumen', 'proximoResumen', 'fechaResumen',
      'faltaColumna72', 'inicioRespondidos', 'asuntoAscii'])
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
    // (script 72: hoy no toca el resumen de cada 5 días, así que el vencido mar3 no va; la nota lo dice)
    const vacia = R.planEnvio({ elegidos: elegir('2026-11-04', [req('mar3', '2026-11-03')]), aDependencias: false, copiaCi: 'enlace.ci@cali.gov.co', resumen: false });
    assert.ok(vacia.grupos.size === 0 && vacia.copia.length === 0 && vacia.copiaVencido.length === 0 && /exactamente 2 días hábiles/.test(vacia.nota) && /no toca el resumen/.test(vacia.nota)); ok();
    // Día de resumen sin nada: la nota también lo dice
    const vacia2 = R.planEnvio({ elegidos: elegir('2026-11-04', []), aDependencias: false, copiaCi: 'enlace.ci@cali.gov.co', resumen: true });
    assert.ok(vacia2.copiaVencido.length === 0 && /exactamente 2 días hábiles/.test(vacia2.nota) && /resumen/.test(vacia2.nota)); ok();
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
    assert.ok(f.includes('enviarADependencias(cfg)') && f.includes('planEnvio({ elegidos, aDependencias, copiaCi, respondidos, resumen: esResumen })') && f.includes('const grupos = plan.grupos;')); ok();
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

  // --- 10. Script 69 (decisión de Erika del 29-dic-2026): la copia a Control Interno trae también los VENCIDOS del mes
  {
    // Ventana: el menor entre el primer día del mes y hoy menos 7 días
    assert.strictEqual(R.desdeVencidosCi('2026-12-30'), '2026-12-01'); ok();
    assert.strictEqual(R.desdeVencidosCi('2027-01-04'), '2026-12-28'); ok(); // inicio de mes: alcanza el final de diciembre
    assert.strictEqual(R.desdeVencidosCi('2026-12-03'), '2026-11-26'); ok();
    assert.strictEqual(R.desdeVencidosCi('2026-12-15'), '2026-12-01'); ok();
    assert.strictEqual(R.desdeLectura('2026-12-30'), '2026-12-01'); ok(); // la lectura alcanza a todo diciembre
    assert.strictEqual(R.desdeLectura('2026-11-04'), '2026-10-28'); ok(); // y nunca menos que los 7 días de las dependencias
    for (let d = new Date(Date.UTC(2024, 0, 1)); d.getUTCFullYear() <= 2031; d.setUTCDate(d.getUTCDate() + 1)) {
      const hoy = d.toISOString().slice(0, 10);
      assert.ok(R.desdeLectura(hoy) <= R.desdeFecha(hoy) && R.desdeLectura(hoy) <= R.desdeVencidosCi(hoy), 'lectura corta el ' + hoy);
    }
    ok();
    // Días de vencido, contados a mano sobre el calendario de diciembre de 2026 (8 y 25 festivos; 5-6, 12-13, 19-20, 26-27 fin de semana)
    const D = (fin, hoy) => { const x = R.diasVencido(fin, hoy); return [x.habiles, x.calendario]; };
    assert.deepStrictEqual(D('2026-12-01', '2026-12-30'), [19, 29]); ok();
    assert.deepStrictEqual(D('2026-12-04', '2026-12-30'), [16, 26]); ok(); // viernes: salta el fin de semana
    assert.deepStrictEqual(D('2026-12-07', '2026-12-30'), [15, 23]); ok(); // el martes 8 (festivo) no cuenta
    assert.deepStrictEqual(D('2026-12-21', '2026-12-30'), [6, 9]); ok();
    assert.deepStrictEqual(D('2026-12-22', '2026-12-30'), [5, 8]); ok();
    assert.deepStrictEqual(D('2026-12-23', '2026-12-30'), [4, 7]); ok(); // el viernes 25 (festivo) no cuenta
    assert.deepStrictEqual(D('2026-12-25', '2026-12-30'), [3, 5]); ok(); // venció un festivo
    assert.deepStrictEqual(D('2026-12-28', '2026-12-30'), [2, 2]); ok();
    assert.deepStrictEqual(D('2026-12-29', '2027-01-04'), [3, 6]); ok(); // 30, 31 y 4 (el 1-ene festivo y el fin de semana no)
    assert.deepStrictEqual(D('2026-12-30', '2026-12-30'), [0, 0]); ok(); // vence hoy: aún no está vencido
    assert.strictEqual(R.textoVencido('2026-12-28', '2026-12-30'), 'vencido hace 2 días hábiles (2 días calendario)'); ok();
    assert.strictEqual(R.textoVencido('2026-12-29', '2026-12-30'), 'vencido hace 1 día hábil (1 día calendario)'); ok();

    // El 30-dic-2026: entran todos los vencidos de diciembre y NO el de noviembre; el que vence hoy tampoco
    const DIC = ['01', '04', '07', '21', '22', '23', '25', '28'];
    const L = [...DIC.map(d => req('d' + d, '2026-12-' + d)), req('nov27', '2026-11-27'), req('hoy30', '2026-12-30'),
      req('ene4', '2027-01-04'), req('sinDep', '2026-12-15', { dependencia_id: null }), req('cerrado', '2026-12-10', { estado: 'cerrado' })];
    const r = elegir('2026-12-30', L);
    assert.deepStrictEqual(r.copiaCiVencido.map(x => x.id), ['d01', 'd04', 'd07', 'sinDep', 'd21', 'd22', 'd23', 'd25', 'd28']); ok(); // del más antiguo al más reciente
    assert.ok(!r.copiaCiVencido.some(x => x.id === 'nov27' || x.id === 'hoy30' || x.id === 'cerrado')); ok();
    assert.deepStrictEqual(ids(r.copiaCi), ['ene4']); ok(); // la parte de 2 hábiles sigue igual (30-dic → 4-ene: 31 y 4)
    // Script 72 (resumen cada 5 días): una reserva vieja 'copia_ci_vencido' (del 69) YA NO impide que el vencido vuelva a
    // salir: en cada resumen van todos los que sigan abiertos sin respuesta
    const ya = new Set(DIC.map(d => R.claveAviso('d' + d, 'copia_ci_vencido', '2026-12-' + d)));
    assert.deepStrictEqual(elegir('2026-12-30', L, ya).copiaCiVencido.map(x => x.id), ['d01', 'd04', 'd07', 'sinDep', 'd21', 'd22', 'd23', 'd25', 'd28']); ok();
    assert.deepStrictEqual(elegir('2026-12-31', [req('d28', '2026-12-28')], ya).copiaCiVencido.map(x => x.id), ['d28']); ok();
    // La reserva de la copia de 2 hábiles (copia_ci) no impide la de vencido (otro tipo)
    assert.deepStrictEqual(elegir('2026-12-30', [req('d28', '2026-12-28')], new Set([R.claveAviso('d28', 'copia_ci', '2026-12-28')])).copiaCiVencido.map(x => x.id), ['d28']); ok();
    // El 4-ene-2027 entra uno que venció el 29-dic (y no uno del 23-dic, fuera de la ventana)
    const e = elegir('2027-01-04', [req('d29', '2026-12-29'), req('d23', '2026-12-23')]);
    assert.deepStrictEqual(e.copiaCiVencido.map(x => x.id), ['d29']); ok();
    // No dependen de la dependencia: el vencido sin dependencia va a Control Interno aunque no a una dependencia
    assert.ok(r.copiaCiVencido.some(x => x.id === 'sinDep') && r.sinDependencia.every(x => x.id !== 'd01')); ok();

    // planEnvio con las dependencias APAGADAS (68 en false): sin grupos de dependencia; la copia trae las dos partes
    const p = R.planEnvio({ elegidos: r, aDependencias: false, copiaCi: 'enlace.ci@cali.gov.co' });
    assert.deepStrictEqual([p.grupos.size, ids(p.copia), p.copiaVencido.length, p.nota], [0, ['ene4'], 9, '']); ok();
    // Solo vencidos (nada a 2 hábiles): también sale, sin nota
    const solo = R.planEnvio({ elegidos: elegir('2026-12-30', [req('d28', '2026-12-28')]), aDependencias: false, copiaCi: 'enlace.ci@cali.gov.co' });
    assert.deepStrictEqual([solo.grupos.size, solo.copia.length, solo.copiaVencido.length, solo.nota], [0, 0, 1, '']); ok();
    // Sin correo del enlace: nada de vencidos
    assert.strictEqual(R.planEnvio({ elegidos: r, aDependencias: false, copiaCi: '' }).copiaVencido.length, 0); ok();

    // El correo: por dependencia, «Vencen en 2 días hábiles» y «Vencidos sin respuesta», con los días de vencido
    const entes = new Map([[1, 'Contraloría Inventada']]);
    const deps = new Map([[10, { nombre: 'Secretaría Uno' }], [20, { nombre: 'Departamento Dos' }]]);
    const c = R.armarCopiaCi({ requerimientos: [req('ene4', '2027-01-04')], vencidos: [req('d28', '2026-12-28'), req('d01', '2026-12-01'),
      req('dos', '2026-12-22', { dependencia_id: 20 }), req('sinDep', '2026-12-15', { dependencia_id: null })], dependencias: deps, entes, sitio: '',
      hoy: '2026-12-30', aDependencias: false });
    assert.strictEqual(c.asunto, 'Copia: requerimientos por vencer y vencidos'); ok();
    assert.ok(/^[\x20-\x7e]+$/.test(c.asunto) && c.asunto.length < 75); ok(); // sin tildes y corto (denomailer)
    assert.strictEqual(c.n, 5); ok();
    assert.ok(c.texto.includes('Secretaría Uno · Vencen en 2 días hábiles (1)') && c.texto.includes('Secretaría Uno · Vencidos sin respuesta (2)')); ok();
    assert.ok(c.texto.includes('Departamento Dos · Vencidos sin respuesta (1)') && c.texto.includes('Sin dependencia asignada · Vencidos sin respuesta (1)')); ok();
    assert.ok(!c.texto.includes('Departamento Dos · Vencen')); ok(); // sin la parte vacía
    assert.ok(c.texto.includes('fecha límite 1 dic 2026; vencido hace 19 días hábiles (29 días calendario)')); ok();
    assert.ok(c.texto.includes('fecha límite 28 dic 2026; vencido hace 2 días hábiles (2 días calendario)')); ok();
    assert.ok(c.texto.indexOf('1 dic 2026; vencido') < c.texto.indexOf('28 dic 2026; vencido')); ok(); // del más antiguo al más reciente
    assert.ok(c.texto.indexOf('Departamento Dos') < c.texto.indexOf('Secretaría Uno') && c.texto.indexOf('Secretaría Uno') < c.texto.indexOf('Sin dependencia')); ok();
    assert.ok(c.texto.includes('solo a usted') && !c.texto.includes('A cada dependencia se le envió')); ok(); // dependencias apagadas
    assert.ok(c.texto.includes('Cada vencido se le informa una sola vez')); ok(); // texto del correo de antes del 72 (resumen false)
    assert.ok(c.html.includes('Vencidos sin respuesta') && c.html.includes('vencido hace 19 días hábiles')); ok();
    // Solo vencidos: otro asunto, también corto y sin tildes
    const sv = R.armarCopiaCi({ requerimientos: [], vencidos: [req('d28', '2026-12-28')], dependencias: deps, entes, sitio: '', hoy: '2026-12-30', aDependencias: false });
    assert.ok(sv.asunto === 'Copia: requerimientos vencidos sin respuesta' && /^[\x20-\x7e]+$/.test(sv.asunto)); ok();
    assert.ok(!sv.texto.includes('· Vencen en')); ok();
    // Solo vencidos: la introducción no dice «vencen dentro de 2 días hábiles (0)» (validación del PR #282)
    assert.ok(sv.texto.includes('le enviamos por dependencia los requerimientos de entes de control que ya se vencieron sin respuesta registrada (1), con los días') && !sv.texto.includes('(0)') && !sv.texto.includes('vencen dentro de')); ok();
    // Con las dos partes, la introducción cuenta las dos
    assert.ok(c.texto.includes('que vencen dentro de 2 días hábiles (1) y los que ya se vencieron sin respuesta registrada (4)')); ok();
    // Sin vencidos: el correo de antes del 69, sin cambios
    const sin = R.armarCopiaCi({ requerimientos: [req('ene4', '2027-01-04')], dependencias: deps, entes, sitio: '', hoy: '2026-12-30', aDependencias: false });
    assert.ok(sin.asunto === 'Copia: requerimientos que vencen en 2 dias habiles' && sin.texto.includes('Secretaría Uno (1)') && !/vencid/i.test(sin.texto)); ok();

    // El error de la restricción (69 sin ejecutar) se reconoce; otro error no
    assert.ok(R.faltaRestriccion69({ code: '23514', message: 'new row for relation "req_avisos" violates check constraint "req_avisos_tipo_check"' })); ok();
    assert.ok(!R.faltaRestriccion69(null) && !R.faltaRestriccion69({ code: '42501', message: 'permission denied' })); ok();

    // La función: lee desde desdeLectura; desde el 72 ya NO reserva los vencidos (van en cada resumen mientras sigan abiertos)
    const f = leer('supabase/functions/avisos-requerimientos/index.ts');
    assert.ok((f.match(/gte\('fecha_limite', desdeLectura\(hoy\)\)/g) || []).length === 2 && !/desdeFecha\(hoy\)/.test(f)); ok();
    assert.ok(!f.includes('filasDe(plan.copiaVencido') && !/reservar\([^)]*copia_ci_vencido/.test(f) && !f.includes('faltaRestriccion69(') && f.includes('const vencidos = plan.copiaVencido')); ok();

    // La tarea del 67 a las 8:00 a. m. de Colombia (13:00 UTC), de lunes a viernes, siempre creada apagada
    const codigo67 = leer('supabase/67_programar_avisos_requerimientos.sql').replace(/--.*$/gm, '');
    assert.ok((codigo67.match(/'0 13 \* \* 1-5'/g) || []).length === 2 && !/'5 12 \* \* 1-5'/.test(codigo67)); ok();

    // El script 69
    const s69 = leer('supabase/69_copia_ci_vencidos.sql');
    const codigo69 = s69.replace(/--.*$/gm, '');
    assert.ok(/check \(tipo in \('previo', 'vencido', 'copia_ci', 'copia_ci_vencido'\)\)/.test(codigo69)); ok();
    assert.ok(/^begin;$/m.test(s69) && /^commit;$/m.test(s69) && (s69.match(/^begin;$/gm) || []).length === 1); ok();
    assert.ok(!/\btruncate\b/i.test(s69) && !/hervin|@cali\.gov\.co/i.test(codigo69) && !/avisos_req_a_dependencias\s*=\s*true/.test(codigo69)); ok();
    const { EXCLUIDOS } = await import(pathToFileURL(path.join(RAIZ, 'scripts', 'generar-instalador.mjs')).href);
    assert.ok(!('69' in EXCLUIDOS) && leer('supabase/00_instalar_todo.sql').includes('69_copia_ci_vencidos.sql')); ok(); // va en el instalador
  }

  // --- 11. Número de ORFEO de entrada en cada fila (pedido de Erika del 29-dic-2026). Valores inventados.
  {
    // hist_key = vigencia|orfeo_entrada|radicacion_ente|organismo (supabase/12_operativo_desde_historico.sql:65)
    assert.ok(/h\.vigencia::text \|\| '\|' \|\| coalesce\(h\.orfeo_entrada, ''\) \|\| '\|' \|\| coalesce\(h\.radicacion_ente, ''\)/.test(leer('supabase/12_operativo_desde_historico.sql'))); ok();
    assert.strictEqual(R.orfeoDe('2026|202699990000000001|1060.99.00.26.0001|Secretaría Inventada'), 'ORFEO 202699990000000001'); ok();
    assert.strictEqual(R.orfeoDe('2026|correo electronico|1060.99|Secretaría Inventada'), 'ORFEO: sin número (correo electronico)'); ok();
    assert.strictEqual(R.orfeoDe('2026|  Correo   Electronico |x|y'), 'ORFEO: sin número (Correo Electronico)'); ok(); // espacios recortados
    assert.strictEqual(R.orfeoDe('2026|2026EE004812|x|y'), 'ORFEO 2026EE004812'); ok(); // con letras y dígitos: es número
    assert.strictEqual(R.orfeoDe(null), 'ORFEO: sin registrar'); ok(); // registrado a mano en la app
    assert.strictEqual(R.orfeoDe(undefined), 'ORFEO: sin registrar'); ok();
    assert.strictEqual(R.orfeoDe(''), 'ORFEO: sin registrar'); ok();
    assert.strictEqual(R.orfeoDe('2026||1060.99|Secretaría Inventada'), 'ORFEO: sin registrar'); ok(); // campo vacío
    assert.strictEqual(R.orfeoDe('2026|   |x|y'), 'ORFEO: sin registrar'); ok(); // solo espacios
    assert.strictEqual(R.orfeoDe('2026'), 'ORFEO: sin registrar'); ok(); // menos campos
    assert.strictEqual(R.orfeoDe('2026|202699990000000002'), 'ORFEO 202699990000000002'); ok(); // solo 2 campos
    const entes = new Map([[1, 'Contraloría Inventada']]);
    const deps = new Map([[10, { nombre: 'Secretaría Uno' }]]);
    const conOrfeo = req('o1', '2026-11-06', { radicado: '1060.99.00.26.0001', hist_key: '2026|202699990000000001|1060.99.00.26.0001|Secretaría Uno' });
    const conTexto = req('o2', '2026-11-03', { hist_key: '2026|correo <electronico>|x|Secretaría Uno' });
    const aMano = req('o3', '2026-11-06', { hist_key: null });
    // Copia a Control Interno: por vencer y vencidos
    const ci = R.armarCopiaCi({ requerimientos: [conOrfeo, aMano], vencidos: [conTexto], dependencias: deps, entes, sitio: '', hoy: '2026-11-04' });
    assert.ok(ci.texto.includes('- Contraloría Inventada, radicado 1060.99.00.26.0001, ORFEO 202699990000000001: Asunto inventado o1 (fecha límite 6 nov 2026)')); ok();
    assert.ok(ci.texto.includes(', ORFEO: sin registrar: Asunto inventado o3 (fecha límite 6 nov 2026)')); ok();
    assert.ok(ci.texto.includes(', ORFEO: sin número (correo <electronico>): Asunto inventado o2 (fecha límite 3 nov 2026; vencido hace 1 día hábil (1 día calendario))')); ok();
    assert.ok(ci.html.includes('ORFEO: sin número (correo &lt;electronico&gt;)') && !ci.html.includes('<electronico>')); ok(); // escapado
    assert.ok(/^[\x20-\x7e]+$/.test(ci.asunto)); ok(); // asunto sin cambio
    // Copia sin vencidos (correo de antes del 69) también lo lleva
    const ci0 = R.armarCopiaCi({ requerimientos: [conOrfeo], dependencias: deps, entes, sitio: '', hoy: '2026-11-04' });
    assert.ok(ci0.texto.includes('radicado 1060.99.00.26.0001, ORFEO 202699990000000001: ')); ok();
    // Correo de la dependencia (por coherencia)
    const c = R.armarCorreo({ dependencia: 'Secretaría Uno', titular: { nombre: 'Persona' }, sinTitular: false, previo: [conOrfeo], vencido: [conTexto],
      entes, sitio: '', hoy: '2026-11-04' });
    assert.ok(c.texto.includes('radicado 1060.99.00.26.0001, ORFEO 202699990000000001: Asunto inventado o1 (fecha límite 6 nov 2026)')); ok();
    assert.ok(c.texto.includes(', ORFEO: sin número (correo <electronico>): Asunto inventado o2')); ok();
    assert.strictEqual(c.asunto, 'Aviso de vencimiento de requerimientos'); ok();
    // La función pide hist_key a la base
    assert.ok(leer('supabase/functions/avisos-requerimientos/index.ts').includes("select('id, radicado, hist_key, asunto, fecha_limite, ente_id, dependencia_id, estado')")); ok();
  }

  // --- 12. La Secretaría Privada no va en la copia a Control Interno (decisión de Erika del 29-dic-2026 noche)
  {
    for (const nom of ['Oficina de la Secretaría Privada y Despacho del Alcalde', 'OFICINA DE LA SECRETARIA PRIVADA Y DESPACHO DEL ALCALDE',
      '  oficina de la secretaría   privada ', 'Secretaría Privada'])
      assert.strictEqual(R.excluidaDeCopiaCi(nom), true, nom), ok();
    for (const nom of ['Secretaría de Salud', 'Departamento Administrativo de Control Interno', 'Secretaría de Gobierno', '', null, undefined])
      assert.strictEqual(R.excluidaDeCopiaCi(nom), false, String(nom)), ok();
    // Validación del PR #283: con los 30 nombres de supabase/02_seed.sql:18-47 solo se excluye la Oficina Privada; un nombre
    // que diga solo «Privada» (sin «Secretaría») NO se excluye: ante la duda, Control Interno recibe la copia
    const seed = leer('supabase/02_seed.sql').split('\n').slice(17, 47).map(l => (l.match(/\('([^']+)'\)/) || [])[1]);
    assert.strictEqual(seed.filter(Boolean).length, 30); ok();
    assert.deepStrictEqual(seed.filter(R.excluidaDeCopiaCi), ['Oficina de la Secretaría Privada y Despacho del Alcalde']); ok();
    for (const nom of ['Privada', 'privada', 'Oficina Privada', 'Despacho del Alcalde'])
      assert.strictEqual(R.excluidaDeCopiaCi(nom), false, nom), ok();
    const deps = new Map([[10, { nombre: 'Secretaría Uno' }], [77, { nombre: 'Oficina de la Secretaría Privada y Despacho del Alcalde' }]]);
    const l = [req('p-prev', '2026-12-31', { dependencia_id: 77 }), req('p-venc', '2026-12-28', { dependencia_id: 77 }),
      req('u-prev', '2026-12-31'), req('u-venc', '2026-12-28'), req('s-venc', '2026-12-23', { dependencia_id: null })];
    const e = R.elegirAvisos({ hoy: '2026-12-29', requerimientos: l, enviados: new Set(), dependencias: deps });
    assert.deepStrictEqual(ids(e.copiaCi), ['u-prev']); ok(); // vence en 2 hábiles (30 y 31-dic): la Privada no
    assert.deepStrictEqual(ids(e.copiaCiVencido), ['s-venc', 'u-venc']); ok(); // vencidos: la Privada no; sin dependencia sí
    // Los avisos a las dependencias no cambian: la Privada sigue en previo y vencido
    assert.deepStrictEqual([ids(e.previo), ids(e.vencido)], [['p-prev', 'u-prev'], ['p-venc', 'u-venc']]); ok();
    // Sin mapa de dependencias (como antes) no se excluye nada
    const e0 = R.elegirAvisos({ hoy: '2026-12-29', requerimientos: l, enviados: new Set() });
    assert.deepStrictEqual(ids(e0.copiaCi), ['p-prev', 'u-prev']); ok();
    // La función le pasa el mapa de dependencias
    assert.ok(leer('supabase/functions/avisos-requerimientos/index.ts').includes('elegirAvisos({ hoy, requerimientos: reqs.data ?? [], enviados, dependencias: depN })')); ok();
  }

  // --- 13. «Ya respondidos» en la copia a Control Interno (pedido de Erika del 29-dic-2026 noche). Datos inventados.
  {
    const crypto = require('crypto');
    const HOY = '2026-12-30';
    const deps = new Map([[10, { nombre: 'Secretaría Uno' }], [20, { nombre: 'Departamento Dos' }],
      [77, { nombre: 'Oficina de la Secretaría Privada y Despacho del Alcalde' }]]);
    const entes = new Map([[1, 'Contraloría Inventada']]);
    // Desde cuándo: el último envío, o las 00:00 de Colombia del inicio de la ventana de vencidos
    assert.strictEqual(R.desdeRespondidos(HOY, null), '2026-12-01T05:00:00.000Z'); ok();
    assert.strictEqual(R.desdeRespondidos(HOY, ''), '2026-12-01T05:00:00.000Z'); ok();
    assert.strictEqual(R.desdeRespondidos(HOY, 'basura'), '2026-12-01T05:00:00.000Z'); ok();
    assert.strictEqual(R.desdeRespondidos(HOY, '2026-12-29T13:00:01.123456+00:00'), '2026-12-29T13:00:01.123Z'); ok();
    assert.strictEqual(R.msDe('2026-12-29T13:00:01.123456+00:00'), Date.UTC(2026, 11, 29, 13, 0, 1, 123)); ok();
    // Validación del PR #285: la lectura llega hasta la hora menos 5 minutos (transacciones aún sin terminar y reloj)
    assert.strictEqual(R.MARGEN_LECTURA_MS, 300000); ok();
    assert.strictEqual(R.marcaLectura(Date.UTC(2026, 11, 30, 13, 0, 0)), '2026-12-30T12:55:00.000Z'); ok();
    { const fi = leer('supabase/functions/avisos-requerimientos/index.ts');
      assert.ok(fi.includes('const marca = marcaLectura(Date.now());') && fi.includes(".order('created_at', { ascending: true }).order('id', { ascending: true }).limit(1000)")); ok();
      assert.ok(fi.includes(".order('id', { ascending: true }).range(desde, desde + 999)") && fi.includes('if ((h.data ?? []).length < 1000) break;')); ok(); }
    // La llave del histórico se arma igual que hist_key en 16_carga_excel.sql
    assert.ok(leer('supabase/16_carga_excel.sql').includes("h.vigencia::text || '|' || coalesce(h.orfeo_entrada, '') || '|' || coalesce(h.radicacion_ente, '') || '|' || h.organismo")); ok();
    assert.strictEqual(R.claveHistorico({ vigencia: 2026, orfeo_entrada: null, radicacion_ente: 'R1', organismo: 'Secretaría Uno' }), '2026||R1|Secretaría Uno'); ok();
    // Filas inventadas: cerrados en la app (auditoría UPDATE) y retirados por el Excel (auditoría DELETE + histórico)
    const fila = (id, fecha_limite, extra = {}) => ({ id, radicado: '2026EE9999' + id.length, asunto: 'Asunto inventado ' + id, fecha_limite,
      ente_id: 1, dependencia_id: 10, estado: 'cerrado', orfeo_salida: '202699990000000' + id.length, fecha_cierre: '2026-12-22',
      hist_key: '2026|ENT-' + id + '|R-' + id + '|Secretaría Uno', ...extra });
    const cierre = (aid, id, cuando) => ({ id: aid, registro_id: id, accion: 'UPDATE', created_at: cuando, payload: {},
      cambios: { estado: { de: 'abierto', a: 'cerrado' }, orfeo_salida: { de: null, a: 'x' } } });
    const borrado = (aid, p, cuando) => ({ id: aid, registro_id: p.id, accion: 'DELETE', created_at: cuando, payload: { ...p, estado: 'abierto', orfeo_salida: null, fecha_cierre: null }, cambios: {} });
    const hist = (id, extra = {}) => ({ vigencia: 2026, orfeo_entrada: 'ENT-' + id, radicacion_ente: 'R-' + id, organismo: 'Secretaría Uno',
      orfeo_respuesta: '202688880000000' + id.length, fecha_respuesta: '2026-12-26', oportunidad: 'A tiempo', ...extra });
    const actuales = new Map([
      ['app1', fila('app1', '2026-12-10')],                                   // respondido en la app, en la ventana
      ['viejo', fila('viejo', '2026-12-11')],                                  // cerrado ANTES del último envío: no sale
      ['nov', fila('nov', '2026-11-27')],                                      // fecha límite antes de la ventana: no sale
      ['fut', fila('fut', '2027-01-04')],                                      // aún no vence: no sale (ventana hasta hoy)
      ['priv', fila('priv', '2026-12-12', { dependencia_id: 77 })],            // Secretaría Privada: nunca
      ['vacio', fila('vacio', '2026-12-14', { orfeo_salida: '', dependencia_id: 20 })], // sin radicado de respuesta
      ['reab', fila('reab', '2026-12-15', { estado: 'abierto', orfeo_salida: null, fecha_cierre: null })], // se reabrió: no sale
      ['atras', fila('atras', '2026-12-16', { fecha_cierre: '2026-12-02' })]   // fecha de envío anterior, registrada hoy: SÍ sale
    ]);
    const ULT = '2026-12-29T13:00:00.000000+00:00';
    const aud = [
      cierre(1, 'viejo', '2026-12-29T12:59:59.999999+00:00'),
      cierre(2, 'app1', '2026-12-29T15:00:00.5+00:00'),
      cierre(3, 'nov', '2026-12-29T15:01:00+00:00'),
      cierre(4, 'fut', '2026-12-29T15:02:00+00:00'),
      cierre(5, 'priv', '2026-12-29T15:03:00+00:00'),
      cierre(6, 'vacio', '2026-12-29T15:04:00+00:00'),
      cierre(7, 'reab', '2026-12-29T15:05:00+00:00'),
      cierre(8, 'atras', '2026-12-29T15:06:00+00:00'),
      cierre(9, 'app1', '2026-12-29T15:07:00+00:00'),                          // repetido: una sola vez
      { id: 10, registro_id: 'app1', accion: 'UPDATE', created_at: '2026-12-29T15:08:00+00:00', payload: {}, cambios: { asunto: { de: 'a', a: 'b' } } }, // otro cambio
      borrado(11, fila('xl1', '2026-12-18', { estado: 'abierto' }), '2026-12-29T17:33:00+00:00'),         // retirado por el Excel, respondido
      borrado(12, fila('xl2', '2026-12-19', { estado: 'abierto' }), '2026-12-29T17:33:01+00:00'),         // retirado, histórico SIN respuesta
      borrado(13, fila('xl3', '2026-12-20', { estado: 'abierto', hist_key: null }), '2026-12-29T17:33:02+00:00'), // registrado a mano y borrado
      borrado(14, fila('xl4', '2026-12-21', { estado: 'abierto' }), '2026-12-29T17:33:03+00:00')          // respondido sin radicado en el Excel
    ];
    const historico = [hist('xl1'), hist('xl2', { oportunidad: 'Sin respuesta (vencida)', orfeo_respuesta: null, fecha_respuesta: null }),
      hist('xl4', { oportunidad: 'Respondida (sin fecha para medir)', orfeo_respuesta: null, fecha_respuesta: null })];
    const r = R.elegirRespondidos({ hoy: HOY, desde: R.desdeRespondidos(HOY, ULT), auditoria: aud, actuales, historico, dependencias: deps });
    assert.deepStrictEqual(r.map(x => x.id), ['app1', 'vacio', 'atras', 'xl1', 'xl4']); ok(); // de la fecha límite más antigua a la más reciente
    assert.deepStrictEqual(r.map(x => x.origen), ['app', 'app', 'app', 'excel', 'excel']); ok();
    assert.ok(!r.some(x => ['viejo', 'nov', 'fut', 'priv', 'reab', 'xl2', 'xl3'].includes(x.id))); ok();
    // Validación del PR #285: el BORRADO de un requerimiento que ya estaba cerrado (informado al cerrarse) no sale de nuevo
    // aunque el histórico lo tenga respondido (solo cuenta el retiro de un ABIERTO por la carga del Excel, 16_carga_excel.sql:86)
    assert.deepStrictEqual(R.elegirRespondidos({ hoy: HOY, desde: R.desdeRespondidos(HOY, ULT), actuales, historico, dependencias: deps,
      auditoria: [{ ...borrado(20, fila('xl1', '2026-12-18'), '2026-12-29T17:40:00+00:00'), payload: { ...fila('xl1', '2026-12-18'), estado: 'cerrado' } }] }), []); ok();
    // Una sola vez: con el último envío después de todo, ya no sale nada
    assert.deepStrictEqual(R.elegirRespondidos({ hoy: HOY, desde: R.desdeRespondidos(HOY, '2026-12-29T18:00:00+00:00'), auditoria: aud, actuales, historico, dependencias: deps }), []); ok();
    // Sin último envío: entran desde el inicio de la ventana (también 'viejo')
    assert.ok(R.elegirRespondidos({ hoy: HOY, desde: R.desdeRespondidos(HOY, null), auditoria: aud, actuales, historico, dependencias: deps }).some(x => x.id === 'viejo')); ok();
    // Sin mapa de dependencias la Privada no se reconoce (como en elegirAvisos); con él, nunca
    assert.ok(R.elegirRespondidos({ hoy: HOY, desde: R.desdeRespondidos(HOY, ULT), auditoria: aud, actuales, historico }).some(x => x.id === 'priv')); ok();
    // Texto de cada respondido
    assert.strictEqual(R.textoRespondido({ respuesta: '2026999900000004', fecha_respuesta: '2026-12-22' }), 'respondido el 22 dic 2026 con radicado de respuesta 2026999900000004'); ok();
    assert.strictEqual(R.textoRespondido({ respuesta: '  ', fecha_respuesta: '2026-12-22' }), 'respondido el 22 dic 2026, sin radicado de respuesta registrado'); ok();
    assert.strictEqual(R.textoRespondido({ respuesta: null, fecha_respuesta: null }), 'respondido (sin fecha de respuesta registrada), sin radicado de respuesta registrado'); ok();
    // planEnvio: con respondidos sale la copia aunque no haya por vencer ni vencidos; sin correo del enlace, no
    const vacio = { previo: [], vencido: [], copiaCi: [], copiaCiVencido: [], sinDependencia: [] };
    const pr = R.planEnvio({ elegidos: vacio, aDependencias: false, copiaCi: 'enlace.ci@cali.gov.co', respondidos: r });
    assert.deepStrictEqual([pr.copiaRespondidos.length, pr.nota], [5, '']); ok();
    assert.strictEqual(R.planEnvio({ elegidos: vacio, aDependencias: false, copiaCi: '', respondidos: r }).copiaRespondidos.length, 0); ok();
    assert.ok(/exactamente 2 días hábiles/.test(R.planEnvio({ elegidos: vacio, aDependencias: false, copiaCi: 'enlace.ci@cali.gov.co' }).nota)); ok();
    // El correo con solo respondidos
    const soloR = R.armarCopiaCi({ requerimientos: [], vencidos: [], respondidos: r, dependencias: deps, entes, sitio: '', hoy: HOY, aDependencias: false });
    assert.strictEqual(soloR.asunto, 'Copia: requerimientos respondidos'); ok();
    assert.strictEqual(soloR.n, 5); ok();
    assert.ok(soloR.texto.includes('Secretaría Uno · Ya respondidos (4)') && soloR.texto.includes('Departamento Dos · Ya respondidos (1)')); ok();
    assert.ok(soloR.texto.includes('- Contraloría Inventada, radicado 2026EE99994, ORFEO ENT-app1: Asunto inventado app1 (fecha límite 10 dic 2026; respondido el 22 dic 2026 con radicado de respuesta 2026999900000004)')); ok();
    assert.ok(soloR.texto.includes('Asunto inventado vacio (fecha límite 14 dic 2026; respondido el 22 dic 2026, sin radicado de respuesta registrado)')); ok();
    assert.ok(soloR.texto.includes('Asunto inventado xl1 (fecha límite 18 dic 2026; respondido el 26 dic 2026 con radicado de respuesta 2026888800000003)')); ok();
    assert.ok(soloR.texto.includes('Asunto inventado atras (fecha límite 16 dic 2026; respondido el 2 dic 2026 con radicado de respuesta')); ok();
    assert.ok(soloR.texto.includes('los requerimientos de entes de control: los que ya tienen respuesta, con su radicado de respuesta (5). Cada caso se le informa una sola vez.')); ok();
    assert.ok(!soloR.texto.includes('(0)') && !soloR.texto.includes('vencen dentro de') && soloR.texto.includes('solo a usted')); ok();
    assert.ok(!soloR.texto.includes('Privada')); ok();
    assert.ok(soloR.html.includes('Ya respondidos (4)') && soloR.html.includes('con radicado de respuesta 2026999900000004')); ok();
    // Con las tres partes
    const tres = R.armarCopiaCi({ requerimientos: [req('ene4', '2027-01-04')], vencidos: [req('d28', '2026-12-28')], respondidos: r.slice(0, 1),
      dependencias: deps, entes, sitio: '', hoy: HOY, aDependencias: false });
    assert.strictEqual(tres.asunto, 'Copia: requerimientos por vencer, vencidos y respondidos'); ok();
    assert.ok(tres.texto.includes('los que vencen dentro de 2 días hábiles (1); los que ya se vencieron sin respuesta registrada (1), con los días que lleva vencido cada uno; y los que ya tienen respuesta, con su radicado de respuesta (1).')); ok();
    const ixV = tres.texto.indexOf('Secretaría Uno · Vencen en'), ixX = tres.texto.indexOf('Secretaría Uno · Vencidos sin respuesta'), ixR = tres.texto.indexOf('Secretaría Uno · Ya respondidos');
    assert.ok(ixV > 0 && ixV < ixX && ixX < ixR); ok(); // por vencer, vencidos y respondidos, en ese orden
    const dos = R.armarCopiaCi({ requerimientos: [], vencidos: [req('d28', '2026-12-28')], respondidos: r.slice(0, 1), dependencias: deps, entes, sitio: '', hoy: HOY });
    assert.strictEqual(dos.asunto, 'Copia: requerimientos vencidos y respondidos'); ok();
    const pv = R.armarCopiaCi({ requerimientos: [req('ene4', '2027-01-04')], respondidos: r.slice(0, 1), dependencias: deps, entes, sitio: '', hoy: HOY });
    assert.ok(pv.asunto === 'Copia: requerimientos por vencer y respondidos' && pv.texto.includes('Secretaría Uno · Vencen en 2 días hábiles (1)')); ok();
    for (const a of [soloR.asunto, tres.asunto, dos.asunto, pv.asunto])
      assert.ok(/^[\x20-\x7e]+$/.test(a) && a.length < 75, a), ok(); // sin tildes y corto (denomailer)
    // Sin respondidos, el correo es EXACTAMENTE el de main 727771d (huellas de asunto, texto, html y n calculadas con la versión anterior)
    const r2 = (id, fecha_limite, extra = {}) => ({ id, radicado: '2026EE00' + id.length, asunto: 'Asunto inventado ' + id, fecha_limite, ente_id: 1,
      dependencia_id: 10, estado: 'abierto', hist_key: '2026|2026999900000000' + id.length + '|x|Secretaría Uno', ...extra });
    const casos = [
      [{ requerimientos: [r2('ene4', '2027-01-04')], dependencias: deps, entes, sitio: 'https://ejemplo.test/v3/', hoy: HOY, aDependencias: false },
        '5159d3860637a8bec39e95412db7ab836f9e99951bd459e727ea4b64768d97dc'],
      [{ requerimientos: [r2('ene4', '2027-01-04')], vencidos: [r2('d28', '2026-12-28'), r2('dos', '2026-12-22', { dependencia_id: 20 }), r2('s', '2026-12-15', { dependencia_id: null })],
        dependencias: deps, entes, sitio: '', hoy: HOY, aDependencias: false }, '753ab42aa1afe57963b0952dce02f2b08380547560d5223e423dbe2ee25d2d17'],
      [{ requerimientos: [], vencidos: [r2('d28', '2026-12-28')], dependencias: deps, entes, sitio: '', hoy: HOY, aDependencias: true },
        '6cb91e9dcfd4b3d3932d405f0cb38014e48b5a400c4e0806807dc7344f108df2']
    ];
    const huella = x => crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
    for (const [c, h] of casos) {
      assert.strictEqual(huella(R.armarCopiaCi(c)), h); ok();
      assert.strictEqual(huella(R.armarCopiaCi({ ...c, respondidos: [] })), h); ok();
    }
    // La función: lee la auditoría desde el último envío (leído ANTES de actualizarlo), la respuesta lo cuenta y no avanza si falla
    const f = leer('supabase/functions/avisos-requerimientos/index.ts');
    // Script 72: la configuración se lee con las 5 columnas y, si falta la del 68 o la del 72, sin ella
    assert.ok(f.includes("const columnas = ['avisos_req_activo', 'avisos_req_copia_ci', 'avisos_req_ultimo', 'avisos_req_a_dependencias', 'avisos_req_ultimo_resumen'];")); ok();
    assert.ok(f.includes("from('config').select(columnas.join(', ')).eq('id', 1)") && f.includes('faltaColumna68(eCfg)') && f.includes('faltaColumna72(eCfg)')); ok();
    assert.ok(f.includes('desdeRespondidos(hoy, cfg?.avisos_req_ultimo ?? null)') && f.indexOf('desdeRespondidos(hoy,') < f.indexOf("from('config').update(")); ok();
    assert.ok(f.includes(".eq('tabla', 'requerimientos').in('accion', ['UPDATE', 'DELETE']).gt('created_at', desdeResp).lte('created_at', marca)")); ok();
    assert.ok(f.includes("select('id, radicado, hist_key, asunto, fecha_limite, ente_id, dependencia_id, estado, orfeo_salida, fecha_cierre')")); ok();
    assert.ok(f.includes('copia_ci_respondidos: copiaCi ? respondidos.length : 0') && f.includes('resultado.copiaCiRespondidos = respondidosCi.length')); ok();
    assert.ok(f.includes('...(avanzarUltimo ? { avisos_req_ultimo: marcaUltimo } : {})') && f.includes('if (respondidosCi.length) avanzarUltimo = false;')); ok();
    assert.ok(f.includes('respondidos: respondidosCi, dependencias: depN')); ok();
  }

  // --- 13. Script 72 (decisión de Erika del 30-dic-2026): resumen a Control Interno CADA 5 DÍAS. Valores inventados.
  {
    // ¿Toca el resumen? Sin resumen anterior: sí. Con resumen anterior: a los 5 días calendario o después
    assert.strictEqual(R.DIAS_RESUMEN, 5); ok();
    for (const v of [null, undefined, '', 'basura', '2026-13-45'])
      assert.strictEqual(R.esDiaResumen('2026-12-30', v), true, String(v)), ok();
    assert.strictEqual(R.esDiaResumen('2026-12-30', '2026-12-30'), false); ok(); // nunca dos el mismo día
    assert.strictEqual(R.esDiaResumen('2027-01-01', '2026-12-28'), false); ok(); // 4 días
    assert.strictEqual(R.esDiaResumen('2027-01-02', '2026-12-28'), true); ok(); // 5 días exactos
    assert.strictEqual(R.esDiaResumen('2027-01-04', '2026-12-28'), true); ok(); // ya pasaron (no hubo tarea el fin de semana)
    assert.strictEqual(R.esDiaResumen('2026-12-30T08:00:00', '2026-12-25T23:59:59+00:00'), true); ok(); // se toma solo la fecha
    // Próximo resumen: el 5.º día; si no es hábil, el siguiente día hábil (festivos de Colombia)
    assert.strictEqual(R.proximoResumen('2026-12-30', '2026-12-30'), '2027-01-04'); ok(); // 4-ene: el 1-ene festivo y el fin de semana no
    assert.strictEqual(R.proximoResumen('2026-12-02', '2026-12-02'), '2026-12-07'); ok(); // lunes 7 (hábil)
    assert.strictEqual(R.proximoResumen('2026-12-03', '2026-12-03'), '2026-12-09'); ok(); // 5.º = 8-dic, festivo → 9-dic
    assert.strictEqual(R.proximoResumen('2026-12-30', ''), '2026-12-30'); ok(); // sin resumen anterior: hoy
    assert.strictEqual(R.proximoResumen('2027-01-09', '2026-12-28'), '2027-01-12'); ok(); // sábado; el lunes 11 es festivo (Reyes, Ley 51 de 1983) → martes 12
    // Recorrido de 6 años: el próximo siempre es hábil, nunca antes de hoy y nunca antes de los 5 días
    for (let d = new Date(Date.UTC(2025, 0, 1)); d.getUTCFullYear() <= 2030; d.setUTCDate(d.getUTCDate() + 1)) {
      const h = d.toISOString().slice(0, 10), p = R.proximoResumen(h, h);
      assert.ok(R.esHabil(p) && p >= R.masDias(h, 5) && R.esDiaResumen(p, h) && p <= R.masDias(h, 12), h + ' → ' + p);
    }
    ok();
    // Error de la columna del 72 sin ejecutar
    assert.ok(R.faltaColumna72({ code: '42703', message: 'column config.avisos_req_ultimo_resumen does not exist' })); ok();
    assert.ok(!R.faltaColumna72({ code: '42703', message: 'column config.avisos_req_a_dependencias does not exist' }) && !R.faltaColumna72(null)); ok();
    // Inicio de los respondidos: el menor entre la ventana de hoy y la del resumen anterior
    assert.strictEqual(R.inicioRespondidos('2027-01-04', '2026-12-30'), '2026-12-01'); ok();
    assert.strictEqual(R.inicioRespondidos('2027-01-04', ''), '2026-12-28'); ok();
    assert.strictEqual(R.inicioRespondidos('2026-12-30', '2026-12-25'), '2026-12-01'); ok();
    // Un vencido del 15-dic que salió en el resumen del 30-dic y se respondió el 31-dic sale en el resumen del 4-ene
    const deps = new Map([[10, { nombre: 'Secretaría Uno' }], [99, { nombre: 'Oficina de la Secretaría Privada y Despacho del Alcalde' }]]);
    const aud = [{ id: 1, registro_id: 'v15', accion: 'UPDATE', cambios: { estado: { de: 'abierto', a: 'cerrado' } }, created_at: '2026-12-31T15:00:00+00:00' },
      { id: 2, registro_id: 'priv', accion: 'UPDATE', cambios: { estado: { de: 'abierto', a: 'cerrado' } }, created_at: '2026-12-31T15:01:00+00:00' }];
    const act = new Map([['v15', { ...req('v15', '2026-12-15'), estado: 'cerrado', orfeo_salida: '2026999911112222', fecha_cierre: '2026-12-31' }],
      ['priv', { ...req('priv', '2026-12-16', { dependencia_id: 99 }), estado: 'cerrado', orfeo_salida: '2026999933334444', fecha_cierre: '2026-12-31' }]]);
    const base = { hoy: '2027-01-04', desde: '2026-12-30T13:00:00.000Z', auditoria: aud, actuales: act, historico: [], dependencias: deps };
    assert.deepStrictEqual(R.elegirRespondidos({ ...base, inicio: R.inicioRespondidos('2027-01-04', '2026-12-30') }).map(x => x.id), ['v15']); ok(); // la Privada no
    assert.deepStrictEqual(R.elegirRespondidos(base).map(x => x.id), []); ok(); // sin el inicio del 72 se perdería
    // Un respondido ya informado en el resumen anterior no se repite: la auditoría se lee desde el último resumen
    assert.deepStrictEqual(R.elegirRespondidos({ ...base, desde: '2026-12-31T15:00:00.000Z', inicio: '2026-12-01' }).map(x => x.id), []); ok();

    // planEnvio: sin resumen, solo lo de 2 días hábiles; con resumen, también vencidos y respondidos
    const L = [req('ene4', '2027-01-04'), req('d28', '2026-12-28'), req('d01', '2026-12-01'), req('priv', '2026-12-22', { dependencia_id: 99 })];
    const el = R.elegirAvisos({ hoy: '2026-12-30', requerimientos: L, enviados: new Set(), dependencias: deps });
    assert.deepStrictEqual(ids(el.copiaCiVencido), ['d01', 'd28']); ok(); // la Privada nunca
    const resp = [{ ...req('x', '2026-12-10'), respuesta: '2026', fecha_respuesta: '2026-12-29' }];
    const no = R.planEnvio({ elegidos: el, aDependencias: false, copiaCi: 'enlace.ci@cali.gov.co', respondidos: resp, resumen: false });
    assert.deepStrictEqual([ids(no.copia), no.copiaVencido.length, no.copiaRespondidos.length, no.nota], [['ene4'], 0, 0, '']); ok();
    const si = R.planEnvio({ elegidos: el, aDependencias: false, copiaCi: 'enlace.ci@cali.gov.co', respondidos: resp, resumen: true });
    assert.deepStrictEqual([ids(si.copia), ids(si.copiaVencido), si.copiaRespondidos.length], [['ene4'], ['d01', 'd28'], 1]); ok();
    const soloResumen = R.planEnvio({ elegidos: R.elegirAvisos({ hoy: '2026-12-30', requerimientos: [req('d28', '2026-12-28')], enviados: new Set() }),
      aDependencias: false, copiaCi: 'enlace.ci@cali.gov.co', resumen: false });
    assert.ok(soloResumen.copiaVencido.length === 0 && /no toca el resumen/.test(soloResumen.nota)); ok();

    // El correo del resumen
    const entes = new Map([[1, 'Contraloría Inventada']]);
    const comun = { dependencias: deps, entes, sitio: 'https://ejemplo.test/v3/', hoy: '2026-12-30', aDependencias: false, resumen: true, proximo: '2027-01-04' };
    const ambos = R.armarCopiaCi({ ...comun, requerimientos: [req('ene4', '2027-01-04')], vencidos: [req('d28', '2026-12-28'), req('d01', '2026-12-01')], respondidos: resp });
    assert.strictEqual(ambos.asunto, 'Resumen cada 5 dias: requerimientos por vencer, vencidos y respondidos'); ok(); // un solo correo con todo
    assert.strictEqual(ambos.n, 4); ok();
    assert.ok(ambos.texto.includes('Este es el resumen que la aplicación le envía cada 5 días, con corte al 30 dic 2026')); ok();
    assert.ok(ambos.texto.includes('vencidos que siguen sin respuesta registrada (2)') && ambos.texto.includes('aparecen en cada resumen mientras no tengan respuesta')); ok();
    assert.ok(ambos.texto.includes('se respondieron desde el resumen anterior (1)') && ambos.texto.includes('los que vencen dentro de 2 días hábiles (1)')); ok();
    assert.ok(ambos.texto.includes('El próximo resumen saldrá el 4 ene 2027.')); ok();
    assert.ok(ambos.texto.includes('Secretaría Uno · Vencen en 2 días hábiles (1)') && ambos.texto.includes('Secretaría Uno · Vencidos sin respuesta (2)') && ambos.texto.includes('Secretaría Uno · Ya respondidos (1)')); ok();
    const filasResumen = ambos.texto.split('\n').filter(l => l.startsWith('- '));
    assert.ok(filasResumen.length === 4 && filasResumen.every(l => / ORFEO[ :]/.test(l))); ok(); // ORFEO en cada fila
    assert.ok(ambos.texto.indexOf('1 dic 2026; vencido') < ambos.texto.indexOf('28 dic 2026; vencido')); ok();
    assert.ok(ambos.texto.includes('solo a usted') && !ambos.texto.includes('Cada vencido se le informa una sola vez') && !ambos.texto.includes('Privada')); ok();
    const sinResp = R.armarCopiaCi({ ...comun, requerimientos: [], vencidos: [req('d28', '2026-12-28')], respondidos: [] });
    assert.ok(sinResp.asunto === 'Resumen cada 5 dias: requerimientos vencidos' && sinResp.texto.includes('Desde el resumen anterior no se registraron respuestas')); ok();
    const sinVenc = R.armarCopiaCi({ ...comun, requerimientos: [], vencidos: [], respondidos: resp });
    assert.ok(sinVenc.asunto === 'Resumen cada 5 dias: requerimientos respondidos' && sinVenc.texto.includes('No hay requerimientos vencidos sin respuesta')); ok();
    // Día de resumen pero solo hay de 2 días hábiles: el correo de antes (no es resumen)
    const solo2 = R.armarCopiaCi({ ...comun, requerimientos: [req('ene4', '2027-01-04')], vencidos: [], respondidos: [] });
    assert.strictEqual(solo2.asunto, 'Copia: requerimientos que vencen en 2 dias habiles'); ok();
    // resumen false: el mismo correo de antes del 72 (las huellas de la sección 12 lo comprueban también)
    assert.strictEqual(R.armarCopiaCi({ ...comun, resumen: false, requerimientos: [], vencidos: [req('d28', '2026-12-28')] }).asunto, 'Copia: requerimientos vencidos sin respuesta'); ok();

    // ASUNTOS SOLO ASCII (incidente del 30-dic-2026): todas las combinaciones de partes, con y sin resumen, y el de las dependencias
    assert.ok(R.asuntoAscii('Copia: requerimientos que vencen en 2 dias habiles')); ok();
    for (const malo of ['Copia: días hábiles', 'Resumen · vencidos', '', null, 'tab\taqui', 'ñ'])
      assert.strictEqual(R.asuntoAscii(malo), false, String(malo)), ok();
    const asuntos = [];
    for (const resumen of [false, true])
      for (const a of [0, 1]) for (const v of [0, 1]) for (const rr of [0, 1]) {
        if (!a && !v && !rr) continue;
        asuntos.push(R.armarCopiaCi({ ...comun, resumen, requerimientos: a ? [req('ene4', '2027-01-04')] : [], vencidos: v ? [req('d28', '2026-12-28')] : [], respondidos: rr ? resp : [] }).asunto);
      }
    asuntos.push(R.armarCorreo({ dependencia: 'Secretaría Uno', titular: null, sinTitular: true, previo: [req('ene4', '2027-01-04')], vencido: [], entes, sitio: '', hoy: '2026-12-30' }).asunto);
    for (const a of asuntos) assert.ok(R.asuntoAscii(a) && a.length <= 75, 'asunto no ASCII o largo: ' + a), ok();
    assert.ok(new Set(asuntos).size >= 8); ok(); // se probaron asuntos distintos

    // La función usa las reglas del 72
    const f = leer('supabase/functions/avisos-requerimientos/index.ts');
    assert.ok(f.includes('const esResumen = columna72 && esDiaResumen(hoy, ultimoResumen);')); ok();
    assert.ok(f.includes('if (esResumen || vistaPrevia) try {') && f.includes('inicio: inicioRespondidos(hoy, ultimoResumen)')); ok();
    assert.ok(f.includes('resumen: esResumen, proximo: proximoTrasEnviar') && f.includes('...(resumenEnviado ? { avisos_req_ultimo_resumen: hoy } : {})')); ok();
    assert.ok(f.includes('resumenEnviado = esResumen && (vencidos.length > 0 || respondidosCi.length > 0);')); ok();
    assert.ok(f.includes('let avanzarUltimo = esResumen && !!copiaCi && !errorRespondidos')); ok();
    assert.ok(f.includes('dia_resumen: columna72 && esResumen && debeCorrer(hoy), proximo_resumen: proximo')); ok();
  }

  console.log(`OK: ${n} verificaciones del aviso de vencimiento de requerimientos`);
})().catch(e => {
  console.error(e);
  process.exit(1);
});
