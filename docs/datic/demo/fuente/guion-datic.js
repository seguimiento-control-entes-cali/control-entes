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
  // Las fuentes NO se muestran en pantalla (pasada técnica, 8-dic-2026): quedan escritas aquí, en cada llamada,
  // y en GUION_DEMO_DATIC_FINAL.md, FUENTES_NORMATIVAS_DEMO.md y PREGUNTAS_PREVISTAS_DATIC.md.
  fuente: function () { return ''; },
  bar: function (et, w, v, cl) { return '<div class="bar it ' + (cl || '') + '" style="--w:' + w + '%"><span>' + et + '</span><div class="pista"><i></i></div><span class="v">' + v + '</span></div>'; }
};
// Palabras que aparecen una tras otra (apertura cinemática)
var P = function (html, ms) {
  var k = 0; return html.split(/(\s+)/).map(function (w) { return /^\s+$/.test(w) ? w : '<span style="animation-delay:' + ((k++) * (ms || 260)) + 'ms">' + w + '</span>'; }).join('');
};
// Hoja de cálculo ILUSTRATIVA con datos de ejemplo (no es el Excel real): filas que se desplazan; .vence pone fechas en rojo
var HOJA = function (extra) {
  var f = [['EJ-0101', 'Contraloría', 'Dependencia A', '02/12', 1], ['EJ-0102', 'Procuraduría', 'Dependencia B', '05/12', 0], ['EJ-0103', 'Personería', 'Dependencia C', '28/11', 1],
    ['EJ-0104', 'Contraloría', 'Dependencia D', '11/12', 0], ['EJ-0105', 'Contraloría', 'Dependencia A', '30/11', 1], ['EJ-0106', 'Procuraduría', 'Dependencia E', '15/12', 0],
    ['EJ-0107', 'Personería', 'Dependencia B', '01/12', 1], ['EJ-0108', 'Contraloría', 'Dependencia F', '18/12', 0], ['EJ-0109', 'Procuraduría', 'Dependencia C', '27/11', 1]];
  var filas = function (o) { return f.map(function (x, k) { return '<div class="f"><span>' + (k + 2 + o) + '</span><span>' + x[0] + '</span><span>' + x[2] + '</span><span>' + x[1] + '</span><span class="fe' + (x[4] ? ' v' : '') + '">' + x[3] + '/2026</span></div>'; }).join(''); };
  return '<div class="hoja it ver ' + (extra || '') + '"><div class="rodar">' + filas(0) + filas(f.length) + '</div></div>';
};
// CORRECCIÓN 8-dic-2026, noche (riesgo jurídico): la voz no cita los artículos de sanciones declarados inexequibles por la
// Sentencia C-209 de 2023; 0b.4 y 0b.5 cambiadas y 0b.3 solo con la Ley 610 de 2000 (FUENTES_NORMATIVAS_DEMO.md).
// CAPÍTULO 0b · POR QUÉ IMPORTA (Erika, 8-dic-2026, por el coordinador; frases verificadas por el agente abogado con
// fuentes oficiales, tabla en docs/datic/demo/FUENTES_NORMATIVAS_DEMO.md). Va después de la 0.2 y REEMPLAZA a la 0.3.
// Una sola lámina oscura: el oficio en papel con su hallazgo; el rótulo de abajo cambia con cada frase y en la 0b.6 el papel
// se transforma en el tablero. Las normas del rótulo son las de la tabla de fuentes; no se agregan otras.
var rotuloPP = function (a, txt, norma, cl) {
  var r = document.querySelector('#tg-lam .pp-cap'); if (!r) { a.clase('.pp-cap', 'x'); return; }
  r.className = 'pp-cap ' + (cl || ''); r.innerHTML = '<b>' + txt + '</b><small>' + norma + '</small>';
};
var TRANSFORMACION = [
  ['El alcalde dirige el gasto y la contratación con sus secretarios: responder bien protege esa gestión.', async function (a) {
    await a.lamina(PAPEL_A_PANTALLA() + '<div class="pp-cap"></div>', { oscuro: true });
    a.ver(0); setTimeout(function () { a.clase('.papel .sello', 'cae'); }, 1400);
    rotuloPP(a, 'Ordenación del gasto y delegación', 'Ley 80 de 1993 arts. 11 y 12 · Decreto 111 de 1996 art. 110 · Ley 489 de 1998 arts. 9 y 12');
  }, '0b.2'],
  ['Cada hallazgo tiene un responsable: la dependencia que gestiona esos recursos debe corregirlo.', function (a) {
    a.clase('.papel .resp', 'ver');
    rotuloPP(a, 'Cada hallazgo tiene un responsable', 'Resolución REG-ORG-0073 de 2026 de la CGR, arts. 64-65 (plan de mejoramiento)');
  }, '0b.3'],
  ['No responder a tiempo a un organismo de control puede ser una falta disciplinaria.', function (a) {
    a.clase('.papel', 'vence'); a.clase('.papel', 'sacude'); var e = document.querySelector('#tg-lam .papel em'); if (e) e.textContent = 'Plazo vencido';
    rotuloPP(a, 'Puede ser una falta disciplinaria', 'Ley 1952 de 2019 art. 38 num. 8 y art. 39 num. 8', 'alerta');
  }, '0b.4'],
  ['Y la Contraloría califica si el plan corrigió de verdad la causa del hallazgo.', function (a) {
    a.clase('.papel .medidor', 'llena');
    rotuloPP(a, 'La Contraloría califica la efectividad del plan', 'Resolución REG-ORG-0073 de 2026 de la CGR, art. 75');
  }, '0b.5'],
  ['Por eso, este proceso pasó del papel a una pantalla.', async function (a) {
    rotuloPP(a, 'Transformación digital', 'Decreto 767 de 2022 · Plan de Desarrollo de Cali 2024-2027 (DATIC)');
    await a.espera(3600); a.ver(1); await a.espera(300); a.ver(2);
  }, '0b.6']
];
// Lámina lista para ese bloque: un oficio en papel que se transforma en la pantalla del tablero (fondo oscuro)
var PAPEL_A_PANTALLA = function (titulo) {
  return '<div class="papel-pantalla"><div class="papel it"><b>OFICIO</b><i></i><i></i><i style="width:70%"></i><i></i><i style="width:55%"></i><em>Hallazgo escrito</em>' +
    '<div class="sello">Ordenación del gasto</div><div class="resp"><i class="fa-solid fa-arrow-right"></i> Dependencia responsable</div><div class="medidor"><span>Efectividad</span><div><i></i></div></div></div>' +
    '<div class="flecha-pp it"><i class="fa-solid fa-arrow-right"></i></div>' +
    '<div class="pantalla it"><div class="barra-pp"></div><div class="semaforo"><span class="r"></span><span class="y"></span><span class="g"></span></div>' +
    '<i style="width:80%"></i><i style="width:60%"></i><em>En segundos</em></div></div>' + (titulo ? '<div class="cine" style="margin-top:26px">' + P(titulo) + '</div>' : '');
};
// Diagramas (capítulo 5): cajas, cables que se encienden, escudos e interruptores (estilos en datic.css)
var TEC = function (l) { return l && l.length ? '<div class="tec">' + l.map(function (x) { return '<span>' + x + '</span>'; }).join('') + '</div>' : ''; };
var CAJA = function (t, b, items, cl, tec) { return '<div class="caja it ' + (cl || '') + '"><div class="t">' + t + '</div><b>' + b + '</b><ul>' + items.map(function (x) { return '<li>' + x + '</li>'; }).join('') + '</ul>' + TEC(tec) + '</div>'; };
var CABLE = function (et) { return '<div class="cable it"><small>' + (et || '') + '</small><div class="hilo"></div></div>'; };
var ESCUDO = function (ic, t) { return '<div class="escudo it"><i class="fa-solid ' + ic + '"></i><span>' + t + '</span></div>'; };
var SW = function (b, s) { return '<div class="tj it sw"><div class="t"></div><div><b>' + b + '</b><span>' + s + '</span><div class="apagado">apagado</div></div></div>'; };
// Muestra, uno tras otro, los elementos de la lámina que cumplen sel (desde el primero oculto, hasta «hasta» en total)
var VER = async function (a, sel, ms, hasta) {
  var els = document.querySelectorAll('#tg-lam ' + sel); if (!els.length) { a.clase(sel, 'ver'); return; }
  for (var k = 0; k < els.length && (!hasta || k < hasta); k++) { if (!els[k].classList.contains('ver')) { els[k].classList.add('ver'); if (ms) await a.espera(ms); } }
};
// 5.7b · prueba de volumen ×10 con 240 usuarios. Resultado REAL (coordinador, 8-dic-2026, noche): corrida 48195219361 de
// backend-carga.yml sobre main ccf4d49 (el 00 ya incluye el script 49), parte local, histórico 36.510 filas y 2.040 requerimientos,
// workers 2, pool 20, meseta 300 s: «Cumple el criterio: SÍ»; 21.258 peticiones (69,3/s); 0 respuestas 5xx; p95 peor = histórico
// 0,546 s; 366 respuestas 4xx = regla de negocio «Esta acción ya tiene un avance pendiente de validar» (esperadas).
// ×100 tras el 49 (corrida 48196552958, 240 usuarios, workers 2, pool 20): NO cumple, p95 6,5-10,2 s por pantalla, 1.667 de
// 14.760 peticiones con 5xx, backend con sus 40 conexiones ocupadas (coordinador, 8-dic-2026, noche).
// Antes del 49: p95 15,81 s en el histórico (docs/backend/PRUEBA_CARGA_B44.md:232, origin/main). Ancho de barra = p95 / 16 s.
var LAMINA_57B = function () {
  return L.cab('Prueba de volumen · diez veces más datos', 'Diez veces más datos: <em>antes y después</em>') + '<div class="barras b57">' +
    L.bar('Antes · ×10 · 240 · 1 proceso, 10 conexiones', 99, 'p95 15,8 s', 'rojo') + L.bar('Después · ×10 · 240 · script 49 + 2 procesos, 20 conexiones', 4, 'p95 0,55 s', 'ok') +
    '</div><p class="nota chica it">Con cien veces más datos todavía no cumple: siguiente tarea de rendimiento.</p>' +
    '<div class="g2" style="margin-top:16px">' +
    L.tj('fa-screwdriver-wrench', 'Dos causas, corregidas', 'Una regla de permisos que se evaluaba fila por fila (script 49) y un solo proceso del servidor (ahora 2, con 20 conexiones).', 'ok') +
    L.tj('fa-circle-check', '0 errores del servidor', '21.258 peticiones en 5 minutos con 240 usuarios a la vez.', 'ok') +
    '</div><p class="nota it">Prueba en GitHub Actions, base desechable, 8-dic-2026.</p>' +
    L.fuente('PRUEBA_CARGA_B44.md:232 · corridas 48195219361 (×10) y 48196552958 (×100) de backend-carga.yml (main ccf4d49)');
};
// LUZ (RITMO): en una galería atenuada, enciende y amplía las tarjetas de la lista (por posición)
var LUZ = function (a, sel, lista) {
  var els = document.querySelectorAll('#tg-lam ' + sel); if (!els.length) { a.clase(sel, 'luz'); return; }
  els.forEach(function (e, k) { e.classList.toggle('luz', lista.indexOf(k) >= 0); });
};
var fmtFecha = function (iso) {
  var m = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  var p = String(iso || '').split('-'); return p.length === 3 ? +p[2] + ' de ' + m[+p[1] - 1] + ' de ' + p[0] : '';
};

