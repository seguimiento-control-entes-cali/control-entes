/* Pruebas de scripts/contar-agentes.mjs (conteo de agentes para el registro de agentes). Sin red ni datos reales:
   se crean registros agent-*.meta.json FICTICIOS en una carpeta temporal. `node tests/contar-agentes.test.mjs` (lo llama `npm test`). */
import realAssert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { agruparModelo, clasificarRol, cortar, leerAgentes } from '../scripts/contar-agentes.mjs';

let n = 0;
const assert = {};
for (const k of ['strictEqual', 'deepStrictEqual', 'throws']) assert[k] = (...a) => { n++; return realAssert[k](...a); };

// 1. Roles por la descripción (no por el modelo)
assert.strictEqual(clasificarRol('Validar PR #199 vite 6.4.6'), 'validador');
assert.strictEqual(clasificarRol('Revalidar script 36'), 'validador');
assert.strictEqual(clasificarRol('Revisar PR 167 solo lectura'), 'validador');
assert.strictEqual(clasificarRol('Auditor DATIC de lo hecho'), 'analisis');
assert.strictEqual(clasificarRol('Auditoría completa del repositorio'), 'analisis');
assert.strictEqual(clasificarRol('Experto: tipos de hallazgos'), 'analisis');
assert.strictEqual(clasificarRol('Expediente DATIC: seguridad y calidad'), 'analisis');
assert.strictEqual(clasificarRol('Implementar script 43 suscripción'), 'implementador');
assert.strictEqual(clasificarRol('Corregir vite crítico (AD-63)'), 'implementador');
assert.strictEqual(clasificarRol('Terminar corte de agentes'), 'implementador');
assert.strictEqual(clasificarRol(''), 'implementador');

// 2. Modelos
assert.strictEqual(agruparModelo('claude-opus-5-5'), 'Opus');
assert.strictEqual(agruparModelo('opus'), 'Opus');
assert.strictEqual(agruparModelo('sonnet'), 'Sonnet');
assert.strictEqual(agruparModelo('claude-sonnet-5-5'), 'Sonnet');
assert.strictEqual(agruparModelo('claude-haiku-5-5'), 'Haiku');
assert.strictEqual(agruparModelo(undefined), 'Otro');

// 3. Carpeta ficticia: dos sesiones, un agente sin .jsonl, una carpeta sin subagents y un archivo ajeno
const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'contar-agentes-'));
function agente(ses, id, meta, hora) {
  const d = path.join(raiz, ses, 'subagents');
  fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(d, `agent-${id}.meta.json`), JSON.stringify(meta));
  if (hora) fs.writeFileSync(path.join(d, `agent-${id}.jsonl`), `{"type":"user","timestamp":"${hora}","message":{}}\n{"timestamp":"2099-01-01T00:00:00Z"}\n`);
}
agente('sesionA', 'a1', { agentType: 'general-purpose', model: 'opus', description: 'Implementar algo ficticio' }, '2026-12-01T10:00:00.000Z');
agente('sesionA', 'a2', { agentType: 'general-purpose', model: 'claude-opus-5-5', description: 'Validar PR 1' }, '2026-12-02T10:00:00.000Z');
agente('sesionA', 'a3', { agentType: 'general-purpose', model: 'sonnet', description: 'Investigar un tema' }, '2026-12-03T10:00:00.000Z');
agente('sesionB', 'b1', { agentType: 'web-fetch', model: 'claude-haiku-5-5', description: 'Leer un tema ajeno ficticio' }, '2026-12-02T12:00:00.000Z');
agente('sesionB', 'b2', { agentType: 'general-purpose', model: 'opus', description: 'Sin archivo de hora' }, null);
// c1: como los registros reales, líneas «attachment» con horas VIEJAS de la sesión madre antes del encargo («user»)
{
  const d = path.join(raiz, 'sesionB', 'subagents');
  fs.writeFileSync(path.join(d, 'agent-c1.meta.json'), JSON.stringify({ agentType: 'general-purpose', model: 'opus', description: 'Validar PR 2' }));
  fs.writeFileSync(
    path.join(d, 'agent-c1.jsonl'),
    '{"type":"attachment","timestamp":"2026-12-01T09:00:00.000Z"}\n{"type":"attachment","timestamp":"2026-11-30T09:00:00.000Z"}\n' +
      '{"type":"user","timestamp":"2026-12-04T10:00:00.000Z","message":{}}\n'
  );
}
fs.mkdirSync(path.join(raiz, 'sesionC'), { recursive: true });
fs.writeFileSync(path.join(raiz, 'sesionA', 'subagents', 'otro.txt'), 'no es un registro');
try {
  const todos = leerAgentes(raiz);
  assert.strictEqual(todos.length, 6);
  assert.strictEqual(todos.find((a) => a.id === 'agent-c1').hora, '2026-12-04T10:00:00.000Z'); // la del encargo, no la de los «attachment»
  assert.strictEqual(todos.find((a) => a.id === 'agent-a1').hora, '2026-12-01T10:00:00.000Z'); // la primera hora, no la última
  assert.strictEqual(todos.find((a) => a.id === 'agent-b2').hora, null);

  // 4. Sin corte de hora: cuenta todo menos lo excluido
  const sinCorte = cortar(todos, { excluir: ['agent-b1', 'agent-c1'] });
  assert.strictEqual(sinCorte.total, 4);
  assert.strictEqual(sinCorte.excluidos.length, 2);
  assert.deepStrictEqual(sinCorte.porModelo, { Opus: 3, Sonnet: 1 });
  assert.deepStrictEqual(sinCorte.porRol, { implementador: 2, validador: 1, analisis: 1 });

  // 5. Con corte de hora: lo posterior y lo que no trae hora quedan fuera y se informan aparte
  const conCorte = cortar(todos, { hasta: '2026-12-02T12:00:00Z', excluir: ['agent-b1'] });
  assert.strictEqual(conCorte.total, 2);
  assert.strictEqual(conCorte.posteriores.length, 2); // a3 (3-dic) y c1 (encargo el 4-dic aunque sus «attachment» digan 1-dic)
  assert.strictEqual(conCorte.sinHora.length, 1); // b2
  assert.strictEqual(conCorte.excluidos.length, 1);
  assert.strictEqual(conCorte.registros, 6);
  // el límite es inclusivo
  assert.strictEqual(cortar(todos, { hasta: '2026-12-02T10:00:00Z' }).total, 2);
  assert.strictEqual(cortar(todos, { hasta: '2026-12-02T09:59:59Z' }).total, 1);
  assert.throws(() => cortar(todos, { hasta: 'no es fecha' }), /no es una fecha válida/);
} finally {
  fs.rmSync(raiz, { recursive: true, force: true });
}
console.log(`contar-agentes: ${n} verificaciones OK`);
