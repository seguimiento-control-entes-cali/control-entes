// Service worker de RETIRO (diciembre de 2026). Reemplaza al de la versión 2.6.0 de Control de Entes, que se
// registra con este mismo nombre de archivo (register('sw.js')), por eso un navegador que tenía la aplicación
// instalada lo descarga solo la próxima vez que la abre. Qué hace, en orden:
//  1. Se instala y se activa de inmediato (skipWaiting), sin esperar a que se cierren las pestañas.
//  2. Borra las cachés de la aplicación vieja (las que empiezan con «control-entes-»; la de la 2.6.0 se llama
//     «control-entes-v18-datic»). No toca cachés de otros sitios que compartan esta misma dirección de GitHub.
//  3. Se da de baja a sí mismo (registration.unregister): después de esto el navegador ya no usa ningún service worker aquí.
//  4. Recarga las ventanas que estaban abiertas con la aplicación vieja, para que vean el aviso.
//  Mientras está activo, toda página que se abra dentro de esta carpeta se pide a la red sin usar la copia guardada
//  y, si no hay conexión, se muestra un aviso mínimo con el enlace a la dirección nueva.
//  No guarda nada, no lee datos y no llama a ningún otro sitio.
const NUEVA = 'https://seguimiento-control-entes-cali.github.io/control-entes/';
const PREFIJO_CACHE = 'control-entes-';
const AVISO_SIN_CONEXION =
  '<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8">' +
  '<meta name="viewport" content="width=device-width, initial-scale=1">' +
  '<title>La aplicación se trasladó</title></head>' +
  '<body style="font-family:system-ui,Arial,sans-serif;max-width:520px;margin:12vh auto;padding:0 20px;line-height:1.55;color:#13203a">' +
  '<h1 style="color:#062456">La aplicación se trasladó</h1>' +
  '<p>Control de Entes ahora funciona en una dirección nueva. Esta dirección ya no se usa.</p>' +
  '<p><a href="' + NUEVA + '" style="display:inline-block;background:#0b3d91;color:#fff;text-decoration:none;font-weight:700;padding:12px 18px;border-radius:10px">Ir a la dirección nueva</a></p>' +
  '<p style="color:#55627a;font-size:.9rem">' + NUEVA + '</p></body></html>';

self.addEventListener('install', e => {
  e.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', e => {
  e.waitUntil(
    (async () => {
      const claves = await caches.keys();
      await Promise.all(claves.filter(k => k.startsWith(PREFIJO_CACHE)).map(k => caches.delete(k)));
      await self.registration.unregister();
      // Solo las ventanas de esta carpeta (otros sitios de la misma dirección de GitHub no se tocan)
      const ventanas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const v of ventanas) {
        if (!v.url.startsWith(self.registration.scope)) continue;
        try {
          await v.navigate(v.url);
        } catch (err) {
          /* si el navegador no deja recargarla, la verá el aviso la próxima vez que la abra */
        }
      }
    })()
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || req.mode !== 'navigate') return; // lo demás sigue su camino normal por la red
  e.respondWith(
    fetch(new Request(req.url, { cache: 'no-cache', credentials: 'same-origin' })).catch(
      () => new Response(AVISO_SIN_CONEXION, { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } })
    )
  );
});
