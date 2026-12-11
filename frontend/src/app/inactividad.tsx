// Cierre de sesión por inactividad (docs/datic/SEGURIDAD.md §1.2). Las reglas están en dominio/inactividad.ts.
// La actividad de cualquier pestaña de la app cuenta: la última marca se comparte por localStorage (solo un número,
// la hora en milisegundos; ningún dato de la persona). Se avisa antes de cerrar, con opción de seguir.
import { useCallback, useEffect, useRef, useState } from 'react';
import { MINUTOS_INACTIVIDAD, SEGUNDOS_AVISO_INACTIVIDAD } from '../config/sesion';
import { estadoInactividad, leerMarcaActividad, textoCuentaRegresiva } from '../dominio/inactividad';
import { Boton, Modal } from '../shared/ui';

/** Clave de la marca de última actividad compartida entre pestañas. */
export const CLAVE_ACTIVIDAD = 'ce_ultima_actividad';
const EVENTOS = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart', 'scroll'] as const;
/** La marca compartida se escribe como mucho cada 5 s (pointermove dispara muchas veces por segundo). */
const CADA_MS_ESCRIBIR = 5000;

interface Opciones {
  /** Solo con sesión abierta. */
  activo: boolean;
  alCerrar: () => void | Promise<void>;
  minutos?: number;
  segundosAviso?: number;
  /** Para las pruebas. */
  ahora?: () => number;
  almacen?: Pick<Storage, 'getItem' | 'setItem'>;
}

function almacenLocal(): Pick<Storage, 'getItem' | 'setItem'> | undefined {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined;
  }
}

/** Devuelve los segundos que faltan (null si no hay aviso) y `seguir` para el botón del aviso. */
export function useCierrePorInactividad({
  activo,
  alCerrar,
  minutos = MINUTOS_INACTIVIDAD,
  segundosAviso = SEGUNDOS_AVISO_INACTIVIDAD,
  ahora = Date.now,
  almacen
}: Opciones): { faltan: number | null; seguir: () => void } {
  const [faltan, setFaltan] = useState<number | null>(null);
  const ultima = useRef(0);
  const escrita = useRef(0);
  const cerrando = useRef(false);
  const alCerrarRef = useRef(alCerrar);
  alCerrarRef.current = alCerrar;
  const encendido = activo && minutos > 0;

  const marcar = useCallback(() => {
    const t = ahora();
    ultima.current = t;
    if (t - escrita.current < CADA_MS_ESCRIBIR) return;
    escrita.current = t;
    try {
      (almacen ?? almacenLocal())?.setItem(CLAVE_ACTIVIDAD, String(t));
    } catch {
      // sin almacenamiento: cuenta solo la actividad de esta pestaña
    }
  }, [ahora, almacen]);

  useEffect(() => {
    if (!encendido) {
      setFaltan(null);
      return;
    }
    cerrando.current = false;
    escrita.current = 0;
    marcar();
    const limite = minutos * 60_000;
    const aviso = segundosAviso * 1000;
    const revisar = () => {
      if (cerrando.current) return;
      // Otra pestaña pudo tener actividad más reciente
      let compartida: number | null = null;
      try {
        compartida = leerMarcaActividad((almacen ?? almacenLocal())?.getItem(CLAVE_ACTIVIDAD), ahora());
      } catch {
        compartida = null;
      }
      if (compartida && compartida > ultima.current) ultima.current = compartida;
      const e = estadoInactividad(ultima.current, ahora(), limite, aviso);
      if (e.tipo === 'cerrar') {
        cerrando.current = true;
        setFaltan(null);
        void alCerrarRef.current();
      } else setFaltan(e.tipo === 'aviso' ? e.segundos : null);
    };
    // Cualquier actividad (también con el aviso abierto) cuenta como presencia y quita el aviso
    const oyente = () => marcar();
    for (const ev of EVENTOS) globalThis.addEventListener(ev, oyente, { passive: true, capture: true });
    // Al volver a la pestaña (o al despertar el equipo) se revisa de inmediato
    const alVolver = () => revisar();
    globalThis.document?.addEventListener('visibilitychange', alVolver);
    const reloj = setInterval(revisar, 1000);
    return () => {
      for (const ev of EVENTOS) globalThis.removeEventListener(ev, oyente, { capture: true });
      globalThis.document?.removeEventListener('visibilitychange', alVolver);
      clearInterval(reloj);
    };
  }, [encendido, minutos, segundosAviso, marcar, ahora, almacen]);

  const seguir = useCallback(() => {
    escrita.current = 0;
    marcar();
    setFaltan(null);
  }, [marcar]);
  return { faltan, seguir };
}

/** Aviso antes del cierre, con la cuenta regresiva. */
export function AvisoInactividad({
  faltan,
  seguir,
  salir
}: {
  faltan: number | null;
  seguir: () => void;
  salir: () => void;
}) {
  return (
    <Modal
      abierto={faltan !== null}
      titulo="¿Sigue ahí?"
      alCerrar={seguir}
      pie={
        <>
          <Boton variante="secundario" type="button" onClick={salir}>
            Cerrar sesión
          </Boton>
          <Boton type="button" onClick={seguir}>
            Seguir conectado
          </Boton>
        </>
      }
    >
      <p>
        Por seguridad, la sesión se cerrará por inactividad en <b>{textoCuentaRegresiva(faltan ?? 0)}</b>. Lo
        que no haya guardado se perderá.
      </p>
    </Modal>
  );
}
