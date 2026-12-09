// MOTOR de la demostración guiada: lee window.TG_GUION y, frase por frase, habla y mueve la aplicación.
// Rescatado de la demo aprobada 3.3 (presentaciones/Demo_guiada_Control_de_Entes_3.0.html, líneas 733-1316) y
// ampliado para la demo de DATIC (8-dic-2026): voz Gonzalo primero, registro de la hora de cada frase, registro de
// elementos no encontrados, láminas explicativas, adjuntar un PDF ficticio, fijar fechas e ingreso visible con código.
// Parámetros en la dirección (no hace falta abrir la consola):
//   ?silencio=auto  pasada sin voz con el tiempo aproximado de cada frase (420 ms por palabra, voz a velocidad 1,0)
//   ?silencio=1     pasada sin voz lo más rápida posible ·  ?silencio=2500  2,5 s por frase
//   ?paso=N         empieza en el paso N del guion (solo para ensayar: los pasos anteriores no dejan sus datos)
(function () {
  var q = new URLSearchParams(location.search);
  if (q.get('silencio') && window.TG_SILENCIO == null) {
    var s0 = q.get('silencio');
    window.TG_SILENCIO = s0 === '1' ? true : isNaN(+s0) ? s0 : +s0;
  }
  // RITMO (Erika, 8-dic-2026, noche: «la demo es muy lenta, Salome se demora mucho y se vuelve aburrido»): voz a 1,2
  // en todas las voces (?vel=1.15 o ?vel=1.25 para ensayar otra sin reconstruir); 200 ms entre frases; sin pausa entre trozos.
  var VEL = Math.min(1.5, Math.max(0.8, +q.get('vel') || 1.2));
  var MS_PALABRA = Math.round(375 / VEL); // 375 ms por palabra a velocidad 1 (CONSTRUCCION_DEMO_DATIC.md §6): ≈ 312 ms a 1,2
  var G = window.TG_GUION, paso = 0, frase = 0, pausado = false, gen = 0, sesion = null, temporizador = null, voz = null;
  var $ = function (s) { return document.querySelector(s); };
  var espera = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  var caja = $('#tg-sub');
  try { sessionStorage.setItem('ce_mfa_aviso', '1'); } catch (e) {}

  // --- REGISTRO para medir la duración real y para la pasada técnica (consola y sessionStorage)
  //   tg_tiempos: una fila por frase (segundo de inicio desde «Ver la demostración»)
  //   tg_faltas:  cada acción del guion que no encontró su elemento en la pantalla
  var T0 = null, tiempos = [], faltas = [];
  var mmss = function (s) { var m = Math.floor(s / 60), r = Math.round(s - m * 60); return m + ':' + (r < 10 ? '0' : '') + r; };
  function guardarRegistro() {
    try { sessionStorage.setItem('tg_tiempos', JSON.stringify(tiempos)); sessionStorage.setItem('tg_faltas', JSON.stringify(faltas)); } catch (e) {}
  }
  function registrar(f) {
    var ahora = Date.now(); if (T0 === null) T0 = ahora;
    var r = { paso: paso, capitulo: G[paso].t, id: f[2] || paso + '.' + frase, seg: Math.round((ahora - T0) / 100) / 10,
      hora: new Date(ahora).toLocaleTimeString('es-CO'), voz: window.TG_SILENCIO ? 'silencio' : voz ? voz.name : 'ninguna', texto: f[0] };
    tiempos.push(r); guardarRegistro();
    console.log('[demo] ' + mmss(r.seg) + ' · frase ' + r.id + ' · ' + r.texto);
    return r;
  }
  function falta(que, dato) {
    var r = { paso: paso, frase: (G[paso].frases[frase] || [])[2] || paso + '.' + frase, que: que, dato: String(dato) };
    faltas.push(r); guardarRegistro();
    console.warn('[demo] NO ENCONTRADO · frase ' + r.frase + ' · ' + que + ' · ' + r.dato);
  }
  // Una confirmación nativa del navegador detendría la demo: durante la demostración se acepta sola y queda registrada
  var confirmar = window.confirm;
  window.confirm = function (m) {
    if (!document.body.classList.contains('tg-activo')) return confirmar.call(window, m);
    falta('confirmación aceptada automáticamente', m); return true;
  };

  async function hasta(fn, ms) {
    var t0 = Date.now();
    while (Date.now() - t0 < (ms || 6000)) { var v = fn(); if (v) return v; await espera(120); }
    return null;
  }
  var visible = function (e) { return e && e.offsetParent !== null; };
  var fuera = function (e) { return e.closest('#tg-sub,#tg-diapo,#tg-final,#tg-portada,#tg-cel,#tg-correo,#tg-linea,#tg-movil,#tg-rotulo,#tg-hud,#tg-cortina,#tg-telon,#tg-capt,#tg-palabra,#tg-mira,#tg-cursor'); };
  function buscar(re, sel) {
    var mejor = null, largo = 1e9;
    document.querySelectorAll(sel).forEach(function (e) {
      if (!visible(e) || fuera(e)) return;
      if (!re) { if (!mejor) mejor = e; return; }
      var t = (e.textContent || '').replace(/\s+/g, ' ').trim();
      if ((re.test(t) || re.test(e.getAttribute('aria-label') || '')) && t.length < largo) { mejor = e; largo = t.length; }
    });
    return mejor;
  }
  // --- CELULAR (Erika, 8-dic-2026, noche): en pantallas angostas el menú de la 3.0 se recoge fuera de la pantalla
  // (src/css/10-celular.css:7-21, .sidebar con translateX(-102%)). Si lo que hay que mostrar está en ese menú, se abre con
  // el botón «Abrir menú» (Marco.tsx:205-208) o «Menú administrativo» de la barra inferior (Marco.tsx:312-316); la 3.0 lo
  // cierra sola al cambiar de ruta (Marco.tsx:119) y, si no, se cierra tocando el fondo .mobile-ov (Marco.tsx:199).
  var MOVIL = window.matchMedia ? matchMedia('(max-width: 760px), (max-height: 500px)') : { matches: false };
  function enMenuOculto(e) {
    var s = e && e.closest && e.closest('.sidebar'); if (!s) return false;
    var r = s.getBoundingClientRect(); return r.right <= 2 || r.left >= innerWidth - 2;
  }
  async function abrirMenu() {
    var b = document.querySelector('button[aria-label="Abrir menú"]');
    if (!b || !b.getBoundingClientRect().width) b = document.querySelector('nav.tabbar button[aria-label="Menú administrativo"]');
    if (!b) return false;
    b.click(); await espera(450); return true;
  }
  function cerrarMenu() { var o = document.querySelector('.app.open > .mobile-ov, .app.open .mobile-ov'); if (o) o.click(); }
  async function alAlcance(e) {
    if (!e) return e;
    if (enMenuOculto(e)) {
      if (!(await abrirMenu()) || enMenuOculto(e)) { await espera(500); if (enMenuOculto(e)) await abrirMenu(); }
      if (enMenuOculto(e)) {
        var sb = e.closest('.sidebar').getBoundingClientRect(), ap = document.querySelector('.app');
        console.warn('[demo] aviso · no se pudo abrir el menú del celular · frase ' + ((G[paso].frases[frase] || [])[2] || paso + '.' + frase) +
          ' · menú [' + Math.round(sb.left) + ',' + Math.round(sb.right) + '] · app ' + (ap ? ap.className : 'sin .app') +
          ' · botón ' + !!document.querySelector('button[aria-label="Abrir menú"]'));
      }
    }
    else if (!(e.closest && e.closest('.sidebar'))) cerrarMenu();
    return e;
  }
  function foco(e, o) {
    document.querySelectorAll('.tg-foco').forEach(function (x) { x.classList.remove('tg-foco'); });
    if (!e) { halo(null); return; }
    if (!(e.closest && e.closest('.sidebar'))) cerrarMenu();
    e.classList.add('tg-foco');
    e.scrollIntoView({ block: 'center', behavior: 'smooth' });
    halo(e, o); despejar(e);
  }

  function poner(inp, v) {
    var set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    set.call(inp, v); inp.dispatchEvent(new Event('input', { bubbles: true }));
  }
  function botonTexto(re) { return buscar(re, 'button, a'); }

  var pausaExtra = 0;
  var A = {
    // RITMO (8-dic-2026, noche): pausa = espera fija que NO se corta al terminar la voz (p. ej. «Reproducir» de la 1.6);
    // respiro(ms) = silencio a propósito después de la frase; sinSub() = sin caja de subtítulos (el texto ya está en pantalla)
    pausa: function (ms) { return espera(ms); },
    respiro: function (ms) { pausaExtra = ms; },
    sinSub: function () { caja.style.visibility = 'hidden'; },
    espera: function (ms) { return vozHecha ? espera(Math.min(ms, 120)) : Promise.race([espera(ms), vozP.then(function () { return espera(120); })]); },
    marca: async function (re, o) {
      o = o || {};
      if (typeof re === 'string') re = new RegExp('^' + re.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$');
      var e = await hasta(function () { return buscar(re, o.sel || 'h1,h2,h3,h4,button,a,label,b,strong'); }, 5000);
      if (e && o.caja) e = e.closest('.card, section, .pm-plan, [role=dialog]') || e;
      foco(e);
    },
    clic: async function (re) {
      var b = await hasta(function () { var x = botonTexto(re); return x && !x.disabled ? x : null; }, 5000);
      if (b) { foco(b); await espera(500); b.click(); await espera(700); }
    },
    cerrarVentana: async function () {
      var b = buscar(/^(Cancelar|Cerrar)$/, '[role=dialog] button');
      if (b) b.click(); else document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await espera(500);
    },
    ir: async function (ruta) {
      if (location.hash !== '#' + ruta) { location.hash = '#' + ruta; await espera(1100); }
      var m = document.querySelector('.main'); if (m) m.scrollTo(0, 0); window.scrollTo(0, 0);
    },
    abrirPlan: async function (nombre) {
      await A.ir('/planes');
      var vuelta = buscar(/^Planes$/, 'main button'); if (vuelta) { vuelta.click(); await espera(800); }
      var b = await hasta(function () { return buscar(new RegExp('Abrir ' + nombre), 'button, a, [role=button]'); }, 4000);
      if (b) { b.click(); await espera(1300); } else falta('abrirPlan', nombre);
    },
    item: function (n) { var it = document.querySelectorAll('#tg-dg .it')[n]; if (it) it.classList.add('ver'); },
    mostrar: function (id) {
      if (id === 'tg-final' || id === 'tg-cel') caja.style.display = 'none';
      requestAnimationFrame(function () { requestAnimationFrame(function () { $('#' + id).classList.add('ver'); }); });
    },
    autora: function () { $('#tg-final .autora').classList.add('ver'); },
    entrar: function (c) { return entrar(c); },
    limpiarCapas: function () { ['tg-correo', 'tg-linea', 'tg-movil', 'tg-cel'].forEach(function (id) { $('#' + id).classList.remove('ver'); }); },
    volverPlanes: async function () {
      await A.ir('/planes');
      var v = buscar(/^Planes$/, 'main button'); if (v) { v.click(); await espera(900); }
    },
    // Escribe letra por letra, como lo haría una persona
    escribir: async function (sel, texto) {
      if (!sel) { falta('escribir', 'sin selector'); return; }
      var e = await hasta(function () { return $(sel); }, 4000); if (!e) { falta('escribir', sel); return; }
      foco(e); e.focus();
      var proto = e.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      var set = Object.getOwnPropertyDescriptor(proto, 'value').set;
      var msLetra = texto.length > 30 ? 11 : 32; // RITMO (8-dic-2026, noche): textos largos rápido; radicados y códigos letra por letra
      for (var k = 1; k <= texto.length; k++) { set.call(e, texto.slice(0, k)); e.dispatchEvent(new Event('input', { bubbles: true })); await espera(msLetra); }
      e.dispatchEvent(new Event('change', { bubbles: true }));
    },
    // Elige una opción de una lista por su texto (o por su valor)
    elegir: async function (sel, re) {
      if (!sel) { falta('elegir', 'sin selector'); return; }
      var e = await hasta(function () { return $(sel); }, 4000); if (!e) { falta('elegir', sel); return; }
      foco(e);
      var op = [].slice.call(e.options).find(function (o) { return re.test(o.textContent) || re.test(o.value); });
      if (!op) { falta('elegir: opción', sel + ' ' + re); return; }
      var set = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set;
      set.call(e, op.value); e.dispatchEvent(new Event('change', { bubbles: true }));
      await espera(500);
    },
    // Campo por su etiqueta, dentro de la ventana abierta
    campo: function (re) {
      var raiz = document.querySelector('[role=dialog]') || document;
      var l = [].slice.call(raiz.querySelectorAll('label')).find(function (x) { return re.test(x.textContent); });
      if (!l) return null;
      var c = l.htmlFor ? document.getElementById(l.htmlFor) : l.querySelector('input,select,textarea');
      if (c && !c.id) c.id = 'tg-c' + Math.random().toString(36).slice(2);
      return c ? '#' + CSS.escape(c.id) : null;
    },
    // Baja por toda la pantalla y vuelve a subir, para que se vea todo lo que contiene
    recorrer: async function (ms) {
      foco(null);
      var m = document.querySelector('.main');
      var caja2 = m && m.scrollHeight > m.clientHeight + 10 ? m : document.scrollingElement;
      var total = caja2.scrollHeight - caja2.clientHeight; if (total <= 0) return;
      var bajar = ms * 0.82, t0 = performance.now();
      await new Promise(function (ok) {
        (function paso(t) {
          var x = Math.min(1, (t - t0) / bajar), s = x < .5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
          caja2.scrollTop = total * s; if (x < 1) requestAnimationFrame(paso); else ok();
        })(t0);
      });
      await espera(300);
      caja2.scrollTo({ top: 0, behavior: 'smooth' });
      await espera(ms * 0.15);
    },
    // Muestra en el celular el mensaje que se envía por WhatsApp
    whatsapp: function () {
      var m = $('#nMsg'); $('#tg-burbuja').textContent = m ? m.value : '';
      var d = $('#tg-dest'); var t = $('#nTel'); if (d) d.textContent = t ? '+57 ' + t.value : 'WhatsApp';
      $('#tg-movil').classList.add('ver');
    }
  };

  // ===================== LENGUAJE 3.3 =====================
  var arrastrada = false, cur = { x: innerWidth * 0.6, y: innerHeight * 0.55 }, despT = 0;
  var H = { e: null, x: 0, y: 0, w: 0, h: 0, raf: 0, nuevo: true, pad: 8 };
  function capa(id, html) {
    var e = document.getElementById(id);
    if (!e) { e = document.createElement('div'); e.id = id; if (html) e.innerHTML = html; document.body.appendChild(e); }
    return e;
  }
  function subir(e, o) {
    if (!e || !o) return e;
    if (o.caja) { var c = e.closest('.card, section, .pm-plan, [role=dialog]'); if (c && c.getBoundingClientRect().height < innerHeight * 0.7) e = c; }
    for (var k = 0; k < (o.padre || 0) && e.parentElement && e.parentElement !== document.body; k++) e = e.parentElement;
    return e;
  }
  async function objetivo(t, sel, ms) {
    if (!t) return null;
    if (t.nodeType === 1) return t;
    return await hasta(function () {
      if (typeof t === 'string') { try { var e = document.querySelector(t); return visible(e) && !fuera(e) ? e : null; } catch (x) { return null; } }
      return buscar(t, sel || 'h1,h2,h3,h4,button,a,label,b,strong');
    }, ms || 2500);
  }
  var norm = function (e) { return (e.textContent || '').replace(/\s+/g, ' ').trim(); };

  // --- HALO: un solo marco que se desliza de un elemento al siguiente; nunca parpadea
  function halo(e, o) {
    o = o || {};
    var h = capa('tg-halo');
    if (!e) { H.e = null; h.classList.remove('ver', 'velo'); return; }
    if (!h.classList.contains('ver')) H.nuevo = true;
    H.e = e; H.pad = o.pad == null ? 8 : o.pad;
    h.classList.toggle('velo', o.velo !== false);
    h.classList.add('ver');
    if (H.raf) return;
    (function seguir() {
      if (!H.e) { H.raf = 0; return; }
      if (!H.e.isConnected) { H.raf = 0; halo(null); return; }
      var r = H.e.getBoundingClientRect(), p = H.pad;
      if (!r.width && !r.height) { h.style.opacity = '0'; H.raf = requestAnimationFrame(seguir); return; }
      h.style.opacity = '';
      var x = Math.max(4, r.left - p), y = Math.max(4, r.top - p);
      var w = Math.min(innerWidth - 4, r.right + p) - x, hh = Math.min(innerHeight - 4, r.bottom + p) - y;
      // Celular: el marco termina antes del subtítulo (lo que siga debajo queda fuera del resaltado, no tapado)
      if (MOVIL.matches && caja.classList.contains('ver') && !caja.classList.contains('arriba')) { var ct = caja.getBoundingClientRect().top - 6; if (y < ct - 24) hh = Math.min(hh, ct - y); }
      if (H.nuevo) { H.x = x; H.y = y; H.w = w; H.h = hh; H.nuevo = false; }
      else { var k = 0.12; H.x += (x - H.x) * k; H.y += (y - H.y) * k; H.w += (w - H.w) * k; H.h += (hh - H.h) * k; }
      h.style.transform = 'translate(' + H.x + 'px,' + H.y + 'px)';
      h.style.width = Math.max(0, H.w) + 'px'; h.style.height = Math.max(0, H.h) + 'px';
      h.style.borderRadius = Math.min(14, Math.max(4, H.h / 2)) + 'px';
      H.raf = requestAnimationFrame(seguir);
    })();
  }
  // --- El subtítulo nunca tapa lo resaltado: primero se desplaza la pantalla; si no se puede, el subtítulo sube
  function despejar(e) {
    clearTimeout(despT);
    despT = setTimeout(function () {
      if (!e || !e.isConnected) return;
      var r = e.getBoundingClientRect(), w = caja.offsetWidth, h = caja.offsetHeight;
      var sl = (innerWidth - w) / 2, st = innerHeight - 20 - h - 16;
      var choca = r.bottom > st && r.right > sl && r.left < sl + w;
      if (!choca) { caja.classList.remove('arriba'); return; }
      var m = e.closest('.main');
      // Solo se desplaza si a la pantalla le queda recorrido suficiente (al final de la página no puede: entonces sube el subtítulo)
      var falta = r.bottom - st + 24, queda = m ? m.scrollHeight - m.clientHeight - m.scrollTop : 0;
      if (m && !e.closest('[role=dialog]') && r.height < st - 120 && queda >= falta - 4) { m.scrollBy({ top: falta, behavior: 'smooth' }); caja.classList.remove('arriba'); return; }
      if (r.top > 140 + h) caja.classList.add('arriba');
    }, 650);
  }
  // --- El texto del subtítulo cambia con un fundido corto
  function ponerTexto(t) {
    var el = $('#tg-txt'); if (!el || el.textContent === t) return;
    el.classList.add('cambia');
    setTimeout(function () {
      el.textContent = t; el.classList.remove('cambia');
      if (t && lineasDe(t) > 3) console.warn('[demo] SUBTÍTULO CON MÁS DE 3 LÍNEAS · ' + t.slice(0, 60));
    }, 180);
  }
  // --- SUBTÍTULOS DE MÁXIMO 3 LÍNEAS en cualquier pantalla: la frase se parte en trozos que caben (medidos con el ancho y la
  // letra reales del recuadro), de preferencia después de un punto, coma, punto y coma o dos puntos. Cada trozo es también
  // lo que se le pasa a la voz, así el texto y la voz van juntos. Máximo 26 palabras por trozo (voz robusta, ver hablar).
  var medidor = null;
  function lineasDe(t) {
    var tx = $('#tg-txt'); if (!tx) return 1;
    if (!medidor) { medidor = document.createElement('div'); medidor.className = 'txt'; medidor.setAttribute('aria-hidden', 'true');
      medidor.style.cssText = 'position:absolute;visibility:hidden;pointer-events:none;left:0;top:0;transition:none'; caja.appendChild(medidor); }
    medidor.style.width = (tx.clientWidth || caja.clientWidth - 30) + 'px';
    medidor.textContent = t;
    var lh = parseFloat(getComputedStyle(medidor).lineHeight) || 24;
    return Math.round(medidor.offsetHeight / lh);
  }
  function partirSub(texto) {
    var pal = texto.split(/\s+/).filter(Boolean), r = [], cur = [];
    if (!MOVIL.matches && lineasDe(texto) <= 3) return [texto];
    var cabe = function (l) { return (!MOVIL.matches || l.length <= 26) && lineasDe(l.join(' ')) <= 3; };
    pal.forEach(function (w) {
      var prueba = cur.concat(w);
      if (!cur.length || cabe(prueba)) { cur = prueba; return; }
      var corte = -1;
      for (var i = cur.length - 1; i >= Math.floor(cur.length * 0.45); i--) if (/[.,;:?!»]$/.test(cur[i])) { corte = i; break; }
      if (corte >= 0 && corte < cur.length - 1) { r.push(cur.slice(0, corte + 1).join(' ')); cur = cur.slice(corte + 1).concat(w); }
      else { r.push(cur.join(' ')); cur = [w]; }
    });
    if (cur.length) r.push(cur.join(' '));
    return r;
  }
  // Alto del subtítulo con 3 líneas (para que las láminas del celular dejen libre ese espacio: movil.css, --tg-subh)
  function medirSub() {
    var tx = $('#tg-txt'); if (!tx) return;
    var lh = parseFloat(getComputedStyle(tx).lineHeight) || 24;
    var h = caja.offsetHeight - tx.offsetHeight + 3 * lh;
    document.documentElement.style.setProperty('--tg-subh', Math.ceil(h) + 'px');
  }
  window.addEventListener('resize', function () { setTimeout(medirSub, 100); });
  // Celular: al aparecer un elemento nuevo de la lámina, el panel se desplaza solo para que se vea (nunca queda abajo)
  var segT = 0;
  new MutationObserver(function (ms) {
    if (!MOVIL.matches) return;
    var ult = null;
    ms.forEach(function (m) {
      var t = m.target; if (!t.classList || t.id === 'tg-lam') return;
      var antes = ' ' + (m.oldValue || '') + ' ';
      if ((t.classList.contains('ver') && antes.indexOf(' ver ') < 0) || (t.classList.contains('on') && antes.indexOf(' on ') < 0)) if (t.closest('#tg-lam')) ult = t;
    });
    if (ult) { clearTimeout(segT); segT = setTimeout(function () { if (ult.isConnected) ult.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, 80); }
  }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['class'], attributeOldValue: true });
  // Celular: un toque sobre el subtítulo muestra u oculta Pausa y los pasos (no hay «hover»)
  caja.addEventListener('click', function (e) { if (e.target.tagName !== 'BUTTON') caja.classList.toggle('toca'); });

  // soltar() sin datos suelta el halo (como en la 3.3). soltar(sel, nombre) adjunta un PDF FICTICIO al campo de archivo:
  // se arma en memoria con la cabecera %PDF- que exige validarCarga (frontend/src/dominio/requerimientos.ts:200) y se
  // asigna con DataTransfer, que Chrome y Edge permiten en un input type=file.
  A.soltar = async function (sel, nombre) {
    if (!sel) { foco(null); return; }
    var e = await hasta(function () { return $(sel); }, 4000); if (!e) { falta('soltar', sel); return; }
    await A.cursor(e, { clic: 'simula' });
    var pdf = '%PDF-1.4\n% Soporte FICTICIO de la demostración de Control de Entes 3.0 (datos de ejemplo)\n' +
      '1 0 obj <</Type /Catalog /Pages 2 0 R>> endobj\n2 0 obj <</Type /Pages /Kids [] /Count 0>> endobj\n' +
      'trailer <</Root 1 0 R>>\n%%EOF\n';
    try {
      var dt = new DataTransfer(); dt.items.add(new File([pdf], nombre || 'soporte-ejemplo.pdf', { type: 'application/pdf' }));
      e.files = dt.files;
      e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true }));
    } catch (x) { falta('soltar: el navegador no permitió adjuntar', x && x.message); }
    foco(e, { pad: 6 });
    await espera(600);
  };
  // Fija el valor de un campo (fechas) de una vez, con los eventos que espera React
  A.fijar = async function (sel, valor) {
    var e = await hasta(function () { return $(sel); }, 4000); if (!e) { falta('fijar', sel); return; }
    await A.cursor(e, { clic: 'simula' }); foco(e, { pad: 6 });
    poner(e, valor); e.dispatchEvent(new Event('change', { bubbles: true }));
    await espera(500);
  };
  // Valor actual de un campo (para rotular lo que la app calculó, sin escribir cifras a mano)
  A.valor = function (sel) { var e = $(sel); return e ? e.value : ''; };
  A.marca = async function (re, o) {
    o = o || {};
    if (typeof re === 'string') re = new RegExp('^' + re.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$');
    var e = await hasta(function () { return buscar(re, o.sel || 'h1,h2,h3,h4,button,a,label,b,strong'); }, o.ms || 4000);
    if (!e) { foco(null); falta('marca', (re || '') + ' en ' + (o.sel || 'títulos y botones')); return; }
    e = subir(e, o); await alAlcance(e);
    foco(e, o);
  };

  // --- LÁMINAS (demo DATIC): panel con la identidad de la 3.0 para arquitectura, seguridad, cifras y agentes.
  // A.lamina(html, {vidrio}) | A.lamina(null) · A.ver(n) muestra el elemento .it número n · A.verTodo()
  // A.cifra() anima de 0 al valor de cada [data-n] visible (formato de Colombia; data-dec = decimales)
  A.lamina = function (html, o) {
    o = o || {};
    var l = capa('tg-lam', '<div class="lam-in"></div>'), c = l.querySelector('.lam-in');
    // Al salir: se desvanece (datic.css, #tg-lam con visibility hidden) y, terminado el desvanecido, se vacía el contenido
    if (!html) {
      l.classList.remove('ver'); c.classList.remove('entra');
      setTimeout(function () { if (!l.classList.contains('ver')) c.innerHTML = ''; }, 700);
      return espera(350);
    }
    A.ocultarCursor(); foco(null); clearTimeout(despT); caja.classList.remove('arriba'); A.rotulo(null); caja.classList.add('abajo');
    var poner2 = function () {
      c.innerHTML = html; l.classList.toggle('vidrio', !!o.vidrio); l.classList.toggle('oscuro', !!o.oscuro); l.scrollTop = 0;
      void l.offsetWidth; l.classList.add('ver'); requestAnimationFrame(function () { c.classList.add('entra'); });
    };
    if (l.classList.contains('ver')) { c.classList.remove('entra'); c.classList.add('sale'); return espera(330).then(function () { c.classList.remove('sale'); poner2(); return espera(450); }); }
    poner2(); return espera(600);
  };
  // Agrega una clase a un elemento de la lámina (p. ej. la fecha que se pone roja)
  A.clase = function (sel, cl) { var e = document.querySelector('#tg-lam ' + sel); if (e) e.classList.add(cl); else falta('clase', sel); };
  // A.encender(sel): enciende (clase «on») TODOS los elementos de la lámina que cumplen sel; ej. los cables de un diagrama
  A.encender = function (sel) { var es = document.querySelectorAll('#tg-lam ' + sel); if (!es.length) falta('encender', sel); es.forEach(function (e) { e.classList.add('on'); }); };
  A.ver = function (n) { var it = document.querySelectorAll('#tg-lam .it')[n]; if (it) it.classList.add('ver'); else falta('ver', 'elemento ' + n + ' de la lámina'); };
  A.verTodo = function (ms) {
    var l = document.querySelectorAll('#tg-lam .it');
    [].forEach.call(l, function (e, k) { setTimeout(function () { e.classList.add('ver'); }, k * (ms || 350)); });
    return espera(l.length * (ms || 350));
  };
  A.cifra = async function (sel, ms) {
    var l = [].slice.call(document.querySelectorAll('#tg-lam ' + (sel || '[data-n]')));
    if (!l.length) { falta('cifra', sel || '[data-n]'); return; }
    var fmt = function (v, d) { return v.toLocaleString('es-CO', { minimumFractionDigits: d, maximumFractionDigits: d }); };
    // Tope de 0,6 s (pasada con voz, 8-dic-2026): la cifra debe estar completa antes de que la voz la diga
    var dur = Math.min(ms || 600, 600), t0 = performance.now();
    await new Promise(function (ok) {
      (function cuadro(t) {
        var x = Math.min(1, (t - t0) / dur), k = 1 - Math.pow(1 - x, 3);
        l.forEach(function (e) { var d = +(e.dataset.dec || 0); e.textContent = fmt(+e.dataset.n * k, d); });
        if (x < 1) requestAnimationFrame(cuadro); else ok();
      })(t0);
    });
  };

  // --- Ingreso visible del Super administrador: correo, contraseña, pantalla del código de 6 dígitos y entrada.
  // Usa la cuenta ficticia y el código ficticio 123456 de la variante demo (frontend/src/datos/demo/index.ts:1-3, :47-48).
  A.ingresoLento = async function (correo) {
    var salir = $('[aria-label="Salir"]');
    if (salir) { await A.cursor(salir, { clic: 'simula' }); salir.click(); }
    var em = await hasta(function () { return $('input[type=email]'); }, 8000);
    if (!em) { falta('ingreso visible', 'campo de correo'); return; }
    A.ocultarCursor(); poner(em, correo); foco(em, { pad: 6 }); await espera(300);
    await A.escribir('input[type=password]', 'demo'); await espera(150);
    var b = botonTexto(/^Ingresar$/); if (b) { await A.cursor(b, { clic: 'simula' }); b.click(); }
    var c = await hasta(function () { return $('input[autocomplete="one-time-code"]'); }, 6000);
    if (!c) { falta('ingreso visible', 'pantalla del código'); return; }
    await A.marca(/^Código de 6 dígitos/, { sel: 'label', padre: 1 }); await espera(500);
    await A.escribir('input[autocomplete="one-time-code"]', '123456'); await espera(200);
    b = botonTexto(/^Ingresar$/); if (b) { await A.cursor(b, { clic: 'simula' }); b.click(); }
    await hasta(function () { return $('a.nav-item'); }, 10000);
    A.ocultarCursor(); foco(null);
    sesion = correo;
  };

  // --- Apertura: escudo que viaja al logo del menú y fundido
  A.telon = function () {
    var logo = document.querySelector('#tg-portada img, #tg-final img');
    var t = capa('tg-telon', logo ? '<img src="' + logo.src + '" alt="">' : '');
    t.classList.remove('abrir'); void t.offsetWidth; t.classList.add('ver');
  };
  A.revelar = async function () {
    var t = $('#tg-telon'); if (!t) { A.telon(); t = $('#tg-telon'); }
    await espera(450);
    var img = t.querySelector('img'), dst = document.querySelector('aside img');
    if (img && dst && dst.getBoundingClientRect().width) {
      var a = img.getBoundingClientRect(), b = dst.getBoundingClientRect();
      img.style.transition = 'transform .6s cubic-bezier(.22,.61,.36,1), filter .6s';
      img.style.transform = 'translate(' + (b.left + b.width / 2 - a.left - a.width / 2) + 'px,' + (b.top + b.height / 2 - a.top - a.height / 2) + 'px) scale(' + (b.width / a.width) + ')';
      img.style.filter = 'none';
      await espera(450);
    }
    t.classList.add('abrir');
    await espera(700);
    t.remove();
  };

  // --- Puntero sobrio. o.clic: true (hace clic) | 'simula' (solo la onda)
  A.cursor = async function (t, o) {
    o = o || {};
    var e = await objetivo(t, o.sel || 'button,a,input,select,textarea,[role=button],h2,h3');
    if (!e) return null;
    if (o.scroll !== false) { e.scrollIntoView({ block: 'center', behavior: 'smooth' }); await espera(300); }
    var c = capa('tg-cursor', '<svg viewBox="0 0 24 24"><path d="M3 2l7 19 2.6-7.4L20 11z" fill="#fff" stroke="#041a40" stroke-width="1.6" stroke-linejoin="round"/></svg>');
    var r = e.getBoundingClientRect(); if (!r.width) return e;
    var x = r.left + Math.min(r.width / 2, 60), y = r.top + r.height / 2;
    if (!c.classList.contains('ver')) { c.style.transition = 'none'; c.style.transform = 'translate(' + cur.x + 'px,' + cur.y + 'px)'; void c.offsetWidth; c.style.transition = ''; c.classList.add('ver'); }
    var ms = Math.max(280, Math.min(500, Math.hypot(x - cur.x, y - cur.y) * 0.6)); // RITMO: antes 450-900 ms
    c.style.transitionDuration = ms + 'ms, .4s';
    c.style.transform = 'translate(' + (x - 4) + 'px,' + (y - 2.5) + 'px)';
    cur = { x: x, y: y };
    await espera(ms + 60);
    if (o.clic) {
      c.classList.add('pulsa');
      var w = document.createElement('div'); w.className = 'tg-onda'; w.style.left = x + 'px'; w.style.top = y + 'px';
      document.body.appendChild(w); setTimeout(function () { w.remove(); }, 600);
      await espera(150); c.classList.remove('pulsa');
      if (o.clic === true) e.click();
    }
    return e;
  };
  // Devuelve el subtítulo a su lugar de abajo (p. ej. tras cerrar una ventana que lo había hecho subir)
  A.abajo = function () { clearTimeout(despT); caja.classList.remove('arriba'); };
  A.ocultarCursor = function () { var c = $('#tg-cursor'); if (c) c.classList.remove('ver'); };

  // --- Efectos retirados: quedan sin efecto para que ninguna llamada del guion falle
  A.zoom = function () { return Promise.resolve(); };
  A.pulso = function () { return Promise.resolve(); };
  A.cascada = function () { return Promise.resolve(); };
  A.mira = function (t, etiqueta, o) { return t ? A.marca(t, o) : Promise.resolve(); };

  // --- Contadores (solo en la apertura): respeta 2.417 y 39,6 %; no toca fechas, horas, teléfonos ni años
  A.contar = async function (t, o) {
    o = o || {};
    var r = subir(await objetivo(t, o.sel || 'h1,h2,h3,div'), o); if (!r) return;
    var NUM = /\d{1,3}(?:\.\d{3})+(?:,\d+)?|\d+(?:,\d+)?/g, nodos = [];
    var w = document.createTreeWalker(r, NodeFilter.SHOW_TEXT, null);
    while (w.nextNode()) { var n = w.currentNode; if (/\d/.test(n.nodeValue) && !/[\/:+@]/.test(n.nodeValue)) nodos.push({ n: n, orig: n.nodeValue }); }
    if (!nodos.length) return;
    var fmt = function (m, k) {
      if (/^(19|20)\d\d$/.test(m)) return m;
      var dec = (m.split(',')[1] || '').length, v = parseFloat(m.replace(/\./g, '').replace(',', '.')) * k;
      var p = v.toFixed(dec).split('.'), ent = p[0];
      if (m.indexOf('.') > -1) ent = ent.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
      return ent + (dec ? ',' + p[1] : '');
    };
    var dur = o.ms || 1400, t0 = performance.now();
    await new Promise(function (ok) {
      (function cuadro(tt) {
        var x = Math.min(1, (tt - t0) / dur), k = 1 - Math.pow(1 - x, 3);
        nodos.forEach(function (d) { if (d.n.isConnected) d.n.nodeValue = d.orig.replace(NUM, function (m) { return fmt(m, k); }); });
        if (x < 1) requestAnimationFrame(cuadro); else ok();
      })(t0);
    });
    nodos.forEach(function (d) { if (d.n.isConnected) d.n.nodeValue = d.orig; });
  };

  // --- Pasos del ciclo dentro del subtítulo: A.hud([etiquetas]) | A.hud(n) | A.hud('todo') | A.hud(null)
  A.hud = function (x) {
    var t = caja.querySelector('.tit'); if (!t) return;
    var h = t.querySelector('#tg-pasos'); if (!h) { h = document.createElement('span'); h.id = 'tg-pasos'; t.appendChild(h); }
    if (x === null || x === false) { caja.classList.remove('con-pasos'); return; }
    if (Array.isArray(x)) {
      if (h.dataset.l !== x.join('|')) { h.dataset.l = x.join('|'); h.innerHTML = x.map(function (p) { return '<span>' + p + '</span>'; }).join('<i></i>'); }
      caja.classList.add('con-pasos'); return;
    }
    var s = h.querySelectorAll('span');
    caja.classList.add('con-pasos');
    if (x === 'todo') { [].forEach.call(s, function (e, k) { setTimeout(function () { e.className = 'on'; }, k * 150); }); return; }
    [].forEach.call(s, function (e, k) { e.className = k < x ? 'hecho' : k === x ? 'on' : ''; });
  };

  // --- Rótulo en la cabecera, con fundido al cambiar
  A.rotulo = function (titulo, ante) {
    var r = capa('tg-rotulo', '<i></i><div><small></small><b></b></div>');
    var b = r.querySelector('b'), s = r.querySelector('small'), n = (r._n = (r._n || 0) + 1);
    if (!titulo) { r.classList.remove('ver'); return; }
    ante = ante || 'Perfil';
    if (r.classList.contains('ver') && b.textContent === titulo && s.textContent === ante) return;
    var poner = function () {
      if (n !== r._n) return; s.textContent = ante; b.textContent = titulo; r.classList.add('ver');
      document.documentElement.style.setProperty('--tg-roth', (r.offsetHeight + 6) + 'px');
    };
    if (r.classList.contains('ver')) { r.classList.remove('ver'); setTimeout(poner, 320); } else requestAnimationFrame(poner);
  };

  // --- Barra de capítulos (sin píldora)
  A.capitulo = function (n) {
    var b = capa('tg-cap'), p = G[n];
    if (b.children.length !== G.length) b.innerHTML = G.map(function () { return '<i></i>'; }).join('');
    [].forEach.call(b.children, function (s, k) { s.className = k < n ? 'hecho' : k === n ? 'ahora' : ''; });
    b.style.opacity = p.sinCapitulo ? 0 : 1;
  };

  // --- Cortina (fundido): A.cortina(titulo, sub, ante) | A.cortina(null)
  A.cortina = async function (titulo, sub, ante) {
    var c = capa('tg-cortina', '<div><small></small><b></b><span></span><em></em></div>');
    if (!titulo) {
      var falta = 900 - (Date.now() - (c._t || 0)); if (falta > 0) await espera(falta); // RITMO: mínimo 900 ms (antes 1300)
      c.classList.add('sale'); await espera(300);
      c.style.transition = 'none'; c.classList.remove('ver', 'sale'); void c.offsetWidth; c.style.transition = '';
      return;
    }
    c.querySelector('small').textContent = ante || 'Cambio de perfil';
    c.querySelector('b').textContent = titulo;
    c.querySelector('span').textContent = sub || '';
    c.classList.remove('sale'); void c.offsetWidth; c.classList.add('ver'); c._t = Date.now();
    await espera(350);
  };

  // --- Navegación y clics con el puntero; al abrir una ventana el halo se suelta
  A.navegar = async function (re, ruta) {
    var e = await objetivo(re, 'a.nav-item', 1500);
    if (e) { await alAlcance(e); foco(e, { pad: 4 }); await A.cursor(e, { clic: 'simula' }); e.click(); await espera(600); cerrarMenu(); }
    else { falta('navegar: opción del menú', re); if (ruta) await A.ir(ruta); }
    var m = document.querySelector('.main'); if (m) m.scrollTo(0, 0);
  };
  A.clic = async function (re) {
    var b = await hasta(function () { var x = botonTexto(re); return x && !x.disabled ? x : null; }, 5000);
    if (!b) { falta('clic', re); return; }
    foco(b, { pad: 6 }); await A.cursor(b, { clic: 'simula' }); b.click(); await espera(150);
    if (document.querySelector('[role=dialog]')) foco(null);
    await espera(250);
  };
  // --- Detiene «Reproducir» y deja el tablero en el último mes (las cifras vuelven a 12 y 8)
  A.detener = async function () {
    var p = buscar(/^(Pausa|Pausar)$/, 'main button'); if (p) { p.click(); await espera(200); }
    var r = document.querySelector('main input[type=range], .main input[type=range]');
    if (r) {
      var set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      set.call(r, r.max); r.dispatchEvent(new Event('input', { bubbles: true })); r.dispatchEvent(new Event('change', { bubbles: true }));
    }
    await espera(500);
  };
  var _escribir = A.escribir, _elegir = A.elegir, _recorrer = A.recorrer, _mostrar = A.mostrar;
  A.escribir = async function (sel, texto) { if (sel) await A.cursor(sel, { clic: 'simula' }); return _escribir(sel, texto); };
  A.elegir = async function (sel, re) { if (sel) await A.cursor(sel, { clic: 'simula' }); return _elegir(sel, re); };
  A.recorrer = async function (ms) { A.ocultarCursor(); return _recorrer(ms); };
  A.mostrar = function (id) { A.ocultarCursor(); foco(null); return _mostrar(id); };

  A.limpiarEfectos = function () {
    A.ocultarCursor(); caja.classList.remove('arriba');
    var t = $('#tg-telon'); if (t && paso !== 0) t.remove();
    var c = $('#tg-cortina'); if (c) { c.style.transition = 'none'; c.classList.remove('ver', 'sale'); void c.offsetWidth; c.style.transition = ''; }
  };
  // =================== FIN LENGUAJE 3.3 ===================

  // Una sola entrada a la vez (la diapositiva puede adelantar la del paso siguiente)
  var entrando = Promise.resolve();
  function entrar(correo) { entrando = entrando.then(function () { return entrarYa(correo); }); return entrando; }
  // Pantalla de ingreso de la 3.0 (frontend/src/features/sesion/PantallaIngreso.tsx:133-157): campos #correo y #clave
  // (CampoClave, shared/ui/componentes.tsx:88, cambia type password/text con el ojo) y, en el segundo paso, #codigo.
  // Se buscan por id y solo dentro de un formulario, para no confundirlos con otros correos de la app (Cuentas, Configuración).
  function campoIngreso(id) { var e = $('form #' + id); return visible(e) ? e : null; }
  function aviso(que) { console.warn('[demo] aviso · cambio de perfil · ' + que); falta('cambio de perfil: ' + que, sesion + ' → ' + correoPedido); }
  var correoPedido = '';
  async function entrarYa(correo) {
    correoPedido = correo;
    try {
      if (sesion === correo && $('a.nav-item')) return;
      var salir = $('[aria-label="Salir"]');
      if (salir) {
        salir.click();
        if (!(await hasta(function () { return !$('a.nav-item'); }, 8000))) aviso('el menú no se cerró tras «Salir»');
      }
      var em = await hasta(function () { return campoIngreso('correo'); }, 8000);
      var cl = await hasta(function () { return campoIngreso('clave'); }, 4000);
      if (!em || !cl) { aviso('no apareció ' + (!em ? 'el campo de correo' : 'el campo de contraseña')); return; }
      poner(em, correo); poner(cl, 'demo');
      await espera(250);
      var b = botonTexto(/^Ingresar$/); if (b) b.click(); else aviso('no apareció el botón Ingresar');
      // El administrador pide además el código de 6 dígitos; los demás perfiles entran directo
      var listo = await hasta(function () { return $('a.nav-item') || campoIngreso('codigo'); }, 8000);
      var c = campoIngreso('codigo');
      if (c && !$('a.nav-item')) { poner(c, '123456'); await espera(250); b = botonTexto(/^Ingresar$/); if (b) b.click(); }
      else if (!listo) aviso('no apareció el menú ni el código tras «Ingresar»');
      if (await hasta(function () { return $('a.nav-item'); }, 10000)) sesion = correo;
      else aviso('no apareció el menú de la app');
    } catch (e) {
      aviso('error ' + (e && e.message ? e.message : e));
    }
  }

  function limpiar() {
    foco(null);
    ['tg-correo', 'tg-linea', 'tg-final', 'tg-diapo', 'tg-cel', 'tg-movil', 'tg-lam'].forEach(function (id) { var e = $('#' + id); if (e) e.classList.remove('ver'); });
    var d = document.querySelector('[role=dialog]');
    if (d) { var b = buscar(/^(Cancelar|Cerrar)$/, '[role=dialog] button'); if (b) b.click(); }
    caja.style.display = '';
    if (A.limpiarEfectos) A.limpiarEfectos();
  }

  function totalFrases() { return G.reduce(function (n, p) { return n + p.frases.length; }, 0); }
  function hechas() { var n = 0; for (var k = 0; k < paso; k++) n += G[k].frases.length; return n + frase + 1; }

  async function irPaso(n) {
    paso = Math.max(0, Math.min(G.length - 1, n)); frase = 0;
    var g = ++gen, p = G[paso];
    limpiar();
    if (p.apertura) A.telon();
    $('#tg-tit').textContent = p.t;
    A.capitulo(paso);
    if (p.diapo) {
      caja.classList.add('abajo'); A.rotulo(null);
      $('#tg-dk').textContent = p.diapo.k; $('#tg-dh').textContent = p.diapo.h; $('#tg-dp').textContent = p.diapo.pie || '';
      $('#tg-dg').innerHTML = (p.diapo.columnas || []).map(function (c) { return '<div class="col">' + c + '</div>'; }).join('') + p.diapo.i.map(function (x, k) {
        return '<div class="it"' + (p.diapo.i.length % 2 === 1 && k === p.diapo.i.length - 1 ? ' style="grid-column:1/-1"' : '') + '><b>' + x[0] + '</b><span>' + x[1] + '</span></div>';
      }).join('');
      $('#tg-diapo').classList.toggle('vidrio', !!p.diapo.vidrio);
      A.mostrar('tg-diapo');
      var sig = G[paso + 1];
      // Con vidrio, solo se prepara el paso siguiente si no exige otro perfil (no debe verse el inicio de sesión)
      if (sig && sig.rol && (!p.diapo.vidrio || sig.rol === sesion)) entrar(sig.rol).then(function () { if (sig.ir && G[paso] === p) return A.ir(sig.ir); });
    } else {
      caja.classList.toggle('abajo', !!p.abajo);
      if (p.rol && p.rol !== sesion && !p.apertura) {
        var ct = p.cortina || ['Cambio de perfil', p.perfil || p.t, p.perfilSub];
        ponerTexto('');
        await A.cortina(ct[1], ct[2], ct[0]);
        if (g !== gen) return;
        // La lámina del capítulo anterior se retira detrás de la cortina (no reaparece al levantarla; p. ej. 3.6 → 3.9)
        if ($('#tg-lam') && $('#tg-lam').classList.contains('ver')) A.lamina(null);
        await entrar(p.rol); if (g !== gen) return;
        if (p.ir) await A.ir(p.ir);
        await A.cortina(null);
      } else {
        if (p.rol) await entrar(p.rol);
        if (g !== gen) return;
        if (p.ir) await A.ir(p.ir);
      }
      if (p.rotulo) A.rotulo(p.rotulo[1], p.rotulo[0]); else if (p.perfil) A.rotulo(p.perfil, 'Perfil'); else A.rotulo(null);
    }
    if (g !== gen) return;
    decir(g);
  }

  var vozHecha = false, vozP = Promise.resolve(), vozOk = null;
  async function decir(g) {
    var p = G[paso], f = p.frases[frase];
    vozHecha = false; vozP = new Promise(function (r) { vozOk = r; }); pausaExtra = 0; caja.style.visibility = '';
    var reg = registrar(f), t0a = Date.now();
    $('#tg-prog').style.width = (hechas() / totalFrases() * 100) + '%';
    // La pantalla se mueve MIENTRAS la voz dice la frase (sincronizado); se pasa a la siguiente cuando ambas terminan
    var accion = Promise.resolve().then(function () { return f[1](A); }).catch(function (e) { console.warn('guion', e); })
      .then(function () { reg.accion = Math.round((Date.now() - t0a) / 100) / 10; guardarRegistro(); }); // segundos de la acción
    hablar(f[0], async function () {
      vozHecha = true; vozOk();
      var tv = Date.now();
      await accion;
      if (diag && !window.TG_SILENCIO) {
        reg.vozSeg = Math.round((tv - t0a) / 100) / 10; reg.arranque = diag.arranque === null ? null : Math.round(diag.arranque / 100) / 10;
        reg.finVoz = diag.fin; reg.reintentos = diag.reintentos; reg.esperaAccion = Math.round((Date.now() - tv) / 100) / 10; guardarRegistro();
        console.log('[demo] tiempos ' + reg.id + ' · voz ' + reg.vozSeg + ' s (arranque ' + reg.arranque + ' s, fin: ' + reg.finVoz + ', reintentos ' + reg.reintentos + ') · acción ' + reg.accion + ' s · espera tras la voz ' + reg.esperaAccion + ' s');
      }
      // Gancho SOLO para las pruebas automáticas (no existe en la demo normal): mide la pantalla al final de cada frase
      if (typeof window.TG_MEDIR === 'function') { try { await window.TG_MEDIR(f[2] || paso + '.' + frase); } catch (e) {} }
      if (g !== gen || pausado) return;
      var pausaSig = pausaExtra || (frase < p.frases.length - 1 ? 180 : 650);
      temporizador = setTimeout(function () {
        if (g !== gen || pausado) return;
        if (frase < p.frases.length - 1) { frase++; decir(g); }
        else if (paso < G.length - 1) irPaso(paso + 1);
        else {
          // Fin: duración total y tabla por frase en la consola (también quedan en sessionStorage)
          var tot = Math.round((Date.now() - T0) / 100) / 10;
          tiempos.push({ paso: paso, capitulo: 'FIN', id: 'fin', seg: tot, hora: new Date().toLocaleTimeString('es-CO'), voz: '', texto: '' });
          guardarRegistro();
          console.log('[demo] FIN · duración total ' + mmss(tot) + ' · elementos no encontrados: ' + faltas.length);
          if (console.table) { console.table(tiempos.map(function (r) { return { frase: r.id, inicio: mmss(r.seg), capitulo: r.capitulo }; })); if (faltas.length) console.table(faltas); }
          if (window.TG_FIN_URL && !window.TG_SILENCIO) setTimeout(function () { location.href = window.TG_FIN_URL; }, 800);
        }
      }, pausaSig);
    });
  }

  // VOZ MÁS HUMANA (Erika, 8-dic-2026, noche: la voz de Chrome «Microsoft Raúl» le pareció horrible; puede ser de mujer).
  // Orden: 1) Salome (es-CO, mujer) natural; 2) Gonzalo (es-CO, hombre) natural; 3) cualquier otra voz «Online (Natural)» en
  // español, primero de Colombia, luego México (Dalia, Jorge…) y España (Elvira, Álvaro…); 4) cualquier es-CO; 5) cualquier es.
  // Nombres neuronales verificados en la documentación oficial de Microsoft (Azure Speech, language-support, 8-dic-2026):
  // es-CO-SalomeNeural, es-CO-GonzaloNeural, es-MX-DaliaNeural, es-ES-ElviraNeural. Edge las muestra con otro nombre
  // visible («… Online (Natural) - Spanish (…)», no confirmado en documentación oficial): por eso se empareja por subcadenas.
  // La portada tiene un selector «Voz» (por defecto la primera de este orden) y el botón «Probar voz».
  var vozElegida = '';
  var esNatural = function (x) { return /natural/i.test(x.name) || /online/i.test(x.name); };
  var esEs = function (x) { return /^es/i.test(x.lang); };
  function vocesNaturales() {
    var v = 'speechSynthesis' in window ? speechSynthesis.getVoices() : [];
    var pr = function (x) {
      if (/Salome/i.test(x.name)) return 0; if (/Gonzalo/i.test(x.name)) return 1;
      if (/^es[-_]CO/i.test(x.lang)) return 2; if (/Dalia/i.test(x.name)) return 3; if (/Elvira/i.test(x.name)) return 4;
      if (/^es[-_]MX/i.test(x.lang)) return 5; if (/^es[-_]ES/i.test(x.lang)) return 6; return 7;
    };
    return v.filter(function (x) { return esEs(x) && esNatural(x); }).sort(function (p, q2) { return pr(p) - pr(q2); });
  }
  // iPhone (Safari) y Android (Chrome) no tienen Salome ni Gonzalo: se elige por país, es-CO > es-US > es-MX > es-ES > otra es-*
  // (pedido de Erika, 8-dic-2026, noche); a igual país, la voz predeterminada del equipo primero.
  var PAIS = ['CO', 'US', 'MX', 'ES'];
  var rangoPais = function (x) { var m = /^es[-_]([a-z]{2})/i.exec(x.lang || ''); var k = m ? PAIS.indexOf(m[1].toUpperCase()) : -1; return k < 0 ? PAIS.length : k; };
  function elegirVoz() {
    var v = 'speechSynthesis' in window ? speechSynthesis.getVoices() : [];
    if (vozElegida) { var s = v.find(function (x) { return x.name === vozElegida; }); if (s) return s; }
    var n = vocesNaturales(); if (n.length) return n[0];
    var es = v.filter(esEs).sort(function (p, q2) { return (rangoPais(p) - rangoPais(q2)) || ((q2.default ? 1 : 0) - (p.default ? 1 : 0)); });
    return es[0] || null;
  }
  // Llena el selector de la portada: las voces naturales en español; si no hay ninguna, las demás voces en español y el aviso
  function llenarVoces() {
    var sel = $('#tg-vozsel'), av = $('#tg-voznat'); if (!sel || !('speechSynthesis' in window)) return;
    var n = vocesNaturales(), lista = n.length ? n : speechSynthesis.getVoices().filter(esEs).sort(function (p, q2) { return rangoPais(p) - rangoPais(q2); });
    if (av) av.hidden = n.length > 0 || !!window.TG_SILENCIO;
    var actual = (voz && voz.name) || vozElegida;
    sel.innerHTML = lista.map(function (x) { return '<option value="' + x.name.replace(/"/g, '&quot;') + '">' + x.name + ' (' + x.lang + ')</option>'; }).join('') ||
      '<option value="">Sin voces en este navegador</option>';
    if (actual && lista.some(function (x) { return x.name === actual; })) sel.value = actual;
  }
  function mostrarVoz() {
    var i = $('#tg-vozinfo'); if (!i) return;
    if (window.TG_SILENCIO) { i.textContent = 'Modo sin voz (pasada técnica): ' + window.TG_SILENCIO; return; }
    var v = voz || ('speechSynthesis' in window ? elegirVoz() : null);
    llenarVoces();
    var nat = v && esNatural(v);
    i.textContent = v ? 'Voz: ' + v.name + (nat ? ' ✓ natural' : ' · no es una voz natural') : 'Sin voz en español en este navegador: la demostración sigue con subtítulos';
    i.classList.toggle('mal', !nat);
  }
  if ($('#tg-vozsel')) $('#tg-vozsel').onchange = function () { vozElegida = this.value; voz = elegirVoz(); mostrarVoz(); };
  if ($('#tg-probar')) $('#tg-probar').onclick = function () {
    if (!('speechSynthesis' in window)) return;
    voz = elegirVoz(); try { speechSynthesis.cancel(); } catch (e) {}
    var u = new SpeechSynthesisUtterance('Bienvenidos. Esta es la demostración de Control de Entes.');
    u.lang = voz ? voz.lang : 'es-CO'; if (voz) u.voice = voz; u.rate = VEL; u.pitch = 1.0;
    speechSynthesis.speak(u);
  };
  if ('speechSynthesis' in window) speechSynthesis.onvoiceschanged = function () { voz = elegirVoz(); mostrarVoz(); };
  // VOZ ROBUSTA. En Edge/Chrome la voz puede quedar muda en sesiones largas: si se cancela justo antes de hablar,
  // si el navegador descarta la frase antes de terminarla, o si la frase es larga. Por eso: se habla por trozos
  // cortos, se conservan las frases vivas, no se cancela sin necesidad y se reintenta si una frase no arranca.
  var habla = 0, vivos = [];
  // VOZ QUE FALLA (iPhone, Android o sin voces en español): tras 2 trozos que no arrancan, o un error «not-allowed» /
  // «synthesis-failed» / «voice-unavailable» / «language-unavailable», la demo sigue SIN VOZ: subtítulos con el tiempo
  // calculado por la longitud del texto (400 ms por palabra). Nunca se detiene.
  var vozMuda = false, fallasVoz = 0;
  // Diagnóstico de la voz de la frase en curso (pasada con voz del 8-dic-2026, noche: tramos de 11 a 30 s): se anota en el
  // registro y en la consola para separar lo que es del código (vigía, reintentos) de lo que es la máquina o la red.
  var diag = null;
  function enMudo(por) { if (vozMuda) return; vozMuda = true; console.warn('[demo] voz no disponible (' + por + '): sigue con subtítulos y tiempos por longitud del texto'); }
  function hablar(texto, fin) {
    clearTimeout(temporizador);
    var partes = partirSub(texto), gid = ++habla, k = 0;
    diag = null;
    if (!partes.length) partes = [''];
    if (window.TG_SILENCIO || vozMuda || !('speechSynthesis' in window)) {
      var ms = function (t) {
        var w = t.split(/\s+/).filter(Boolean).length || 1;
        if (window.TG_SILENCIO === 'auto') return w * MS_PALABRA;
        if (window.TG_SILENCIO) return Math.max(1, Math.round((+window.TG_SILENCIO || 1) / partes.length));
        return w * MS_PALABRA;
      };
      (function mostrar() {
        if (gid !== habla || pausado) return;
        if (k >= partes.length) { fin(); return; }
        var t = partes[k++]; ponerTexto(t);
        temporizador = setTimeout(mostrar, ms(t) + (window.TG_SILENCIO ? 200 : 0));
      })();
      return;
    }
    var listo = false, vigia = null;
    diag = { t0: Date.now(), arranque: null, fin: 'evento', reintentos: 0 };
    // Pausa breve y natural (350 ms) al terminar cada frase, antes de la siguiente
    var terminar = function () { if (!listo) { listo = true; clearTimeout(vigia); fin(); } };
    function decirTrozo(t, intento) {
      if (gid !== habla || pausado) return;
      voz = voz || elegirVoz();
      var u = new SpeechSynthesisUtterance(t), empezo = false, acabo = false;
      u.lang = voz ? voz.lang : 'es-CO'; if (voz) u.voice = voz; u.rate = VEL; u.pitch = 1.0;
      vivos.push(u); if (vivos.length > 30) vivos.shift();
      var seguir = function () { if (acabo) return; acabo = true; clearTimeout(vigia); if (gid === habla && !pausado) setTimeout(siguiente, 0); };
      u.onstart = function () { empezo = true; fallasVoz = 0; if (diag && diag.arranque === null) diag.arranque = Date.now() - diag.t0; };
      u.onend = seguir;
      u.onerror = function (e) {
        if (e && e.error === 'interrupted' && gid !== habla) return;
        if (e && /not-allowed|synthesis-failed|voice-unavailable|language-unavailable|synthesis-unavailable/.test(e.error || '')) { enMudo(e.error); acabo = true; clearTimeout(vigia); hablar(partes.slice(k - 1).join(' '), fin); return; }
        seguir();
      };
      // VIGÍA (corrección del 8-dic-2026, noche). Antes: si no arrancaba en 6 s y el navegador decía «hablando» o «en cola»,
      // no se hacía nada y el vigía esperaba palabras × 700 ms + 6 s, y el doble si seguía «hablando» (hasta 27 s quietos).
      // Ahora: (a) si en 3 s no empezó, se cancela y se reintenta UNA vez; si tampoco empieza en 3 s, la frase sigue solo con
      // subtítulo por el tiempo de su texto; (b) cuando ya empezó, se mira cada 300 ms si el navegador dejó de hablar (por si
      // el evento de fin no llega); (c) tope duro: palabras × (700 / velocidad) ms + 3 s, nunca se corta antes.
      var pal = t.split(/\s+/).filter(Boolean).length || 1;
      var tope = pal * Math.round(700 / VEL) + 3000, tIni = Date.now();
      setTimeout(function () {
        if (gid !== habla || pausado || empezo || acabo) return;
        acabo = true; clearTimeout(vigia); try { speechSynthesis.cancel(); } catch (x) {}
        if (diag) diag.reintentos++;
        if (intento < 1) { setTimeout(function () { decirTrozo(t, intento + 1); }, 120); return; }
        if (diag) diag.fin = 'sin-arranque';
        if (++fallasVoz >= 3) enMudo('no arrancó en 3 frases seguidas');
        setTimeout(siguiente, pal * MS_PALABRA); // la frase queda con su subtítulo el tiempo de su texto
      }, 3000);
      (function vigilar() {
        vigia = setTimeout(function () {
          if (gid !== habla || acabo) return;
          var pasado = Date.now() - tIni;
          if (pasado > tope) { if (diag) diag.fin = 'tope'; try { speechSynthesis.cancel(); } catch (x) {} return seguir(); }
          if (empezo && !speechSynthesis.speaking && !speechSynthesis.pending) { if (diag) diag.fin = 'sin-evento-fin'; return seguir(); }
          vigilar();
        }, 300);
      })();
      speechSynthesis.speak(u);
    }
    function siguiente() {
      if (gid !== habla || pausado) return;
      if (k >= partes.length) return terminar();
      var t = partes[k++]; ponerTexto(t);
      if (!t) return siguiente();
      decirTrozo(t, 0);
    }
    if (speechSynthesis.speaking || speechSynthesis.pending) { speechSynthesis.cancel(); setTimeout(siguiente, 150); }
    else siguiente();
  }

  // Espera (hasta 4 s) a que el navegador cargue las voces naturales: Edge las trae unos segundos después
  async function esperarVoz() {
    if (!('speechSynthesis' in window)) return;
    var t0 = Date.now();
    var edge = /Edg\//.test(navigator.userAgent);
    while (Date.now() - t0 < (edge ? 5000 : 2000)) {
      var v = speechSynthesis.getVoices();
      if (v.some(function (x) { return /^es/i.test(x.lang) && esNatural(x) && /Salome|Gonzalo/i.test(x.name); })) break;
      if (!edge && v.some(esEs) && Date.now() - t0 > 600) break;
      await espera(200);
    }
    voz = elegirVoz(); mostrarVoz();
    // Hay voces, pero ninguna en español: mejor sin voz que una voz en inglés leyendo español
    if (!voz && speechSynthesis.getVoices().length) enMudo('no hay voces en español');
    console.log('[demo] voz elegida: ' + (voz ? voz.name + ' (' + voz.lang + ')' : 'ninguna'));
  }
  function desbloquearVoz() {
    if (window.TG_SILENCIO || !('speechSynthesis' in window)) return;
    try {
      voz = voz || elegirVoz();
      var u0 = new SpeechSynthesisUtterance(' '); u0.volume = 0; u0.lang = voz ? voz.lang : 'es-CO'; if (voz) u0.voice = voz;
      vivos.push(u0); speechSynthesis.speak(u0);
    } catch (e) { enMudo('el navegador no permitió hablar'); }
  }
  $('#tg-iniciar').onclick = async function () {
    desbloquearVoz(); // antes de cualquier «await»: sigue dentro del toque del usuario
    if (!window.TG_SILENCIO) { this.textContent = 'Preparando la voz…'; await esperarVoz(); }
    medirSub();
    // Apertura oscura (guion de DATIC): la lámina cubre la app ANTES de que la portada se desvanezca
    if (G[0].oscuro) A.lamina('<div></div>', { oscuro: true });
    var pt = $('#tg-portada'); pt.style.opacity = 0; setTimeout(function () { pt.remove(); }, 1000);
    document.body.classList.add('tg-activo', 'tg-reflector'); caja.classList.add('ver');
    var desde = +(q.get('paso') || 0);
    irPaso(desde > 0 && desde < G.length ? desde : 0);
  };
  setTimeout(mostrarVoz, 1500);
  $('#tg-min').onclick = function () { caja.classList.toggle('mini'); };
  $('#tg-sig').onclick = function () { pausado = false; $('#tg-pausa').textContent = 'Pausa'; try { speechSynthesis.cancel(); } catch (e) {} irPaso(paso + 1); };
  $('#tg-ant').onclick = function () { pausado = false; $('#tg-pausa').textContent = 'Pausa'; try { speechSynthesis.cancel(); } catch (e) {} irPaso(paso - 1); };
  $('#tg-pausa').onclick = function (e) {
    pausado = !pausado; e.target.textContent = pausado ? 'Continuar' : 'Pausa';
    if (pausado) { clearTimeout(temporizador); try { speechSynthesis.cancel(); } catch (x) {} } else decir(gen);
  };
  // Arrastrar el recuadro de subtítulos
  (function () {
    var ax, ay, ox, oy, mov = false;
    caja.addEventListener('pointerdown', function (e) { if (e.target.tagName === 'BUTTON') return; mov = true; caja.classList.add('arrastrando'); ax = e.clientX; ay = e.clientY; ox = caja.offsetLeft; oy = caja.offsetTop; caja.setPointerCapture(e.pointerId); });
    caja.addEventListener('pointermove', function (e) { if (!mov) return; arrastrada = true; caja.style.left = Math.min(innerWidth - 60, Math.max(0, ox + e.clientX - ax)) + 'px'; caja.style.top = Math.min(innerHeight - 40, Math.max(0, oy + e.clientY - ay)) + 'px'; });
    caja.addEventListener('pointerup', function () { mov = false; caja.classList.remove('arrastrando'); });
  })();
  // Entra con el perfil de apertura detrás de la portada: al pulsar Iniciar, el Centro de mando ya está listo
  if (G[0].rol) entrar(G[0].rol).then(function () { if (G[0].ir) return A.ir(G[0].ir); });
  if ('speechSynthesis' in window) speechSynthesis.getVoices();
  // Atajos: Espacio = pausa, flechas = paso anterior o siguiente
  document.addEventListener('keydown', function (e) {
    if (!document.body.classList.contains('tg-activo')) return;
    if (e.target.matches && e.target.matches('input,textarea,select')) return;
    if (e.key === ' ') { e.preventDefault(); $('#tg-pausa').click(); }
    else if (e.key === 'ArrowRight') $('#tg-sig').click();
    else if (e.key === 'ArrowLeft') $('#tg-ant').click();
  });
  window.__tg = { ir: irPaso, paso: function () { return [paso, frase]; }, total: G.length,
    tiempos: function () { return tiempos.slice(); }, faltas: function () { return faltas.slice(); } };
})();
