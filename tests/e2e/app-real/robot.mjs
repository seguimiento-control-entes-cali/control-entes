/* Robot de la APP REAL (3.0) contra control-entes-prueba, con navegador automático (Playwright, Chromium).
   SOLO corre en GitHub Actions (.github/workflows/e2e-app-real.yml). Guía: docs/backend/PRUEBAS_APP_REAL.md.

   Hace de punta a punta, como lo haría una persona, y comprueba en pantalla Y en la base (con la misma sesión de cada
   cuenta, por la API pública de Supabase; las reglas RLS de la base aplican igual):
     3. Cargar el Excel de control (vigencia ficticia 2019)            · Super administrador
     1. Guardar un contacto en el Directorio; celular según el rol    · Super administrador + las 5 cuentas
     2. Registrar y cerrar un requerimiento con PDF                    · Enlace
     4. Crear y resolver una prórroga (presentación del plan)          · Control Interno
     5. Dos firmas: la dependencia carga el PDF firmado; CI registra   · Secretario y Control Interno
     7. Exportar el PM_01 y abrirlo con LibreOffice (sin pantalla)     · Control Interno
     6. Desactivar y volver a activar una cuenta (gestion-cuentas)     · Super administrador
   Al final borra el plan ficticio (pm_eliminar_con_motivo del 60, o pm_eliminar_plan si la base no lo tiene). Lo demás queda con la marca «E2E <fecha> #<corrida>» (ver la guía).

   Variables: CE_PRUEBA_CLAVE_PUBLICABLE (pública), CE_E2E_APP_URL (http://127.0.0.1:<puerto>/), CE_PLAYWRIGHT (carpeta
   donde se instaló playwright), CE_E2E_SALIDA (carpeta de resultados), CE_E2E_CORRIDA (número de la corrida) y los
   secretos de comun.mjs (CUENTAS). Nunca imprime contraseñas, secretos ni tokens.

   Modo «con backend» (solo si llega CE_E2E_BACKEND_URL; docs/backend/GUIA_ENSAYO_CONEXION_LOCAL.md §9): los mismos casos
   con la 3.0 conectada al backend propio que corre en este equipo (backend-local.mjs), y tres más:
     8. Abrir las pantallas que usan los 10 módulos · 9. Demostrar que los datos pasaron por el backend (trafico.mjs)
     10. Vuelta atrás (B-55): apagar el backend con la pestaña abierta y seguir por Supabase directo

   Con CE_E2E_DESTINO=local (.github/workflows/e2e-app-real-local.yml; docs/backend/E2E_SUPABASE_LOCAL.md): los mismos
   casos contra una Supabase encendida en este equipo. Además, el navegador no puede hablar con ningún otro servidor. */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CUENTAS, VIGENCIA_E2E, FallaGuarda, celularE2E, claveSesion, codigoTotp, digitos, esCelularOculto, excelControl,
  faltantes, fechaMaximaProrroga, hoyColombia, marcaCorrida, nombreBase, nombreExcelControl, pdfFicticio, problemaEventosCuenta, radicadoE2E,
  revisarConfiguracion, segundosRestantes, sha256, sumarDias
} from './comun.mjs';
import { archivoRegistro, detenerBackend } from './backend-local.mjs';
import { PANTALLAS, recorrerPantallas, tablaTiempos } from './recorrido-backend.mjs';
import { MODULOS, bien, contarPorModulo, contarRegistroServidor, observar, porFueraSinTerminar, problemasDeTrafico, sinPermiso, tablaTrafico } from './trafico.mjs';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(AQUI, '..', '..', '..');
class FallaPaso extends Error {}

// ---------------------------------------------------------------------------------------------------------------------
// Preparación
// ---------------------------------------------------------------------------------------------------------------------
const env = process.env;
const falta = faltantes(env);
if (falta.length) {
  console.error(
    'NO SE CORRE el robot: faltan ' + falta.join(', ') + '.\n' +
      'Las cuentas ficticias y sus secretos los crea el coordinador (repositorio privado control-entes-documentos, docs/backend/PRUEBAS_APP_REAL.md §3).'
  );
  process.exit(2);
}
let cfg;
try {
  cfg = revisarConfiguracion(env);
} catch (e) {
  console.error(e instanceof FallaGuarda ? e.message : e);
  process.exit(2);
}
const SALIDA = path.resolve(env.CE_E2E_SALIDA || path.join(RAIZ, 'build', 'e2e-app-real'));
fs.mkdirSync(SALIDA, { recursive: true });
const { chromium } = createRequire(path.join(env.CE_PLAYWRIGHT || RAIZ, 'noop.js'))('playwright');
const XLSX = createRequire(path.join(RAIZ, 'frontend', 'package.json'))('xlsx');

const hoy = hoyColombia();
const anio = hoy.slice(0, 4);
const marca = marcaCorrida(Date.now(), env.CE_E2E_CORRIDA || '');
const cuenta = clave => CUENTAS.find(c => c.clave === clave);
const ctx = { paginas: {}, errores: [], datos: {}, registros: [], enVuelo: new Map(), caso: '', tiempos: {}, servidores: new Set() };
const resultados = [];
const log = (...a) => console.log('  ·', ...a);

