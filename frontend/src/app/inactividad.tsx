// Cierre de sesión por inactividad (docs/datic/SEGURIDAD.md §1.2). Las reglas están en dominio/inactividad.ts.
// La actividad de cualquier pestaña cuenta para todas: la hora de la última se comparte por localStorage (solo un
// número en milisegundos, ningún dato de la persona) y también sirve al reabrir el navegador o despertar el equipo.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { MINUTOS_INACTIVIDAD, SEGUNDOS_AVISO_INACTIVIDAD } from '../config/sesion';
import { estadoInactividad, leerMarcaActividad, textoCuentaRegresiva } from '../dominio/inactividad';
import { Boton, Modal } from '../shared/ui';

/** Clave de la hora de última actividad compartida entre pestañas. */
export const CLAVE_ACTIVIDAD = 'ce_ultima_actividad';
// Sin 'scroll': también lo dispara la propia app al mover la pantalla, no solo la persona
const EVENTOS = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart'] as const;
/** La marca compartida se escribe como mucho cada 5 s (pointermove dispara muchas veces por segundo). */
const CADA_MS_ESCRIBIR = 5000;

// Sin localStorage (bloqueado por el navegador) cuenta solo la actividad de esta pestaña.
function leerMarca(): number | null {
  try {
    return leerMarcaActividad(globalThis.localStorage.getItem(CLAVE_ACTIVIDAD), Date.now());
  } catch {
    return null;
  }
}
/** La persona acaba de ingresar o de usar la app. */
export function marcarActividad(): void {
  try {
    globalThis.localStorage.setItem(CLAVE_ACTIVIDAD, String(Date.now()));
  } catch {
    // Almacenamiento lleno: se quita la hora anterior; si quedara, cerraría la sesión de quien acaba de ingresar
    olvidarActividad();
  }
}
/** Ya no hay sesión: la marca vieja no debe afectar el próximo ingreso. */
export function olvidarActividad(): void {
  try {
    globalThis.localStorage.removeItem(CLAVE_ACTIVIDAD);
  } catch {
    // ver arriba
  }
}
/** ¿La última actividad guardada ya pasó el límite? Sin marca (primera vez con esta versión) no se cierra nada. */
export function actividadVencida(minutos = MINUTOS_INACTIVIDAD): boolean {
  const marca = leerMarca();
  return minutos > 0 && marca !== null && Date.now() - marca >= minutos * 60_000;
}

interface Opciones {
  /** Solo con sesión abierta. */
  activo: boolean;
  alCerrar: () => void | Promise<void>;
  /** ¿Hay una carga de archivo sin terminar? Mientras la haya, cuenta como actividad. */
  enCurso?: (topeMs: number) => boolean;
  minutos?: number;
  segundosAviso?: number;
}

