// GUION de la demostración para DATIC (11-dic-2026) · Control de Entes 3.0 en variante de demostración (datos ficticios).
// Traducción frase a frase de docs/datic/demo/GUION_DEMO_DATIC_FINAL.md (§3). Cada frase: [voz, acción, número del guion].
// La voz es la del guion, sin cambios; las cifras de las láminas son SOLO las del guion, con su fuente en el pie.
// Los selectores están verificados contra el código de la 3.0 en docs/datic/demo/CONSTRUCCION_DEMO_DATIC.md §4.
// Cuentas ficticias de la variante demo (frontend/src/datos/demo/index.ts:47-96; contraseña «demo», código 123456).
var ADMIN = 'admin.demo@cali.gov.co';
var DESPACHO = 'despacho.demo@cali.gov.co';
var CI = 'control.interno.demo@cali.gov.co';
var ENLACE = 'enlace.demo@cali.gov.co';
// Datos ficticios que se escriben en vivo (no coinciden con la semilla: sus radicados llevan 6 cifras, requerimientos-semilla.ts:36)
var RAD = '2026EE1201001';
var ORFEO = '20264143019912001';
var PLAN = 'Actuación especial'; // plan pm-demo-3 de la semilla (frontend/src/datos/demo/planes-semilla.ts:244-262)
var H1 = '#ac-h-pm-demo-3-1-'; // campos de la ventana «Análisis de causa» del hallazgo 1 (Formulacion.tsx:318, :382, :393)

// Pequeños armadores de láminas (estilos en datic.css)
var L = {
  cab: function (k, h, lead) { return '<div class="k">' + k + '</div><h3>' + h + '</h3>' + (lead ? '<p class="lead">' + lead + '</p>' : ''); },
  tj: function (ic, b, s, cl) { return '<div class="tj it ' + (cl || '') + '"><i class="fa-solid ' + ic + '"></i><b>' + b + '</b><span>' + s + '</span></div>'; },
  fuente: function (t) { return '<div class="fuente">Fuente: ' + t + '</div>'; },
  bar: function (et, w, v, cl) { return '<div class="bar it ' + (cl || '') + '" style="--w:' + w + '%"><span>' + et + '</span><div class="pista"><i></i></div><span class="v">' + v + '</span></div>'; }
};
var fmtFecha = function (iso) {
  var m = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  var p = String(iso || '').split('-'); return p.length === 3 ? +p[2] + ' de ' + m[+p[1] - 1] + ' de ' + p[0] : '';
};