// ---------------------------------------------------------------------------------------------------------------------
// Ayudantes de la API (con la sesión de la cuenta; nunca se imprime el token)
// ---------------------------------------------------------------------------------------------------------------------
async function api(token, metodo, ruta, cuerpo, { permitirError = false, prefer = 'return=representation', crudo = false } = {}) {
  const r = await fetch(cfg.url + ruta, {
    method: metodo,
    headers: {
      apikey: cfg.clave,
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
      ...(cuerpo !== undefined ? { 'Content-Type': 'application/json' } : {}),
      Prefer: prefer
    },
    body: cuerpo !== undefined ? JSON.stringify(cuerpo) : undefined
  });
  if (crudo) {
    const buf = Buffer.from(await r.arrayBuffer());
    if (!r.ok && !permitirError) throw new FallaPaso(`${metodo} ${ruta.split('?')[0]} → ${r.status}`);
    return { status: r.status, buf };
  }
  const t = await r.text();
  let j;
  try {
    j = t ? JSON.parse(t) : null;
  } catch {
    j = t;
  }
  if (!r.ok && !permitirError)
    throw new FallaPaso(`${metodo} ${ruta.split('?')[0]} → ${r.status}: ${typeof j === 'string' ? j : j?.message || j?.msg || JSON.stringify(j)}`);
  return { status: r.status, j };
}
const q = encodeURIComponent;
/** Token de acceso de la sesión que la 3.0 guardó en el navegador (supabase-js: sb-<proyecto>-auth-token). */
async function token(clave) {
  const p = ctx.paginas[clave];
  if (!p) throw new FallaPaso(`La cuenta ${clave} no ingresó.`);
  const crudo = await p.evaluate(k => localStorage.getItem(k), claveSesion(cfg.url));
  const t = crudo ? JSON.parse(crudo)?.access_token : null;
  if (!t) throw new FallaPaso(`No se encontró la sesión de ${clave} en el navegador.`);
  return t;
}
/** Ingreso por la API (solo para la cuenta que se desactiva): devuelve {ok, codigo, token}. */
async function ingresoApi(correo, clave) {
  const r = await fetch(`${cfg.url}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: cfg.clave, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: correo, password: clave })
  });
  const j = await r.json().catch(() => ({}));
  return { ok: r.ok, status: r.status, codigo: j.error_code || j.code || '', mensaje: j.msg || j.message || j.error_description || '', token: j.access_token || null };
}
async function salirApi(t) {
  if (t) await fetch(`${cfg.url}/auth/v1/logout`, { method: 'POST', headers: { apikey: cfg.clave, Authorization: 'Bearer ' + t } }).catch(() => {});
}

// ---------------------------------------------------------------------------------------------------------------------
// Ayudantes de la pantalla
// ---------------------------------------------------------------------------------------------------------------------
/** Abre una opción del menú principal (o la dirección de la vista si el enlace no está visible). */
async function ir(page, texto, ruta) {
  ctx.ultima = page;
  const enlace = page.getByRole('navigation', { name: 'Menú principal' }).getByRole('link', { name: texto, exact: true });
  if (await enlace.count()) await enlace.first().click();
  else await page.evaluate(h => (location.hash = h), '#/' + ruta);
  await page.waitForTimeout(500);
}
/** Espera un aviso de éxito; si la app muestra un aviso de error, falla con su texto. */
async function esperarAviso(page, re, ms = 45000) {
  const fin = Date.now() + ms;
  while (Date.now() < fin) {
    const err = page.locator('.toast.err');
    if (await err.count()) throw new FallaPaso('La app mostró un error: ' + (await err.first().innerText()).trim());
    const textos = await page.locator('.toast').allInnerTexts();
    if (textos.some(t => re.test(t))) return textos.find(t => re.test(t)).trim();
    await page.waitForTimeout(250);
  }
  throw new FallaPaso(`No apareció el aviso ${re} en ${ms / 1000} s.`);
}
async function cerrarAvisos(page) {
  // Los avisos se van solos; se espera a que no quede ninguno de error de un paso anterior
  await page.waitForFunction(() => !document.querySelector('.toast.err'), null, { timeout: 15000 }).catch(() => {});
}
const dialogo = (page, nombre) => page.getByRole('dialog', { name: nombre });
function comprobar(cond, mensaje) {
  if (!cond) throw new FallaPaso(mensaje);
}

// ---------------------------------------------------------------------------------------------------------------------
// Pasos
// ---------------------------------------------------------------------------------------------------------------------
async function ingreso(nav) {
  for (const c of CUENTAS.filter(x => x.clave !== 'objetivo')) {
    const contexto = await nav.newContext({
      viewport: { width: 1366, height: 900 },
      acceptDownloads: true,
      serviceWorkers: 'block',
      locale: 'es-CO',
      timezoneId: 'America/Bogota'
    });
    if (cfg.backend) observar(contexto, { cuenta: c.clave, caso: () => ctx.caso, registros: ctx.registros, enVuelo: ctx.enVuelo, backend: cfg.backend, supabase: cfg.url });
    contexto.on('request', r => /^https?:/.test(r.url()) && ctx.servidores.add(new URL(r.url()).hostname));
    const page = await contexto.newPage();
    ctx.ultima = page;
    page.on('pageerror', e => ctx.errores.push(`${c.clave}: ${String(e.message || e).slice(0, 300)}`));
    page.on('dialog', d => d.accept());
    // El aviso «Recomendado: active la verificación» se muestra una vez por sesión: aquí ya se da por visto
    await page.addInitScript(() => sessionStorage.setItem('ce_mfa_aviso', '1'));
    await page.goto(cfg.app, { waitUntil: 'domcontentloaded' });
    await page.locator('#correo').fill(c.correo);
    await page.locator('#clave').fill(env[c.secreto]);
    await page.getByRole('button', { name: 'Ingresar' }).click();
    if (c.totp) {
      await page.locator('#codigo').waitFor({ timeout: 30000 });
      if (segundosRestantes() < 6) await page.waitForTimeout((segundosRestantes() + 1) * 1000);
      await page.locator('#codigo').fill(codigoTotp(env[c.totp]));
      await page.getByRole('button', { name: 'Ingresar' }).click();
    }
    const menu = page.getByRole('navigation', { name: 'Menú principal' });
    try {
      await menu.waitFor({ timeout: 45000 });
    } catch {
      const texto = (await page.locator('body').innerText()).replace(/\s+/g, ' ').slice(0, 300);
      throw new FallaPaso(`${c.correo} no llegó al menú principal. Pantalla: «${texto}»`);
    }
    ctx.paginas[c.clave] = page;
    log(`${c.correo} ingresó (${c.rol})`);
  }
  // Perfil de cada cuenta en la base (rol, dependencia y activa): con su propia sesión
  for (const c of CUENTAS.filter(x => x.clave !== 'objetivo')) {
    const t = await token(c.clave);
    const { j } = await api(t, 'GET', `/rest/v1/profiles?email=eq.${q(c.correo)}&select=id,rol,dependencia_id,activo`);
    comprobar(j?.length === 1, `No se lee el perfil de ${c.correo}.`);
    comprobar(j[0].rol === c.rol && j[0].activo === true, `${c.correo}: rol ${j[0].rol} / activo ${j[0].activo}; se esperaba ${c.rol} activo.`);
    if (c.dependencia) {
      comprobar(j[0].dependencia_id != null, `${c.correo} no tiene dependencia.`);
      ctx.datos.depId ??= j[0].dependencia_id;
      comprobar(j[0].dependencia_id === ctx.datos.depId, `${c.correo} tiene otra dependencia.`);
    }
  }
  const { j: dep } = await api(await token('ci'), 'GET', `/rest/v1/dependencias?id=eq.${ctx.datos.depId}&select=nombre`);
  comprobar(dep?.[0]?.nombre === cfg.dependencia, `La dependencia de las cuentas es «${dep?.[0]?.nombre}»; se esperaba «${cfg.dependencia}».`);
  return '5 cuentas en el menú principal; admin con código de la app autenticadora; perfiles y dependencia correctos.';
}

async function cargarExcel() {
  const page = ctx.paginas.admin;
  await ir(page, 'Configuración', 'config');
  await page.getByRole('button', { name: /Cargar Excel de control/ }).click();
  const v = dialogo(page, 'Cargar Excel de control');
  await v.waitFor();
  await v.getByLabel('Excel de control').setInputFiles({
    name: nombreExcelControl(),
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: excelControl(XLSX, { organismo: cfg.dependencia, marca })
  });
  await v.getByText(`Vigencia ${VIGENCIA_E2E}`, { exact: true }).first().waitFor({ timeout: 30000 });
  await v.getByRole('button', { name: new RegExp(`Cargar vigencia ${VIGENCIA_E2E}`) }).click(); // confirm(): se acepta
  const res = dialogo(page, 'Excel cargado');
  await res.waitFor({ timeout: 60000 });
  await res.getByText(new RegExp(`La vigencia ${VIGENCIA_E2E} quedó actualizada`)).waitFor();
  await res.getByRole('button', { name: 'Listo' }).click();
  // En la base: la vigencia quedó con los 2 registros de ESTA corrida
  const { j } = await api(await token('admin'), 'GET', `/rest/v1/historico_requerimientos?vigencia=eq.${VIGENCIA_E2E}&select=asunto,organismo`);
  comprobar(j.length === 2, `La vigencia ${VIGENCIA_E2E} tiene ${j.length} registros; se esperaban 2.`);
  comprobar(j.every(f => f.asunto.startsWith(marca) && f.organismo === cfg.dependencia), 'Los registros no son los de esta corrida.');
  return `Vigencia ${VIGENCIA_E2E}: 2 registros ficticios cargados por la ventana y leídos en la base.`;
}

/** Guarda en la pantalla del Directorio un celular ficticio nuevo para la dependencia de la prueba; devuelve el número. */
async function guardarCelular(page, dep) {
  const cel = celularE2E();
  await ir(page, 'Directorio del gabinete', 'directorio');
  await page.getByLabel('Buscar', { exact: true }).fill(dep);
  const form = page.locator(`form[aria-label="Responsable de ${dep}"]`);
  if (!(await form.count())) {
    const fila = page.locator('.dir-row').filter({ hasText: dep }).first();
    await fila.waitFor({ timeout: 30000 });
    await fila.getByRole('button', { name: /Agregar responsable/ }).click();
  }
  await form.first().waitFor({ timeout: 15000 });
  await form.getByLabel('Nombre completo').fill('Persona Ficticia Pruebas Automáticas');
  await form.getByLabel('Celular (WhatsApp)').fill(cel);
  await form.getByRole('button', { name: 'Guardar' }).click();
  await esperarAviso(page, /Directorio actualizado/);
  return cel;
}

async function directorio() {
  const page = ctx.paginas.admin;
  const dep = cfg.dependencia;
  const cel = await guardarCelular(page, dep);
  // En la base: el número quedó guardado y cifrado; cada rol lo ve como manda el script 42
  const tAdmin = await token('admin');
  const { j: filas } = await api(tAdmin, 'GET', `/rest/v1/directorio?organismo=eq.${q(dep)}&select=id,cargo,telefono&order=id`);
  const fila = filas.find(f => String(f.telefono).endsWith(cel));
  comprobar(fila, `No quedó en el directorio el celular nuevo de «${dep}».`);
  // Obligatorio: telefono_de usa la columna en claro si telefono_cifrado está vacío (42_cifrado_celular.sql:221), así que
  // sin esta comprobación el caso pasaría aunque el disparador del cifrado no funcionara (validación del PR #235).
  const { j: cif } = await api(tAdmin, 'GET', `/rest/v1/directorio?id=eq.${fila.id}&select=telefono_cifrado,telefono_huella`);
  const cifrado = String(cif?.[0]?.telefono_cifrado || '');
  comprobar(/^\\x[0-9a-f]{20,}$/i.test(cifrado) && !cifrado.includes(Buffer.from(cel).toString('hex')),
    'El celular NO quedó cifrado (telefono_cifrado vacío o con el número en claro).');
  comprobar(cif[0].telefono_huella, 'El celular no tiene huella (telefono_huella vacío).');
  const notaCifrado = 'telefono_cifrado y telefono_huella con valor';
  const vistos = {};
  for (const k of ['admin', 'alcalde', 'ci', 'secretario', 'enlace']) {
    const { j } = await api(await token(k), 'POST', '/rest/v1/rpc/telefono_de', { p_tabla: 'directorio', p_id: fila.id });
    vistos[k] = j;
    if (['admin', 'alcalde', 'ci'].includes(k))
      comprobar(typeof j === 'string' && j.replace(/\D/g, '').endsWith(cel) && !j.includes('*'), `${k} debía ver el número completo y ve «${j}».`);
    else comprobar(esCelularOculto(j, cel.slice(-4)), `${k} debía ver ********${cel.slice(-4)} y ve «${j}».`);
  }
  // La auditoría guarda el celular oculto (scripts 41 y 42)
  const { j: aud } = await api(tAdmin, 'GET', `/rest/v1/audit_log?tabla=eq.directorio&registro_id=eq.${fila.id}&select=payload,cambios&order=id.desc&limit=1`);
  comprobar(aud.length === 1, 'No se encontró la fila de auditoría del cambio del directorio.');
  comprobar(!JSON.stringify(aud[0]).includes(cel), 'La auditoría guardó el celular completo.');
  // …y es la fila de ESTE cambio (trae los últimos 4 del número nuevo), no una de una corrida anterior
  comprobar(JSON.stringify(aud[0]).includes('*' + cel.slice(-4)), 'La última fila de auditoría del directorio no es la de este cambio.');
  // En pantalla: Control Interno lo ve (sin editar) con el número completo
  const pci = ctx.paginas.ci;
  await ir(pci, 'Directorio del gabinete', 'directorio');
  await pci.getByLabel('Buscar', { exact: true }).fill(dep);
  const roCi = pci.locator(`form[aria-label="Responsable de ${dep}"]`).getByText(/\+57/).first();
  await roCi.waitFor({ timeout: 30000 });
  comprobar((await roCi.innerText()).replace(/\D/g, '').endsWith(cel), 'Control Interno no ve en pantalla el número guardado.');
  return `Celular ****${cel.slice(-4)} guardado (${notaCifrado}); completo para admin, alcalde y CI; «${vistos.secretario}» para secretario y enlace; auditoría sin el número.`;
}

async function requerimiento() {
  const page = ctx.paginas.enlace;
  const pdf = pdfFicticio(`${marca} soporte de respuesta ficticio`);
  const radicado = radicadoE2E(anio);
  const orfeo = anio + digitos(14);
  await ir(page, 'Requerimientos', 'requerimientos');
  await page.getByRole('button', { name: /Nuevo/ }).first().click();
  const v = dialogo(page, 'Nuevo requerimiento');
  await v.waitFor();
  await v.locator('#nrRad').fill(radicado);
  // El ente empieza en «Seleccione…» (sin preelegir): se elige el primero de la lista; la dependencia es la del enlace
  await v.locator('#nrEnte').selectOption({ index: 1 });
  await v.locator('#nrAsu').fill(`${marca} · requerimiento ficticio de la prueba automática`);
  await v.getByRole('button', { name: /Guardar/ }).click();
  await esperarAviso(page, new RegExp(`Requerimiento ${radicado} registrado`));
  await ir(page, 'Cargar respuesta ORFEO', 'carga');
  await page.locator('#cBus').fill(radicado);
  await page.waitForTimeout(300);
  comprobar((await page.locator('#cSel option:checked').innerText()).includes(radicado), 'La pantalla no eligió el requerimiento creado.');
  await page.locator('#cOrfeo').fill(orfeo);
  await page.locator('#cFile').setInputFiles({ name: 'respuesta-e2e.pdf', mimeType: 'application/pdf', buffer: pdf });
  await page.locator('#cBtn').click();
  await esperarAviso(page, new RegExp(`${radicado} cerrado`));
  // En la base: cerrado con el ORFEO, la huella del PDF y el archivo en el depósito soportes
  const t = await token('enlace');
  const { j } = await api(t, 'GET', `/rest/v1/requerimientos?radicado=eq.${radicado}&select=estado,orfeo_salida,fecha_cierre,soporte_path,soporte_hash`);
  comprobar(j.length === 1, 'El requerimiento no se lee en la base.');
  const r = j[0];
  comprobar(r.estado === 'cerrado' && r.orfeo_salida === orfeo && r.fecha_cierre === hoy, `Quedó ${r.estado} / ${r.orfeo_salida} / ${r.fecha_cierre}.`);
  comprobar(r.soporte_hash === sha256(pdf), 'La huella guardada no es la del PDF.');
  const arch = await api(t, 'GET', `/storage/v1/object/authenticated/soportes/${r.soporte_path.split('/').map(q).join('/')}`, undefined, { crudo: true });
  comprobar(sha256(arch.buf) === sha256(pdf), 'El PDF del depósito no es el que se subió.');
  ctx.datos.radicado = radicado;
  return `${radicado} cerrado con ORFEO ${orfeo}; PDF en soportes con la misma huella (${sha256(pdf).slice(0, 10)}…).`;
}

// Script 60: con usuario, eliminar un plan lleva motivo (pm_eliminar_con_motivo). Si la base aún no tiene el 60, la
// función no existe (PostgREST responde 404) y se borra como antes con pm_eliminar_plan.
async function eliminarPlanFicticio(t, id) {
  const r = await api(
    t,
    'POST',
    '/rest/v1/rpc/pm_eliminar_con_motivo',
    { p_tipo: 'plan', p_id: id, p_motivo: 'Limpieza del plan ficticio de la prueba automática (E2E)' },
    { permitirError: true }
  );
  if (r.status !== 404) return r;
  return api(t, 'POST', '/rest/v1/rpc/pm_eliminar_plan', { p_id: id }, { permitirError: true });
}

async function prepararPlan() {
  const tCi = await token('ci');
  // Restos de una corrida anterior que no terminó: se borran (solo planes con ejercicio «E2E …»)
  const { j: viejos } = await api(tCi, 'GET', '/rest/v1/pm_planes?ejercicio=like.E2E*&select=id,ejercicio');
  for (const p of viejos) {
    const r = await eliminarPlanFicticio(tCi, p.id);
    log(`plan anterior «${p.ejercicio}»: ${r.status < 300 ? 'borrado' : 'no se pudo borrar (' + (r.j?.message || r.status) + ')'}`);
  }
  const ejercicio = `${marca} · Plan FICTICIO de la prueba automática`;
  const { j: plan } = await api(tCi, 'POST', '/rest/v1/pm_planes', {
    formato: 'PM_01_CGSC',
    contraloria: 'Contraloría General de Santiago de Cali',
    ejercicio,
    numero_informe: 'E2E-' + digitos(6),
    fecha_suscripcion: hoy,
    fecha_radicacion_informe: hoy,
    estado: 'formulacion',
    observaciones: 'Plan FICTICIO creado por la prueba automática E2E (docs/backend/PRUEBAS_APP_REAL.md); se borra al terminar.'
  });
  ctx.datos.plan = { id: plan[0].id, ejercicio };
  return `Plan ficticio en formulación creado por Control Interno (API): «${ejercicio}».`;
}

async function prorroga() {
  const page = ctx.paginas.ci;
  const { id, ejercicio } = ctx.datos.plan;
  await page.reload();
  await ir(page, 'Planes de mejoramiento', 'planes');
  await page.getByRole('button', { name: 'Abrir ' + ejercicio, exact: true }).click();
  await page.getByText('Presentación del plan').first().waitFor({ timeout: 30000 });
  await page.getByRole('button', { name: 'Prórroga', exact: true }).click();
  const v = dialogo(page, 'Prórroga de presentación del plan (art. 15)');
  await v.waitFor();
  const nueva = fechaMaximaProrroga(await v.locator('[aria-label="Requisitos"]').innerText());
  comprobar(nueva, 'No se leyó la fecha máxima de la prórroga en los requisitos.');
  await v.locator('#pmPrNueva').fill(nueva);
  await v.locator('#pmPrRad').fill(anio + digitos(14));
  await v.locator('#pmPrObs').fill(`${marca} · solicitud ficticia`);
  await v.getByRole('button', { name: /Registrar solicitud/ }).click();
  await esperarAviso(page, /Solicitud de prórroga registrada/);
  await page.getByRole('button', { name: 'Resolver prórroga', exact: true }).click();
  const r = dialogo(page, 'Resolver la solicitud de prórroga');
  await r.waitFor();
  await r.locator('#pmPrREst').selectOption('concedida');
  const radResp = anio + digitos(14);
  await r.locator('#pmPrRRad').fill(radResp);
  await r.getByRole('button', { name: /Guardar/ }).click();
  await esperarAviso(page, /Prórroga concedida registrada/);
  const { j } = await api(await token('ci'), 'GET', `/rest/v1/pm_prorrogas?plan_id=eq.${id}&select=tipo,estado,fecha_nueva,radicado_respuesta`);
  comprobar(j.length === 1, `El plan tiene ${j.length} prórrogas; se esperaba 1.`);
  comprobar(j[0].tipo === 'presentacion' && j[0].estado === 'concedida' && j[0].fecha_nueva === nueva && j[0].radicado_respuesta === radResp,
    `Prórroga en la base: ${JSON.stringify(j[0])}.`);
  return `Prórroga de presentación solicitada y concedida hasta ${nueva}; en la base «concedida» con su radicado.`;
}

async function dosFirmas() {
  const { id, ejercicio } = ctx.datos.plan;
  const tCi = await token('ci');
  const tEnl = await token('enlace');
  const pdf = pdfFicticio(`${marca} PM_01 firmado ficticio`);
  const ordenador = 'Ordenador Ficticio Prueba Automática';
  // Preparación por la API, con el permiso de cada rol: CI crea el hallazgo; la dependencia formula y envía; CI valida
  const { j: h } = await api(tCi, 'POST', '/rest/v1/pm_hallazgos', {
    plan_id: id, numero: '1', descripcion: `${marca} · hallazgo ficticio`, dependencia_id: ctx.datos.depId, connotaciones: ['administrativa']
  });
  const hid = h[0].id;
  await api(tEnl, 'PATCH', `/rest/v1/pm_hallazgos?id=eq.${hid}`, { causa_metodo: 'cinco_porques', causa_raiz: 'Causa raíz ficticia de la prueba automática E2E' });
  await api(tEnl, 'POST', '/rest/v1/pm_acciones', {
    plan_id: id, hallazgo_id: hid, dependencia_id: ctx.datos.depId, accion: `${marca} · acción ficticia`, meta: 'Meta ficticia',
    responsable: 'Responsable ficticio', cantidad: 100, fecha_inicio: hoy, fecha_fin: sumarDias(hoy, 180)
  });
  await api(tEnl, 'POST', '/rest/v1/rpc/pm_enviar_formulacion', { p_hallazgo: hid }, { prefer: 'return=minimal' });
  await api(tCi, 'POST', '/rest/v1/rpc/pm_revisar_formulacion', { p_hallazgo: hid, p_estado: 'validado', p_observacion: '' }, { prefer: 'return=minimal' });

  // 1) La dependencia (secretario) ve el plan «En firmas» y carga el PDF firmado
  const ps = ctx.paginas.secretario;
  await ps.reload();
  await ir(ps, 'Mis acciones de mejora', 'planes');
  await ps.getByRole('button', { name: 'Abrir el plan para firmar ' + ejercicio, exact: true }).click();
  await ps.getByText('En firmas (dependencia)').first().waitFor({ timeout: 30000 });
  await ps.getByRole('button', { name: 'Cargar el plan firmado', exact: true }).first().click();
  const v = dialogo(ps, 'Cargar el plan firmado');
  await v.waitFor();
  await v.locator('#pmPfOrd').fill(ordenador);
  await v.locator('#pmPfPdf').setInputFiles({ name: 'plan-firmado-e2e.pdf', mimeType: 'application/pdf', buffer: pdf });
  await v.getByRole('button', { name: 'Cargar el plan firmado' }).click();
  await esperarAviso(ps, /Plan firmado cargado/);
  const { j: p1 } = await api(tCi, 'GET', `/rest/v1/pm_planes?id=eq.${id}&select=estado,ordenador_gasto,plan_firmado_doc_id`);
  comprobar(p1[0].plan_firmado_doc_id && p1[0].ordenador_gasto === ordenador, `Plan tras cargar: ${JSON.stringify(p1[0])}.`);
  const { j: doc } = await api(tCi, 'GET', `/rest/v1/archivo_documentos?id=eq.${p1[0].plan_firmado_doc_id}&select=sha256,path`);
  comprobar(doc[0]?.sha256 === sha256(pdf), 'La huella del plan firmado en la base no es la del PDF.');

  // 2) Control Interno ve las dos firmas y registra la suscripción
  const pc = ctx.paginas.ci;
  await pc.reload();
  ctx.ultima = pc;
  await ir(pc, 'Planes de mejoramiento', 'planes');
  await pc.getByRole('button', { name: 'Abrir ' + ejercicio, exact: true }).click();
  await pc.getByRole('button', { name: /Registrar la suscripción/ }).first().click();
  const a = dialogo(pc, 'Registrar la suscripción del plan');
  await a.waitFor();
  await a.getByText(/Firma 2 · Ordenador del gasto/).waitFor();
  await a.getByText(ordenador).waitFor();
  await a.locator('#pmApExc').check();
  await a.locator('#pmApNom').fill('Firmante Ficticio Prueba Automática');
  await a.locator('#pmApCar').fill('Alcalde (cuenta ficticia E2E)');
  await a.getByRole('button', { name: /Registrar la suscripción/ }).click();
  await esperarAviso(pc, /Suscripción registrada/);
  const { j: p2 } = await api(tCi, 'GET', `/rest/v1/pm_planes?id=eq.${id}&select=estado,suscrito_nombre,representante_legal`);
  comprobar(p2[0].estado === 'en_ejecucion' && p2[0].suscrito_nombre === 'Firmante Ficticio Prueba Automática', `Plan tras registrar: ${JSON.stringify(p2[0])}.`);
  return 'Secretario cargó el PM_01 firmado (huella igual en la base); Control Interno vio las dos firmas y registró la suscripción: plan en ejecución.';
}

async function exportar() {
  const page = ctx.paginas.ci;
  const { ejercicio } = ctx.datos.plan;
  await page.reload();
  await ir(page, 'Planes de mejoramiento', 'planes');
  await page.getByRole('button', { name: 'Abrir ' + ejercicio, exact: true }).click();
  await page.getByRole('button', { name: /Exportar formato/ }).first().click();
  const v = page.getByRole('dialog');
  await v.getByText('Exportar en el formato de la contraloría').waitFor();
  comprobar((await v.getByLabel('Formato').inputValue()) === 'PM_01_CGSC', 'El formato por defecto no es PM_01_CGSC.');
  const [descarga] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), v.getByRole('button', { name: /Descargar Excel/ }).click()]);
  const nombre = descarga.suggestedFilename();
  comprobar(/^FORMATO_202001_PM_CGSC_\d{6}_.*\.xlsx$/.test(nombre), `Nombre del archivo inesperado: ${nombre}.`);
  const archivo = path.join(SALIDA, 'pm01', nombre);
  fs.mkdirSync(path.dirname(archivo), { recursive: true });
  await descarga.saveAs(archivo);
  await esperarAviso(page, /Formato descargado/);
  // a) Estructura del .xlsx: zip íntegro, XML bien formado, partes y relaciones que existen (revisar_xlsx.py)
  const py = spawnSync('python3', ['-I', path.join(AQUI, 'revisar_xlsx.py'), archivo], { encoding: 'utf8' });
  comprobar(py.status === 0, 'El .xlsx tiene problemas de estructura: ' + (py.stdout + py.stderr).trim().slice(0, 600));
  // b) Otro programa de hojas de cálculo lo abre: LibreOffice sin pantalla lo convierte a CSV
  const dirCsv = path.join(SALIDA, 'pm01', 'csv');
  fs.mkdirSync(dirCsv, { recursive: true });
  const lo = spawnSync('soffice', ['--headless', '--norestore', '--convert-to', 'csv:Text - txt - csv (StarCalc):44,34,76', '--outdir', dirCsv, archivo], { encoding: 'utf8', timeout: 180000 });
  const csv = path.join(dirCsv, nombre.replace(/\.xlsx$/, '.csv'));
  comprobar(lo.status === 0 && fs.existsSync(csv), 'LibreOffice no pudo abrir el PM_01: ' + (lo.stdout + lo.stderr).trim().slice(0, 600));
  const texto = fs.readFileSync(csv, 'utf8');
  comprobar(texto.includes(marca), 'El PM_01 que abrió LibreOffice no trae los datos del plan ficticio.');
  // c) SheetJS (el lector de la app) también lo lee
  const libro = XLSX.read(fs.readFileSync(archivo));
  return `${nombre}: estructura OK; LibreOffice lo abrió (CSV de ${texto.split('\n').length} líneas con el plan); hojas: ${libro.SheetNames.join(', ')}.`;
}

async function cuentas() {
  const page = ctx.paginas.admin;
  const obj = cuenta('objetivo');
  const perfil = async () => (await api(await token('admin'), 'GET', `/rest/v1/profiles?email=eq.${q(obj.correo)}&select=id,activo`)).j[0];
  const p0 = await perfil();
  comprobar(p0, `No existe el perfil de ${obj.correo}.`);
  const cambiar = async valor => {
    await page.reload();
    await ir(page, 'Cuentas y roles', 'cuentas');
    const tabla = page.getByRole('table', { name: 'Otras cuentas' });
    await tabla.waitFor({ timeout: 30000 });
    const fila = tabla.locator('tr').filter({ hasText: obj.correo });
    await fila.getByLabel('Activo ' + obj.correo).selectOption(valor);
    await fila.getByRole('button', { name: 'Guardar' }).click();
  };
  // Si una corrida anterior la dejó inactiva, primero se activa
  if (!p0.activo) {
    await cambiar('true');
    await esperarAviso(page, /Cuenta activada/);
  }
  // Lo que la función anote de aquí en adelante (cuentas_eventos la lee la supervisión: 10_cuentas.sql)
  const { j: ult } = await api(await token('admin'), 'GET', '/rest/v1/cuentas_eventos?select=id&order=id.desc&limit=1');
  // Desactivar: la cuenta queda inactiva en la base Y sin poder ingresar (gestion-cuentas, acción «desactivar»; PR #232)
  await cambiar('false');
  const aviso = await esperarAviso(page, /Cuenta desactivada|Cuenta actualizada/);
  comprobar((await perfil()).activo === false, 'Tras desactivar, el perfil sigue activo.');
  const intento = await ingresoApi(obj.correo, env[obj.secreto]);
  await salirApi(intento.token);
  const bloqueada = !intento.ok && (/banned/i.test(intento.codigo) || /banned/i.test(intento.mensaje));
  // Volver a activar (siempre, para dejarla como estaba)
  await cambiar('true');
  const avisoActivar = await esperarAviso(page, /Cuenta activada/);
  comprobar((await perfil()).activo === true, 'Tras activar, el perfil sigue inactivo.');
  const despues = await ingresoApi(obj.correo, env[obj.secreto]);
  await salirApi(despues.token);
  comprobar(bloqueada, `Tras desactivar, la cuenta ${intento.ok ? 'PUDO INGRESAR' : 'no ingresó por otra causa (' + intento.codigo + ')'}: el aviso fue «${aviso}». La 3.0 debe desactivar por gestion-cuentas (lo corrige el PR #232).`);
  comprobar(despues.ok, `Tras activar, la cuenta no pudo ingresar (${despues.codigo || despues.status}). Si es «invalid_credentials», la función reinició su contraseña: márquela como de confianza (sql/preparar_cuentas_e2e.sql).`);
  // Anotado: la función responde bien aunque no pueda anotar, y lo dice en el aviso
  comprobar(!/no quedó anotada/.test(aviso + avisoActivar), `La acción no quedó en el registro de cuentas: «${aviso}» «${avisoActivar}».`);
  const { j: ev } = await api(await token('admin'), 'GET', `/rest/v1/cuentas_eventos?id=gt.${ult[0]?.id ?? 0}&detalle->>id=eq.${p0.id}&select=accion,actor,detalle&order=id`);
  const malo = problemaEventosCuenta(ev, cuenta('admin').correo);
  comprobar(!malo, malo);
  return `Desactivada («${aviso}»): perfil inactivo e ingreso bloqueado en Auth; activada de nuevo: perfil activo e ingresa; las dos acciones quedaron en el registro de cuentas.`;
}

// --- Modo «con backend» ---
async function modulos() {
  ctx.tiempos.antes = await recorrerPantallas(ctx.paginas.admin, { ir, registros: ctx.registros, cuenta: 'admin', clase: 'backend' });
  return `${PANTALLAS.length} pantallas con los ${MODULOS.length} módulos por el backend; la cadena de auditoría se verificó por el backend (íntegra).`;
}

async function trafico() {
  const pendientes = await porFueraSinTerminar(ctx.enVuelo);
  // Segunda evidencia: lo que anotó el propio servidor, sin depender de lo que vio el navegador
  const servidor = contarRegistroServidor(fs.readFileSync(archivoRegistro(env), 'utf8'));
  const cuentasIngresadas = Object.keys(ctx.paginas);
  const problemas = problemasDeTrafico([...ctx.registros, ...pendientes], { cuentas: cuentasIngresadas, servidor });
  ctx.tablaTrafico = tablaTrafico(ctx.registros);
  fs.writeFileSync(path.join(SALIDA, 'trafico.json'), JSON.stringify({ porModulo: contarPorModulo(ctx.registros), servidor, problemas, pendientes, registros: ctx.registros }, null, 1));
  comprobar(!problemas.length, problemas.join(' · '));
  const ok = ctx.registros.filter(r => r.clase === 'backend' && bien(r));
  return `${ok.filter(r => r.lectura).length} lecturas y ${ok.filter(r => !r.lectura).length} escrituras correctas por el backend, en los ${MODULOS.length} módulos y con las ${cuentasIngresadas.length} cuentas; 0 peticiones de datos directas a Supabase, 0 vueltas; el registro del servidor coincide. Lecturas sin permiso (403): ${sinPermiso(ctx.registros)}.`;
}

async function vueltaAtras() {
  const page = ctx.paginas.admin;
  const enlace = ctx.paginas.enlace;
  // El aviso de la vuelta (registrar_error_app) se responde aquí para no dejar eventos en la base de prueba; que la 3.0
  // lo envíe sí se comprueba. Se intercepta solo desde ahora: antes, una vuelta sería una falla y debe verse completa
  for (const p of [page, enlace])
    await p.context().route('**/rest/v1/rpc/registrar_error_app', r => r.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } }));
  await page.evaluate(() => (window.__e2eMismaPestana = true));
  const desde = ctx.registros.length;
  const apagado = await detenerBackend(env);
  ctx.tiempos.despues = await recorrerPantallas(page, { ir, registros: ctx.registros, cuenta: 'admin', clase: 'supabase' });
  const [primera] = ctx.tiempos.despues;
  // Escribir también: sin backend, el cambio va por Supabase directo y queda en la base
  const cel = await guardarCelular(page, cfg.dependencia);
  const { j } = await api(await token('admin'), 'GET', `/rest/v1/directorio?organismo=eq.${q(cfg.dependencia)}&select=telefono`);
  comprobar(j.some(f => String(f.telefono).endsWith(cel)), 'Con el backend apagado, el celular nuevo no quedó en la base.');
  // Otra persona, con otro rol y su propia pestaña (pasa antes por otra pantalla: abrir la misma no vuelve a leer)
  const [otra] = await recorrerPantallas(enlace, {
    ir, registros: ctx.registros, cuenta: 'enlace', clase: 'supabase',
    pantallas: [['Temas y cruces', 'cruces', ['cruces']], ['Requerimientos', 'requerimientos', ['requerimientos']]]
  });
  comprobar(await page.evaluate(() => window.__e2eMismaPestana === true), 'La pestaña se recargó durante la vuelta atrás.');
  const despues = ctx.registros.slice(desde);
  comprobar(despues.some(r => r.clase === 'supabase' && r.metodo === 'POST' && r.ruta === '/rest/v1/directorio' && r.estado < 300 && r.estado >= 200), 'La escritura del Directorio no fue por Supabase directo.');
  // O falló un módulo (queda el aviso) o justo tocaba releer el interruptor y no respondió (todo apagado, sin aviso)
  comprobar(despues.some(r => (r.clase === 'vuelta' && r.ruta.startsWith('consola ')) || (r.clase === 'interruptor' && r.estado === 0)), 'No hay rastro de la vuelta a Supabase.');
  comprobar(!despues.some(r => r.clase === 'backend' && r.estado > 0), 'El backend siguió respondiendo después de apagarlo.');
  return `Backend detenido (${apagado} ms). Misma pestaña, sin recargar: la primera pantalla («${primera.pantalla}») mostró datos por Supabase ${primera.ms} ms después del clic; las ${ctx.tiempos.despues.length} pantallas y los ${MODULOS.length} módulos siguieron; guardar en el Directorio quedó en la base; enlace, ${otra.ms} ms en su primera pantalla.`;
}

