// Cuenta los agentes de IA (Claude) creados para el proyecto, para el corte de `docs/datic/REGISTRO_AGENTES.md`.
// Fuente: los archivos `subagents/agent-*.meta.json` que guarda Claude Code, uno por agente, dentro de cada sesión.
// Uso:
//   node scripts/contar-agentes.mjs <carpeta-del-proyecto> [--hasta=2026-12-09T12:22:00Z] [--excluir=agent-a1,agent-b2] [--lista]
//   <carpeta-del-proyecto>  la que contiene una carpeta por sesión (cada una con `subagents/`), p. ej. la del proyecto
//                           dentro de ~/.claude/projects/. No hay rutas personales fijas: se pasa por argumento.
//   --hasta   cuenta solo los agentes creados hasta esa hora (ISO 8601, con zona; UTC si termina en Z).
//   --excluir identificadores (agent-…) de registros que NO son de Control de Entes; se excluyen y se informan aparte.
//   --lista   imprime una línea por agente (hora, rol, modelo, descripción).
// La hora de creación es la del primer mensaje de tipo «user» (el encargo) del archivo `.jsonl` del agente (primeros
// 64 KB). Las líneas «attachment» que van antes copian horas viejas de la sesión que lo creó (hasta horas antes), por
// eso no sirven; si no hay mensaje «user» se usa la primera hora que aparezca. Si el archivo no existe o no trae hora,
// el agente se informa como «sin hora» y NO entra en un corte con --hasta.
// Rol (se clasifica por la descripción de la tarea, no por el modelo): «Validar…», «Revalidar…» y «Revisar PR…» =
// validador; las que empiezan por un verbo o título de análisis (investigar, analizar, asesor, auditor, auditoría,
// director, estrategia, experto, revisor, revisión, leer, verificar, buscar, conteo, plan para, dictamen, diseñar,
// medir, comparar, demo, guion, inventario, propuesta, brechas, espectador, pruebas integrales, y los de documentos:
// expediente, guía, documento, documentación, manuales, modelo de datos, corte de agentes) = análisis, diseño,
// auditoría, documentos y demo; todo lo demás (implementar, corregir, terminar, poner al día, regenerar, scripts,
// pantallas, etc.) = implementador. Es una regla mecánica sobre la descripción: contrastada con la clasificación
// manual del registro, solo difiere en casos dudosos, que se anotan en el registro.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const sinAcentos = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');

const RE_VALIDADOR = /^(re)?validar\b|^revisar pr\b/i;
const RE_ANALISIS =
  /^(investigar|analizar|asesor|auditor|auditoria|director|estrategia|experto|revisor|leer|verificar|buscar|conteo|plan para|dictamen|disenar|disenio|medir|comparar|demo|guion|inventario|documento|propuesta|expediente|guia|cuarto corte|quinto corte|corte de agentes|documentacion|revision|brechas|research|verify|espectador|pruebas integrales|manuales|actualizar los \d+ manuales|modelo de datos)\b/i;

/** Rol por la descripción: 'validador', 'analisis' o 'implementador'. */
export function clasificarRol(descripcion) {
  const d = sinAcentos(descripcion).trim();
  if (RE_VALIDADOR.test(d)) return 'validador';
  if (RE_ANALISIS.test(d)) return 'analisis';
  return 'implementador';
}

/** Modelo agrupado: Opus, Sonnet, Haiku u Otro (el registro dice opus, claude-opus-5-5, sonnet…). */
export function agruparModelo(modelo) {
  const m = String(modelo || '').toLowerCase();
  if (m.includes('opus')) return 'Opus';
  if (m.includes('sonnet')) return 'Sonnet';
  if (m.includes('haiku')) return 'Haiku';
  return 'Otro';
}

/** Hora (ISO) del primer mensaje «user» en los primeros 64 KB del .jsonl del agente; si no hay, la primera hora; o null. */
export function horaDeCreacion(rutaJsonl) {
  if (!fs.existsSync(rutaJsonl)) return null;
  const fd = fs.openSync(rutaJsonl, 'r');
  try {
    const b = Buffer.alloc(65536);
    const n = fs.readSync(fd, b, 0, b.length, 0);
    let primera = null;
    for (const linea of b.subarray(0, n).toString('utf8').split('\n')) {
      let o;
      try {
        o = JSON.parse(linea);
      } catch {
        continue; // línea vacía o cortada al final de los 64 KB
      }
      if (!o || typeof o.timestamp !== 'string') continue;
      if (o.type === 'user') return o.timestamp;
      if (!primera) primera = o.timestamp;
    }
    return primera;
  } finally {
    fs.closeSync(fd);
  }
}

