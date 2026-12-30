/* Ejecuta todas las pruebas en dos zonas horarias: UTC (la de los servidores y la CI) y America/Bogota (la de los
   navegadores de los usuarios). Así un cálculo de fechas que dependa de la zona horaria falla en las pruebas y no en
   producción. Uso: `node tests/ejecutar-pruebas.cjs` (lo llama `npm test`). Funciona igual en Windows y en Linux. */
const { spawnSync } = require('child_process');
const path = require('path');

const ZONAS = ['UTC', 'America/Bogota'];
const PRUEBAS = ['reglas.test.cjs', 'planes.test.cjs', 'excel-control.test.cjs', 'dependencias.test.cjs', 'fecha-colombia.test.cjs',
  'respaldo.test.cjs', 'instalador.test.cjs', 'avisos-planes.test.cjs', 'funciones.test.cjs',
  'mantener-activo.test.mjs', 'detectar-cambios-backend.test.mjs', 'copia-externa.test.mjs', 'rls.test.mjs', 'permisos-sobrantes.test.mjs',
  'medir-p20-p22.test.mjs', 'medir-p16.test.mjs', 'llaves-foraneas.test.mjs', 'respaldo-con-ids.test.mjs', 'rol-nulo-niega.test.mjs', 'rol-aplicacion.test.mjs', 'respaldo-diario.test.mjs', 'permisos-planes-39-40.test.mjs']; // PostgreSQL (PGlite): se omiten si no se indica CE_PGLITE