async function limpieza() {
  const notas = [];
  if (ctx.datos.plan && ctx.paginas.ci) {
    const r = await eliminarPlanFicticio(await token('ci'), ctx.datos.plan.id);
    notas.push(r.status < 300 ? 'plan ficticio borrado (con su hallazgo, acción y prórroga)' : `el plan ficticio NO se pudo borrar: ${r.j?.message || r.status} (lo borra la próxima corrida)`);
  }
  // Cerrar la sesión de cada cuenta ficticia (validación del PR #235): las sesiones de Supabase no vencen por tiempo
  // (en producción, auth.sessions con not_after nulo, lectura del 10-dic-2026; en la prueba, por verificar), así que sin
  // esto quedarían 5 sesiones vivas más por corrida.
  let cerradas = 0;
  for (const clave of Object.keys(ctx.paginas)) {
    try {
      await salirApi(await token(clave));
      cerradas++;
    } catch {
      /* sin sesión que cerrar */
    }
  }
  notas.push(`${cerradas} sesiones cerradas`);
  notas.push('quedan con la marca E2E: el requerimiento cerrado y su PDF, la fila del directorio, la vigencia 2019 del histórico, los PDF del depósito archivo y la auditoría (no se borra)');
  return notas.join('; ') + '.';
}

// ---------------------------------------------------------------------------------------------------------------------
// Ejecución
// ---------------------------------------------------------------------------------------------------------------------
const PASOS = [
  ['ingreso', 'Ingreso de las cuentas ficticias', ingreso, []],
  ['excel', '3. Cargar un Excel de control', cargarExcel, ['ingreso']],
  ['directorio', '1. Guardar un contacto en el Directorio (celular cifrado y visto según el rol)', directorio, ['ingreso']],
  ['requerimiento', '2. Cerrar un requerimiento con PDF', requerimiento, ['ingreso']],
  ['plan', 'Preparar el plan ficticio (API, permisos de cada rol)', prepararPlan, ['ingreso']],
  ['prorroga', '4. Crear y resolver una prórroga', prorroga, ['plan']],
  ['firmas', '5. Dos firmas del plan (dependencia carga el PDF, Control Interno registra)', dosFirmas, ['plan']],
  ['exportar', '7. Exportar el PM_01 y abrirlo con LibreOffice', exportar, ['firmas']],
  ['cuentas', '6. Desactivar y activar una cuenta', cuentas, ['ingreso']],
  ...(cfg.backend
    ? [
        ['modulos', '8. Abrir las pantallas de los 10 módulos por el backend', modulos, ['ingreso']],
        ['trafico', '9. Demostrar que los datos pasaron por el backend (0 vueltas a Supabase)', trafico, ['ingreso']],
        ['vuelta', '10. Vuelta atrás: apagar el backend con la pestaña abierta (B-55)', vueltaAtras, ['modulos']]
      ]
    : []),
  ['limpieza', 'Limpieza', limpieza, []]
];