/** Devuelve los segundos que faltan (null si no hay aviso) y `seguir` para el botón del aviso. */
export function useCierrePorInactividad({
  activo,
  alCerrar,
  enCurso,
  minutos = MINUTOS_INACTIVIDAD,
  segundosAviso = SEGUNDOS_AVISO_INACTIVIDAD
}: Opciones): { faltan: number | null; seguir: () => void } {
  const [faltan, setFaltan] = useState<number | null>(null);
  const alCerrarRef = useRef(alCerrar);
  alCerrarRef.current = alCerrar;
  const enCursoRef = useRef(enCurso);
  enCursoRef.current = enCurso;
  const seguirRef = useRef<() => void>(() => undefined);
  const encendido = activo && minutos > 0;

  useEffect(() => {
    if (!encendido) return;
    const limite = minutos * 60_000;
    let ultima = leerMarca() ?? 0;
    let escrita = 0;
    let avisando = false;
    let cerrado = false;
    const marcar = () => {
      ultima = Date.now();
      // Math.abs: si el reloj del equipo se atrasa, no se deja de escribir
      if (Math.abs(ultima - escrita) < CADA_MS_ESCRIBIR) return;
      escrita = ultima;
      marcarActividad();
    };
    const mostrar = (segundos: number | null) => {
      avisando = segundos !== null;
      setFaltan(segundos);
    };
    /** Revisa el plazo; devuelve true si la sesión quedó cerrada. */
    const revisar = (): boolean => {
      if (cerrado) return true;
      const ahora = Date.now();
      ultima = Math.max(ultima, leerMarca() ?? 0);
      // El reloj del equipo se atrasó: se cuenta desde ahora, no desde una hora que aún no llega
      if (ultima > ahora + 60_000) ultima = ahora;
      const e = estadoInactividad(ultima, ahora, limite, segundosAviso * 1000);
      if (e.tipo === 'cerrar') {
        cerrado = true;
        mostrar(null);
        void alCerrarRef.current();
      } else if (enCursoRef.current?.(limite)) {
        marcar();
        mostrar(null);
      } else mostrar(e.tipo === 'aviso' ? e.segundos : null);
      return cerrado;
    };
    // Primero se revisa y después se marca: al despertar el equipo, el primer movimiento del ratón llega antes que el
    // reloj y, si marcara de una vez, dejaría abierta una sesión que ya venció.
    const seguir = () => {
      if (revisar()) return;
      escrita = 0;
      marcar();
      mostrar(null);
    };
    seguirRef.current = seguir;
    let x = NaN;
    let y = NaN;
    const oyente = (ev: Event) => {
      if (ev.type === 'pointermove') {
        // El navegador también lo dispara cuando la página cambia debajo de un ratón quieto
        const p = ev as PointerEvent;
        const quieto = p.screenX === x && p.screenY === y;
        x = p.screenX;
        y = p.screenY;
        if (quieto) return;
      }
      // Con el aviso a la vista decide la persona con los botones (si no, desaparecería al acercar el ratón)
      if (!revisar() && !avisando) marcar();
    };
    const alVolver = () => void revisar();
    if (ultima === 0) marcar();
    revisar();
    for (const ev of EVENTOS) globalThis.addEventListener(ev, oyente, { passive: true, capture: true });
    globalThis.document?.addEventListener('visibilitychange', alVolver);
    const reloj = setInterval(alVolver, 1000);
    return () => {
      for (const ev of EVENTOS) globalThis.removeEventListener(ev, oyente, { capture: true });
      globalThis.document?.removeEventListener('visibilitychange', alVolver);
      clearInterval(reloj);
      seguirRef.current = () => undefined;
      setFaltan(null);
    };
  }, [encendido, minutos, segundosAviso]);

  const seguir = useCallback(() => seguirRef.current(), []);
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
  const abierto = faltan !== null;
  // Al quitar el aviso, el cursor vuelve a donde estaba: se puede seguir escribiendo en el formulario de atrás.
  // useLayoutEffect: corre antes de que la ventana del aviso tome el foco.
  useLayoutEffect(() => {
    if (!abierto) return;
    const antes = document.activeElement;
    return () => {
      if (antes instanceof HTMLElement && antes !== document.body && antes.isConnected) antes.focus();
    };
  }, [abierto]);
  useEffect(() => {
    if (!abierto) return;
    // En el título, para que se note si la persona está en otra pestaña
    const titulo = document.title;
    document.title = '¿Sigue ahí? · ' + titulo;
    // Escape es «Seguir conectado» y no debe cerrar también el formulario que haya detrás
    const tecla = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      seguir();
    };
    window.addEventListener('keydown', tecla, true);
    return () => {
      document.title = titulo;
      window.removeEventListener('keydown', tecla, true);
    };
  }, [abierto, seguir]);
  return (
    <Modal
      abierto={abierto}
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

/**
 * Vigilancia y aviso juntos. Es un componente aparte para que la cuenta regresiva vuelva a dibujar solo el aviso: si
 * cada segundo se dibujara toda la app, las ventanas abiertas (Modal) se quedarían con el cursor y el aviso no se
 * podría usar con el teclado.
 */
export function CierrePorInactividad({ salir, ...opciones }: Opciones & { salir: () => void }) {
  const { faltan, seguir } = useCierrePorInactividad(opciones);
  return <AvisoInactividad faltan={faltan} seguir={seguir} salir={salir} />;
}