PRUEBAS.push('cifrar-copia.test.mjs'); // L-21: la copia externa cifrada con AES-256-GCM y la apertura de las copias anteriores de openssl (sin red)
PRUEBAS.push('aviso-sentisalud.test.mjs'); // aviso de traslado que reemplaza a la 2.6.0 de sentisalud (sin red ni PGlite)
PRUEBAS.push('auditoria-oculta-celular.test.mjs'); // script 41: la auditoría no guarda el celular en claro (PGlite)
PRUEBAS.push('prorrogas-escalar-44.test.mjs'); // script 44: prórrogas solo por sus funciones y escalar solo lo propio (PGlite)
PRUEBAS.push('cuentas-nuevas-45.test.mjs'); // script 45: cuentas nuevas inactivas y anon sin funciones security definer (PGlite)
PRUEBAS.push('soportes-por-dependencia-46.test.mjs'); // script 46: los PDF de soportes solo de registros que la persona ve (S-1, PGlite)
PRUEBAS.push('soporte-path-propio-47.test.mjs'); // script 47: el PDF que se registra al cerrar o reportar lo subió la misma cuenta (PGlite)
PRUEBAS.push('activar-solo-por-funcion-48.test.mjs'); // script 48: una cuenta inactiva solo se activa por la función gestion-cuentas (O1, PGlite)
PRUEBAS.push('politicas-rls-rapidas-49.test.mjs'); // script 49: políticas RLS con (select …), una llamada por consulta y no por fila (B-44, PGlite)
PRUEBAS.push('cifrado-celular-42.test.mjs'); // script 42: cifrado del celular en modo compatible (clave en Vault, telefono_de, disparadores; PGlite)
PRUEBAS.push('registrar-suscripcion-43.test.mjs'); // script 43: registrar la suscripción con nombre y cargo de quien firmó (PGlite)
PRUEBAS.push('integridad-planes-50.test.mjs'); // script 50: integridad del hallazgo y de la acción (A-1, A-2, A-3, M-1, M-2, B-1, B-2; PGlite)
PRUEBAS.push('suscripcion-dos-firmas-51.test.mjs'); // script 51: suscripción de un PM_01 con las dos firmas y el plan firmado (PGlite)
PRUEBAS.push('auditoria-configuracion-52.test.mjs'); // script 52: los cambios de Configuración quedan en la auditoría encadenada (S-3, PGlite)
PRUEBAS.push('registro-descargas-53.test.mjs'); // script 53: registro auditado de descargas con las reglas de lectura de cada depósito (S-3, PGlite)
PRUEBAS.push('permisos-minimos-54.test.mjs'); // script 54: permisos mínimos de anon y de las cuentas, search_path en las funciones de disparador (QA-2, QA-5, PGlite)
PRUEBAS.push('copia-descargas-56.test.mjs'); // script 56 (AD-43): descargas en la copia de seguridad, con el código real de la función respaldo (PGlite)
PRUEBAS.push('instalar-como-produccion.test.mjs'); // generar-instalador.mjs --como-produccion: sin el 24 (AD-50, L-56; PGlite)
PRUEBAS.push('dependencia-y-funciones-55.test.mjs'); // script 55: completar la dependencia de un hallazgo validado y funciones nuevas sin ejecución para todos (PGlite)
PRUEBAS.push('candado-historico-58.test.mjs'); // script 58: cargar_historico toma el candado (7270, 1) del backend; una carga a la vez también desde la 3.0 (PGlite)
PRUEBAS.push('motivo-cierre-eliminacion-60.test.mjs'); // script 60: motivo obligatorio para cerrar un plan y para eliminar un plan, un hallazgo o una acción (PGlite)
PRUEBAS.push('completar-dependencia-57.test.mjs'); // script 57: completa la dependencia de hallazgos validados con la de sus acciones, sin usuario y auditado (PGlite)
PRUEBAS.push('numeros-planes-sospechosos.test.mjs'); // consulta de solo lectura: números de planes que pudieron guardarse mal antes del arreglo del 20-dic (PGlite)
PRUEBAS.push('formatos-radicado-61.test.mjs'); // script 61: requerimientos_radicado_fmt acepta 2026EE004812, E-2026-123456 y 16 dígitos (FORMATOS_RADICADO, PR #250; PGlite)
PRUEBAS.push('corregir-requerimiento-62.test.mjs'); // script 62: solo el Super administrador corrige un requerimiento de la app, con motivo; la auditoría guarda antes, después y porqué (PGlite)
PRUEBAS.push('reabrir-requerimiento-63.test.mjs'); // script 63: solo el Super administrador reabre un requerimiento cerrado por error, con motivo; la auditoría guarda antes (ORFEO y PDF), después y porqué; se puede cerrar otra vez (PGlite)
PRUEBAS.push('sembrar-sin-duplicar-64.test.mjs'); // script 64: la siembra desde el histórico no repite un radicado ya registrado a mano en la app (hallazgo del PR #265; PGlite)
PRUEBAS.push('motivos-sin-blancos-65.test.mjs'); // script 65: un motivo de solo saltos de línea, tabuladores u otros espacios en blanco ya no cuenta como motivo al cerrar un plan, eliminar, corregir o reabrir (O-2 del PR #266; PGlite)
PRUEBAS.push('avisos-requerimientos.test.cjs'); // aviso diario de vencimiento de requerimientos: 2 días hábiles, destinatarios, copia a Control Interno, sin duplicados, apagado (sin red)
PRUEBAS.push('avisos-requerimientos-funcion.test.mjs'); // validación del PR #275: la función avisos-requerimientos EJECUTADA con Supabase, correo y hora simulados (apagada, no hábil, copia al admin, copia aparte a CI, sin repetir, liberar si falla)
PRUEBAS.push('avisos-requerimientos-66.test.mjs'); // script 66: configuración apagada, req_avisos sin duplicados, solo lectura para la app y en la auditoría (PGlite)
PRUEBAS.push('avisos-solo-ci-68.test.mjs'); // script 68: el aviso de requerimientos va por ahora SOLO al enlace de Control Interno (columna en false), solo el Super administrador la cambia, sin cambiar datos (PGlite)
PRUEBAS.push('copia-ci-vencidos-69.test.mjs'); // script 69: req_avisos acepta 'copia_ci_vencido' (la copia a Control Interno trae los vencidos una sola vez), sin cambiar datos ni encender las dependencias (PGlite)
PRUEBAS.push('conectar-con-orfeo-71.test.mjs'); // script 71: «Conectar con ORFEO» (el Super administrador o Control Interno piden la revisión; sin duplicar; la toma y la termina solo el asistente sin usuario) y Control Interno también cierra con ORFEO (PGlite)
PRUEBAS.push('avisos-resumen-72.test.mjs'); // script 72: config.avisos_req_ultimo_resumen (fecha del último resumen de cada 5 días a Control Interno), vacía al nacer, sin cambiar datos; la escribe la función o el Super administrador (PGlite)
PRUEBAS.push('cerrar-con-orfeo-70.test.mjs'); // script 70: solo el Super administrador cierra uno o varios requerimientos abiertos con el radicado ORFEO de respuesta, sin PDF, con motivo, todo o nada; la carga del Excel no los reabre (PGlite)
PRUEBAS.push('gestion-cuentas.test.mjs'); // función gestion-cuentas: cuentas que no nacieron por invitación se aseguran al activarlas (L-53)
PRUEBAS.push('trasladar-cuentas.test.mjs'); // traslado de cuentas a otro servidor conservando uuid, contraseñas y segundo factor (§5.2 de INSTALACION_Y_MIGRACION, PGlite)
PRUEBAS.push('revisar-vulnerabilidades.test.mjs'); // política de vulnerabilidades del flujo vulnerabilidades.yml (AD-9): bloquea altas/críticas corregibles
PRUEBAS.push('render-al-dia.test.mjs'); // AD-62: Render corre el último backend de main con todas las comprobaciones en verde (sin red)
PRUEBAS.push('comprobar-backend.test.mjs'); // H-9: si hay backendUrl, se comprueban la dirección, el CORS y el interruptor antes de publicar (sin internet)
PRUEBAS.push('contar-agentes.test.mjs'); // scripts/contar-agentes.mjs: conteo de agentes del registro, con registros ficticios (roles, modelos, corte de hora, excluidos)
PRUEBAS.push('ensayo-conexion-local.test.mjs'); // scripts/ensayo-conexion-local.mjs: la 3.0 local contra control-entes-prueba y el backend de prueba, nunca producción (sin red)
PRUEBAS.push('empaquetar-entrega.test.mjs'); // scripts/empaquetar-entrega.mjs: paquete de entrega para DATIC (árbol limpio, secretos, .json.gz, Excel, 00, variables, manifiesto y .zip reproducible; repositorios git ficticios)
PRUEBAS.push('e2e-app-real.test.mjs'); // robot de la app real (E2E): guardas contra producción, secretos, TOTP del RFC 6238, PDF y Excel ficticios (sin red)
PRUEBAS.push('e2e-con-backend.test.mjs'); // robot con el backend propio en el runner: demuestra por dónde pasaron los datos, guardas de la cadena y flujo apagado por defecto (sin red)
PRUEBAS.push('e2e-supabase-local.test.mjs'); // robot contra una Supabase encendida en el runner: destino local solo 127.0.0.1, cortafuegos y flujo sin secretos (sin red)
PRUEBAS.push('volumen-produccion-prueba.test.mjs'); // B-44 parte 3: carga y limpieza del volumen ficticio de producción en control-entes-prueba, con guardas contra producción (PGlite)
PRUEBAS.push('ensayo-recuperacion.test.mjs'); // ensayo de recuperación en otro servidor: guardas, flujo solo a mano, cuentas desde la copia y archivos (servidor simulado, sin red)
PRUEBAS.push('restaurar-copia-danada.test.mjs'); // copias dañadas a propósito: restaurar-respaldo.mjs y restaurar.sql se detienen con mensaje claro y sin dejar la base a medias (PGlite)

let fallas = 0;
for (const TZ of ZONAS) {
  console.log(`\n== Zona horaria ${TZ} ==`);
  for (const p of PRUEBAS) {
    const r = spawnSync(process.execPath, [path.join(__dirname, p)], {
      env: { ...process.env, TZ },
      stdio: 'inherit'
    });
    if (r.status !== 0) {
      fallas++;
      console.error(`FALLA: ${p} con TZ=${TZ}`);
    }
  }
}
if (fallas) {
  console.error(`\n${fallas} prueba(s) fallaron.`);
  process.exit(1);
}
console.log(`\nTodas las pruebas pasaron en ${ZONAS.join(' y ')}.`);