console.log(`Robot de la app real · ${marca} · base ${cfg.url} · app ${cfg.app}${cfg.backend ? ` · CON BACKEND ${cfg.backend}` : ''}`);
const nav = await chromium.launch();
const estado = {};
try {
  for (const [id, titulo, fn, requiere] of PASOS) {
    const falla = requiere.find(r => estado[r] !== 'ok');
    if (falla) {
      estado[id] = 'omitido';
      resultados.push({ id, titulo, estado: 'omitido', detalle: `No se corrió: falló «${falla}».` });
      console.log(`- OMITIDO ${titulo}`);
      continue;
    }
    console.log(`- ${titulo}`);
    ctx.caso = id;
    const t0 = Date.now();
    try {
      if (ctx.ultima) await cerrarAvisos(ctx.ultima);
      const detalle = await fn(nav);
      estado[id] = 'ok';
      resultados.push({ id, titulo, estado: 'ok', detalle, segundos: Math.round((Date.now() - t0) / 1000) });
      console.log(`  OK: ${detalle}`);
    } catch (e) {
      estado[id] = 'falla';
      const detalle = (e instanceof FallaPaso ? e.message : String(e?.message || e)).split('\n')[0].slice(0, 800);
      resultados.push({ id, titulo, estado: 'falla', detalle, segundos: Math.round((Date.now() - t0) / 1000) });
      console.log(`  FALLA: ${detalle}`);
      if (ctx.ultima) await ctx.ultima.screenshot({ path: path.join(SALIDA, `falla-${id}.png`), fullPage: true }).catch(() => {});
    }
  }
} finally {
  await nav.close();
}

