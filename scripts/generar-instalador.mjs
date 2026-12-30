#!/usr/bin/env node
/* =====================================================================
   Genera supabase/00_instalar_todo.sql uniendo, en orden, los scripts de supabase/ para instalar la base
   completa en un proyecto de Supabase VACÍO, en una sola transacción (si algo falla, no queda nada a medias).

   Uso:
     node scripts/generar-instalador.mjs             → escribe supabase/00_instalar_todo.sql
     node scripts/generar-instalador.mjs --revisar   → solo comprueba que el archivo esté al día (lo usa la prueba)
     node scripts/generar-instalador.mjs --como-produccion [--salida <archivo.sql>]
                                                     → la misma instalación SIN el 24, como está producción (L-56,
                                                       AD-50). Escribe build/instalar_como_produccion.sql (build/ no se
                                                       sube al repositorio) y nunca toca el 00. Trae todos los demás
                                                       scripts del repositorio, también los que aún no se hayan ejecutado
                                                       en producción (al 28-dic-2026: el 65; el 63 y el 64 ya se
                                                       ejecutaron); para igualarla en otra fecha, compare antes. El 37
                                                       (rol ce_app) va desde el 27-dic-2026, cuando se ejecutó en producción.

   No incluye:
     11  correos del directorio: tiene datos reales y vive en datos_privados/, nunca en el repositorio.
     15  ya no hace nada (la programación de tareas pasó al 21).
     21  programa las tareas (pg_cron) leyendo la bóveda: se ejecuta aparte, solo donde haya que programarlas.
     25  aviso diario de planes (pg_cron, apagado); 38  copia de seguridad diaria (cambia una tarea de pg_cron): igual que el 21.
     42  cifrado del celular: se detiene si no existe el secreto ce_clave_celular en Vault, que se crea aparte y no existe en un proyecto vacío.
     57  completa la dependencia de hallazgos validados con la de sus acciones: corrige datos de una base en uso (en una vacía no haría nada).
     67  aviso diario de vencimiento de requerimientos (pg_cron, apagado): igual que el 25.
   Los begin; y commit; propios de cada script se quitan: todo el instalador va en una sola transacción.
   ===================================================================== */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIR = path.join(RAIZ, 'supabase');
const SALIDA = path.join(DIR, '00_instalar_todo.sql');
export const EXCLUIDOS = { '11': 'datos reales', '15': 'ya no hace nada', '21': 'programa tareas', '25': 'programa tareas', '38': 'programa tareas', '42': 'necesita el secreto de Vault', '57': 'completa datos de una base en uso', '67': 'programa tareas' };
/* --como-produccion: scripts del 00 que en producción NO se instalaron, a propósito (docs/datic/INSTALACION_Y_MIGRACION.md §3.2).
   Solo lo que se decidió no instalar; lo que aún no se ha ejecutado pero se ejecutará (al 28-dic-2026, el 65) NO va aquí.
   El 37 (rol ce_app) salió de esta lista: se ejecutó en producción el 27-dic-2026 (docs/backend/GUIA_CONEXION_PASO_A_PASO.md §9, paso 4). */
export const SIN_INSTALAR_EN_PRODUCCION = { '24': 'avisos diarios de planes: tabla pm_avisos' };
const SALIDA_PRODUCCION = path.join(RAIZ, 'build', 'instalar_como_produccion.sql');
/* Las 30 tablas de la app (las mismas de la copia de seguridad) para la verificación final */
const TABLAS = ['config', 'entes', 'dependencias', 'profiles', 'directorio', 'requerimientos', 'alertas_log', 'notificaciones',
  'informes', 'accesos', 'historico_requerimientos', 'historico_cargas', 'tema_manual', 'cruce_revision', 'cuentas_eventos',
  'pm_planes', 'pm_hallazgos', 'pm_acciones', 'pm_avances', 'pm_traslados', 'pm_prorrogas', 'archivo_documentos',
  'pm_informes_avance', 'pm_avisos', 'descargas', 'pm_motivos', 'req_avisos', 'orfeo_solicitudes', 'eventos_sistema', 'audit_log',
  'pm_restauraciones'];