/** Lee todos los registros agent-*.meta.json de todas las sesiones de la carpeta. */
export function leerAgentes(carpeta) {
  const out = [];
  for (const ses of fs.readdirSync(carpeta).sort()) {
    const d = path.join(carpeta, ses, 'subagents');
    if (!fs.existsSync(d) || !fs.statSync(d).isDirectory()) continue;
    for (const f of fs.readdirSync(d).sort()) {
      if (!/^agent-.*\.meta\.json$/.test(f)) continue;
      const meta = JSON.parse(fs.readFileSync(path.join(d, f), 'utf8'));
      const id = f.replace('.meta.json', '');
      out.push({
        id,
        sesion: ses,
        tipo: meta.agentType || '',
        modelo: agruparModelo(meta.model),
        modeloCrudo: meta.model || '',
        descripcion: meta.description || '',
        hora: horaDeCreacion(path.join(d, id + '.jsonl')),
        rol: clasificarRol(meta.description)
      });
    }
  }
  return out;
}

const contar = (lista, clave) => lista.reduce((o, x) => ((o[x[clave]] = (o[x[clave]] || 0) + 1), o), {});

/** Aplica el corte: separa excluidos, agentes sin hora (si hay --hasta) y agentes posteriores; cuenta el resto. */
export function cortar(agentes, { hasta = null, excluir = [] } = {}) {
  const ids = new Set(excluir);
  const limite = hasta ? Date.parse(hasta) : null;
  if (hasta && Number.isNaN(limite)) throw new Error('--hasta no es una fecha válida: ' + hasta);
  const excluidos = [];
  const sinHora = [];
  const posteriores = [];
  const contados = [];
  for (const a of agentes) {
    if (ids.has(a.id)) excluidos.push(a);
    else if (limite !== null && !a.hora) sinHora.push(a);
    else if (limite !== null && Date.parse(a.hora) > limite) posteriores.push(a);
    else contados.push(a);
  }
  return {
    registros: agentes.length,
    total: contados.length,
    porModelo: contar(contados, 'modelo'),
    porRol: contar(contados, 'rol'),
    porTipo: contar(contados, 'tipo'),
    excluidos,
    sinHora,
    posteriores,
    contados
  };
}

function leerArgumentos(argv) {
  const opc = { carpeta: null, hasta: null, excluir: [], lista: false };
  for (const a of argv) {
    if (a.startsWith('--hasta=')) opc.hasta = a.slice(8);
    else if (a.startsWith('--excluir=')) opc.excluir = a.slice(10).split(',').filter(Boolean);
    else if (a === '--lista') opc.lista = true;
    else if (!a.startsWith('--') && !opc.carpeta) opc.carpeta = a;
    else throw new Error('Argumento no reconocido: ' + a);
  }
  if (!opc.carpeta) throw new Error('Falta la carpeta del proyecto (la que tiene una carpeta por sesión con `subagents/`).');
  return opc;
}

function principal() {
  const opc = leerArgumentos(process.argv.slice(2));
  const r = cortar(leerAgentes(opc.carpeta), opc);
  console.log(`Registros agent-*.meta.json hallados: ${r.registros}`);
  console.log(`Corte${opc.hasta ? ' hasta ' + opc.hasta : ' (todos los registros)'}: ${r.total} agentes del proyecto`);
  console.log('Por modelo:', JSON.stringify(r.porModelo));
  console.log('Por rol:', JSON.stringify(r.porRol));
  console.log('Por tipo:', JSON.stringify(r.porTipo));
  console.log(`Excluidos (no son del proyecto): ${r.excluidos.length}`);
  for (const x of r.excluidos) console.log(`  ${x.id} · ${x.hora} · ${x.modelo} · ${x.descripcion}`);
  if (opc.hasta) console.log(`Posteriores al corte: ${r.posteriores.length} · sin hora: ${r.sinHora.length}`);
  if (opc.lista) {
    for (const x of [...r.contados].sort((a, b) => String(a.hora).localeCompare(String(b.hora))))
      console.log(`${x.hora} · ${x.rol} · ${x.modelo} · ${x.descripcion}`);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    principal();
  } catch (e) {
    console.error('Error: ' + e.message);
    process.exit(1);
  }
}
