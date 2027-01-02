// Une los documentos del expediente DATIC en un HTML imprimible y lo convierte a PDF con Edge sin ventana.
// Uso: node scripts/expediente-pdf.mjs docs/datic "docs/datic/Control de Entes - Documentacion tecnica para DATIC.pdf"
// Requiere Microsoft Edge (ruta fija abajo). El HTML intermedio queda junto al PDF.
// Desde el 2-ene-2027 los capítulos (docs/datic/*.md y docs/datic/pdf/*.md) y el PDF están en el repositorio PRIVADO
// seguimiento-control-entes-cali/control-entes-documentos, con la misma ruta: se corre desde este repositorio dándole la
// carpeta de una copia local del privado, p. ej. ../control-entes-documentos/docs/datic/pdf.
// Sin dependencias: convierte el subconjunto de Markdown que usan los documentos (títulos, párrafos, listas,
// tablas, bloques de código, citas, negrita, cursiva, código en línea y enlaces).
// Diagramas Mermaid: si se da un tercer argumento con la ruta de mermaid.min.js (paquete npm «mermaid», instalado
// FUERA del repositorio), se dibujan; si no, se muestran como texto con una nota (el dibujo se ve en GitHub).
// Ej.: node scripts/expediente-pdf.mjs docs/datic "docs/datic/....pdf" C:/ruta/node_modules/mermaid/dist/mermaid.min.js
// Dos versiones: con la carpeta docs/datic/pdf se arma la versión EJECUTIVA (capítulos resumidos, sin anexo); con
// docs/datic, la versión DETALLADA (documentos completos y anexo de evidencias). Un capítulo que no está en la carpeta se omite.
// Cada diagrama ocupa su propia hoja, horizontal o vertical según su forma, y se ajusta al tamaño de la hoja. Un comentario
// «<!-- pdf-mosaico: 2x4 -->» justo antes de un bloque mermaid lo reparte en 2 columnas x 4 filas de hojas (diagramas enormes).
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const [, , carpeta, salida, mermaidJs] = process.argv;
const dibujar = Boolean(mermaidJs && fs.existsSync(mermaidJs));
if (mermaidJs && !dibujar) throw new Error('No existe mermaid.min.js en: ' + mermaidJs);
const mermaidUrl = dibujar ? pathToFileURL(path.resolve(mermaidJs)).href : '';
const DOCS = [
  ['RESUMEN_EJECUTIVO.md', 'Resumen ejecutivo'],
  ['ARQUITECTURA.md', 'Arquitectura'],
  ['MODELO_DE_DATOS.md', 'Modelo de datos'],
  ['SEGURIDAD.md', 'Seguridad'],
  ['FUNCIONALIDADES.md', 'Funcionalidades'],
  ['INSTALACION_Y_MIGRACION.md', 'Instalación y migración'],
  ['CALIDAD_Y_PRUEBAS.md', 'Calidad y pruebas'],
  ['LIMITACIONES_Y_PENDIENTES.md', 'Siguientes pasos y decisiones de DATIC'],
  ['GOBIERNO_Y_OPERACION.md', 'Gobierno y operación'],
  ['PREGUNTAS_FRECUENTES_TI.md', 'Preguntas frecuentes de TI'],
  ['ANEXO_EVIDENCIAS.md', 'Anexo: evidencias']
];
const resumida = path.basename(path.resolve(carpeta)) === 'pdf';
const CAPS = DOCS.filter(([a]) => fs.existsSync(path.join(carpeta, a)));

// Se ejecuta en el navegador (en pantalla el cuerpo mide lo mismo que en papel): los nombres técnicos de las tablas no se
// parten, salvo en una tabla que no cabría en el ancho de la hoja; en esa se permite partirlos, porque una tabla más ancha
// que la hoja hace que el navegador reduzca TODO el documento al imprimir.
const TABLAS = `document.querySelectorAll('table').forEach(t => {
  if (t.getBoundingClientRect().width > t.parentElement.clientWidth + 0.5) t.classList.add('estrecha');
});`;

