// «Reabrir requerimiento» (decisión de Erika del 27-dic-2026: «un cierre errado se reabre con motivo»): el Super
// administrador reabre un requerimiento cerrado por error, con motivo obligatorio. Mismo diseño que «Corregir» (clases
// field, hint, err). La base (script 63) repite las reglas; la auditoría guarda el antes (ORFEO, fecha y PDF), el
// después y el motivo. El PDF anterior no se borra: queda guardado y en la auditoría.
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { formatoCorto } from '../../dominio/fechas';
import {
  MOTIVO_REAPERTURA,
  validarReapertura,
  type RequerimientoVivo
} from '../../dominio/requerimientos';
import { Icono, Modal, useAvisos } from '../../shared/ui';
import { useDatos } from '../sesion/contexto';

export function ReabrirRequerimiento({
  r,
  alCerrar,
  alGuardar
}: {
  r: RequerimientoVivo;
  alCerrar: () => void;
  alGuardar: () => void;
}) {
  const { requerimientos } = useDatos();
  const cliente = useQueryClient();
  const avisar = useAvisos();
  const [motivo, setMotivo] = useState('');
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);
  const guardar = async () => {
    const e = validarReapertura(motivo, r);
    if (e) return setError(e);
    setGuardando(true);
    try {
      await requerimientos.reabrir(r.id, motivo.trim());
      // El cierre de la app también se ve en el histórico y los informes: se vuelven a leer las dos listas
      void cliente.invalidateQueries({ queryKey: ['requerimientos'] });
      void cliente.invalidateQueries({ queryKey: ['historico'] });
      avisar('Requerimiento ' + r.radicado + ' reabierto. El motivo quedó en la auditoría.', 'ok');
      alGuardar();
    } catch (er) {
      setError((er as Error).message);
      setGuardando(false);
    }
  };
  return (
    <Modal
      abierto
      titulo={'Reabrir ' + r.radicado}
      alCerrar={alCerrar}
      pie={
        <>
          <button type="button" className="btn" onClick={alCerrar}>
            Cancelar
          </button>
          <button type="button" className="btn primary" disabled={guardando} onClick={() => void guardar()}>
            <Icono nombre="fa-rotate-left" /> {guardando ? 'Reabriendo…' : 'Reabrir'}
          </button>
        </>
      }
    >
      <div className="hint" style={{ marginBottom: 10 }}>
        Solo para un requerimiento que se cerró por error. Al reabrirlo vuelve a quedar abierto y sin respuesta:
        se quitan el radicado ORFEO de salida
        {r.orfeo_salida ? ' (' + r.orfeo_salida + ')' : ''}, la fecha de envío
        {r.fecha_cierre ? ' (' + formatoCorto(r.fecha_cierre) + ')' : ''} y el PDF de soporte. El PDF no se borra:
        queda guardado y la auditoría conserva todos los datos del cierre. Después se puede registrar la
        respuesta correcta con un PDF nuevo.
      </div>
      <div className="field">
        <label htmlFor="raMot">Motivo de la reapertura (obligatorio)</label>
        <textarea
          id="raMot"
          placeholder="Ej.: se cerró con el ORFEO de otro requerimiento"
          maxLength={MOTIVO_REAPERTURA.maximo}
          value={motivo}
          onChange={e => setMotivo(e.target.value)}
        />
        <div className="hint">
          Mínimo {MOTIVO_REAPERTURA.minimo} caracteres. Queda en la auditoría con quién reabrió y los datos del
          cierre anterior.
        </div>
      </div>
      {error && (
        <div className="err" role="alert">
          {error}
        </div>
      )}
    </Modal>
  );
}
