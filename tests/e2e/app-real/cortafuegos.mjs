/* Cortafuegos del runner para el robot sobre una Supabase local (docs/backend/E2E_SUPABASE_LOCAL.md §3): impide Y cuenta
   cualquier intento de hablar con un proyecto de Supabase (*.supabase.co) o con Render (*.onrender.com), lo haga quien lo
   haga: navegador, backend, función, contenedores o la propia CLI.
     node tests/e2e/app-real/cortafuegos.mjs --poner      pone las reglas y demuestra que cortan y cuentan
     node tests/e2e/app-real/cortafuegos.mjs --comprobar [contenedor]  0 intentos, reglas en su sitio y siguen cortando
   Cómo: rechaza la consulta DNS de esos nombres (puerto 53) y el saludo TLS que los nombra (SNI, puerto 443), al salir
   del equipo (OUTPUT) y de los contenedores (FORWARD), en IPv4 e IPv6. Cada regla lleva su contador. */
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import dns from 'node:dns/promises';
import net from 'node:net';
import path from 'node:path';
import tls from 'node:tls';
import { fileURLToPath } from 'node:url';

export const CADENA = 'CE-SIN-REALES';
export const DOMINIOS = ['supabase.co', 'onrender.com'];
/** El pooler de los proyectos reales (PostgreSQL, puertos 5432 y 6543) vive en *.pooler.supabase.com: se corta su DNS. */
export const CORTADOS_EN_DNS = [...DOMINIOS, 'pooler.supabase.com'];
/** Nombre como viaja en una consulta DNS (largo + texto por cada parte, y un cero al final), en hexadecimal. */
export const enDns = d => d.split('.').map(p => Buffer.from([p.length]).toString('hex') + Buffer.from(p).toString('hex')).join('') + '00';

/** Reglas de la cadena. «supabase.com» (páginas de Supabase) empieza igual que «supabase.co»: en TLS se deja pasar antes. */
export function reglas() {
  const texto = (t, o = '--string') => ['-m', 'string', '--algo', 'bm', '--icase', o, t];
  const r = [];
  for (const d of CORTADOS_EN_DNS)
    for (const p of ['udp', 'tcp']) r.push(['-p', p, '--dport', '53', ...texto(`|${enDns(d)}|`, '--hex-string'), '-j', 'DROP']);
  r.push(['-p', 'tcp', '--dport', '443', ...texto('supabase.com'), '-j', 'RETURN']);
  for (const d of DOMINIOS) r.push(['-p', 'tcp', '--dport', '443', ...texto(d), '-j', 'DROP']);
  return r;
}

/** Paquetes cortados según `iptables -L <cadena> -v -x -n` (solo las reglas DROP). Falla si faltan reglas. */
export function contarCortados(listado) {
  const filas = listado.split('\n').map(l => /^\s*(\d+)\s+\d+\s+(DROP|RETURN)\s/.exec(l)).filter(Boolean);
  if (filas.length !== reglas().length) throw new Error(`La cadena ${CADENA} tiene ${filas.length} reglas; se esperaban ${reglas().length}.`);
  return filas.filter(f => f[2] === 'DROP').reduce((n, f) => n + Number(f[1]), 0);
}

const tablas = ['iptables', 'ip6tables'];
const ipt = (t, ...a) => execFileSync('sudo', [t, '-w', ...a], { encoding: 'utf8' });
const cortados = () => tablas.reduce((n, t) => n + contarCortados(ipt(t, '-L', CADENA, '-v', '-x', '-n')), 0);
const exigir = (c, m) => {
  if (!c) throw new Error(m);
};
const espera = ms => new Promise(r => setTimeout(r, ms));

async function cortaDns() {
  const r = new dns.Resolver({ timeout: 1500, tries: 1 });
  for (const d of CORTADOS_EN_DNS) {
    const antes = cortados();
    const codigo = await r.resolve4('cortafuegos-de-prueba.' + d).then(() => 'RESPONDIÓ', e => e.code);
    exigir(codigo !== 'RESPONDIÓ' && codigo !== 'ENOTFOUND', `El DNS respondió por *.${d} (${codigo}): el cortafuegos no corta.`);
    exigir(cortados() > antes, `El intento a *.${d} no quedó contado.`);
  }
}
const saludoTls = nombre =>
  new Promise(ok => {
    const tcp = net.connect(443, '127.0.0.1');
    const s = tls.connect({ socket: tcp, servername: nombre });
    const fin = r => {
      clearTimeout(t);
      // Cortar con RST: si no, el sistema sigue reenviando el saludo perdido varios minutos y esos reintentos de esta
      // misma prueba se contarían como intentos de la corrida
      tcp.resetAndDestroy();
      s.destroy();
      ok(r);
    };
    const t = setTimeout(() => fin('sin respuesta'), 2500);
    s.on('error', e => fin(e.code || 'error')).on('secureConnect', () => fin('conectó'));
  });