window.TG_GUION = [
  // ===== CAPÍTULOS 0 y 1 · EL POR QUÉ, EL PROBLEMA, LA IDEA Y CÓMO FUNCIONA (0:00-2:20) =====
  // Versión de Erika (8-dic-2026, por el coordinador): apertura cinemática y sobria; la app real se «abre» en la frase 1.6.
  // Un solo paso del motor para 0.1-1.13: así la pantalla oscura no deja ver la app entre capítulos.
  { t: 'Por qué existe Control de Entes', rol: ADMIN, ir: '/mando', oscuro: true, abajo: true, frases: [
    // RITMO (Erika, 8-dic-2026, noche: «muy monótona»): la demo abre con la pregunta del lunes, en grande y sin caja de
    // subtítulos (el texto ya está en pantalla); tres fechas de ejemplo se ponen rojas una tras otra.
    ['¿Qué vence esta semana, y quién debe responder? Esa es la pregunta de cada lunes en la Alcaldía.', async function (a) {
      a.sinSub();
      await a.lamina('<div class="centro"><div class="pregunta">¿Qué <em>vence</em> esta semana,<br>y <em>quién</em> debe responder?</div>' +
        '<div class="fechas-lunes"><span class="it">02/12/2026</span><span class="it">05/12/2026</span><span class="it">09/12/2026</span></div>' +
        '<p class="lead it" style="text-align:center;margin:18px auto 0">La pregunta de cada lunes en la Alcaldía · fechas de ejemplo</p></div>', { oscuro: true });
      var fs = document.querySelectorAll('#tg-lam .fechas-lunes span');
      for (var k = 0; k < fs.length; k++) { fs[k].classList.add('ver'); await a.espera(350); }
      for (var j = 0; j < fs.length; j++) { fs[j].classList.add('rojo'); await a.espera(450); }
      a.ver(3);
    }, '1.4'],
    // 0.1 + 0.2 fundidas: cada organismo aparece al nombrarlo y el reloj del plazo late una vez
    ['Cada semana llegan preguntas de quienes vigilan a la Alcaldía: la Contraloría, la Procuraduría, la Personería. Y cada una trae un plazo.', async function (a) {
      var org = function (ic, b, s) { return '<div class="org it"><i class="fa-solid ' + ic + '"></i><b>' + b + '</b><small>' + s + '</small></div>'; };
      await a.lamina('<div class="centro"><div class="organismos">' + org('fa-landmark', 'Contraloría', 'control fiscal') +
        org('fa-scale-balanced', 'Procuraduría', 'control disciplinario') + org('fa-building-columns', 'Personería', 'control disciplinario') +
        '</div><div class="plazo it"><i class="fa-regular fa-clock"></i> Ejemplo: plazo de 15 días hábiles</div>' +
        L.fuente('docs/datic/PRESENTACION_DATIC.md:22-23') + '</div>', { oscuro: true });
      await a.espera(2700); a.ver(0); await a.espera(650); a.ver(1); await a.espera(650); a.ver(2);
      await a.espera(900); a.ver(3); a.clase('.plazo', 'late');
    }, '0.1'],
    // PUNTO C (Erika, 9-dic-2026, texto verificado por el experto y enviado por el coordinador): tipos de hallazgos y el umbral
    // de 80 puntos. Res. CGSC 1000.30.00.24.043 de 2024, art. 2 parágrafo único (págs. 5-6) y art. 3; art. 17 (pág. 13: menos de
    // 80 puntos → solicitar la Actuación Administrativa Sancionatoria Fiscal); Ley 42 de 1993 arts. 99-104 (revividos por la
    // C-209 de 2023). En la app: pm_hallazgos.connotaciones (13_planes_mejoramiento.sql:51-52; «otra» en 20_norma_cgsc_y_memoria.sql:33-37),
    // traslados pm_traslados (18_planes_pdf_y_traslados.sql:14-24; Traslados.tsx:18-30), etiquetas (dominio/planes.ts:26-33);
    // UMBRAL_CGSC = 80 (dominio/planes.ts:399), cálculo (:431-443) y pantalla (PantallaPlanes.tsx:1245-1257). «Sancionatorio» NO
    // es un tipo de hallazgo: es un proceso aparte (art. 17). La calificación de la app es ESTIMADA; la oficial es de la Contraloría.
    ['Todo hallazgo de la Contraloría es administrativo y va al plan de mejoramiento. Además, puede tener incidencia fiscal, disciplinaria, penal u otra. La aplicación registra esa incidencia y sus traslados.', async function (a) {
      var chip = function (t, cl) { return '<span class="rolc ' + (cl || '') + '">' + t + '</span>'; };
      await a.lamina('<div class="centro tipos-h">' + L.cab('Hallazgos de la Contraloría', 'Todo hallazgo es <em>administrativo</em>') +
        '<div class="roles it">' + chip('Administrativo (todos)', 'sel') + '</div>' +
        '<div class="roles it">' + chip('incidencia fiscal') + chip('disciplinaria') + chip('penal') + chip('otra') + '</div>' +
        '<p class="lead it" style="text-align:center;margin:14px auto 0">La aplicación registra la incidencia y sus traslados</p>' +
        '<div class="plazo it umbral"><i class="fa-solid fa-gauge-high"></i> Menos de 80 puntos: la Contraloría debe solicitar un proceso sancionatorio · la app estima la calificación</div>' +
        L.fuente('Res. CGSC 1000.30.00.24.043 de 2024 arts. 2 par. único, 3 y 17 · 13_planes_mejoramiento.sql:51-52 · 20_norma_cgsc_y_memoria.sql:33-37 · 18_planes_pdf_y_traslados.sql:14-24'), { oscuro: true });
      a.ver(0); await a.espera(2600); a.ver(1); await a.espera(3200); a.ver(2);
    }, '0.1b'],
    ['Si el plan obtiene menos de 80 puntos, la Contraloría de Cali debe solicitar un proceso sancionatorio. La aplicación calcula una calificación estimada para verlo a tiempo.', async function (a) {
      a.ver(3); await a.espera(2600); a.clase('.umbral', 'rojo');
    }, '0.1c'],
    ['Antes, cada solicitud llegaba por ORFEO y la Secretaría Privada la pasaba a Control Interno.', async function (a) {
      var nodo = function (t, b, s, cl) { return '<div class="nodo it ' + (cl || '') + '"><div class="t">' + t + '</div><b>' + b + '</b><ul><li>' + s + '</li></ul></div>'; };
      var une = '<div class="une it"><i class="fa-solid fa-arrow-right"></i></div>';
      await a.lamina(L.cab('Antes', 'Así se hacía el seguimiento') + '<div class="diag">' +
        nodo('Llega', 'ORFEO', 'Se radica la solicitud del organismo') + une +
        nodo('Recibe', 'Secretaría Privada', 'La traslada a Control Interno') + une +
        nodo('Hace el seguimiento', 'Control Interno', 'Lleva un Excel de control', 'nuevo') +
        '</div>' + L.fuente('Relato de la Oficina de la Secretaría Privada · docs/datic/PRESENTACION_DATIC.md:31-32'), { oscuro: true });
      await a.verTodo(650);
    }, '1.1'],
    ['Allí, una persona con otras funciones revisaba el Excel por muestreo.', async function (a) {
      await a.lamina(L.cab('Antes · el Excel de Control Interno', 'Una persona, con otras funciones, por muestreo') + HOJA('lupa') +
        L.fuente('Ilustración con datos de ejemplo · RESUMEN_EJECUTIVO.md:9-10'), { oscuro: true });
      await a.espera(1500); a.clase('.hoja', 'vence');
    }, '1.2'],
    // DIGITALIZACIÓN (Erika, 9-dic-2026; texto verificado por el experto): Decreto 767 de 2022, art. 2.2.9.1.2.1, línea 4.1
    // («servicios y procesos digitales, automatizados, accesibles, adaptativos») y art. 2.2.9.1.1.2 (sujetos obligados).
    ['La Política de Gobierno Digital del Gobierno nacional pide a las entidades procesos digitales y automatizados. Así, el seguimiento dejó el Excel por muestreo y pasó a este tablero.', async function (a) {
      await a.lamina('<div class="centro">' + L.cab('Decreto 767 de 2022 · Política de Gobierno Digital', 'Procesos <em>digitales y automatizados</em>') +
        '<p class="lead it" style="text-align:center;margin:18px auto 0">Del Excel por muestreo a un tablero</p>' +
        L.fuente('Decreto 767 de 2022, art. 2.2.9.1.2.1 línea 4.1 y art. 2.2.9.1.1.2') + '</div>', { oscuro: true });
      await a.espera(2600); a.ver(0);
    }, '1.3d'],
    // Transición: el escudo «abre» la app real en vivo (motor: telon + revelar) y M1: «Reproducir» (PantallaMando.tsx:323-324)
    ['Por eso nació Control de Entes: un tablero que responde esa pregunta al abrirlo.', async function (a) {
      a.telon(); await a.espera(150); await a.lamina(null);
      await a.revelar(); a.rotulo('Centro de mando', 'La app, en vivo');
      await a.clic(/^Reproducir$/); await a.pausa(2300); await a.detener();
      // Remate (revisión del público): las cifras del Centro de mando responden la pregunta de la 1.4 (PantallaMando.tsx:404-411)
      await a.marca(/^sin respuesta registrada$/, { sel: 'small', padre: 1 }); a.rotulo('La pregunta del lunes, respondida', 'Centro de mando');
      await a.espera(1200); await a.marca(/^por vencer en término$/, { sel: 'small', padre: 1 });
      a.respiro(1000);
    }, '1.6'],
    ['Cada caso tiene responsable, fecha límite en días hábiles, semáforo, soporte y auditoría.', async function (a) {
      await a.lamina(L.cab('Ahora', 'Cada caso, completo y en un solo lugar') + '<div class="chips">' +
        '<span class="chip it">Responsable</span><span class="chip it">Fecha límite en días hábiles</span><span class="chip it">Semáforo</span>' +
        '<span class="chip it">Soporte</span><span class="chip it">Auditoría</span></div>' + L.fuente('docs/datic/RESUMEN_EJECUTIVO.md:11-12'), { vidrio: true });
      await a.verTodo(600);
    }, '1.7'],
    // «Cargar Excel de control» está en Configuración (PantallaConfiguracion.tsx:305; ventana VentanaExcel.tsx:179)
    ['Los datos llegan del Excel de ORFEO, y se pueden cargar cada semana.', async function (a) {
      await a.lamina(null);
      await a.navegar(/^Configuración$/, '/config');
      await a.marca(/^Cargar Excel de control$/, { sel: 'button' });
      a.rotulo('Cargar Excel de control', 'Configuración');
    }, '1.8'],
    // 1.9 + 1.10 fundidas (RITMO): ORFEO → Control de Entes, y debajo las dos contralorías
    ['No reemplaza a ORFEO: ORFEO tramita, aquí se vigilan los plazos. Y también los planes de mejoramiento, con las contralorías de Cali y de la República.', async function (a) {
      await a.lamina(L.cab('Complementa, no reemplaza', 'ORFEO tramita; Control de Entes <em>vigila los plazos</em>') + '<div class="orfeo-ce">' +
        L.tj('fa-inbox', 'ORFEO', 'Radica y tramita las comunicaciones.') + '<div class="flecha-ce it"><i class="fa-solid fa-arrow-right"></i></div>' +
        L.tj('fa-satellite-dish', 'Control de Entes', 'Vigila plazos, responsables, soportes y planes de mejoramiento.', 'oro') + '</div>' +
        '<div class="g2" style="margin-top:14px">' + L.tj('fa-landmark', 'Contraloría General de Santiago de Cali', 'Planes · Formato PM_01.') +
        L.tj('fa-landmark-flag', 'Contraloría General de la República', 'Planes · se registran en SIRECI (sin formato en papel).') + '</div>' +
        L.fuente('docs/datic/RESUMEN_EJECUTIVO.md:9-10 · PRESENTACION_DATIC.md:23'), { vidrio: true });
      a.ver(0); await a.espera(1400); a.ver(1); a.ver(2); await a.espera(2200); a.ver(3); await a.espera(900); a.ver(4);
    }, '1.9'],
    ['Son datos de ejemplo; en la app real, la base de datos aplica los permisos.', async function (a) {
      await a.lamina(null); a.rotulo('Datos de ejemplo', 'Demostración');
      await a.marca(/^Versión de demostración con datos de ejemplo\.$/, { sel: 'b', padre: 1 });
    }, '1.11'],
    // 1.12 + 1.13 fundidas (RITMO): cinco perfiles en fila que se separan en dos grupos mientras suena la frase.
    // Supervisión (admin, alcalde, control_interno) ve toda la Administración; secretario y enlace, su dependencia
    // (dominio/menu.ts:23-24, :84-91; supabase/01_schema.sql:49-50)
    ['Hay cinco perfiles: el Despacho y Control Interno ven toda la Administración; una secretaría, solo lo suyo.', async function (a) {
      var pf = function (ic, b, q) { return '<div class="pf it"><i class="fa-solid ' + ic + '"></i><b>' + b + '</b>' + (q ? '<small class="q">' + q + '</small>' : '') + '</div>'; };
      await a.lamina(L.cab('Cinco perfiles', 'Cada quien ve <em>lo que le corresponde</em>') + '<div class="perfiles5">' +
        '<div class="grupo todo">' + pf('fa-user-shield', 'Super administrador') + pf('fa-landmark', 'Despacho del Alcalde') + pf('fa-magnifying-glass-chart', 'Control Interno') + '<small class="it">Toda la Administración</small></div>' +
        '<div class="grupo suyo">' + pf('fa-user-tie', 'Secretario(a)', 'jefe de la dependencia') + pf('fa-user-pen', 'Enlace', 'persona designada por la secretaría') + '<small class="it">Solo su dependencia</small></div></div>', { vidrio: true });
      await VER(a, '.pf', 220); await a.espera(900);
      a.clase('.perfiles5', 'separa'); await a.espera(600); a.ver(3); await a.espera(1200); a.ver(6);
    }, '1.12']
  ] },
  // M2: cambio de perfil sin recargar (motor: «Salir» y entrar con la cuenta ficticia); el menú se reduce (dominio/menu.ts:26-81)
  { t: 'Con los ojos del enlace', perfil: 'Enlace', perfilSub: 'Ejemplo: Secretaría de Salud Pública', rotulo: ['Enlace', 'Ejemplo: Secretaría de Salud Pública'], rol: ENLACE, ir: '/dependencia', frases: [
    // EJEMPLO EXPLÍCITO (Erika, 9-dic-2026): la pantalla dice «Secretaría de Salud Pública» (catalogos-semilla.ts:179-180,
    // dependencia 21 de la cuenta enlace.demo, datos/demo/index.ts:47-56; captura de la 1.15 en la pasada del 9-dic).
    ['Para ver cómo trabaja una secretaría, tomamos como ejemplo la Secretaría de Salud Pública. Así la ve su enlace.', async function (a) {
      a.rotulo('Ejemplo: Secretaría de Salud Pública', 'Enlace');
      // Solo el primer grupo del menú: el menú entero queda debajo del subtítulo en 1280x600 (revisión de tres miradas)
      await a.marca(null, { sel: 'aside nav > div:first-child' });
    }, '1.14'],
    ['Solo ve su dependencia. Y no lo decide la pantalla: lo decide la base de datos.', async function (a) {
      await a.marca(/^Secretaría de Salud/, { sel: 'main h2' });
      a.rotulo('Permisos en la base de datos', 'Seguridad');
    }, '1.15'],
    // Registran: admin y enlace; cierran: admin, secretario y enlace; escalan: admin, alcalde, Control Interno y enlace (comun.tsx:81-83)
    ['Control Interno no registra ni cierra requerimientos: los vigila.', async function (a) {
      await a.lamina(L.cab('Control Interno', 'Vigila y hace <em>seguimiento</em>') + '<div class="g1">' +
        L.tj('fa-bell', 'Requerimientos', 'No registra ni cierra: vigila y escala lo que se atrasa.') + '</div>' +
        L.fuente('frontend/src/features/requerimientos/comun.tsx:81-83 · supabase/40_suscribir_y_autovalidacion.sql:153, :208'), { vidrio: true });
      await a.verTodo(500);
    }, '1.16']
  ] },

  // ===== CAPÍTULO 2 · UN REQUERIMIENTO DE PUNTA A PUNTA (1:40-3:20) =====
  { t: 'Un requerimiento de punta a punta', rol: ENLACE, ir: '/requerimientos', rotulo: ['Paso 1', 'Registrar'], frases: [
    ['Llega un oficio de un organismo de control. El enlace lo registra.', async function (a) {
      await a.clic(/^Nuevo$/);
      await a.escribir('#nrRad', RAD);
      await a.elegir('#nrEnte', /^Contraloría General de Santiago de Cali$/);
      await a.escribir('#nrAsu', 'Solicitud de información sobre contratos de prestación de servicios (EJEMPLO)');
    }, '2.1'],
    ['Radicado el primero de diciembre, con quince días hábiles.', async function (a) {
      await a.fijar('#nrFr', '2026-12-01');
      await a.escribir('#nrTe', '15');
    }, '2.2'],
    // M3: la fecha límite la calcula la app (sumarHabiles, dominio/dias-habiles.ts:75-83; 8-dic festivo fijo, :31-38).
    // El rótulo muestra lo que calculó la app, no una cifra escrita a mano (con el código real da 2026-12-23).
    ['La fecha límite se calcula sola, sin fines de semana ni el festivo del ocho de diciembre.', async function (a) {
      await a.espera(300);
      await a.marca(/^Fecha límite de respuesta$/, { sel: 'label', padre: 1 });
      var f = fmtFecha(a.valor('#nrFl')); if (f) a.rotulo(f, 'Fecha límite calculada');
    }, '2.3'],
    ['Entra al semáforo, por ente de control, con sus próximos vencimientos.', async function (a) {
      // El subtítulo había subido por el botón Guardar de la ventana: vuelve abajo para no tapar el aviso de datos de ejemplo
      await a.clic(/^Guardar$/); a.rotulo(null); a.abajo();
      await a.navegar(/^Tablero y métricas$/, '/tablero');
      await a.marca(/^Semáforo por ente de control$/, { sel: 'h3', caja: true }); await a.espera(1400);
      await a.marca(/^Próximos vencimientos$/, { sel: 'h3', caja: true });
    }, '2.4'],
    ['Para cerrarlo se exige el radicado de salida de ORFEO y el PDF de soporte.', async function (a) {
      a.rotulo('Cerrar con evidencia', 'Paso 2');
      await a.navegar(/^Cargar respuesta ORFEO$/, '/carga');
      await a.elegir('#cSel', new RegExp('^' + RAD + ' '));
      await a.escribir('#cOrfeo', ORFEO);
      await a.marca(/^Soporte PDF$/, { sel: 'label', padre: 1 });
    }, '2.5'],
    // M4: PDF ficticio adjuntado por el motor; la app calcula la huella SHA-256 y avisa «… cerrado · huella …» (PantallaCarga.tsx:73)
    ['Del PDF se guarda su huella digital: prueba que el soporte no cambió.', async function (a) {
      await a.marca(/huella SHA-256/, { sel: '.hint' }); await a.espera(500);
      await a.soltar('#cFile', 'soporte-ejemplo.pdf');
      await a.clic(/^Guardar y marcar en verde$/);
      await a.marca(/cerrado · huella/, { sel: '.toast' });
      var to = document.querySelector('.toast'), hu = to && /huella\s+([0-9a-f]{8,})/i.exec(to.textContent);
      a.rotulo(hu ? hu[1].slice(0, 16) + '…' : 'Huella SHA-256 del PDF', 'Huella SHA-256 del PDF');
    }, '2.6']
  ] },
  // 2.7 (Alertas y escalamiento) RECORTADA el 8-dic-2026 para dar tiempo a los diagramas y la galería: era la primera del
  // orden de recorte del guion y ahorra dos cambios de perfil. Selector que usaba: PantallaAlertas.tsx:104.

  // ===== CAPÍTULO 3 · PLANES DE MEJORAMIENTO, PERFIL POR PERFIL (3:20-5:20) =====
  { t: 'Planes de mejoramiento', perfil: 'Enlace', perfilSub: 'Ejemplo: Secretaría de Salud Pública', rotulo: ['Enlace', 'Ejemplo: Secretaría de Salud Pública'], rol: ENLACE, ir: '/planes',
    cortina: ['Planes de mejoramiento', 'Enlace · Ejemplo: Secretaría de Salud Pública', 'Formula la dependencia; Control Interno hace seguimiento'], frases: [
    ['La dependencia formula y cumple su plan; Control Interno hace el seguimiento, sin aprobar ni refrendar.', async function (a) {
      await a.lamina(L.cab('Planes de mejoramiento', 'El plan es de la <em>dependencia</em>') + '<div class="g3 roles3">' +
        L.tj('fa-pen-to-square', 'Dependencia', 'Formula el plan, lo cumple, reporta los avances, lo imprime y consigue las firmas.', 'oro') +
        '<div class="tj it"><i class="fa-solid fa-magnifying-glass-chart"></i><b>Control Interno</b><span>Valida o devuelve la formulación, revisa los avances y registra la suscripción y las prórrogas que concede la Contraloría.</span><span class="tacha"><s>Aprueba</s> <s>Refrenda</s></span></div>' +
        L.tj('fa-user-shield', 'Super administrador', 'Respaldo técnico: no formula, no reporta avances y nunca valida lo que él mismo envió.') + '</div>' +
        L.fuente('Ley 87 de 1993 art. 12 parágrafo · supabase/40_suscribir_y_autovalidacion.sql:153, :208, :338-341 · 44_prorrogas_y_escalar.sql'), { vidrio: true });
      a.ver(0); await a.espera(1500); a.ver(1); await a.espera(1500); a.clase('.tacha', 'ver'); await a.espera(900); a.ver(2);
    }, '3.1'],
    ['El enlace formula el hallazgo uno.', async function (a) {
      await a.lamina(null); a.rotulo('Ejemplo: Secretaría de Salud Pública', 'Enlace');
      await a.marca(/^Lo que le toca hacer$/, { sel: 'h3', caja: true }); await a.espera(700);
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
      await a.clic(/^Usar$/);
      await a.clic(/^Guardar$/);
      await a.clic(/^Enviar a Control Interno$/);
    }, '3.4']
  ] },
  { t: 'La revisión de Control Interno', perfil: 'Control Interno', perfilSub: 'Revisa y valida; no formula', rol: CI, ir: '/planes', frases: [
    // CORRECCIÓN DE ERIKA (8-dic-2026, noche): cuando Control Interno valida, el plan VUELVE A LA DEPENDENCIA, que lo imprime
    // para la firma del secretario y del alcalde. Con las dos firmas, Control Interno registra la suscripción (nombre y
    // cargo de quienes firmaron); el Despacho no imprime ni tramita la firma: en la app solo consulta. La demo NO abre la
    // ventana «Registrar la suscripción» (Oficio.tsx:184 de la rama 43) porque registra un solo firmante y su diseño va a
    // cambiar. La regla H1 (sin todo validado no se registra la suscripción) va DESPUÉS de la 3.8 (revisión de tres
    // miradas, 9-dic-2026: primero validar, luego firmas, luego registrar); botones «Validar» y «Devolver» (Formulacion.tsx:172-196).
    // La misma regla en la pantalla (dominio/planes-oficio.ts:82-87, ventana bloqueada) y en la base (40_…sql:421).
    ['Control Interno revisa cada hallazgo: lo valida o lo devuelve para corregirlo.', async function (a) {
      await a.abrirPlan(PLAN);
      a.rotulo('Control Interno revisa: valida o devuelve', 'Control Interno');
      await a.marca(/^Validar$/, { sel: 'button' }); await a.espera(900);
      await a.marca(/^Devolver$/, { sel: 'button' });
    }, '3.5'],
    ['Lee el análisis, sin cambiarlo, y valida los dos hallazgos.', async function (a) {
      await a.lamina(null); a.rotulo(null);
      await a.clic(/^Ver análisis de causa$/); await a.espera(600);
      await a.cerrarVentana();
      await a.clic(/^Validar$/); await a.espera(300);
      await a.clic(/^Validar$/); await a.espera(200);
    }, '3.7'],
    ['Todo validado: el plan vuelve a la dependencia, que lo imprime en el formato de la Contraloría y consigue dos firmas: la del secretario y la del alcalde.', async function (a) {
      a.rotulo('Vuelve a la dependencia para la firma', 'Plan validado');
      // Etiqueta verde «Validado por Control Interno» de un hallazgo (dominio/formulacion.ts:28-31; Formulacion.tsx:124-126)
      await a.marca(/^Validado por Control Interno$/, { sel: '.pm-formulacion span.pill', padre: 1 }); await a.espera(1500);
      // Hoja del PM_01 con el bloque de firmas (dominio/planes-exportar.ts:291, :293 de la rama 43). Firmas una bajo otra,
      // como la plantilla oficial; nombres genéricos (no se afirma que todo secretario sea ordenador del gasto).
      await a.lamina(L.cab('Vuelve a la dependencia', 'Imprime el plan y consigue <em>dos firmas</em>') +
        '<div class="pm01 it"><b><i class="fa-solid fa-file-lines"></i> Formato PM_01 · Contraloría General de Santiago de Cali</b>' +
        '<div class="lineas"><i></i><i style="width:80%"></i><i style="width:65%"></i></div><div class="firmas">' +
        '<div class="fi it">Firma del secretario(a) de la dependencia</div><div class="fi it">Firma del alcalde</div></div></div>' +
        '<p class="nota it">Contraloría General de la República: se registra en SIRECI, sin formato en papel.</p>' +
        L.fuente('frontend/src/dominio/planes-exportar.ts:291, :293 (bloque de firmas del PM_01) · Res. CGSC 1000.30.00.24.043 de 2024'), { vidrio: true });
      a.ver(0); await a.espera(700); a.ver(1); await a.espera(500); a.ver(2); await a.espera(500); a.ver(3);
    }, '3.8'],
    // 3.6 (RITMO): pantalla partida con el MISMO mensaje en la pantalla (dominio/planes-oficio.ts:85-86) y en la base
    // (supabase/40_suscribir_y_autovalidacion.sql:421), copiado del código de la rama del 43 (fe1d99c).
    ['Con las dos firmas, la dependencia carga el PDF firmado y Control Interno registra la suscripción; quien cargó el PDF no la registra. Sin todo validado, la pantalla y la base de datos lo impiden.', async function (a) {
      await a.lamina(L.cab('Regla en dos capas', 'Sin todo validado, <em>no se registra la suscripción</em>') + '<div class="g2 dos-capas">' +
        '<div class="tj it"><i class="fa-solid fa-display"></i><b>En la pantalla</b><code>Faltan ${n} hallazgo(s) por validar por Control Interno: ${lista}.</code></div>' +
        '<div class="tj it oro"><i class="fa-solid fa-database"></i><b>En la base de datos</b><code>raise exception \'Faltan % hallazgo(s) por validar por Control Interno: %.\'</code></div></div>' +
        '<p class="nota it">Script 51: la dependencia carga el PDF firmado; Control Interno registra la suscripción; quien cargó el PDF no la registra.</p>' +
        L.fuente('frontend/src/dominio/planes-oficio.ts:85-86 · supabase/40_suscribir_y_autovalidacion.sql:421 · supabase/51_suscripcion_dos_firmas.sql:196-203 · docs/backend/SCRIPT_51.md:9-10, :43-48'), { vidrio: true });
      a.ver(2); await a.espera(2800); a.ver(0); await a.espera(1500); a.ver(1);
    }, '3.6']
  ] },
  // M6: el Despacho (rol alcalde) no edita planes: solo admin y Control Interno (dominio/planes.ts:712; PantallaPlanes.tsx:97, :1561-1575)
  { t: 'El Despacho consulta', perfil: 'Despacho del Alcalde', perfilSub: 'Consulta: lo ve todo, no cambia nada', rol: DESPACHO, ir: '/planes', frases: [
    ['El Despacho del Alcalde consulta el plan: lo ve todo, sin cambiar nada.', async function (a) {
      await a.lamina(null); await a.abrirPlan(PLAN);
      // Se marca la barra sin botones de edición (solo «Exportar formato»), no la cabecera del plan con sus fechas
      await a.marca(null, { sel: '.pm-top' });
      a.rotulo('Solo consulta: la firma la trae la dependencia', 'Despacho del Alcalde');
    }, '3.9'],
    // INFORMES Y EMPALME (Erika, 9-dic-2026; texto verificado por el experto): Ley 951 de 2005, arts. 1, 4 y 10 par. 1;
    // Directiva 015 de 2023 de la Procuraduría. En la app: menú «Informe ejecutivo», «Histórico de radicados» y «Cumplimiento por
    // secretaría» (dominio/menu.ts:23-82; supervisión: admin, alcalde y Control Interno) y el texto del informe (dominio/informe.ts:166-198).
    ['El informe ejecutivo, el histórico y el cumplimiento por secretaría muestran cómo responde la Administración y qué sigue abierto, por dependencia. Así, al terminar el periodo, el empalme y el acta de informe de gestión parten de datos, y los pendientes pueden cerrarse antes.', async function (a) {
      await a.lamina(null); await a.ir('/informe'); a.rotulo('Informes · seguimiento y empalme (Ley 951 de 2005)', 'Informe ejecutivo');
      await a.espera(6500); await a.ir('/cumplimiento'); a.rotulo('Informes · seguimiento y empalme (Ley 951 de 2005)', 'Cumplimiento por secretaría');
    }, '3.10']
  ] },

  // ===== CAPÍTULO 4 · SEGURIDAD E INTEGRIDAD (5:20-7:10) =====
  { t: 'Seguridad e integridad', perfil: 'Super administrador', perfilSub: 'Contraseña y código de 6 dígitos', rol: ADMIN, ir: '/auditoria', frases: [
    ['Cada cambio de datos queda en una auditoría encadenada: cada registro lleva la huella del anterior.', async function (a) {
      await a.clic(/^Verificar integridad$/);
      await a.marca(/^Cadena íntegra\.$/, { sel: 'b', caja: true });
    }, '4.1'],
    ['Ahora alteramos un registro, como haría un intruso.', async function (a) {
      a.rotulo('Solo existe en la demostración', 'Simular manipulación');
      await a.clic(/^Simular manipulación$/);
    }, '4.2'],
    // M7: verificación SHA-256 real de la cadena (dominio/auditoria.ts:41-47; prueba frontend/pruebas/auditoria.test.ts:64, :69)
    ['Verificamos: la cadena se rompe justo ahí.', async function (a) {
      await a.clic(/^Verificar integridad$/);
      await a.marca(/^Integridad comprometida\.$/, { sel: 'b', caja: true });
      a.rotulo('Alteración detectada', 'Cadena SHA-256');
      var ic = document.querySelector('.tg-foco'); if (ic) { ic.classList.add('tg-late'); setTimeout(function () { ic.classList.remove('tg-late'); }, 900); }
      a.respiro(800);
    }, '4.3'],
    ['En la base real, esta auditoría no se puede editar ni borrar.', async function (a) {
      await a.lamina(L.cab('Auditoría', 'Una bitácora que <em>no se puede reescribir</em>') + '<div class="g3">' +
        L.tj('fa-link', 'Encadenada', 'Cada registro lleva la huella SHA-256 del anterior.') +
        L.tj('fa-lock', 'Sin edición ni borrado', 'Desde la aplicación nadie la modifica ni la elimina.') +
        L.tj('fa-magnifying-glass', 'Verificable', 'Alterar un registro sin rehacer toda la cadena la rompe, y se detecta.') +
        '</div>' + L.fuente('docs/datic/SEGURIDAD.md:46 · RESUMEN_EJECUTIVO.md:38-39'));
      await a.verTodo(400);
    }, '4.4'],
    ['El Super administrador entra con contraseña y un código de seis dígitos de su aplicación autenticadora.', async function (a) {
      // La base exige el código al Super administrador: supabase/27_admin_exige_codigo.sql:9-12 (la 4.6 se recortó el 8-dic)
      // La auditoría queda en rojo tras la 4.3: se sale de ella detrás de la lámina para que el rojo no acompañe esta frase
      await a.ir('/mando'); await a.lamina(null); a.rotulo('Sin el código, la base no le da el rol', 'Ingreso con dos pasos');
      await a.ingresoLento(ADMIN);
    }, '4.5'],
    // M8: comprobado en producción el 7-dic-2026 (CLAUDE.md, «REGISTRO PÚBLICO CERRADO»; SEGURIDAD.md:75-78)
    ['Nadie se registra solo: las cuentas se crean por invitación.', async function (a) {
      await a.lamina(L.cab('Cuentas', 'Registro público <em>cerrado</em>', 'Prueba hecha en producción el 7 de diciembre de 2026, con un correo ficticio:') +
        '<div class="consola it ver"><div class="p ln">$ registro de una cuenta nueva (correo ficticio)</div>' +
        '<div class="ln">respuesta: <span class="r">HTTP 422 · signup_disabled</span></div>' +
        '<div class="p ln">invitar una cuenta desde el panel (comprobado en el proyecto de prueba): <span class="v">sigue funcionando</span></div>' +
        '<div class="p ln">toda cuenta nueva nace inactiva hasta que un administrador la activa (scripts 45 y 48)</div></div>' +
        L.fuente('Prueba en producción, 7-dic-2026 · docs/datic/SEGURIDAD.md:75-78 · supabase/45_cuentas_nuevas_inactivas.sql:113-126'));
      a.ver(0); var ln = document.querySelectorAll('#tg-lam .consola .ln');
      for (var k = 0; k < ln.length; k++) { ln[k].classList.add('ver'); await a.espera(k === 0 ? 450 : 700); }
    }, '4.7'],
    // 4.8 (cuenta nueva inactiva) pasó a la lámina de la 4.7; 4.9 (PDF por dependencia, celular) RECORTADA el 8-dic-2026:
    // el hallazgo S-1 de los PDF se cuenta en la galería de agentes del capítulo 6.
    ['Hay una copia completa diaria, y se guardan las últimas catorce.', async function (a) {
      await a.lamina(null);
      await a.navegar(/^Configuración$/, '/config');
      await a.marca(/^Copias de seguridad$/, { sel: 'h3', caja: true });
      a.rotulo('Diaria · se conservan 14', 'Copias de seguridad');
    }, '4.10']
  ] },

  // ===== CAPÍTULO 5 · ARQUITECTURA EN TRES DIAGRAMAS, Y CARGA (pedido de Erika, 8-dic-2026, noche, por el coordinador) =====
  // Tres diagramas que se arman pieza por pieza al ritmo de la voz (frontend, backend, estructura). Reemplazan 5.1, 5.2, 5.4
  // y 5.8 (lo que dicen quedó dentro de los diagramas). Cifras y nombres con su fuente en el pie de cada lámina.
  { t: 'Arquitectura, backend y carga', abajo: true, frases: [
    // M9 · DIAGRAMA 1 · FRONTEND
    ['Por dentro: React y TypeScript, publicada en GitHub Pages e instalable en el celular.', async function (a) {
      var mod = function (g, s, roles) { return '<div class="mod it" data-roles="' + roles + '"><b>' + g + '</b><span>' + s + '</span></div>'; };
      await a.lamina(L.cab('Diagrama 1 · Frontend', 'La 3.0, <em>por dentro</em>') + '<div class="arq-fila">' +
        CAJA('Navegador · PWA', 'Control de Entes 3.0', ['Publicada en GitHub Pages', 'Instalable y abre sin conexión'], 'nuevo', ['React 18.3.1', 'TypeScript 5.8.3', 'Vite 6.4.5', 'vite-plugin-pwa 2.0.0', 'React Router 7.18.5', 'TanStack Query 5.80.7', 'supabase-js 2.118.0', 'SheetJS 0.20.3', 'pdf.js 3.11.174']) +
        CABLE('módulos') + '<div class="mods">' +
        mod('Centro de mando', 'Mando, expediente, informe', 'todos') + mod('Operación', 'Tablero, requerimientos, carga ORFEO, alertas', 'todos') +
        mod('Mejoramiento', 'Planes de mejoramiento', 'todos') + mod('Directorio', 'Entes, dependencias, gabinete', 'sup') +
        mod('Analítica', 'Cumplimiento, cruces, histórico, reportes', 'todos') + mod('Seguridad', 'Actividad, auditoría, cuentas', 'sup') +
        mod('Sistema', 'Configuración', 'admin') + '</div></div>' +
        '<div class="roles it">' + ['Super administrador', 'Alcalde / Despacho', 'Control Interno', 'Secretario(a) / Director(a)', 'Enlace operativo'].map(function (r) { return '<span class="rolc">' + r + '</span>'; }).join('') + '</div>' +
        L.fuente('frontend/package.json:26-51 · vendor/web/LEEME.md:8, :10 · frontend/src/dominio/menu.ts:23-24, :26-80 · dominio/roles.ts:8-14 · frontend/src/features/'));
      a.ver(0); a.ver(1); await a.espera(500); a.encender('.cable'); await VER(a, '.mod', 260);
    }, '5.1'],
    ['Siete grupos de módulos; el menú cambia según el rol.', async function (a) {
      VER(a, '.roles', 0); await a.espera(900);
      var rc = document.querySelectorAll('#tg-lam .rolc'); if (rc[4]) rc[4].classList.add('sel');
      document.querySelectorAll('#tg-lam .mod').forEach(function (m) { if (m.getAttribute('data-roles') !== 'todos') m.classList.add('fuera'); });
    }, '5.1b'],
    // M10 · DIAGRAMA 2 · BACKEND: hoy, mañana, seguridad por capas e interruptor
    ['Hoy, la aplicación habla directo con Supabase.', async function (a) {
      var supa = function () { return CAJA('Supabase', 'Servicios de datos', ['Base con permisos por fila (RLS)', 'Auth: contraseña y código', 'Storage privado (PDF)', 'Funciones del servidor'], '', ['PostgreSQL 17.11', 'pgcrypto', 'Vault', 'pg_cron 1.6.4', 'pg_net 0.20.4', 'Edge Functions: Deno y TypeScript']); };
      await a.lamina('<div class="arq2">' + L.cab('Diagrama 2 · Backend', 'Hoy y <em>mañana</em>') +
        '<div class="arq-fila hoy"><span class="arq-et it">Hoy</span>' + CAJA('Navegador', 'La 3.0', ['GitHub Pages'], '', ['supabase-js 2.118.0']) + CABLE('HTTPS') + supa() + '</div>' +
        '<div class="arq-fila manana"><span class="arq-et it">Mañana</span>' + CAJA('Navegador', 'La misma 3.0', ['Sin cambios para el usuario']) + CABLE('HTTPS') +
        CAJA('Backend propio', 'Python y FastAPI', ['Contenedor Docker en Render', '<span class="srv">control-entes-backend-prueba</span>', '<span class="srv">Preproducción · Virginia</span>'], 'nuevo', ['Python 3.12.16', 'FastAPI 0.165.0', 'Starlette 1.10.0', 'Uvicorn 0.55.0', 'asyncpg 0.32.0', 'Pydantic 2.14.4', 'PyJWT 2.15.1 (ES256)', 'uv 0.13.12']) + CABLE('rol ce_app') + supa() + '</div>' +
        '<div class="escudos">' + ESCUDO('fa-key', 'Token verificado con claves públicas (JWKS)') + ESCUDO('fa-user-lock', 'Rol limitado ce_app, con RLS') +
          ESCUDO('fa-weight-hanging', 'Tope de tamaño del cuerpo (413)') + ESCUDO('fa-link', 'Auditoría encadenada') + '</div>' +
        '<div class="g4 grupos">' + SW('Lectura', '2 días') + SW('Requerimientos', '2 días') + SW('Planes', '3 días') + SW('Sistema y cuentas', '1 día') + '</div>' +
        L.fuente('RESUMEN_EJECUTIVO.md:24-35 · backend/Dockerfile:10, :12, :35, :41 · backend/uv.lock · 01_schema.sql:11 · 21_programar_tareas_boveda.sql:25 · supabase/functions/respaldo/index.ts:60 · core/auth_config.py:22 · DISENO_BACKEND.md:145, :659 · core/tope_cuerpo.py:9-11 · ' +
          'Render, Virginia: /salud/lista «base ok» el 8-dic-2026 · interruptor.ts:2-9, :28 · CONVIVENCIA_SIN_RIESGO.md §4 (:95-100)') + '</div>');
      await VER(a, '.hoy .it', 380); a.encender('.hoy .cable');
    }, '5.2'],
    ['Mañana, en el medio, nuestro backend en Python y FastAPI; se conecta por grupos, con un interruptor.', async function (a) {
      await VER(a, '.manana .it', 380); a.encender('.manana .cable'); await a.espera(600); await VER(a, '.grupos .it', 250);
    }, '5.3'],
    // 5.3b · SERVIDOR PROPIO (Erika, 9-dic-2026, por el coordinador). Datos de CLAUDE.md del proyecto: servicio web
    // control-entes-backend-prueba en Render, región Virginia, Starter, despliegue automático desde main (CLAUDE.md:458-459);
    // https://control-entes-backend-prueba.onrender.com con /salud 200 (:462-463) y /salud/lista «base ok» (:470); Supabase en
    // us-east-1 (:387); la 3.0 NO apunta a él (:463-464); variables de control-entes-prueba (:460-461). En el repositorio:
    // docs/backend/SCRIPT_51.md:90 (origin/main e0007f8). La voz dice PREPRODUCCIÓN: hoy usa la base de prueba con datos ficticios.
    ['Ya corre, provisional, en nuestro servidor en la nube: control-entes-backend-prueba, en Render, en Virginia, la región de la base.', function (a) {
      document.querySelectorAll('#tg-lam .srv').forEach(function (e) { e.classList.add('luz'); });
      a.clase('.manana .caja.nuevo', 'srv-luz');
    }, '5.3b'],
    ['Hoy está en preproducción, con la base de prueba; DATIC decide si sigue ahí o pasa a los servidores de la Alcaldía.', function () {}, '5.3c'],
    ['Cuatro candados: identidad verificada, permisos mínimos, límite de tamaño y auditoría encadenada.', async function (a) {
      await a.espera(700); await VER(a, '.escudo', 800); a.encender('.escudo');
    }, '5.4'],
    // M11 · DIAGRAMA 3 · ESTRUCTURA: repositorio y base de datos
    ['Todo vive en un repositorio, con sus pruebas.', async function (a) {
      var carp = function (n, s) { return '<div class="carp it"><i class="fa-solid fa-folder"></i><b>' + n + '</b><span>' + s + '</span></div>'; };
      var dom = function (n, t) { return '<div class="dom it"><b>' + n + '</b><span>' + t + '</span></div>'; };
      await a.lamina(L.cab('Diagrama 3 · Estructura', 'Un repositorio, <em>una base</em>') + '<div class="arbol">' +
        carp('frontend/', 'La 3.0 · Vitest 4.1.12, ESLint 9.29.0, Prettier 3.3.3') + carp('backend/', 'FastAPI en Docker · pytest 9.2.0, ruff 0.17.6, mypy 2.4.1') + carp('supabase/', '47 scripts numerados (01 a 51) e instalador 00 · probados con PGlite 0.5.15') +
        carp('tests/', 'Reglas, permisos y base · Node 22') + carp('docs/', 'Expediente, diseño y validaciones') + carp('.github/workflows/', 'GitHub Actions: 8 flujos · en UTC y America/Bogota') + '</div>' +
        '<div class="base it"><div class="base-t"><i class="fa-solid fa-database"></i> PostgreSQL · 26 tablas en producción (27 en el repositorio), todas con RLS</div><div class="doms">' +
        dom('Requerimientos', 'requerimientos, entes, dependencias, alertas, notificaciones') + dom('Planes', 'planes, hallazgos, acciones, avances, prórrogas') +
        dom('Histórico, directorio y archivo', 'histórico, cargas, directorio, documentos') + dom('Seguridad', 'perfiles, accesos, auditoría encadenada, eventos') +
        '</div><div class="base-p">Copia completa diaria · se conservan 14</div></div>' +
        L.fuente('frontend/package.json:34, :41, :46, :51 · backend/uv.lock (pytest, ruff, mypy) · .github/workflows/frontend.yml:14, :21 · backend.yml:48 · supabase/ (47 scripts 01-51 sin 11, 35, 42 ni 50, más el 00; git ls-tree origin/main e0007f8, 9-dic-2026) · .github/workflows/ (8 .yml) · MODELO_DE_DATOS.md:36 · supabase/huella_esquema.json · respaldo/index.ts:40'));
      await VER(a, '.carp', 260);
    }, '5.6a'],
    ['Veintiséis tablas en producción, todas con permisos por fila, y una copia completa diaria.', async function (a) {
      VER(a, '.base', 0); await a.espera(400); await VER(a, '.dom', 320);
    }, '5.6b'],
    // M12 · Prueba real contra control-entes-prueba (Supabase en la nube), desde GitHub Actions. Datos VERIFICADOS por el
    // coordinador leyendo los registros de las corridas (8-dic-2026, noche): 48163855876 (80 usuarios, p95 ≤ 1,07 s, 0 errores
    // en 6.581), 48168539343 y 48169931808 (150, p95 ≤ 1,0 s, 0 errores), 48166960293 (240, p95 ≤ 0,26 s, 0 errores en 21.286)
    // y 48165457173 (150, atípica: no cumplió). Barras con ancho proporcional al p95 frente a la meta de 2 s.
    ['Base de prueba en la nube: doscientos cuarenta usuarios simulados a la vez, muy por debajo de la meta de dos segundos.', async function (a) {
      // Clímax (RITMO): el «240» solo y grande; después, sus tarjetas y barras (cifras fijas, sin contador)
      await a.lamina('<div class="centro"><div class="gran240 it">240</div><p class="lead it" style="text-align:center">usuarios simulados a la vez</p></div>');
      a.ver(0); await a.espera(400); a.ver(1); await a.espera(1700);
      var fila = function (u, p95, txt) { return '<div class="bar it ok" style="--w:' + Math.round(p95 / 2 * 100) + '%"><span>' + u + ' usuarios</span>' +
        '<div class="pista"><i></i></div><span class="v">' + txt + '</span></div>'; };
      await a.lamina(L.cab('Prueba en la nube · base de prueba', '240 usuarios a la vez, <em>muy por debajo de la meta de 2 s</em>', 'Meta de Erika: 240 usuarios a la vez y respuesta en menos de 2 segundos.') +
        '<div class="cifras" style="margin-bottom:16px"><div class="cf oro it"><b>240</b><span>usuarios a la vez</span></div>' +
        '<div class="cf ok it"><b>0</b><span>errores en 21.286 peticiones</span></div>' +
        '<div class="cf ok it"><b>0,26</b><span>segundos en 95 de cada 100 respuestas (p95), pantalla más lenta</span></div></div>' +
        '<div class="barras">' + fila(240, 0.26, 'p95 ≤ 0,26 s') + fila(150, 1.0, 'p95 ≤ 1,0 s (2 corridas)') + fila(80, 1.07, 'p95 ≤ 1,07 s') + '</div>' +
        '<p class="nota it">4 de 5 corridas cumplieron; una atípica, de 150 usuarios, en estudio.</p>' +
        L.fuente('GitHub Actions, 8-dic-2026 · corridas 48166960293 (240), 48168539343 y 48169931808 (150), 48163855876 (80), 48165457173 (150, atípica) · ancho = p95 frente a la meta de 2 s'));
      // Cifras FIJAS (pasada con voz, 8-dic: el contador iba en 237 mientras la voz decía 240)
      a.ver(0); a.ver(1); a.ver(2); await a.verTodo(300);
    }, '5.7a'],
    ['Con diez veces más datos, al principio no cumplía.', async function (a) {
      await a.lamina(LAMINA_57B()); a.ver(0);
    }, '5.7b'],
    ['Dos causas: una regla de permisos fila por fila y un solo proceso del servidor. Corregidas, con diez veces los datos de hoy cumple; con cien veces todavía no, y ya trabajamos en ello.', async function (a) {
      a.clase('.b57 .bar.rojo', 'apaga'); await a.espera(500); a.ver(1); await a.espera(1500); await a.verTodo(350);
      a.respiro(600);
    }, '5.7c']
  ] },

  // ===== CAPÍTULO 6 · CÓMO SE CONSTRUYÓ: LOS AGENTES QUE MÁS PESARON (pedido de Erika, 8-dic-2026, noche) =====
  // Galería de tarjetas: rol → lo que encontró o construyó → impacto con una cifra real (cada una con su fuente).
  { t: 'Cómo se construyó', abajo: true, frases: [
    // CADENA DE CONTROL Y USO DE IA (Erika, 9-dic-2026, por el coordinador: «explicar muy bien, con calma y orden»; tope +40 s).
    // Fuentes (CLAUDE.md del proyecto y origin/main e0007f8): rama aparte (CLAUDE.md:40-41 commit y push de SU rama; :549-551
    // nunca directo a main); validador distinto que repite las pruebas (CLAUDE.md:22; :551 unir solo con otro agente y GitHub
    // en verde); mutaciones: VALIDACION_PR_161.md:25, :62-80 (13 mutaciones; 3 sobrevivían y el validador agregó la prueba) y
    // VALIDACION_PR_162.md:61 (26/26); comprobaciones obligatorias de main: pruebas, frontend (UTC), frontend (America/Bogota)
    // y backend-puerta (CLAUDE.md:105-107); auditor DATIC (CLAUDE.md:27-29; AUDITORIA_DATIC_BLOQUE_C.md:61, AD-42); base:
    // primero control-entes-prueba y luego producción con lectura previa y resultado anotado (CLAUDE.md:528, :533, :541);
    // todo en GitHub (CLAUDE.md:40-44; docs/datic/REGISTRO_AGENTES.md). IA: desarrollo con Claude Code (GOBIERNO_Y_OPERACION.md:
    // 290-292; PREGUNTAS_FRECUENTES_TI.md:257-263; DOCUMENTO_DATIC.md:568-569); en ejecución, 0 usos: git grep -i -E
    // "anthropic|claude|openai|inteligencia artificial" en frontend/src, src/js, backend/src y supabase (origin/main e0007f8,
    // 9-dic-2026) da 9 líneas, todas comentarios que citan el archivo CLAUDE.md; ninguna librería de IA en frontend/package.json,
    // package.json ni backend/pyproject.toml. NO decir «blindado», «infalible» ni «100 % seguro».
    ['¿Por qué agentes? Para trabajar como un equipo completo, donde nadie se revisa a sí mismo.', async function (a) {
      var pz = function (n, ic, b, s) { return '<div class="tj it"><i class="fa-solid ' + ic + '"></i><b>' + n + ' · ' + b + '</b><span>' + s + '</span></div>'; };
      await a.lamina(L.cab('Cómo se construyó', 'Cada cambio pasa por <em>una cadena de controles</em>') + '<div class="g3 cadena">' +
        pz(1, 'fa-code-branch', 'Un agente construye', 'En una rama aparte, nunca en la versión principal') +
        pz(2, 'fa-user-check', 'Otro agente valida', 'Repite las pruebas y daña el código a propósito para ver si lo detectan') +
        pz(3, 'fa-circle-check', 'Pruebas obligatorias', 'GitHub: frontend en dos zonas horarias y backend. Sin verde, no se une') +
        pz(4, 'fa-magnifying-glass', 'Auditor tipo DATIC', 'Revisa cada bloque; sus hallazgos (AD-1 a AD-42) se vuelven tareas') +
        pz(5, 'fa-database', 'Prueba, luego producción', 'Cada script de base: primero la base de prueba, con lectura previa y verificación') +
        pz(6, 'fa-book', 'Todo en GitHub', 'Historial, informes de validación y registro de agentes') +
        '</div><p class="nota it">Regla: ningún cambio se une sin dos agentes distintos y las pruebas obligatorias en verde.</p>' +
        L.fuente('CLAUDE.md:22, :27-29, :40-44, :105-107, :528-541, :549-551 · VALIDACION_PR_161.md:25 · VALIDACION_PR_162.md:61 · AUDITORIA_DATIC_BLOQUE_C.md:61'));
      a.clase('.cadena', 'atenuada'); await VER(a, '.cadena .it', 60);
    }, '6.0a'],
    ['Primero, un agente construye cada cambio en una rama aparte.', function (a) { LUZ(a, '.cadena .tj', [0]); }, '6.0b'],
    ['Otro agente, distinto, lo valida: repite las pruebas y daña el código a propósito, para ver si lo detectan.', function (a) { LUZ(a, '.cadena .tj', [1]); }, '6.0c'],
    ['GitHub corre las pruebas obligatorias: sin verde, no se une. Y un auditor tipo DATIC revisa cada bloque.', async function (a) { LUZ(a, '.cadena .tj', [2]); await a.espera(2900); LUZ(a, '.cadena .tj', [3]); }, '6.0d'],
    ['La base cambia primero en prueba y luego en producción. Y todo queda en GitHub.', async function (a) {
      LUZ(a, '.cadena .tj', [4]); await a.espera(3000); LUZ(a, '.cadena .tj', [5]); await a.espera(1200); a.ver(6);
    }, '6.0e'],
    ['Se desarrolló con inteligencia artificial, con Claude Code; pero al funcionar no la usa: no envía datos a ningún servicio de IA, y sus reglas son código y base de datos revisables.', async function (a) {
      await a.lamina(L.cab('Inteligencia artificial', 'Para <em>construir</em>, no para funcionar') + '<div class="g2 ia">' +
        L.tj('fa-screwdriver-wrench', 'Desarrollo · con IA', 'Claude Code, con agentes que construyen y otros que validan, bajo la dirección de Erika.', 'oro') +
        L.tj('fa-power-off', 'Funcionamiento · sin IA', 'No envía datos a ningún servicio de IA. Reglas en código y base de datos, revisables.', 'ok') +
        '</div><p class="nota it">Búsqueda en el código que corre (frontend, backend y base): ningún uso de servicios de IA.</p>' +
        L.fuente('GOBIERNO_Y_OPERACION.md:290-292 · PREGUNTAS_FRECUENTES_TI.md:257-263 · git grep en origin/main e0007f8 (9-dic-2026)'));
      a.ver(0); await a.espera(2400); a.ver(1); await a.espera(1500); a.ver(2);
    }, '6.0f'],
    ['Algunos aportes: el auditor halló cuarenta y dos puntos; seguridad se corrigió el mismo día; y los expertos en normas y en Control Interno cambiaron el rumbo.', async function (a) {
      var ag = function (rol, hizo, c, imp, f) { return '<div class="ag it"><div class="t">' + rol + '</div><p>' + hizo + '</p><div class="c">' + c + '</div><span>' + imp + '</span></div>'; }; // f = fuente de la tarjeta (solo en el código; no se muestra)
      await a.lamina(L.cab('Cómo se construyó', 'Los agentes que <em>más pesaron</em>') + '<div class="galeria">' +
        ag('Auditor DATIC', 'Revisa como el ingeniero que recibe aplicaciones.', 'AD-1 a AD-42', 'Ej.: 35 rutas sin tope de tamaño → cerrado (PR #138)', 'AUDITORIA_DATIC.md:71 · AUDITORIA_DATIC_BLOQUE_C.md:46, :61') +
        ag('Seguridad', 'Halló el registro público abierto y soportes visibles entre dependencias.', '1 día', 'Scripts 45, 46 y 47 en producción el 7-dic; registro cerrado', 'SEGURIDAD.md:56, :64') +
        ag('Rendimiento', 'Contó las idas y vueltas a la base por petición.', '36 → 12', 'Viajes por petición (RS-1, PR #147)', 'DISENO_BACKEND.md:2073 · REVISION_SENIOR_8DIC.md:101') +
        ag('Matriz de permisos', 'Revisó cada permiso por rol contra la base.', '2 huecos', 'Prórrogas editables y escalar lo ajeno → script 44', 'MATRIZ_PERMISOS_ROLES.md:283, :291') +
        ag('Prueba de carga', 'Con diez veces más datos, buscó la consulta lenta.', '2169 → 18 ms', 'Regla de permisos fila por fila → script 49, en producción el 8-dic', 'VALIDACION_B44.md:102 · SCRIPT_49.md · CLAUDE.md (script 49 ejecutado en prueba y producción el 8-dic-2026)') +
        ag('Experto en Control Interno', 'Leyó la Ley 87 de 1993, art. 12, parágrafo.', 'No aprueba', 'Control Interno revisa y valida; el administrador ya no reporta avances', 'CONTROL_INTERNO_QUE_HACE.md:32-34, :65-66') +
        ag('Validador independiente', 'Repitió las pruebas de /salud/lista con 1000 peticiones.', '261 → 0', 'Falsos errores 503, corregido antes de unir', 'VALIDACION_PR_139.md:54, :136-139') +
        '</div>');
      a.clase('.galeria', 'atenuada'); await VER(a, '.ag', 60); await a.espera(500); LUZ(a, '.ag', [0]); await a.espera(2300); LUZ(a, '.ag', [1]); await a.espera(2100); LUZ(a, '.ag', [3, 5]); await a.espera(2600); LUZ(a, '.ag', [0, 1, 2, 3, 4, 5, 6]);
    }, '6.1'],
    // M12
    ['Al nueve de diciembre, doscientos cuatro agentes, entre ellos uno de pruebas integrales. La dirección y las decisiones fueron de Erika.', async function (a) {
      await a.lamina(L.cab('Agentes registrados al 9-dic-2026, 7:22 a. m.', 'Ninguno se aprueba <em>a sí mismo</em>') +
        // Cifra FIJA (pasada con voz, 8-dic: el contador iba en 139 mientras la voz decía «ciento cuarenta y uno»).
        // Desglose del cuarto corte verificado en docs/datic/REGISTRO_AGENTES.md:12, :21-24 (origin/main ccf4d49).
        '<div class="cf oro it corte"><b>204</b><div class="desg"><span>agentes registrados (conteo por validar)</span>' +
          '<ul><li>Último corte validado (8-dic-2026): <em>141</em> · <em>67</em> validadores, <em>50</em> implementadores, <em>24</em> de análisis y documentos</li><li>Después: QA de pruebas integrales, expertos en normas y más validadores</li></ul>' +
          '<small>Modelos (204): 158 con Opus, 39 con Sonnet y 7 con Haiku</small></div></div>' +
        '<p class="lead it" style="text-align:center;margin-top:18px">Dirección y decisiones: <em>Erika Yovanna Torres Valencia</em></p>' +
        L.fuente('205 archivos subagents/agent-*.meta.json de la carpeta del proyecto en ~/.claude/projects/ (9-dic-2026, 7:22 a. m.) menos «Leer consolidado CNE declaraciones» = 204; método y corte validado: docs/datic/REGISTRO_AGENTES.md:12-17, :21-24; agente «Pruebas integrales sin sorpresas» (CLAUDE.md:399)'));
      await a.verTodo(350);
    }, '6.6']
  ] },

  // ===== ENTREGA · CÓMO SE ENTREGA (pedido de Erika, 8-dic-2026, noche, por el coordinador) =====
  // Lo que EXISTE hoy y lo que es PLAN se marcan distinto en la lámina. La 7.6 (expediente) quedó dentro de esta lámina.
  { t: 'Cómo se entrega', abajo: true, frases: [
    ['Al terminar las pruebas de aceptación, entregamos una versión liberada: contenedor, base versionada, aplicación y manuales, lista para la infraestructura de DATIC.', async function (a) {
      var it = function (ic, b, s, hoy) { return '<div class="tj it ' + (hoy ? '' : 'plan') + '"><i class="fa-solid ' + ic + '"></i><b>' + b + '</b><span>' + s + '</span><em>' + (hoy ? 'Existe hoy' : 'Plan') + '</em></div>'; };
      await a.lamina(L.cab('Cómo se entrega', 'Una <em>versión liberada</em>, lista para instalar', 'Después de la conexión y de las pruebas de aceptación.') + '<div class="g3 entrega">' +
        it('fa-tag', 'Versión liberada con etiqueta', 'Al terminar la conexión y las pruebas de aceptación', false) +
        it('fa-box', 'Contenedor del backend', 'Dockerfile listo; la imagen se publica con la versión liberada', true) +
        it('fa-database', 'Base versionada', '47 scripts numerados (01 a 51) y su instalador 00', true) +
        it('fa-window-maximize', 'Aplicación construida', 'La 3.0 lista para publicar', true) +
        it('fa-book', 'Manuales y expediente', 'Instalación, migración y operación, con su fuente', true) +
        it('fa-people-arrows', 'Transferencia de conocimiento', 'Sesiones con el equipo de DATIC', false) +
        '</div>' + L.fuente('backend/Dockerfile · supabase/00_instalar_todo.sql · docs/datic/INSTALACION_Y_MIGRACION.md · docs/backend/INSTALACION_SERVIDOR.md · docs/datic/GOBIERNO_Y_OPERACION.md · ' +
          'docs/datic/Control de Entes - Documentacion tecnica para DATIC.pdf · etiqueta git existente: v3.0-piloto'));
      a.clase('.entrega', 'atenuada'); await VER(a, '.entrega .it', 50);
      await a.espera(2600); LUZ(a, '.entrega .tj', [0]); await a.espera(1500); LUZ(a, '.entrega .tj', [0, 1]); await a.espera(700); LUZ(a, '.entrega .tj', [0, 1, 2]);
      await a.espera(900); LUZ(a, '.entrega .tj', [0, 1, 2, 3]); await a.espera(700); LUZ(a, '.entrega .tj', [0, 1, 2, 3, 4]); await a.espera(1600); LUZ(a, '.entrega .tj', [0, 1, 2, 3, 4, 5]);
    }, '7.0']
  ] },

  // ===== CAPÍTULO 7 · QUÉ NECESITAMOS DE DATIC Y CIERRE (9:35-10:30) =====
  { t: 'Qué necesitamos de DATIC', abajo: true, frases: [
    ['De DATIC necesitamos once decisiones. Cuatro son urgentes. Primera: dónde vive la producción.', async function (a) {
      var pd = function (n, b, s) { return '<div class="pd it"><div class="n">' + n + '</div><div><b>' + b + '</b><span>' + s + '</span></div></div>'; };
      var puntos = ''; for (var k = 0; k < 11; k++) puntos += '<i class="' + (k < 4 ? 'u' : '') + '"></i>';
      await a.lamina(L.cab('Qué necesitamos de DATIC · 11 decisiones', 'Las cuatro <em>urgentes</em>') + '<div class="once it">' + puntos + '</div><div class="pedidos">' +
        pd(1, 'Dónde vive la producción', 'Hoy, plan gratuito sin garantía. Opciones: Supabase de pago (funciona hoy), Supabase en un servidor de la Alcaldía, o base y backend propios.') +
        pd(2, 'Dónde se instala el backend y quién lo monitorea', '') +
        pd(3, 'Correo institucional para los avisos automáticos', 'Hoy están apagados.') +
        pd(4, 'Revisión de seguridad y de datos personales', 'Con un responsable técnico de DATIC.') +
        '</div>' + L.fuente('docs/datic/RESUMEN_EJECUTIVO.md:28, :58-73 · PRESENTACION_DATIC.md:135-136, :144'));
      a.ver(0); await a.espera(1500); a.clase('.once', 'dorados'); await a.espera(1400); a.ver(1); LUZ(a, '.pd', [0]);
    }, '7.1'],
    ['Segunda: dónde se instala el backend y quién lo monitorea.', function (a) { a.ver(2); LUZ(a, '.pd', [1]); }, '7.3'],
    ['Tercera: el correo institucional para los avisos automáticos, hoy apagados.', function (a) { a.ver(3); LUZ(a, '.pd', [2]); }, '7.4'],
    ['Cuarta: la revisión de seguridad y datos personales, con un responsable de DATIC.', function (a) { a.ver(4); LUZ(a, '.pd', [3]); }, '7.5'],
    // 0.4 en el cierre (RITMO): vuelve a la pregunta del inicio, con el Centro de mando real y la marca
    ['Así dejamos de perseguir los plazos y empezamos a verlos venir.', async function (a) {
      await a.lamina(null); await a.ir('/mando'); a.rotulo('La pregunta del lunes, respondida', 'Centro de mando');
      await a.espera(1500);
      await a.lamina('<div class="centro"><div class="marca-ce">Control de <span>Entes</span></div>' +
        '<p class="lead" style="margin:22px auto 0;text-align:center">Alcaldía Distrital de Santiago de Cali</p></div>', { oscuro: true });
      a.clase('.marca-ce', 'ver');
    }, '0.4']
  ] },
  // CIERRE (Erika, 8-dic-2026, noche): el último momento es de ella. Texto EXACTO del crédito, dicho en dos frases (corte en la
  // coma) y en pantalla limpia con su nombre en grande. Nada después.
  { t: 'Control de Entes', sinCapitulo: true, frases: [
    ['Una idea, una funcionaria y un equipo de inteligencia artificial bajo su dirección.', function (a) {
      a.lamina(null); a.mostrar('tg-final');
    }, '7.7'],
    ['Control de Entes fue creada por Erika Yovanna Torres Valencia,', async function (a) {
      var f = document.getElementById('tg-final'); if (f) f.classList.remove('ver');
      await a.lamina('<div class="centro creditos"><div class="k">Control de Entes fue creada por</div>' +
        '<div class="nombre it">Erika Yovanna Torres Valencia</div>' +
        '<p class="cl"><span class="it">funcionaria de la Secretaría de Gobierno</span> <span class="it">que presta sus servicios en la Oficina de la Secretaría Privada,</span> <span class="it">al servicio de la Administración Distrital de Santiago de Cali.</span></p></div>', { oscuro: true });
      a.sinSub(); a.ver(0);
    }, '7.8a'],
    ['funcionaria de la Secretaría de Gobierno que presta sus servicios en la Oficina de la Secretaría Privada, al servicio de la Administración Distrital de Santiago de Cali.', async function (a) {
      a.sinSub(); a.ver(1); await a.pausa(450); a.ver(2); await a.pausa(450); a.ver(3);
    }, '7.8b']
  ] }
];
// Inserta el capítulo 0b después de la 0.1c (posición 4 del primer paso: 1.4, 0.1, 0.1b, 0.1c; la 0.3 se quitó)
window.TG_GUION[0].frases.splice.apply(window.TG_GUION[0].frases, [4, 0].concat(TRANSFORMACION));
