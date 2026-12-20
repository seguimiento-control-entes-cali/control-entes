/* Pantallas que, juntas, usan los 10 módulos conectables. El robot (robot.mjs) las recorre con el backend encendido y
   otra vez, en la MISMA pestaña y sin recargar, con el backend apagado (vuelta atrás, B-55); la prueba de humo
   (humo-backend.mjs) hace lo mismo con un servidor y una base simulados. */

/** [menú, ruta, módulos que esa pantalla lee al abrirse] (frontend/src/dominio/menu.ts y las pantallas de features/). */
export const PANTALLAS = [
  ['Requerimientos', 'requerimientos', ['requerimientos', 'catalogos']],
  ['Planes de mejoramiento', 'planes', ['planes']],
  ['Directorio del gabinete', 'directorio', ['directorio']],
  ['Cruces y temas', 'cruces', ['cruces']],
  ['Auditoría', 'auditoria', ['auditoria']],
  ['Actividad y cambios', 'actividad', ['actividad', 'historico']],
  ['Cuentas y roles', 'cuentas', ['cuentas']],
  ['Configuración', 'config', ['sistema']]
];

/**
 * Abre cada pantalla y espera a que cada uno de sus módulos tenga una lectura correcta NUEVA de la `clase` pedida
 * («backend» o «supabase»). Devuelve [{pantalla, modulos, ms}] con lo que tardó cada una desde el clic.
 */
export async function recorrerPantallas(
  page,
  { ir, registros, cuenta, clase, pantallas = PANTALLAS, limiteMs = 60000, ahora = Date.now }
) {
  const tiempos = [];
  for (const [texto, ruta, modulos] of pantallas) {
    const desde = registros.length;
    const t0 = ahora();
    await ir(page, texto, ruta);
    const llegada = m =>
      registros
        .slice(desde)
        .find(
          r =>
            r.cuenta === cuenta &&
            r.clase === clase &&
            r.modulo === m &&
            r.lectura &&
            r.estado >= 200 &&
            r.estado < 300
        );
    while (!modulos.every(llegada)) {
      if (ahora() - t0 > limiteMs) {
        const vistos =
          [...new Set(registros.slice(desde).map(r => `${r.clase}:${r.modulo}:${r.estado}`))].join(', ') ||
          'nada';
        const faltan = modulos.filter(m => !llegada(m)).join(', ');
        throw new Error(
          `«${texto}»: en ${limiteMs / 1000} s no hubo lectura por ${clase} de ${faltan} (se vio: ${vistos}).`
        );
      }
      await page.waitForTimeout(50);
    }
    const ms = Math.max(...modulos.map(m => llegada(m).t)) - t0;
    if (ruta === 'auditoria') {
      await page.getByRole('button', { name: 'Verificar integridad' }).click();
      await page.getByText('Cadena íntegra.').waitFor({ timeout: limiteMs });
    }
    await page.waitForTimeout(300);
    const malo = /No se pud(o|ieron) (cargar|leer)[^\n]{0,120}/.exec(await page.locator('body').innerText());
    if (malo) throw new Error(`«${texto}» muestra: ${malo[0]}`);
    tiempos.push({ pantalla: texto, modulos, ms });
  }
  return tiempos;
}

/** Tabla del resumen: cada pantalla con el backend encendido y después de apagarlo. */
export const tablaTiempos = (antes, despues) =>
  [
    '| Pantalla | Con backend (ms) | Tras apagarlo, por Supabase (ms) |',
    '|---|---|---|',
    ...antes.map(
      a => `| ${a.pantalla} | ${a.ms} | ${despues.find(d => d.pantalla === a.pantalla)?.ms ?? '—'} |`
    )
  ].join('\n');
