// Script 60 (decisión de Erika del 20-dic-2026): eliminar un plan, un hallazgo o una acción pide un MOTIVO escrito, que
// queda en la auditoría y se ve en la papelera. Reemplaza los window.confirm de esos casos. Usable en celular: el texto
// ocupa todo el ancho de la ventana y el botón se habilita solo cuando el motivo tiene el largo mínimo.
import { useState } from 'react';
import { MOTIVO_MAX, MOTIVO_MIN, errorMotivo } from '../../dominio/planes';
import { Icono, Modal } from '../../shared/ui';

export function VentanaMotivo({
  titulo,
  pregunta,
  boton,
  conMotivo,
  alConfirmar,
  alCerrar
}: {
  titulo: string;
  /** Qué se va a hacer y con qué consecuencia (una o dos frases). */
  pregunta: string;
  /** Texto del botón que confirma (p. ej. «Eliminar hallazgo»). */
  boton: string;
  /** false si la base aún no tiene el script 60: se pide confirmar, pero el motivo no se puede guardar. */
  conMotivo: boolean;
  /** Recibe el motivo sin espacios sobrantes (undefined sin el 60); debe lanzar si falla, para dejar la ventana abierta. */
  alConfirmar: (motivo: string | undefined) => Promise<void>;
  alCerrar: () => void;
}) {
  const [motivo, setMotivo] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const largo = motivo.trim().length;
  const valido = !conMotivo || errorMotivo(motivo) === null;
  const confirmar = async () => {
    const err = conMotivo ? errorMotivo(motivo) : null;
    if (err) return setError(err);
    setOcupado(true);
    setError(null);
    try {
      await alConfirmar(conMotivo ? motivo.trim() : undefined);
    } catch (e) {
      setError((e as Error).message);
      setOcupado(false);
    }
  };
  return (
    <Modal
      abierto
      titulo={titulo}
      alCerrar={alCerrar}
      pie={
        <>
          <button type="button" className="btn" onClick={alCerrar}>
            Cancelar
          </button>
          <button
            type="button"
            className="btn danger"
            disabled={ocupado || !valido}
            onClick={() => void confirmar()}
          >
            <Icono nombre="fa-trash" /> {ocupado ? 'Eliminando…' : boton}
          </button>
        </>
      }
    >
      <p style={{ marginTop: 0 }}>{pregunta}</p>
      {conMotivo ? (
        <div className="field">
          <label htmlFor="pmMotivo">Motivo de la eliminación *</label>
          <textarea
            id="pmMotivo"
            rows={4}
            maxLength={MOTIVO_MAX}
            required
            aria-required="true"
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? 'pmMotivoAyuda pmMotivoError' : 'pmMotivoAyuda'}
            style={{ width: '100%' }}
            placeholder="Ej.: se registró por error; el hallazgo pertenece a otro informe"
            value={motivo}
            onChange={e => {
              setMotivo(e.target.value);
              setError(null);
            }}
          />
          <div id="pmMotivoAyuda" className="hint" aria-live="polite">
            {largo < MOTIVO_MIN
              ? `Mínimo ${MOTIVO_MIN} caracteres (lleva ${largo}).`
              : `${largo} de ${MOTIVO_MAX} caracteres.`}{' '}
            Queda en la auditoría con su nombre y la fecha, y se ve en la papelera.
          </div>
        </div>
      ) : (
        <div className="pm-note y">
          La base de datos todavía no guarda el motivo de las eliminaciones (falta el script 60). La
          eliminación queda en la auditoría, como hasta hoy.
        </div>
      )}
      {error && (
        <div id="pmMotivoError" className="pm-note r" role="alert" style={{ marginTop: 8 }}>
          {error}
        </div>
      )}
    </Modal>
  );
}