// Se ejecuta en el navegador después de dibujar: ajusta cada diagrama a una hoja (horizontal o vertical, la que lo deje más
// grande) y, si tiene mosaico, lo reparte en varias hojas recortando el viewBox.
const AJUSTE = `function ajustarDiagramas() {
  const PX = 96 / 2.54;
  const H = { w: 25.6 * PX, h: 17.6 * PX }, V = { w: 19.2 * PX, h: 24.0 * PX };
  document.querySelectorAll('.mermaid-fig').forEach(fig => {
    const svg = fig.querySelector('svg');
    const pie = fig.querySelector('.pie');
    if (!svg) return;
    // Títulos inmediatamente anteriores al diagrama: pasan a la hoja del diagrama para que no queden solos en una
    // hoja casi vacía (el diagrama siempre empieza hoja nueva). Su alto se descuenta del espacio del diagrama.
    const titulos = [];
    for (let e = fig.previousElementSibling; e && /^H[1-6]$/.test(e.tagName); e = e.previousElementSibling) titulos.unshift(e);
    const altoTitulos = titulos.reduce((a, e) => a + e.getBoundingClientRect().height, 0) + (titulos.length ? 12 * titulos.length + 8 : 0);
    const vb = svg.viewBox.baseVal;
    const [cols, filas] = (fig.dataset.mosaico || '1x1').split('x').map(Number);
    const r0 = svg.getBoundingClientRect(), k0 = vb.width / r0.width;
    const enVb = g => {
      const r = g.getBoundingClientRect();
      return { x: vb.x + (r.left - r0.left) * k0, y: vb.y + (r.top - r0.top) * k0, w: r.width * k0, h: r.height * k0 };
    };
    // Etiquetas de las líneas (nombres de relación y marcas «1»/«*»): en un mosaico las hojas se superponen lo que mide la
    // etiqueta más grande, así cada etiqueta cabe entera en alguna hoja; en las demás se oculta en vez de salir cortada.
    // Marcas «1» y «*»: mermaid las dibuja a 11 px (unos 5,5 pt impresos); se amplían 1,7 veces sobre su centro.
    svg.querySelectorAll('.edgeTerminals').forEach(g => g.setAttribute('transform', (g.getAttribute('transform') || '') + ' scale(1.7)'));
    const etiquetas = [...svg.querySelectorAll('.edgeLabel, .edgeTerminals')].map(enVb);
    const ov = cols * filas > 1 ? Math.min(Math.max(0, ...etiquetas.map(q => Math.max(q.w, q.h))) + 8, 0.3 * Math.min(vb.width / cols, vb.height / filas)) : 0;
    const tw = Math.min(vb.width, vb.width / cols + (cols > 1 ? 2 * ov : 0)), th = Math.min(vb.height, vb.height / filas + (filas > 1 ? 2 * ov : 0));
    const x0 = c => Math.min(Math.max(vb.x + c * vb.width / cols - ov, vb.x), vb.x + vb.width - tw);
    const y0 = f => Math.min(Math.max(vb.y + f * vb.height / filas - ov, vb.y), vb.y + vb.height - th);
    const sH = Math.min(H.w / tw, (H.h - altoTitulos) / th), sV = Math.min(V.w / tw, (V.h - altoTitulos) / th);
    const hor = sH >= sV;
    const s = Math.min(hor ? sH : sV, 1.4);
    // Cajas de las entidades/nodos en coordenadas del viewBox: una hoja del mosaico sin ninguna se omite.
    const cajas = [...svg.querySelectorAll('g[id*="entity"], g.node, g.actor, rect.actor')].map(enVb);
    const conContenido = (x, y) => cajas.length === 0 || cajas.some(q => q.x < x + tw && q.x + q.w > x && q.y < y + th && q.y + q.h > y);
    const celdas = [];
    for (let f = 0; f < filas; f++) for (let c = 0; c < cols; c++) if (conContenido(x0(c), y0(f))) celdas.push([c, f]);
    const n = celdas.length;
    const hojas = [];
    for (const [c, f] of celdas) {
      const k = n > 1 ? svg.cloneNode(true) : svg;
      k.setAttribute('viewBox', x0(c) + ' ' + y0(f) + ' ' + tw + ' ' + th);
      if (n > 1) {
        const X = x0(c), Y = y0(f);
        k.querySelectorAll('.edgeLabel, .edgeTerminals').forEach((e, i) => {
          const q = etiquetas[i];
          if (q && q.w > 0 && !(q.x >= X - 0.5 && q.y >= Y - 0.5 && q.x + q.w <= X + tw + 0.5 && q.y + q.h <= Y + th + 0.5)) e.style.display = 'none';
        });
      }
      k.removeAttribute('style');
      k.setAttribute('width', tw * s);
      k.setAttribute('height', th * s);
      const d = document.createElement('div');
      d.className = 'hoja-diagrama ' + (hor ? 'h' : 'v');
      if (hojas.length === 0 && titulos.length) {
        const t = document.createElement('div');
        t.className = 'titulos-diagrama';
        titulos.forEach(e => t.appendChild(e));
        d.appendChild(t);
      }
      d.appendChild(k);
      const p = pie.cloneNode(true);
      if (n > 1) p.textContent = 'Hoja ' + (hojas.length + 1) + ' de ' + n + ' del diagrama (parte ' + (c + 1) + '-' + (f + 1) + ' de una cuadrícula de ' + cols + ' columnas y ' + filas + ' filas; se omiten las partes sin tablas). ' + p.textContent;
      d.appendChild(p);
      hojas.push(d);
    }
    fig.replaceWith(...hojas);
  });
}`;

