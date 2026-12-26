// TEMPORAL (26-dic-2026): mutaciones del validador al PR #256 que solo se pueden ver en Linux (el paso real del flujo y
// las mayúsculas de datos_privados). Corre dentro de una copia de la rama fix/copia-externa-autenticada. No se une a main.
const fs = require('fs');
const { spawnSync } = require('child_process');
const P = 'tests/cifrar-copia.test.mjs';
const Y = '.github/workflows/copia-externa.yml';
const C = 'scripts/cifrar-copia.mjs';
const M = [
  ['V12 el flujo deja la copia sin cifrar en el runner (sin rm)', Y, '          rm -rf "$RUNNER_TEMP/copia" "$RUNNER_TEMP/copia.tar.gz"\n', '          true\n'],
  ['V13 el flujo sigue aunque falle el cifrado (sin set -e)', Y, '          set -euo pipefail; FECHA', '          FECHA'],
  ['V14 el flujo cifra con una frase fija en vez del secreto', Y, '            "$RUNNER_TEMP/copia_control_entes_$FECHA.tar.gz.enc"\n', '            "$RUNNER_TEMP/copia_control_entes_$FECHA.tar.gz.enc" || cp "$RUNNER_TEMP/copia.tar.gz" "$RUNNER_TEMP/copia_control_entes_$FECHA.tar.gz.enc"\n'],
  ['V10 (Linux) mayúsculas ignoradas', C, "(plataforma === 'linux' ? primera : primera.toLowerCase())", 'primera.toLowerCase()']
];
const correr = () => spawnSync(process.execPath, [P], { encoding: 'utf8' });
const base = correr();
console.log('SIN MUTAR (Linux)', base.status, base.stdout.trim().split('\n').pop(), base.stderr.trim());
if (base.status !== 0) process.exit(1);
let det = 0;
for (const [nom, f, a, b] of M) {
  const o = fs.readFileSync(f, 'utf8');
  if (!o.includes(a)) { console.log('NO APLICA', nom); continue; }
  fs.writeFileSync(f, o.replace(a, b));
  let r;
  try { r = correr(); } finally { fs.writeFileSync(f, o); }
  det += r.status !== 0;
  console.log(r.status !== 0 ? 'DETECTADA' : 'NO DETECTADA', nom, '·', (r.stderr.split('\n').find(l => /Error/.test(l)) || '').slice(0, 160));
}
console.log(`256 en Linux: ${det}/${M.length} detectadas`);
