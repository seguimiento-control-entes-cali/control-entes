// Ventana (Modal) y avisos emergentes (Toast). Sin reglas de negocio (plan §7.1).
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode
} from 'react';
import { Boton } from './componentes';

/**
 * Ventana igual a la 2.x (overlay + modal con cabecera azul): se cierra con Escape, con la × o al tocar afuera. Si ya
 * se escribió o eligió algo en la ventana, esas tres formas de cerrar preguntan antes «¿Salir sin guardar?» (revisión
 * por roles del 20-dic-2026, falla 7); los botones propios de cada ventana (Cancelar, Guardar) no cambian.
 */
export function Modal({
  abierto,
  titulo,
  alCerrar,
  children,
  pie,
  ancha = false
}: {
  abierto: boolean;
  titulo: string;
  alCerrar: () => void;
  children: ReactNode;
  pie?: ReactNode;
  /** Ventana ancha (wide de la 2.x: hasta 720 px). */
  ancha?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  // Propio de cada ventana: el aviso de inactividad puede abrirse encima de otra
  const idTitulo = useId();
  const sucio = useRef(false);
  const [preguntar, setPreguntar] = useState(false);
  useEffect(() => {
    if (abierto) return;
    sucio.current = false;
    setPreguntar(false);
  }, [abierto]);
  /** Escape, la × o tocar afuera: si hay algo escrito, primero se pregunta. */
  const intentarCerrar = useCallback(() => {
    if (sucio.current) setPreguntar(true);
    else alCerrar();
  }, [alCerrar]);
  useEffect(() => {
    if (!abierto) return;
    const tecla = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // Con la pregunta a la vista, Escape es «Seguir editando»
      if (preguntar) setPreguntar(false);
      else intentarCerrar();
    };
    document.addEventListener('keydown', tecla);
    return () => document.removeEventListener('keydown', tecla);
  }, [abierto, intentarCerrar, preguntar]);
  // Igual que la 2.x: al ABRIR la ventana, el cursor queda en la primera casilla del formulario (si no hay, en el
  // primer botón). Solo al abrir: antes esto estaba en el efecto de arriba, que se repite cada vez que la pantalla de
  // atrás se redibuja con un alCerrar nuevo (o al mostrar la pregunta), y el cursor saltaba a la primera casilla
  // mientras la persona escribía en otra.
  useEffect(() => {
    if (!abierto) return;
    (
      ref.current?.querySelector<HTMLElement>('.body input,.body select,.body textarea') ??
      ref.current?.querySelector<HTMLElement>('button')
    )?.focus();
  }, [abierto]);
  if (!abierto) return null;
  return (
    <div
      className="overlay"
      onMouseDown={e => {
        if (e.target === e.currentTarget) intentarCerrar();
      }}
    >
      <div
        ref={ref}
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={idTitulo}
        style={ancha ? { width: 'min(720px, 100%)' } : undefined}
        onChangeCapture={() => {
          sucio.current = true;
        }}
      >
        <header>
          <h3 id={idTitulo}>{titulo}</h3>
          <button type="button" className="icon-btn" aria-label="Cerrar ventana" onClick={intentarCerrar}>
            <i className="fa-solid fa-xmark" aria-hidden="true" />
          </button>
        </header>
        <div className="body">{children}</div>
        {preguntar && (
          <div className="err" role="alert" style={{ margin: '0 16px 12px' }}>
            <b>¿Salir sin guardar?</b> Se perderá lo que escribió en esta ventana.
            <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
              <button type="button" className="btn sm primary" onClick={() => setPreguntar(false)}>
                Seguir editando
              </button>
              <button type="button" className="btn sm danger" onClick={alCerrar}>
                Salir sin guardar
              </button>
            </div>
          </div>
        )}
        <footer>
          {pie ?? (
            <Boton variante="secundario" onClick={alCerrar}>
              Cerrar
            </Boton>
          )}
        </footer>
      </div>
    </div>
  );
}

type TonoAviso = 'ok' | 'error' | 'info';
interface AvisoEmergente {
  id: number;
  texto: string;
  tono: TonoAviso;
}
const ContextoAvisos = createContext<((texto: string, tono?: TonoAviso) => void) | null>(null);

/** Proveedor de avisos emergentes: cada aviso desaparece solo a los `duracion` milisegundos. */
export function ProveedorAvisos({ children, duracion = 4000 }: { children: ReactNode; duracion?: number }) {
  const [avisos, setAvisos] = useState<AvisoEmergente[]>([]);
  const siguiente = useRef(1);
  // Temporizadores pendientes: se cancelan al desmontar, para que ningún aviso cambie el estado de un proveedor
  // que ya no existe (en las pruebas, eso ocurría con jsdom ya retirado: «window is not defined»).
  const pendientes = useRef(new Set<ReturnType<typeof setTimeout>>());
  useEffect(() => {
    const temporizadores = pendientes.current;
    return () => {
      temporizadores.forEach(clearTimeout);
      temporizadores.clear();
    };
  }, []);
  const avisar = useCallback(
    (texto: string, tono: TonoAviso = 'info') => {
      const id = siguiente.current++;
      setAvisos(a => [...a, { id, texto, tono }]);
      const t = setTimeout(() => {
        pendientes.current.delete(t);
        setAvisos(a => a.filter(x => x.id !== id));
      }, duracion);
      pendientes.current.add(t);
    },
    [duracion]
  );
  return (
    <ContextoAvisos.Provider value={avisar}>
      {children}
      <div id="toasts" aria-live="polite">
        {avisos.map(a => (
          <div
            key={a.id}
            className={'toast' + (a.tono === 'error' ? ' err' : '')}
            role={a.tono === 'error' ? 'alert' : 'status'}
          >
            <i
              className={'fa-solid ' + (a.tono === 'error' ? 'fa-circle-exclamation' : 'fa-circle-check')}
              aria-hidden="true"
            />
            <span>{a.texto}</span>
          </div>
        ))}
      </div>
    </ContextoAvisos.Provider>
  );
}

export function useAvisos() {
  const avisar = useContext(ContextoAvisos);
  if (!avisar) throw new Error('useAvisos se usó fuera de <ProveedorAvisos>');
  return avisar;
}