const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
function enLinea(t) {
  const codigos = [];
  t = t.replace(/`([^`]+)`/g, (_, c) => `\u0000${codigos.push(c) - 1}\u0000`);
  t = esc(t);
  t = t.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, a, b) =>
    /^https?:/.test(b) ? `<a href="${b}">${a}</a>` : `${a} <span class="ruta">(${b})</span>`
  );
  t = t
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*\w])\*([^*\n]+)\*(?!\w)/g, '$1<em>$2</em>');
  t = t.replace(/(^|\W)_([^_\n]+)_(?!\w)/g, '$1<em>$2</em>');
  return t.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${esc(codigos[+i])}</code>`);
}
const celdas = l =>
  l
    .trim()
    .replace(/^\||\|$/g, '')
    .split(/(?<!\\)\|/)
    .map(c => c.trim().replace(/\\\|/g, '|'));

function convertir(md, n, ids) {
  const L = md.replace(/\r/g, '').split('\n');
  let h = '';
  let i = 0;
  let sub = 0;
  let mosaico = '';
  while (i < L.length) {
    const l = L[i];
    // Comentario HTML de una línea: se omite; «<!-- pdf-mosaico: CxR -->» reparte el siguiente diagrama en C x R hojas.
    const com = l.match(/^<!--\s*pdf-mosaico:\s*(\d+x\d+)\s*-->\s*$/);
    if (com || /^<!--.*-->\s*$/.test(l)) {
      if (com) mosaico = com[1];
      i++;
      continue;
    }
    const f = l.match(/^```\s*(\w*)/);
    if (f) {
      const lang = f[1];
      const b = [];
      i++;
      while (i < L.length && !/^```/.test(L[i])) b.push(L[i++]);
      i++;
      const mos = mosaico ? ` data-mosaico="${mosaico}"` : '';
      h +=
        lang === 'mermaid' && dibujar
          ? `<div class="mermaid-fig"${mos}><pre class="mermaid">${esc(b.join('\n'))}</pre><div class="pie">Fuente: docs/datic/${CAPS[n - 1][0]}</div></div>`
          : lang === 'mermaid'
            ? `<div class="mermaid"><div class="nota">Diagrama (Mermaid). El dibujo se ve en el archivo del repositorio en GitHub; aquí, su texto:</div><pre>${esc(b.join('\n'))}</pre></div>`
            : `<pre>${esc(b.join('\n'))}</pre>`;
      if (lang === 'mermaid') mosaico = '';
      continue;
    }
    const t = l.match(/^(#{1,6})\s+(.*)$/);
    if (t) {
      const nivel = t[1].length;
      if (nivel === 1) {
        i++;
        continue;
      } // el título del documento lo pone el capítulo
      const id = `d${n}-${++sub}`;
      if (nivel === 2) ids.push([id, t[2].replace(/[`*]/g, '')]);
      h += `<h${nivel + 1} id="${id}">${enLinea(t[2])}</h${nivel + 1}>`;
      i++;
      continue;
    }
    if (/^\|/.test(l) && i + 1 < L.length && /^\|?\s*:?-{2,}/.test(L[i + 1])) {
      const cab = celdas(l);
      i += 2;
      let filas = '';
      while (i < L.length && /^\|/.test(L[i]))
        filas += `<tr>${celdas(L[i++])
          .map(c => `<td>${enLinea(c)}</td>`)
          .join('')}</tr>`;
      h += `<table><thead><tr>${cab.map(c => `<th>${enLinea(c)}</th>`).join('')}</tr></thead><tbody>${filas}</tbody></table>`;
      continue;
    }
    if (/^>\s?/.test(l)) {
      const b = [];
      while (i < L.length && /^>\s?/.test(L[i])) b.push(L[i++].replace(/^>\s?/, ''));
      h += `<blockquote>${enLinea(b.join(' '))}</blockquote>`;
      continue;
    }
    if (/^\s*([-*]|\d+\.)\s+/.test(l)) {
      const pila = [];
      while (i < L.length && (/^\s*([-*]|\d+\.)\s+/.test(L[i]) || (/^\s{2,}\S/.test(L[i]) && pila.length))) {
        const m = L[i].match(/^(\s*)([-*]|\d+\.)\s+(.*)$/);
        if (!m) {
          h += ' ' + enLinea(L[i].trim());
          i++;
          continue;
        }
        const sang = m[1].length;
        const tipo = /\d/.test(m[2]) ? 'ol' : 'ul';
        while (pila.length && sang < pila[pila.length - 1][0]) h += `</li></${pila.pop()[1]}>`;
        if (!pila.length || sang > pila[pila.length - 1][0]) {
          h += `<${tipo}>`;
          pila.push([sang, tipo]);
        } else h += '</li>';
        let txt = m[3];
        i++;
        // une las líneas de continuación para que el énfasis (**…**) no se corte entre líneas
        while (
          i < L.length &&
          /^\s{2,}\S/.test(L[i]) &&
          !/^\s*([-*]|\d+\.)\s+/.test(L[i]) &&
          !/^\s*```/.test(L[i])
        )
          txt += ' ' + L[i++].trim();
        h += `<li>${enLinea(txt)}`;
      }
      while (pila.length) h += `</li></${pila.pop()[1]}>`;
      continue;
    }
    if (/^\s*$/.test(l)) {
      i++;
      continue;
    }
    if (/^(-{3,}|\*{3,})\s*$/.test(l)) {
      h += '<hr>';
      i++;
      continue;
    }
    const p = [];
    while (i < L.length && L[i].trim() && !/^(#|```|\||>|\s*([-*]|\d+\.)\s)/.test(L[i])) p.push(L[i++]);
    if (!p.length) {
      h += `<p>${enLinea(L[i++])}</p>`;
      continue;
    }
    h += `<p>${enLinea(p.join(' '))}</p>`;
  }
  return h;
}

let cuerpo = '';
const indice = [];
CAPS.forEach(([archivo, titulo], k) => {
  const md = fs.readFileSync(path.join(carpeta, archivo), 'utf8');
  const ids = [];
  const html = convertir(md, k + 1, ids);
  indice.push([k + 1, titulo, ids]);
  cuerpo += `<section class="capitulo"><h1 id="cap${k + 1}">${k + 1}. ${esc(titulo)}</h1><div class="fuente">${resumida ? 'Versión detallada en el repositorio privado control-entes-documentos' : 'Archivo'}: docs/datic/${archivo}</div>${html}</section>`;
});
const toc = indice
  .map(
    ([n, t, ids]) =>
      `<li><a href="#cap${n}">${n}. ${esc(t)}</a><ol>${ids.map(([id, s]) => `<li><a href="#${id}">${enLinea(s)}</a></li>`).join('')}</ol></li>`
  )
  .join('');

const doc = `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>Control de Entes - Documentación técnica para DATIC</title><style>
@page { size: Letter; margin: 2cm 1.8cm 2.2cm; @bottom-center { content: "Página " counter(page) " de " counter(pages); font: 9pt Arial, sans-serif; color: #555; } @top-right { content: "Control de Entes · Documentación técnica para DATIC"; font: 8pt Arial, sans-serif; color: #888; } }
@page :first { @bottom-center { content: none; } @top-right { content: none; } }
body { font: 10.5pt/1.45 Arial, Helvetica, sans-serif; color: #1a1a1a; }
.portada { height: 23cm; display: flex; flex-direction: column; justify-content: center; text-align: center; page-break-after: always; }
.portada h1 { font-size: 26pt; color: #0b3d6b; margin: 0 0 .4em; border: 0; }
.portada .sub { font-size: 15pt; margin-bottom: 2.5em; }
.portada .ent { font-size: 13pt; line-height: 1.8; } .autoria-final { margin-top: 3em; padding-top: 1em; border-top: 1px solid #0b3d6b; text-align: center; font-size: 11pt; line-height: 1.6; color: #333; page-break-inside: avoid; }
.indice { page-break-after: always; } .indice ol { padding-left: 1.4em; list-style: none; } .indice > ol > li { margin-top: .5em; font-weight: bold; } .indice ol ol { columns: 2; column-gap: 1.2em; } .indice ol ol li { font-weight: normal; font-size: 8.5pt; break-inside: avoid; } .indice > ol > li { margin-top: .35em; font-size: 10pt; } .indice ol ol li { line-height: 1.3; }
.indice a { color: #0b3d6b; text-decoration: none; }
.capitulo { page-break-before: always; }
h1 { font-size: 19pt; color: #0b3d6b; border-bottom: 2px solid #0b3d6b; padding-bottom: 4px; }
h3 { font-size: 13.5pt; color: #0b3d6b; margin-top: 1.4em; } h4 { font-size: 11.5pt; } h5, h6, h7 { font-size: 10.5pt; }
h3, h4, h5 { page-break-after: avoid; }
.fuente { font-size: 8.5pt; color: #777; margin-bottom: 1em; }
table { border-collapse: collapse; width: 100%; margin: .6em 0; font-size: 8.5pt; page-break-inside: auto; }
th, td { border: 1px solid #bbb; padding: 3px 5px; vertical-align: top; word-break: normal; overflow-wrap: break-word; } th { background: #e8eef5; }
tr { page-break-inside: avoid; }
code { font: 8.5pt Consolas, monospace; background: #f2f2f2; padding: 0 2px; word-break: normal; overflow-wrap: break-word; }
pre { font: 8pt Consolas, monospace; background: #f6f6f6; border: 1px solid #ddd; padding: 6px; white-space: pre-wrap; word-break: break-all; }
blockquote { border-left: 3px solid #0b3d6b; margin: .6em 0; padding: .2em .8em; color: #333; background: #f5f8fb; }
@page apaisada { size: Letter landscape; margin: 1.1cm 1.1cm 1.5cm; }
@page vertical { size: Letter; margin: 1.1cm 1.1cm 1.5cm; }
.mermaid-fig { break-before: page; break-after: page; text-align: center; } .mermaid-fig pre.mermaid { background: none; border: 0; }
.hoja-diagrama { break-before: page; break-after: page; text-align: center; margin: 0; } .hoja-diagrama.h { page: apaisada; } .hoja-diagrama.v { page: vertical; }
.titulos-diagrama { text-align: left; } .titulos-diagrama > :first-child { margin-top: 0; }
.hoja-diagrama svg { display: block; margin: 0 auto; max-width: none !important; } .pie { font-size: 8pt; color: #555; font-style: italic; margin-top: .25em; }
.mermaid .nota { font-size: 8.5pt; color: #555; font-style: italic; }
.ruta { color: #666; font-size: 8.5pt; }
table.estrecha code { overflow-wrap: anywhere; }
@media screen { body { width: 17.99cm; margin: 0; } }
</style></head><body>
<div class="portada"><h1>Control de Entes</h1><div class="sub">Documentación técnica para DATIC${resumida ? '' : '<br><span style="font-size:12pt">Versión detallada (uso interno)</span>'}</div>
<div class="ent">Alcaldía de Santiago de Cali<br>Oficina de la Secretaría Privada<br>Diciembre de 2026</div></div>
<div class="indice"><h1>Índice</h1><ol>${toc}</ol></div>
${cuerpo}<div class="autoria-final"><strong>Idea, creación y desarrollo de Erika Yovanna Torres Valencia</strong>,<br>funcionaria de la Secretaría de Gobierno que presta sus servicios en la Secretaría Privada,<br>al servicio de la Administración Distrital de Santiago de Cali.<br><br>Ella concibió Control de Entes y lo ha desarrollado desde julio de 2026, versión por versión, hasta la 3.0 de hoy.<br>Todas las decisiones del desarrollo se tomaron bajo su supervisión.</div><script>${TABLAS}</script>${dibujar ? `<script src="${mermaidUrl}"></script><script>${AJUSTE}</script><script>mermaid.initialize({ startOnLoad: false, theme: 'neutral', securityLevel: 'strict', flowchart: { useMaxWidth: false, nodeSpacing: 25, rankSpacing: 35 }, er: { useMaxWidth: false, nodeSpacing: 30, rankSpacing: 40 }, sequence: { useMaxWidth: false, actorMargin: 20, boxMargin: 5 } }); mermaid.run().then(() => { ajustarDiagramas(); document.title += ' '; }, (e) => { document.body.insertAdjacentHTML('afterbegin', '<p style="color:red">Error Mermaid: ' + e + '</p>'); });</script>` : ''}</body></html>`;

const html = salida.replace(/\.pdf$/i, '.html');
fs.writeFileSync(html, doc);
const edge = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
execFileSync(
  edge,
  [
    '--headless=new',
    '--disable-gpu',
    '--no-pdf-header-footer',
    ...(dibujar ? ['--virtual-time-budget=60000', '--allow-file-access-from-files'] : []),
    `--print-to-pdf=${path.resolve(salida)}`,
    'file:///' + path.resolve(html).replace(/\\/g, '/')
  ],
  { stdio: 'inherit', timeout: 180000 }
);
console.log('PDF:', path.resolve(salida), fs.statSync(salida).size, 'bytes');
