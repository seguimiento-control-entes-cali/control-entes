// GUION 3.2 de la demostración guiada (comunicación + dirección creativa). Hilo: qué es → a quién respondemos →
// quién la usa → ciclo de un requerimiento → ciclo de un plan de mejoramiento → lo que queda → autoría.
// Cada frase mueve la pantalla mientras la voz la dice. Frases cortas (≤ 18 palabras) para que la voz no se coma palabras.
var CICLO_R = ['Llega', 'Se asigna', 'Responde', 'Avisa', 'Informa'];
var CICLO_P = ['Hallazgo', 'Formula', 'Revisa', 'Avanza', 'Evalúa'];
var etapa = function (a, ciclo, n) { a.hud(ciclo); a.hud(n); };
// Al terminar la última frase, la demo abre la aplicación real (PWA) para seguir mostrando los módulos
window.TG_FIN_URL = 'https://seguimiento-control-entes-cali.github.io/control-entes/v3/';
window.TG_GUION = [
  // ===== 0. APERTURA: qué es, sobre el Centro de mando =====
  { t: 'Control de Entes', rol: 'admin.demo@cali.gov.co', ir: '/mando', apertura: true, abajo: true, sinCapitulo: true, frases: [
    ['Esto es Control de Entes.', async a => { await a.revelar(); }],
    ['La plataforma de la Alcaldía para responder a tiempo a los organismos de control.', async a => {
      a.rotulo('Centro de mando', 'En tiempo real');
      await a.contar(/dependencias en rojo/, { sel: 'h2,h3', caja: true, ms: 1800 });
    }],
    ['De un vistazo: doce dependencias en rojo y ocho en riesgo.', async a => {
      await a.marca(/dependencias en rojo/, { sel: 'h2,h3' });
      await a.espera(1600); await a.marca(/^\d+\s*Rojo$/, { sel: 'div', padre: 1 });
    }],
    ['Todas, ordenadas de mayor a menor incumplimiento.', async a => {
      await a.marca(/^Tablero de dependencias$/, { sel: 'h2,h3' });
    }],
    ['Y cada quien escoge cómo verla: los últimos tres, seis o doce meses.', async a => {
      await a.clic(/^3 meses$/); await a.espera(700);
      await a.clic(/^12 meses$/); await a.espera(700);
      await a.clic(/^6 meses$/);
    }],
    ['Con el botón Reproducir, el tablero muestra la evolución mes a mes.', async a => {
      await a.clic(/^Reproducir$/); await a.espera(4500); await a.detener();
    }],
    ['En la plataforma real, está al día: corte a noviembre de dos mil veintiséis.', async a => {
      a.rotulo('Corte a noviembre de 2026', 'Plataforma real');
      a.soltar();
    }],
    ['Esta demostración usa datos de ejemplo.', async a => {
      a.rotulo('Datos de ejemplo', 'Demostración'); await a.marca(/^Versión de demostración/, { sel: 'b,strong', padre: 1 });
    }],
    ['Centraliza: requerimientos y planes, en un solo lugar.', async a => {
      a.rotulo('Lo que hace', 'Control de Entes'); a.hud(['Centraliza', 'Alerta', 'Evidencia', 'Mejora']);
      a.hud(0); await a.marca(/^Requerimientos$/, { sel: 'a.nav-item' });
    }],
    ['Alerta: avisa antes de que venza el plazo.', async a => {
      a.hud(1); await a.marca(/^Notificaciones WhatsApp$/, { sel: 'a.nav-item' });
    }],
    ['Evidencia: cada respuesta, con su radicado de Orfeo.', async a => {
      a.hud(2); await a.marca(/^Cargar respuesta ORFEO$/, { sel: 'a.nav-item' });
    }],
    ['Y mejora: acompaña los planes hasta cumplirlos.', async a => {
      a.hud(3); await a.marca(/^Planes de mejoramiento$/, { sel: 'a.nav-item' });
    }],
    ['Una sola fuente de verdad. Veamos quién la usa.', async a => {
      a.soltar(); a.hud('todo'); await a.espera(2200); a.hud(null);
    }]
  ] },
  // ===== 1. A quién respondemos =====
  { t: 'A quién respondemos', diapo: { vidrio: true, k: 'Por qué es importante', h: 'Responder a tiempo es una obligación legal', i: [
      ['Control fiscal', 'Contraloría General de Santiago de Cali y Contraloría General de la República.'],
      ['Control disciplinario', 'Procuraduría y Personería Distrital.'],
      ['Derechos humanos', 'Defensoría del Pueblo.'],
      ['Términos de ley', 'Responder tarde o incompleto puede traer sanciones fiscales y disciplinarias.']] }, frases: [
    ['¿A quién respondemos? En lo fiscal, a las contralorías de Cali y de la República.', a => a.item(0)],
    ['En lo disciplinario, a la Procuraduría y la Personería. Y a la Defensoría del Pueblo.', a => { a.item(1); setTimeout(() => a.item(2), 3200); }],
    ['Responderles a tiempo es una obligación legal.', a => a.item(3)]
  ] },
  // ===== 2-6. QUIÉN LA USA: los perfiles en pantalla =====
  { t: 'Super administrador', perfil: 'Super administrador', rol: 'admin.demo@cali.gov.co', ir: '/mando', frases: [
    ['Empecemos por los perfiles. El Super administrador tiene el menú completo.', async a => { await a.marca(null, { sel: 'aside' }); }],
    ['Crea las cuentas, con correo institucional, y asigna los perfiles.', async a => {
      await a.navegar(/^Cuentas y roles$/, '/cuentas');
      await a.marca(/^Cuentas por dependencia$/, { sel: 'h2,h3' }); await a.espera(1000);
      await a.cursor(/^Preparar cuentas sin activar/, { sel: 'button' });
    }]
  ] },
  { t: 'Alcalde y Despacho', perfil: 'Alcalde y Despacho', perfilSub: 'Consulta y escala', rol: 'despacho.demo@cali.gov.co', ir: '/mando', frases: [
    ['El Alcalde y su Despacho ven el conjunto y su cola de acción.', async a => { await a.marca(/^Cola de acción$/, { sel: 'h2,h3' }); }],
    ['Reciben las alertas críticas y las escalan, sin modificar registros.', async a => {
      await a.navegar(/^Alertas y escalamiento$/, '/alertas'); await a.marca(/crítico/, { sel: 'h2,h3', caja: true });
    }]
  ] },
  { t: 'Secretario o director', perfil: 'Secretario de despacho', perfilSub: 'Ejemplo: Secretaría de Salud Pública', rol: 'secretaria.demo@cali.gov.co', ir: '/dependencia', frases: [
    ['Ahora, un secretario. Tomamos como ejemplo la Secretaría de Salud Pública.', async a => {
      a.rotulo('Secretaría de Salud Pública', 'Ejemplo');
      a.contar(/^evaluados\s*\d+/i, { sel: 'div', padre: 1, ms: 1500 });
      await a.marca(/^Secretaría de Salud Pública$/, { sel: 'h2,h3,b,strong' });
    }],
    ['Ve solo su dependencia: pendientes, vencidos y planes.', async a => {
      await a.marca(null, { sel: 'aside' }); await a.espera(1500);
      await a.marca(/^Pendientes y vencidos/, { sel: 'h2,h3', caja: true });
    }]
  ] },
  { t: 'Enlace operativo', perfil: 'Enlace operativo', perfilSub: 'El apoyo del secretario', rol: 'enlace.demo@cali.gov.co', ir: '/dependencia', frases: [
    ['Su enlace operativo lo apoya: registra, carga respuestas de Orfeo y reporta avances.', async a => {
      await a.cursor(/^Cargar respuesta ORFEO$/, { sel: 'a.nav-item' }); await a.marca(/^Cargar respuesta ORFEO$/, { sel: 'a.nav-item' }); await a.espera(2200);
      await a.cursor(/^Mis acciones de mejora$/, { sel: 'a.nav-item' }); await a.marca(/^Mis acciones de mejora$/, { sel: 'a.nav-item' });
    }]
  ] },
  { t: 'Control Interno', perfil: 'Control Interno', perfilSub: 'Vigila y hace seguimiento', rol: 'control.interno.demo@cali.gov.co', ir: '/alertas', frases: [
    ['Control Interno tiene dos funciones. En requerimientos, vigila y escala, pero no registra ni cierra.', async a => {
      await a.marca(/crítico/, { sel: 'h2,h3', caja: true }); await a.espera(2600);
      await a.cursor(/^Registrar escalamiento/, { sel: 'button' }); await a.marca(/^Registrar escalamiento/, { sel: 'button' });
    }],
    ['En los planes de mejoramiento, hace seguimiento.', async a => {
      await a.navegar(/^Planes de mejoramiento$/, '/planes'); await a.marca(/^Pendientes de su revisión$|^Planes de mejoramiento$/, { sel: 'main h2,main h3' });
    }]
  ] },
  // ===== 7-11. CICLO DE UN REQUERIMIENTO =====
  { t: 'Ciclo de un requerimiento', cortina: ['El ciclo de un requerimiento', 'De la llegada a la respuesta', 'Llega · Se asigna · Responde · Avisa · Informa'], rotulo: ['Paso 1', 'Registrar'], rol: 'admin.demo@cali.gov.co', ir: '/requerimientos', frases: [
    ['Ahora, el ciclo de un requerimiento.', async a => { a.hud(CICLO_R); }],
    ['Primero, llega el oficio y se registra.', async a => {
      a.hud(0); await a.clic(/^Nuevo$/);
      await a.escribir('#nrRad', '2026EE004812');
      await a.elegir('#nrEnte', /Contraloría General de Santiago de Cali/);
    }],
    ['Luego se asigna a la dependencia responsable; aquí, Salud.', async a => {
      a.hud(1); await a.elegir('#nrDep', /Salud/);
      await a.escribir('#nrAsu', 'Solicitud de información sobre contratos de obra');
    }],
    ['La plataforma calcula la fecha límite en días hábiles, sin festivos.', async a => {
      await a.escribir('#nrTe', '15'); await a.espera(400); await a.marca(null, { sel: '#nrFl', padre: 1 });
    }]
  ] },
  { t: 'Responder con evidencia', rotulo: ['Paso 2', 'Responder'], rol: 'admin.demo@cali.gov.co', ir: '/carga', frases: [
    ['Después, la dependencia responde con el radicado de salida de Orfeo.', async a => {
      etapa(a, CICLO_R, 2); await a.elegir('#cSel', /EJ-/); await a.escribir('#cOrfeo', '202641430100000171');
    }],
    ['Y adjunta el PDF: queda la prueba de qué se respondió y cuándo.', async a => {
      await a.cursor('#cFile', { clic: 'simula' }); await a.marca(null, { sel: '#cFile' });
    }]
  ] },
  { t: 'Avisar si se atrasa', rotulo: ['Paso 3', 'Avisar'], rol: 'admin.demo@cali.gov.co', ir: '/dependencia', frases: [
    ['¿Y si se atrasa? La plataforma arma el aviso con cada radicado vencido.', async a => {
      etapa(a, CICLO_R, 3); await a.clic(/Notificar por WhatsApp/); await a.marca(null, { sel: '#nMsg' });
    }],
    ['Y le llega al secretario por WhatsApp o correo.', async a => { a.whatsapp(); await a.marca(/^WhatsApp$/, { sel: '[role=dialog] button' }); }]
  ] },
  { t: 'Informes', rotulo: ['Paso 4', 'Informar'], rol: 'admin.demo@cali.gov.co', ir: '/cruces', frases: [
    ['Al final, todo queda en los informes. Cruces y temas detecta asuntos repetidos.', async a => {
      etapa(a, CICLO_R, 4);
      await a.marca(/^Mismo tema, varios entes/, { sel: 'button' }); a.contar(/^Mismo tema, varios entes/, { sel: 'button' });
    }],
    ['El informe ejecutivo resume en segundos el cumplimiento de toda la Administración.', async a => {
      await a.navegar(/^Informe ejecutivo$/, '/informe'); await a.recorrer(7000);
    }]
  ] },
  { t: 'Informe por dependencia', cortina: ['Informe por dependencia', 'Secretaría de Salud Pública', 'Ejemplo: cada dependencia tiene el suyo'], perfil: 'Secretario de despacho', rol: 'secretaria.demo@cali.gov.co', ir: '/informe', frases: [
    ['Y cada dependencia tiene el suyo, como este de Salud Pública.', async a => { await a.recorrer(5000); }]
  ] },
  // ===== 12-13. CICLO DE UN PLAN DE MEJORAMIENTO =====
  { t: 'Ciclo de un plan de mejoramiento', cortina: ['El ciclo de un plan de mejoramiento', 'Lo formula la dependencia', 'Hallazgo · Formula · Revisa · Avanza · Evalúa'], perfil: 'Enlace operativo', rol: 'enlace.demo@cali.gov.co', ir: '/planes', frases: [
    ['Ahora, el ciclo de un plan de mejoramiento. Empieza con un hallazgo de la Contraloría.', async a => {
      etapa(a, CICLO_P, 0); await a.marca(/^Lo que le toca hacer$/, { sel: 'h2,h3', caja: true });
    }],
    ['Primero, la dependencia carga el informe.', async a => {
      await a.cursor(/^Cargar informe de la Contraloría$/, { sel: 'button' }); await a.marca(/^Cargar informe de la Contraloría$/, { sel: 'button' });
    }],
    ['Luego analiza la causa de cada hallazgo, en el formato de Calidad.', async a => {
      a.hud(1); await a.clic(/^Formular hallazgo/); await a.espera(700); await a.clic(/^Análisis de causa$/); await a.espera(500);
      await a.elegir(a.campo(/Herramienta principal/), /porqu|cinco/i);
      await a.escribir(a.campo(/Causa raíz/), 'Falta de control en la supervisión');
      await a.clic(/^5 porqués$/);
      await a.escribir('[aria-label="Problema 1"]', 'Publicación fuera de término');
    }],
    ['Formula sus acciones y las envía a Control Interno.', async a => {
      await a.cerrarVentana(); await a.cursor(/Enviar a Control Interno/, { sel: 'button' }); await a.marca(/Enviar a Control Interno/, { sel: 'button' });
    }]
  ] },
  { t: 'Seguimiento de Control Interno', cortina: ['Seguimiento', 'Control Interno', 'Revisa y verifica; no formula'], perfil: 'Control Interno', rol: 'control.interno.demo@cali.gov.co', ir: '/planes', frases: [
    ['Control Interno abre el análisis de causa.', async a => {
      etapa(a, CICLO_P, 2); await a.marca(/^Pendientes de su revisión$/, { sel: 'h2,h3', caja: true }); await a.espera(1200);
      await a.abrirPlan('Actuación especial'); await a.clic(/^Ver análisis de causa$/); await a.espera(400); await a.clic(/^5 porqués$/);
    }],
    ['Si está bien formulado, lo valida; si no, lo devuelve con observaciones.', async a => {
      await a.cerrarVentana(); await a.marca(/^Devolver$/, { sel: 'button' }); await a.espera(1000);
      await a.clic(/^Validar$/); await a.espera(900);
      await a.marca(/Validado por Control Interno/, { sel: 'span,div' });
    }],
    ['Después, la dependencia reporta sus avances con soporte. Y anota el cargue en el sistema de la Contraloría.', async a => {
      a.hud(3); await a.abrirPlan('Auditoría de cumplimiento'); await a.marca(/^Revisar avance$/, { sel: 'button' });
    }],
    ['Control Interno revisa cada soporte y valida o devuelve.', async a => {
      await a.clic(/^Revisar avance$/); await a.marca(null, { sel: '[role=dialog]' });
    }],
    ['Su informe de incumplimiento muestra a las dependencias más atrasadas.', async a => {
      await a.cerrarVentana(); await a.volverPlanes();
      await a.marca(/^Informe de incumplimiento por dependencia$/, { sel: 'h2,h3', caja: true });
    }],
    ['Al final, registra la evaluación de la Contraloría: cumple desde ochenta puntos.', async a => {
      a.hud(4); await a.abrirPlan('Auditoría de cumplimiento');
      await a.marca(/^Evaluación de la Contraloría$/, { sel: 'h2,h3,h4,b,strong', caja: true });
      await a.clic(/^Registrar evaluación$/); await a.escribir(a.campo(/Puntaje atribuido/), '86,5');
      await a.clic(/^Guardar/); await a.espera(700);
    }],
    ['El plan es de la dependencia; Control Interno verifica.', async a => {
      await a.marca(/^Evaluación de la Contraloría$/, { sel: 'h2,h3,h4,b,strong', caja: true }); a.hud('todo'); await a.espera(2000); a.hud(null);
    }]
  ] },
  // ===== 14-17. LO QUE QUEDA =====
  { t: 'Memoria y auditoría', cortina: ['Memoria institucional', 'Histórico y auditoría'], rotulo: ['Memoria', 'Histórico y auditoría'], rol: 'admin.demo@cali.gov.co', ir: '/historico', frases: [
    ['El Histórico guarda la memoria desde dos mil veinticuatro, lista para el empalme.', async a => {
      await a.marca(/^Histórico de radicados$/, { sel: 'h1,h2' }); await a.espera(1500); a.mostrar('tg-linea');
    }],
    ['Y cada cambio queda en una auditoría con huella digital.', async a => {
      a.limpiarCapas(); await a.navegar(/^Auditoría/, '/auditoria'); await a.marca(/^Cadena de custodia/, { sel: 'h2,h3', caja: true });
    }]
  ] },
  { t: 'Cómo se construyó', diapo: { vidrio: true, k: 'Cómo se construyó', h: 'Inteligencia artificial generativa y agentes especialistas', i: [
      ['Inteligencia artificial generativa', 'Ayudó a programar, revisar y documentar cada módulo, con pruebas automáticas en cada cambio.'],
      ['Agentes especialistas', 'Arquitectura y desarrollo, seguridad, experiencia de usuario, comunicación, diseño e investigación normativa.'],
      ['Con supervisión de su autora', 'Cada propuesta se revisó y se aprobó antes de publicarse.'],
      ['En funcionamiento: reglas fijas', 'Plazos, alertas, mensajes y sugerencias siguen reglas comprobables. Las decisiones las toman las personas.'],
      ['Tecnología', 'Aplicación web instalable, base de datos segura, verificación en dos pasos y entrega completa a DATIC.']] }, frases: [
    ['¿Cómo se construyó? Con inteligencia artificial generativa, que ayudó a programar, revisar y documentar.', a => a.item(0)],
    ['Y con agentes especialistas: en arquitectura, seguridad, experiencia de usuario, comunicación, diseño y normativa.', a => a.item(1)],
    ['Todo, con supervisión de su autora y pruebas automáticas en cada cambio.', a => a.item(2)],
    ['En funcionamiento, la aplicación sigue reglas fijas y comprobables; las decisiones las toman las personas.', a => a.item(3)],
    ['Es una aplicación web instalable, segura, y se entrega completa a Datic.', a => a.item(4)]
  ] },
  { t: 'En el celular', frases: [
    ['Y se instala en el celular, sin pasar por tiendas de aplicaciones.', a => a.mostrar('tg-cel')]
  ] },
  { t: 'Control de Entes', sinCapitulo: true, frases: [
    ['Control de Entes: cumplir a tiempo, con evidencia, y preservar la memoria de la Administración Distrital.', a => a.mostrar('tg-final')],
    ['Creada por Erika Yovanna Torres Valencia, funcionaria de la Secretaría de Gobierno.', a => a.autora()]
  ] }
];