async function cortaTls() {
  // Un servidor cualquiera en 443 de este mismo equipo: el saludo nunca sale a la red
  const s = spawn('sudo', ['python3', '-m', 'http.server', '443', '--bind', '127.0.0.1'], { stdio: 'ignore' });
  try {
    for (let i = 0; i < 40 && (await saludoTls('ejemplo.test')) === 'ECONNREFUSED'; i++) await espera(250);
    for (const d of DOMINIOS) {
      const antes = cortados();
      const r = await saludoTls('cortafuegos-de-prueba.' + d);
      exigir(r === 'sin respuesta' && cortados() > antes, `El saludo TLS a *.${d} no se cortó (${r}).`);
    }
    const antes = cortados();
    const r = await saludoTls('www.supabase.com');
    exigir(r !== 'sin respuesta' && cortados() === antes, `supabase.com no es un proyecto y se cortó (${r}).`);
  } finally {
    spawnSync('sudo', ['pkill', '-f', 'http.server 443']);
    s.unref();
  }
}

async function poner() {
  for (const t of tablas) {
    ipt(t, '-N', CADENA);
    for (const r of reglas()) ipt(t, '-A', CADENA, ...r);
    for (const c of ['OUTPUT', 'FORWARD']) ipt(t, '-I', c, '1', '-j', CADENA);
  }
  await cortaDns();
  await cortaTls();
  await dns.lookup('github.com'); // lo demás sigue funcionando
  for (const t of tablas) ipt(t, '-Z', CADENA);
  await espera(8000); // más que el siguiente reintento de TCP: si la prueba dejó algo vivo, se ve aquí y no al final
  exigir(cortados() === 0, 'La prueba del cortafuegos dejó intentos propios en curso: el contador no arranca en cero.');
  console.log(`Cortafuegos puesto y probado: ${DOMINIOS.map(d => '*.' + d).join(' y ')} cortados en DNS y TLS, y el pooler real en DNS (equipo y contenedores); contador en 0.`);
}

async function comprobar(contenedor) {
  const n = cortados();
  for (const t of tablas)
    for (const c of ['OUTPUT', 'FORWARD'])
      exigir(ipt(t, '-S', c).split('\n').find(l => l.startsWith('-A')) === `-A ${c} -j ${CADENA}`, `${t}: la cadena ya no es la primera de ${c}.`);
  if (n) for (const t of tablas) console.log(ipt(t, '-L', CADENA, '-v', '-x', '-n')); // qué regla: DNS o TLS, y qué dominio
  exigir(n === 0, `Hubo ${n} paquetes cortados hacia ${CORTADOS_EN_DNS.join(', ')}: algo intentó hablar con un servidor real.`);
  // El cero solo vale si la regla sigue viva: se repite el intento, también desde un contenedor
  await cortaDns();
  if (contenedor) {
    const antes = cortados();
    const r = spawnSync('docker', ['exec', contenedor, 'timeout', '5', 'getent', 'hosts', 'cortafuegos-de-prueba.supabase.co'], { encoding: 'utf8' });
    exigir(!r.error && ![125, 126, 127].includes(r.status), `No se pudo probar desde ${contenedor}: ${(r.stderr || '').trim().slice(0, 200)}`);
    exigir(r.status !== 0 && cortados() > antes, `El intento desde ${contenedor} no se cortó o no se contó.`);
  }
  console.log(`0 intentos de hablar con ${CORTADOS_EN_DNS.map(d => '*.' + d).join(', ')} en toda la corrida; el cortafuegos sigue cortando${contenedor ? ` (probado también desde ${contenedor})` : ''}.`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [orden, contenedor] = process.argv.slice(2);
  try {
    if (process.env.GITHUB_ACTIONS !== 'true') throw new Error('Solo corre en GitHub Actions: cambia las reglas de red del equipo.');
    if (orden === '--poner') await poner();
    else if (orden === '--comprobar') await comprobar(contenedor);
    else throw new Error('Use --poner o --comprobar [contenedor].');
    process.exit(0);
  } catch (e) {
    console.log(`::error title=Cortafuegos::${e.message}`);
    console.error(e.message);
    process.exit(1);
  }
}