/* tambienSin: números que quien llama instala aparte, después (lo usa el robot E2E con el 37, en el orden en que quedó producción). */
export function generar({ comoProduccion = false, tambienSin = [] } = {}) {
  const aparte = Object.fromEntries(tambienSin.map(x => [x, 'se instala aparte']));
  const excluidos = { ...EXCLUIDOS, ...(comoProduccion ? SIN_INSTALAR_EN_PRODUCCION : {}), ...aparte };
  const tablas = comoProduccion ? TABLAS.filter(t => t !== 'pm_avisos') : TABLAS;
  const scripts = fs.readdirSync(DIR).filter(f => /^\d{2}_.+\.sql$/.test(f) && !f.startsWith('00_')).sort()
    .filter(f => !(f.slice(0, 2) in excluidos));
  const partes = scripts.map(f => {
    const texto = fs.readFileSync(path.join(DIR, f), 'utf8').replace(/\r\n/g, '\n')
      .split('\n').filter(l => !/^(begin|commit);\s*$/i.test(l)).join('\n').replace(/\n+$/, '');
    return `-- >>>>>>>>>>>>>>>>>>>> ${f} <<<<<<<<<<<<<<<<<<<<\n${texto}\n`;
  });
  const cabecera = `-- =====================================================================
-- INSTALADOR ${comoProduccion ? 'COMO PRODUCCIÓN' : 'COMPLETO'} · Control de Entes · Alcaldía de Santiago de Cali
-- GENERADO por scripts/generar-instalador.mjs${comoProduccion ? ' --como-produccion' : ''}: no editar a mano; editar los scripts y volver a generarlo.
-- Contiene, en orden: ${scripts.map(f => f.slice(0, 2)).join(', ')}.
-- No contiene: ${Object.entries(excluidos).sort().map(([n, m]) => `${n} (${m})`).join(', ')}.
-- Ejecutar UNA sola vez en el SQL Editor de un proyecto de Supabase VACÍO. Va en una sola transacción: si algo
-- falla, no queda nada instalado. No trae datos reales: solo los catálogos de entes y dependencias (02).
-- Al final, la verificación: tablas_faltantes debe ser 0 y funciones_ok true.
-- =====================================================================
begin;

`;
  const pie = `
commit;

-- >>>>>>>>>>>>>>>>>>>> Verificación de la instalación <<<<<<<<<<<<<<<<<<<<
select
  (select count(*) from unnest(array[${tablas.map(t => `'${t}'`).join(', ')}]) as t
    where to_regclass('public.' || t) is null) as tablas_faltantes,
  (select count(*) from pg_proc where pronamespace = 'public'::regnamespace
    and proname in ('verificar_cadena_auditoria', 'hoy_colombia', 'respaldo_lote')) = 3 as funciones_ok;
`;
  return cabecera + partes.join('\n') + pie;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const comoProduccion = process.argv.includes('--como-produccion');
  const iSalida = process.argv.indexOf('--salida');
  const salida = iSalida >= 0 ? process.argv[iSalida + 1] && path.resolve(process.argv[iSalida + 1]) : SALIDA_PRODUCCION;
  // Una opción mal escrita no debe terminar en el instalador completo, que trae lo que producción no tiene
  const sobran = process.argv.slice(2).filter((a, i) => !['--como-produccion', '--revisar', '--salida'].includes(a) && (iSalida < 0 || i + 2 !== iSalida + 1));
  if (sobran.length || process.argv[iSalida + 1]?.startsWith('--') && iSalida >= 0 || (iSalida >= 0 && !comoProduccion) || !salida || (comoProduccion && process.argv.includes('--revisar'))
      || (comoProduccion && path.relative(SALIDA, salida) === '')) {
    console.error('Uso: node scripts/generar-instalador.mjs [--revisar] | --como-produccion [--salida <archivo.sql>] (nunca sobre el 00)');
    process.exit(2);
  }
  const texto = generar({ comoProduccion });
  if (comoProduccion) {
    fs.mkdirSync(path.dirname(salida), { recursive: true });
    fs.writeFileSync(salida, texto);
    console.log(`✓ ${salida}: ${texto.split('\n').length} líneas, sin el ${Object.keys(SIN_INSTALAR_EN_PRODUCCION).join(' ni el ')}`);
  } else if (process.argv.includes('--revisar')) {
    const actual = fs.existsSync(SALIDA) ? fs.readFileSync(SALIDA, 'utf8').replace(/\r\n/g, '\n') : '';
    if (actual !== texto) {
      console.error('supabase/00_instalar_todo.sql no está al día: ejecute node scripts/generar-instalador.mjs');
      process.exit(1);
    }
    console.log('supabase/00_instalar_todo.sql está al día');
  } else {
    fs.writeFileSync(SALIDA, texto);
    console.log(`✓ supabase/00_instalar_todo.sql: ${texto.split('\n').length} líneas`);
  }
}