if (ctx.errores.length)
  resultados.push({ id: 'errores-js', titulo: 'Errores de JavaScript en la app', estado: 'falla', detalle: [...new Set(ctx.errores)].slice(0, 10).join(' | ') });
const ajenos = [...ctx.servidores].filter(h => h !== '127.0.0.1');
console.log(`Servidores que contactó el navegador: ${[...ctx.servidores].join(', ') || 'ninguno'}.`);
if (cfg.destino === 'local' && ajenos.length)
  resultados.push({ id: 'red', titulo: 'Solo servidores de este equipo', estado: 'falla', detalle: `El navegador contactó ${ajenos.join(', ')}.` });
const fallas = resultados.filter(r => r.estado !== 'ok');
fs.writeFileSync(path.join(SALIDA, 'resultado.json'), JSON.stringify({ marca, base: cfg.url, resultados }, null, 1));
const md = [
  `## Pruebas de la app real${cfg.backend ? ' CON BACKEND' : ''} · ${marca}`,
  '',
  `Base: ${nombreBase(cfg)} · ${resultados.filter(r => r.estado === 'ok').length} de ${resultados.length} en verde`,
  '',
  '| Caso | Resultado | Detalle |',
  '|---|---|---|',
  ...resultados.map(r => `| ${r.titulo} | ${r.estado === 'ok' ? 'OK' : r.estado.toUpperCase()} | ${String(r.detalle).replace(/\|/g, '/')} |`),
  ...(ctx.tablaTrafico ? ['', '### Peticiones de la 3.0 al backend (antes de apagarlo)', '', ctx.tablaTrafico] : []),
  ...(ctx.tiempos.despues ? ['', '### Vuelta atrás: cuánto tarda cada pantalla', '', tablaTiempos(ctx.tiempos.antes, ctx.tiempos.despues)] : [])
].join('\n');
fs.writeFileSync(path.join(SALIDA, 'resumen.md'), md + '\n');
if (env.GITHUB_STEP_SUMMARY) fs.appendFileSync(env.GITHUB_STEP_SUMMARY, md + '\n');
console.log('\n' + md);
process.exit(fallas.length ? 1 : 0);
