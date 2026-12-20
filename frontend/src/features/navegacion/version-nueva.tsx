// Versión nueva publicada mientras la app está abierta: el service worker nuevo toma el control de inmediato
// (skipWaiting y clientsClaim), pero la página sigue con el código anterior hasta recargar. Se revisa cada 15 minutos
// y al volver a la ventana. Solo se recarga sola con la ventana oculta y si no se pierde nada (nada escrito ni ventana
// abierta: shared/lib/escritura.ts); en cualquier otro caso se ofrece el botón «Actualizar ahora».
import { useEffect, useState } from 'react';
import { recargaSegura, vigilarEscritura } from '../../shared/lib';

const CADA = 15 * 60_000;
/** Función fija (no una nueva en cada pintada): así el efecto de abajo no se repite sin necesidad. */
const recargarPagina = () => location.reload();

/** `recargar` se cambia solo en las pruebas (location.reload no se puede simular en jsdom). */
export function useVersionNueva(recargar: () => void = recargarPagina): boolean {
  const [nueva, setNueva] = useState(false);
  useEffect(() => {
    const sw = globalThis.navigator?.serviceWorker;
    if (!sw) return;
    vigilarEscritura();
    let habia = !!sw.controller;
    const alCambiar = () => {
      if (habia) setNueva(true);
      habia = true;
    };
    const revisar = () => {
      sw.getRegistration()
        .then(r => r?.update())
        .catch(() => undefined);
    };
    const alVolver = () => {
      if (document.visibilityState === 'visible') revisar();
    };
    sw.addEventListener('controllerchange', alCambiar);
    document.addEventListener('visibilitychange', alVolver);
    const i = setInterval(revisar, CADA);
    return () => {
      sw.removeEventListener('controllerchange', alCambiar);
      document.removeEventListener('visibilitychange', alVolver);
      clearInterval(i);
    };
  }, []);
  useEffect(() => {
    if (!nueva) return;
    const recargarSiOculta = () => {
      if (document.visibilityState === 'hidden' && recargaSegura()) recargar();
    };
    recargarSiOculta();
    document.addEventListener('visibilitychange', recargarSiOculta);
    return () => document.removeEventListener('visibilitychange', recargarSiOculta);
  }, [nueva, recargar]);
  return nueva;
}

export function AvisoVersionNueva({ recargar }: { recargar?: () => void } = {}) {
  const nueva = useVersionNueva(recargar);
  if (!nueva) return null;
  return (
    <div className="banner" role="status">
      <b>Hay una versión nueva de la aplicación.</b> Actualice para usar las últimas correcciones; no se
      pierde nada de lo guardado.{' '}
      <button type="button" className="btn sm primary" onClick={() => location.reload()}>
        Actualizar ahora
      </button>
    </div>
  );
}