window.TG_GUION = [
  // ===== CAPÍTULO 0 · APERTURA (0:00-0:35) =====
  { t: 'Control de Entes 3.0', rol: ADMIN, ir: '/mando', apertura: true, abajo: true, sinCapitulo: true, frases: [
    ['Esto es Control de Entes, versión tres punto cero, en uso hoy en la Alcaldía de Santiago de Cali.', async function (a) {
      await a.revelar(); a.rotulo('Centro de mando', 'Super administrador');
    }, '0.1'],
    // M1: botón real «Reproducir» del Centro de mando (PantallaMando.tsx:323-324)
    ['Así evolucionó el cumplimiento de las dependencias, mes a mes.', async function (a) {
      await a.clic(/^Reproducir$/); await a.espera(5000); await a.detener();
    }, '0.2'],
    ['Todo lo que verán usa datos y cuentas de ejemplo. Ningún nombre ni radicado es real.', async function (a) {
      a.rotulo('Datos de ejemplo', 'Demostración');
      await a.marca(/^Versión de demostración con datos de ejemplo\.$/, { sel: 'b', padre: 1 });
    }, '0.3']
  ] },

  // ===== CAPÍTULO 1 · QUÉ RESUELVE Y QUIÉN LA USA (0:35-1:40) =====
  { t: 'Qué resuelve y quién la usa', rol: ADMIN, ir: '/mando', frases: [
    ['Sirve para responder a tiempo a los organismos de control y cumplir los planes de mejoramiento.', async function (a) {
      await a.lamina(L.cab('Qué resuelve', 'Responder <em>a tiempo</em>, con evidencia') +
        '<div class="g2">' +
        L.tj('fa-file-lines', 'Requerimientos de los organismos de control', 'Cada oficio con responsable, plazo en días hábiles y respuesta con soporte.') +
        L.tj('fa-list-check', 'Planes de mejoramiento', 'Hallazgos, análisis de causa, acciones, avances y seguimiento de Control Interno.') +
        '</div>' + L.fuente('docs/datic/RESUMEN_EJECUTIVO.md:7-9'), { vidrio: true });
      await a.verTodo(500);
    }, '1.1'],
    ['Contraloría, Procuraduría, Personería y Defensoría, con plazos que no se pueden perder.', async function (a) {
      await a.lamina(L.cab('A quién se responde', 'Organismos de control') + '<div class="g4">' +
        L.tj('fa-landmark', 'Contraloría', 'Control fiscal') + L.tj('fa-scale-balanced', 'Procuraduría', 'Control disciplinario') +
        L.tj('fa-building-columns', 'Personería', 'Control disciplinario') + L.tj('fa-shield-heart', 'Defensoría', 'Derechos humanos') +
        '</div>' + L.fuente('docs/datic/PRESENTACION_DATIC.md:22'), { vidrio: true });
      await a.verTodo(450);
    }, '1.2'],
    ['Antes, Control Interno llevaba un Excel de control y hacía seguimiento cada quince días o cada mes.', async function (a) {
      await a.lamina(L.cab('Antes y ahora', 'De un Excel a un solo lugar') + '<div class="vs">' +
        '<div class="tj it"><i class="fa-solid fa-table"></i><b>Antes</b><span>Control Interno llevaba un Excel de control y hacía seguimiento cada quince días o cada mes.</span></div>' +
        '<div class="flecha it"><i class="fa-solid fa-arrow-right"></i></div>' +
        '<div class="tj oro it"><i class="fa-solid fa-satellite-dish"></i><b>Ahora</b><div class="chips">' +
        '<span class="chip">Responsable</span><span class="chip">Plazo</span><span class="chip">Semáforo</span><span class="chip">Soporte</span><span class="chip">Auditoría</span>' +
        '</div></div></div>' + L.fuente('PRESENTACION_DATIC.md:31-32 (según Erika) · RESUMEN_EJECUTIVO.md:11-12'), { vidrio: true });
      a.ver(0);
    }, '1.3'],
    ['Ahora cada caso tiene responsable, plazo, semáforo, soporte y auditoría, en un solo lugar.', async function (a) {
      a.ver(1); await a.espera(500); a.ver(2);
    }, '1.4'],
    ['Hay cinco perfiles. El Super administrador tiene el menú completo.', async function (a) {
      await a.lamina(null); a.rotulo('Super administrador', 'Perfil');
      await a.marca(null, { sel: 'aside nav' });
    }, '1.5']
  ] },
  // M2: cambio de perfil sin recargar (motor: «Salir» y entrar con la cuenta ficticia); el menú se reduce (dominio/menu.ts:26-81)
  { t: 'Con los ojos del enlace', perfil: 'Enlace de Salud', perfilSub: 'Ejemplo: Secretaría de Salud', rol: ENLACE, ir: '/dependencia', frases: [
    ['Miren el mismo sistema con los ojos del enlace de la Secretaría de Salud.', async function (a) {
      await a.marca(null, { sel: 'aside nav' });
    }, '1.6'],
    ['Solo ve su dependencia. Y eso no lo decide la pantalla: lo decide la base de datos.', async function (a) {
      await a.marca(/^Secretaría de Salud/, { sel: 'main h2' });
      a.rotulo('Permisos en la base de datos', 'Seguridad');
    }, '1.7']
  ] },

  // ===== CAPÍTULO 2 · UN REQUERIMIENTO DE PUNTA A PUNTA (1:40-3:20) =====
  { t: 'Un requerimiento de punta a punta', rol: ENLACE, ir: '/requerimientos', rotulo: ['Paso 1', 'Registrar'], frases: [
    ['Llega un oficio de un organismo de control. El enlace lo registra.', async function (a) {
      await a.clic(/^Nuevo$/);
      await a.escribir('#nrRad', RAD);
      await a.elegir('#nrEnte', /^Contraloría General de Santiago de Cali$/);
      await a.escribir('#nrAsu', 'Solicitud de información sobre contratos de prestación de servicios (EJEMPLO)');
    }, '2.1'],
    ['Radicado el primero de diciembre, con quince días hábiles para responder.', async function (a) {
      await a.fijar('#nrFr', '2026-12-01');
      await a.escribir('#nrTe', '15');
    }, '2.2'],
    // M3: la fecha límite la calcula la app (sumarHabiles, dominio/dias-habiles.ts:75-83; 8-dic festivo fijo, :31-38).
    // El rótulo muestra lo que calculó la app, no una cifra escrita a mano (con el código real da 2026-12-23).
    ['La fecha límite se calcula sola: sin fines de semana y sin el festivo del ocho de diciembre.', async function (a) {
      await a.espera(300);
      await a.marca(/^Fecha límite de respuesta$/, { sel: 'label', padre: 1 });
      var f = fmtFecha(a.valor('#nrFl')); if (f) a.rotulo(f, 'Fecha límite calculada');
    }, '2.3'],
    ['Cada caso entra al semáforo, por ente de control, con sus próximos vencimientos.', async function (a) {
      await a.clic(/^Guardar$/); a.rotulo(null);
      await a.navegar(/^Tablero y métricas$/, '/tablero');
      await a.marca(/^Semáforo por ente de control$/, { sel: 'h3', caja: true }); await a.espera(1800);
      await a.marca(/^Próximos vencimientos$/, { sel: 'h3', caja: true });
    }, '2.4'],
    ['Para cerrarlo se exige el radicado de salida de Orfeo y el PDF de soporte.', async function (a) {
      a.rotulo('Cerrar con evidencia', 'Paso 2');
      await a.navegar(/^Cargar respuesta ORFEO$/, '/carga');
      await a.elegir('#cSel', new RegExp('^' + RAD + ' '));
      await a.escribir('#cOrfeo', ORFEO);
      await a.marca(/^Soporte PDF$/, { sel: 'label', padre: 1 });
    }, '2.5'],
    // M4: PDF ficticio adjuntado por el motor; la app calcula la huella SHA-256 y avisa «… cerrado · huella …» (PantallaCarga.tsx:73)
    ['Del PDF se calcula su huella digital: si alguien lo cambia después, se nota.', async function (a) {
      await a.marca(/huella SHA-256/, { sel: '.hint' }); await a.espera(900);
      await a.soltar('#cFile', 'soporte-ejemplo.pdf');
      await a.clic(/^Guardar y marcar en verde$/);
      a.rotulo('Huella SHA-256 del PDF', 'Cierre');
      await a.marca(/cerrado · huella/, { sel: '.toast' });
    }, '2.6']
  ] },
  { t: 'Alertas y escalamiento', perfil: 'Control Interno', perfilSub: 'Vigila y escala', rol: CI, ir: '/alertas', frases: [
    ['Si algo se atrasa, Control Interno lo ve en Alertas y lo escala.', async function (a) {
      await a.marca(/^Registrar escalamiento/, { sel: 'button' });
    }, '2.7']
  ] },

  // ===== CAPÍTULO 3 · PLANES DE MEJORAMIENTO, PERFIL POR PERFIL (3:20-5:20) =====
  { t: 'Planes de mejoramiento', perfil: 'Enlace de Salud', perfilSub: 'Formula su plan', rol: ENLACE, ir: '/planes',
    cortina: ['Planes de mejoramiento', 'Enlace de Salud', 'Formula la dependencia; Control Interno hace seguimiento'], frases: [
    ['El plan de mejoramiento es de la dependencia. Control Interno hace seguimiento.', async function (a) {
      await a.lamina('<div class="frase">El plan es de la <em>dependencia</em>.<small>Control Interno hace seguimiento: revisa y valida, no formula.</small></div>' +
        L.fuente('supabase/40_suscribir_y_autovalidacion.sql:153, :208'), { vidrio: true });
    }, '3.1'],
    ['El enlace ve lo que le toca hacer y formula el hallazgo uno.', async function (a) {
      await a.lamina(null); a.rotulo('Enlace de Salud', 'Perfil');
      await a.marca(/^Lo que le toca hacer$/, { sel: 'h3', caja: true }); await a.espera(1400);
      await a.clic(/^Formular hallazgo 1 de Actuación especial/);
    }, '3.2'],
    ['Analiza la causa con los cinco porqués y escribe la causa raíz.', async function (a) {
      await a.clic(/^Análisis de causa$/);
      await a.elegir(H1 + 'metodo', /^5 porqués$/);
      await a.escribir(H1 + 'raiz', 'No existe un control del término de publicación de los informes de supervisión');
      await a.clic(/^Guardar$/);
    }, '3.3'],
    ['Agrega su acción de mejora y la envía a Control Interno.', async function (a) {
      await a.clic(/^Acción$/);
      await a.clic(/^Usar$/); await a.espera(600);
      await a.clic(/^Guardar$/); await a.espera(500);
      await a.clic(/^Enviar a Control Interno$/);
    }, '3.4']
  ] },
  { t: 'La revisión de Control Interno', perfil: 'Control Interno', perfilSub: 'Revisa y valida; no formula', rol: CI, ir: '/planes', frases: [
    ['Control Interno la recibe. ¿Y si quisiera suscribir el plan sin revisar todo?', async function (a) {
      await a.abrirPlan(PLAN);
      await a.clic(/^Aprobar y suscribir$/);
    }, '3.5'],
    // M5: la misma regla en la pantalla (dominio/planes-oficio.ts:82-87) y en la base, texto idéntico (40_…sql:421)
    ['No se puede: faltan hallazgos por validar. La base de datos da exactamente el mismo mensaje.', async function (a) {
      await a.marca(/^Antes de aprobar:$/, { sel: '[role=dialog] b', padre: 1 });
      a.rotulo('El mismo mensaje que da la base de datos', 'Regla en dos capas');
    }, '3.6'],
    ['Control Interno lee el análisis, solo para leerlo, y valida los dos hallazgos.', async function (a) {
      a.rotulo(null);
      await a.cerrarVentana();
      await a.clic(/^Ver análisis de causa$/); await a.espera(1800);
      await a.cerrarVentana();
      await a.clic(/^Validar$/); await a.espera(900);
      await a.clic(/^Validar$/); await a.espera(600);
    }, '3.7'],
    ['Ahora sí: todo validado, el plan queda listo para suscribirse.', async function (a) {
      await a.clic(/^Aprobar y suscribir$/);
      await a.marca(/^Todos los hallazgos están validados/, { sel: '[role=dialog] div' });
    }, '3.8']
  ] },
  // M6: el Despacho (rol alcalde) no edita planes: solo admin y Control Interno (dominio/planes.ts:712; PantallaPlanes.tsx:97, :1561-1575)
  { t: 'El Despacho consulta', perfil: 'Despacho del Alcalde', perfilSub: 'Lo ve todo; no cambia nada', rol: DESPACHO, ir: '/planes', frases: [
    ['Y el Despacho del Alcalde abre el mismo plan: lo ve todo, pero no cambia nada.', async function (a) {
      await a.abrirPlan(PLAN);
      await a.marca(null, { sel: '.pm-top' });
      a.rotulo('Sin botones de cambio', 'Despacho del Alcalde');
    }, '3.9']
  ] },

  // ===== CAPÍTULO 4 · SEGURIDAD E INTEGRIDAD (5:20-7:10) =====
  { t: 'Seguridad e integridad', perfil: 'Super administrador', perfilSub: 'Contraseña y código de 6 dígitos', rol: ADMIN, ir: '/auditoria', frases: [
    ['Cada cambio queda en una auditoría encadenada: cada registro lleva la huella del anterior.', async function (a) {
      await a.clic(/^Verificar integridad$/);
      await a.marca(/^Cadena íntegra\.$/, { sel: 'b', caja: true });
    }, '4.1'],
    ['Ahora alteramos a propósito un registro, como haría un intruso.', async function (a) {
      a.rotulo('Solo existe en la demostración', 'Simular manipulación');
      await a.clic(/^Simular manipulación$/);
    }, '4.2'],
    // M7: verificación SHA-256 real de la cadena (dominio/auditoria.ts:41-47; prueba frontend/pruebas/auditoria.test.ts:64, :69)
    ['Verificamos de nuevo: la cadena se rompe justo en el registro alterado.', async function (a) {
      await a.clic(/^Verificar integridad$/);
      await a.marca(/^Integridad comprometida\.$/, { sel: 'b', caja: true });
      a.rotulo('Alteración detectada', 'Cadena SHA-256');
    }, '4.3'],
    ['En la base real, esta auditoría no se puede editar ni borrar desde la aplicación.', async function (a) {
      await a.lamina(L.cab('Auditoría', 'Una bitácora que <em>no se puede reescribir</em>') + '<div class="g3">' +
        L.tj('fa-link', 'Encadenada', 'Cada registro lleva la huella SHA-256 del anterior.') +
        L.tj('fa-lock', 'Sin edición ni borrado', 'Desde la aplicación nadie la modifica ni la elimina.') +
        L.tj('fa-magnifying-glass', 'Verificable', 'Cualquier alteración rompe la cadena y se detecta.') +
        '</div>' + L.fuente('docs/datic/SEGURIDAD.md:46 · RESUMEN_EJECUTIVO.md:38-39'));
      await a.verTodo(400);
    }, '4.4'],
    ['El Super administrador entra con contraseña y un código de seis dígitos de su aplicación autenticadora.', async function (a) {
      await a.lamina(null); a.rotulo('Ingreso con dos pasos', 'Super administrador');
      await a.ingresoLento(ADMIN);
    }, '4.5'],
    ['Sin ese código, la base de datos no le reconoce el rol de administrador.', async function (a) {
      await a.lamina(L.cab('Identidad', 'Sin código, <em>no hay administrador</em>') + '<div class="g2">' +
        L.tj('fa-key', 'Contraseña + código TOTP', 'El código de 6 dígitos sale de la aplicación autenticadora del celular.') +
        L.tj('fa-database', 'La base lo exige', 'Sin el segundo paso, la base de datos no le reconoce el rol de administrador.', 'oro') +
        '</div>' + L.fuente('supabase/27_admin_exige_codigo.sql:9-12 · PantallaIngreso.tsx:152'));
      await a.verTodo(450);
    }, '4.6'],
    // M8: comprobado en producción el 7-dic-2026 (CLAUDE.md, «REGISTRO PÚBLICO CERRADO»; SEGURIDAD.md:75-78)
    ['Nadie puede registrarse solo: el registro público está cerrado. Las cuentas se crean por invitación.', async function (a) {
      await a.lamina(L.cab('Cuentas', 'Registro público <em>cerrado</em>', 'Prueba hecha en producción el 7 de diciembre de 2026, con un correo ficticio:') +
        '<div class="consola it"><div class="p">$ registro de una cuenta nueva (correo ficticio)</div>' +
        '<div>respuesta: <span class="r">HTTP 422 · signup_disabled</span></div>' +
        '<div class="p">invitar una cuenta desde el panel (comprobado en el proyecto de prueba): <span class="v">sigue funcionando</span></div></div>' +
        L.fuente('CLAUDE.md del proyecto, «REGISTRO PÚBLICO CERRADO» (7-dic-2026) · docs/datic/SEGURIDAD.md:75-78'));
      await a.verTodo(300);
    }, '4.7'],
    ['Y toda cuenta nueva nace inactiva hasta que un administrador la activa.', async function (a) {
      await a.lamina(L.cab('Cuentas', 'Toda cuenta nueva <em>nace inactiva</em>') + '<div class="flujo">' +
        '<span class="pz it">Invitación</span><span class="fl it"><i class="fa-solid fa-arrow-right"></i></span>' +
        '<span class="pz it">Cuenta inactiva</span><span class="fl it"><i class="fa-solid fa-arrow-right"></i></span>' +
        '<span class="pz oro it">Un administrador la activa</span></div>' +
        L.fuente('supabase/45_cuentas_nuevas_inactivas.sql:113-126 · script 48 (activar solo por gestion-cuentas)'));
      await a.verTodo(350);
    }, '4.8'],
    ['Cada dependencia solo abre sus propios documentos en PDF. El celular se oculta en la auditoría.', async function (a) {
      await a.lamina(L.cab('Datos y documentos', 'Cada quien, <em>lo suyo</em>') + '<div class="g2">' +
        L.tj('fa-file-pdf', 'Documentos en PDF por dependencia', 'Cada dependencia abre solo sus propios soportes (script 46).') +
        L.tj('fa-mobile-screen', 'Celular oculto en la auditoría', 'Los registros nuevos de auditoría ya no guardan el número completo (script 41).') +
        '</div>' + L.fuente('docs/datic/SEGURIDAD.md:44, :52'));
      await a.verTodo(450);
    }, '4.9'],
    ['Hay una copia completa todos los días, y se guardan las últimas catorce.', async function (a) {
      await a.lamina(null);
      await a.navegar(/^Configuración$/, '/config');
      await a.marca(/^Copias de seguridad$/, { sel: 'h3', caja: true });
      a.rotulo('Diaria · se conservan 14', 'Copias de seguridad');
    }, '4.10']
  ] },

  // ===== CAPÍTULO 5 · ARQUITECTURA, BACKEND Y CARGA (7:10-8:55) =====
  { t: 'Arquitectura, backend y carga', abajo: true, frases: [
    ['Por dentro: una aplicación web en React y TypeScript, sobre PostgreSQL en Supabase.', async function (a) {
      await a.lamina(L.cab('Despliegue actual', 'Cómo funciona hoy') + '<div class="diag">' +
        '<div class="nodo it"><div class="t">Navegador</div><b>Control de Entes 3.0</b><ul><li>React 18 y TypeScript</li><li>Publicada en GitHub Pages</li><li>Instalable en el celular</li></ul></div>' +
        '<div class="une it"><i class="fa-solid fa-arrow-right-arrow-left"></i><small>HTTPS</small></div>' +
        '<div class="nodo it"><div class="t">Supabase</div><b>Servicios de datos</b><ul><li>Auth: contraseña y código</li><li>PostgreSQL 17 con RLS</li><li>Storage privado (PDF)</li><li>Funciones del servidor</li></ul></div>' +
        '</div>' + L.fuente('docs/datic/RESUMEN_EJECUTIVO.md:24-35 · docs/datic/ARQUITECTURA.md §1'));
      await a.verTodo(400);
    }, '5.1'],
    ['Construimos además un servicio propio en Python, con FastAPI, que hará de intermediario.', async function (a) {
      await a.lamina(L.cab('Arquitectura objetivo', 'Un backend propio, <em>en el medio</em>') + '<div class="diag">' +
        '<div class="nodo it"><div class="t">Navegador</div><b>Control de Entes 3.0</b><ul><li>La misma aplicación</li></ul></div>' +
        '<div class="une it"><i class="fa-solid fa-arrow-right"></i></div>' +
        '<div class="nodo nuevo it"><div class="t">Nuevo · no conectado aún</div><b>Backend propio</b><ul><li>Python 3.12</li><li>FastAPI</li><li>En contenedor</li></ul></div>' +
        '<div class="une it"><i class="fa-solid fa-arrow-right"></i></div>' +
        '<div class="nodo it"><div class="t">Datos</div><b>PostgreSQL</b><ul><li>Las mismas reglas de permisos</li></ul></div>' +
        '</div>' + L.fuente('backend/pyproject.toml:5, :8 · RESUMEN_EJECUTIVO.md:29'));
      await a.verTodo(350);
    }, '5.2'],
    ['Hoy tiene setenta y una rutas y actúa como el usuario: los permisos de la base siguen intactos.', async function (a) {
      await a.lamina(L.cab('Backend propio', 'Actúa <em>como el usuario</em>') + '<div class="cifras">' +
        '<div class="cf oro it"><b data-n="71">0</b><span>rutas de la API (87 operaciones)</span></div>' +
        '<div class="cf it" style="flex:2"><b style="font-size:clamp(22px,2.2vw,32px);font-family:Consolas,monospace">set local role authenticated</b><span>Cada consulta corre con el rol del usuario: las reglas RLS de la base se siguen aplicando.</span></div>' +
        '</div>' + L.fuente('backend/openapi.json (conteo del guion, main 2505b7b) · backend/src/control_entes/core/contexto_bd.py:97'));
      a.ver(0); await a.cifra('[data-n]', 1400); a.ver(1);
    }, '5.3'],
    // M9
    ['Los revisores sembraron ochenta y un ataques de inyección contra la base. Ninguno llegó.', async function (a) {
      await a.lamina(L.cab('Inyección SQL', 'Ataques sembrados por los revisores') + '<div class="cifras">' +
        '<div class="cf rojo it"><b data-n="81">0</b><span>ataques de inyección sembrados en las pruebas</span></div>' +
        '<div class="cf ok it"><b>0</b><span>llegan a la base de datos</span></div>' +
        '</div>' + L.fuente('docs/backend/PLAN_CONSTRUCCION.md:216-218'));
      a.ver(0); await a.cifra('[data-n]', 1600); a.ver(1);
    }, '5.4'],
    ['Medimos la carga: doscientas cuarenta personas a la vez, tres veces las de hoy.', async function (a) {
      await a.lamina(L.cab('Prueba de carga', 'Usuarios a la vez', 'Hoy hay unos 80 usuarios. La meta es 240: tres veces más.') + '<div class="barras">' +
        L.bar('80 usuarios (hoy)', 33, '80') + L.bar('150 usuarios', 62, '150') + L.bar('240 usuarios (meta)', 100, '240', 'oro') +
        '</div>' + L.fuente('CLAUDE.md del proyecto (meta de Erika, 8-dic-2026) · docs/backend/PRUEBA_CARGA_B44.md:16-17'));
      await a.verTodo(450);
    }, '5.5'],
    // M10 · CAMBIO pedido por el coordinador (8-dic-2026, noche): prueba REAL contra control-entes-prueba (Supabase, nube),
    // backend con 2 procesos y hasta 20 conexiones, GitHub Actions. Dato del coordinador, POR VERIFICAR por el validador
    // (runs 48163855876, 48169931808, 48168539343, 48166960293 y 48165457173). La voz se limita a la corrida de 240 (p95 ≤ 0,26 s);
    // la de 80 tuvo p95 ≤ 1,07 s, por eso no se dice «menos de un segundo» en general. La corrida atípica se muestra.
    ['Contra la base real: doscientas cuarenta personas a la vez, cero errores, menos de un segundo.', async function (a) {
      var fila = function (u, p, e, ok) { return '<div class="bar it ' + (ok ? 'ok' : 'rojo') + '" style="--w:' + (ok ? 100 : 100) + '%"><span>' + u + ' usuarios</span>' +
        '<div class="pista"><i></i></div><span class="v">' + p + ' · ' + e + '</span></div>'; };
      await a.lamina(L.cab('Prueba real en la nube · control-entes-prueba', '4 de 5 corridas <em>cumplen</em>', 'Meta de Erika: 240 usuarios a la vez y menos de 2 s. Una corrida de 150 fue atípica: su causa está en estudio.') +
        '<div class="cifras" style="margin-bottom:16px"><div class="cf oro it"><b data-n="240">0</b><span>usuarios a la vez</span></div>' +
        '<div class="cf ok it"><b>0</b><span>errores en 21.286 peticiones</span></div>' +
        '<div class="cf ok it"><b data-n="0.26" data-dec="2">0</b><span>segundos (p95, como máximo)</span></div></div>' +
        '<div class="barras">' + fila(80, 'p95 ≤ 1,07 s', '0 errores / 6.581', true) + fila(150, 'p95 ≤ 1,0 s', '0 errores / 12.345', true) +
        fila(150, 'p95 ≤ 1,0 s', '0 errores / 13.370', true) + fila(150, 'atípica: p50 ~10 s', '99 errores · en estudio', false) + '</div>' +
        L.fuente('GitHub Actions, 8-dic-2026: runs 48166960293 (240), 48163855876 (80), 48169931808 y 48168539343 (150), 48165457173 (150, atípica) · dato del coordinador, por verificar'));
      a.ver(0); a.ver(1); a.ver(2); await a.cifra('[data-n]', 1500); await a.verTodo(300);
    }, '5.6'],
    ['Con diez veces más datos no cumple. Encontramos la causa y su corrección está en revisión.', async function (a) {
      await a.lamina(L.cab('Lo que falta · prueba de volumen en una base desechable', 'Con diez veces más datos, <em>no cumple</em>') + '<div class="barras">' +
        L.bar('Volumen de hoy · 240 usuarios', 7, 'p95 1,2 s', 'ok') + L.bar('Diez veces más datos · 240', 92, 'p95 15,8 s', 'rojo') +
        '</div><div class="g2" style="margin-top:20px">' +
        L.tj('fa-magnifying-glass-chart', 'Causa encontrada', 'Una regla de permisos que se evalúa fila por fila.', 'rojo') +
        L.tj('fa-screwdriver-wrench', 'Corrección en revisión', 'Script 49, con validación de otro agente antes de ejecutarse.') +
        '</div>' + L.fuente('docs/backend/PRUEBA_CARGA_B44.md:231-232, :286-310 · script 49, PR #149 en validación'));
      await a.verTodo(400);
    }, '5.7'],
    ['El backend se enciende por grupos, con un interruptor, en ocho días hábiles. Hoy está todo apagado.', async function (a) {
      var sw = function (b, s) { return '<div class="tj it sw"><div class="t"></div><div><b>' + b + '</b><span>' + s + '</span><div class="apagado">apagado</div></div></div>'; };
      await a.lamina(L.cab('Conexión sin riesgo', 'Interruptor por grupos: <em>8 días hábiles</em>') + '<div class="g4">' +
        sw('Lectura', '2 días') + sw('Requerimientos', '2 días') + sw('Planes', '3 días') + sw('Sistema y cuentas', '1 día') +
        '</div>' + L.fuente('frontend/src/datos/api/interruptor.ts:1-9 · docs/backend/CONVIVENCIA_SIN_RIESGO.md:99'));
      await a.verTodo(350);
    }, '5.8']
  ] },

  // ===== CAPÍTULO 6 · CÓMO SE CONSTRUYÓ (8:55-9:35) =====
  { t: 'Cómo se construyó', abajo: true, frases: [
    ['Se construyó con inteligencia artificial y reglas de ingeniería, bajo la supervisión de su autora.', async function (a) {
      var pz = function (t, cl) { return '<span class="pz it ' + (cl || '') + '">' + t + '</span>'; };
      var fl = '<span class="fl it"><i class="fa-solid fa-chevron-right"></i></span>';
      await a.lamina(L.cab('Cómo se construyó', 'Inteligencia artificial <em>con reglas de ingeniería</em>') + '<div class="flujo">' +
        pz('Tarea') + fl + pz('Rama') + fl + pz('Pruebas') + fl + pz('Validador', 'oro') + fl + pz('Unión') + fl + pz('Auditor', 'oro') +
        '</div>' + L.fuente('docs/datic/PRESENTACION_DATIC.md:107, :114'));
      await a.verTodo(220);
    }, '6.1'],
    // M11
    ['Ciento cuarenta y un agentes registrados. Sesenta y siete fueron validadores: nadie aprueba su propio trabajo.', async function (a) {
      await a.lamina(L.cab('Agentes', 'Nadie aprueba <em>su propio trabajo</em>') +
        '<div class="cifras" style="margin-bottom:18px"><div class="cf oro it"><b data-n="141">0</b><span>agentes registrados (cuarto corte, 8-dic-2026)</span></div></div>' +
        '<div class="barras">' + L.bar('Validadores', 100, '67', 'oro') + L.bar('Implementadores', 75, '50') + L.bar('Análisis, diseño, auditoría y documentos', 36, '24') +
        '</div>' + L.fuente('docs/datic/REGISTRO_AGENTES.md:12, :24 · PRESENTACION_DATIC.md:108-109'));
      a.ver(0); await a.cifra('[data-n]', 1400); await a.verTodo(350);
    }, '6.2'],
    ['Cada cambio se une con cuatro comprobaciones automáticas obligatorias en GitHub.', async function (a) {
      var ck = function (t) { return '<div class="tj ok it"><i class="fa-solid fa-circle-check"></i><b style="font-family:Consolas,monospace">' + t + '</b></div>'; };
      await a.lamina(L.cab('Calidad', 'Cuatro comprobaciones <em>obligatorias</em>') + '<div class="g4">' +
        ck('pruebas') + ck('frontend (UTC)') + ck('frontend (America/Bogota)') + ck('backend-puerta') +
        '</div>' + L.fuente('docs/datic/CALIDAD_Y_PRUEBAS.md:173-174'));
      await a.verTodo(350);
    }, '6.3']
  ] },

  // ===== CAPÍTULO 7 · QUÉ NECESITAMOS DE DATIC Y CIERRE (9:35-10:30) =====
  { t: 'Qué necesitamos de DATIC', abajo: true, frases: [
    ['Para llevarla a producción definitiva, necesitamos de DATIC cuatro decisiones.', async function (a) {
      var pd = function (n, b, s) { return '<div class="pd it"><div class="n">' + n + '</div><div><b>' + b + '</b><span>' + s + '</span></div></div>'; };
      await a.lamina(L.cab('Qué necesitamos de DATIC', 'Cuatro decisiones') + '<div class="pedidos">' +
        pd(1, 'Dónde vive la producción', 'Hoy: plan gratuito, sin garantía de servicio. Opciones A, B1 y B2.') +
        pd(2, 'Dónde se instala el backend y quién lo monitorea', '') +
        pd(3, 'Correo institucional para los avisos automáticos', 'Hoy están apagados.') +
        pd(4, 'Revisión de seguridad y de datos personales', 'Con un responsable técnico de DATIC.') +
        '</div>' + L.fuente('docs/datic/RESUMEN_EJECUTIVO.md:28, :58-73 · PRESENTACION_DATIC.md:135-136, :144'));
    }, '7.1'],
    ['Primera: dónde vive la producción. Hoy está en un plan gratuito, sin garantía de servicio.', function (a) { a.ver(0); }, '7.2'],
    ['Segunda: dónde se instala el backend y quién lo monitorea.', function (a) { a.ver(1); }, '7.3'],
    ['Tercera: el correo institucional para los avisos automáticos, hoy apagados.', function (a) { a.ver(2); }, '7.4'],
    ['Cuarta: la revisión de seguridad y de datos personales, con un responsable técnico de DATIC.', function (a) { a.ver(3); }, '7.5'],
    ['El detalle técnico completo, con cada fuente, está en el expediente que les entregamos.', async function (a) {
      await a.lamina('<div class="vs" style="align-items:center"><div class="it"><div class="k">Expediente técnico</div>' +
        '<h3>Todo, con su <em>fuente</em></h3><p class="lead">Arquitectura, seguridad, calidad, pruebas, pendientes y lo que se pide a DATIC, con archivo y línea.</p></div>' +
        '<div></div><div class="it"><div class="portada-pdf"><div class="fr"></div><b>Control de Entes</b>' +
        '<span>Documentación técnica para DATIC</span><span>Alcaldía Distrital de Santiago de Cali</span>' +
        '<small>docs/datic/Control de Entes - Documentacion tecnica para DATIC.pdf</small></div></div></div>');
      await a.verTodo(400);
    }, '7.6']
  ] },
  { t: 'Control de Entes', sinCapitulo: true, frases: [
    ['Control de Entes: cumplir a tiempo, con evidencia, y preservar la memoria de la Administración Distrital.', function (a) {
      a.lamina(null); a.mostrar('tg-final');
    }, '7.7'],
    ['Desarrollada por Erika Yovanna Torres Valencia, funcionaria de la Secretaría de Gobierno', function (a) { a.autora(); }, '7.8a'],
    ['que presta sus servicios en la Secretaría Privada, al servicio de la Administración Distrital de Santiago de Cali.', function () {}, '7.8b']
  ] }
];
