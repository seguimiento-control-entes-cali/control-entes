// «Corregir requerimiento» (falla 9 de la revisión por roles del 20-dic-2026; decisión de Erika del 27-dic-2026): el
// Super administrador corrige un requerimiento registrado a mano, con motivo obligatorio. Mismo diseño que «Nuevo
// requerimiento» (clases field, row2, hint, err). La base (script 62) repite todas las reglas y la auditoría guarda el
// antes, el después y el motivo. El estado de cierre, el ORFEO de salida y el PDF no se corrigen.
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { fechaColombia } from '../../dominio/fechas';
import {
  ejemplosRadicado,
  MOTIVO_CORRECCION,
  validarCorreccion,
  type RequerimientoVivo
} from '../../dominio/requerimientos';
import { Icono, Modal, useAvisos } from '../../shared/ui';
import { useDatos } from '../sesion/contexto';

type Opcion = { id: number; nombre: string; activo?: boolean };

export function CorregirRequerimiento({
  r,
  entes,
  deps,
  alCerrar,
  alGuardar
}: {
  r: RequerimientoVivo;
  entes: readonly Opcion[];
  deps: readonly Opcion[];
  alCerrar: () => void;
  alGuardar: () => void;
}) {
  const { requerimientos } = useDatos();
  const cliente = useQueryClient();
  const avisar = useAvisos();
  const hoy = fechaColombia(new Date());
  // Activos, más el que ya tiene (aunque esté inactivo, para no cambiarlo sin querer)
  const lista = (l: readonly Opcion[], actual: number) =>
    l.filter(x => x.activo !== false || x.id === actual);
  const [rad, setRad] = useState(r.radicado);
  const [ente, setEnte] = useState(String(r.ente_id));
  const [dep, setDep] = useState(String(r.dependencia_id));
  const [asunto, setAsunto] = useState(r.asunto);
  const [fr, setFr] = useState(r.fecha_radicacion);
  const [fl, setFl] = useState(r.fecha_limite);
  const [motivo, setMotivo] = useState('');
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);
  const guardar = async () => {
    const c = {
      radicado: rad.trim().toUpperCase(),
      ente_id: +ente,
      dependencia_id: +dep,
      asunto: asunto.trim(),
      fecha_radicacion: fr,
      fecha_limite: fl,
      motivo: motivo.trim()
    };
    const e = validarCorreccion(c, r);
    if (e) return setError(e);
    setGuardando(true);
    try {
      await requerimientos.corregir(r.id, c);
      // Lo registrado a mano entra en el histórico y los informes: se vuelven a leer las dos listas
      void cliente.invalidateQueries({ queryKey: ['requerimientos'] });
      void cliente.invalidateQueries({ queryKey: ['historico'] });
      avisar('Requerimiento ' + c.radicado + ' corregido. El motivo quedó en la auditoría.', 'ok');
      alGuardar();
    } catch (er) {
      setError((er as Error).message);
      setGuardando(false);
    }
  };
  return (
    <Modal
      abierto
      titulo={'Corregir ' + r.radicado}
      alCerrar={alCerrar}
      pie={
        <>
          <button type="button" className="btn" onClick={alCerrar}>
            Cancelar
          </button>
          <button type="button" className="btn primary" disabled={guardando} onClick={() => void guardar()}>
            <Icono nombre="fa-floppy-disk" /> {guardando ? 'Guardando…' : 'Guardar corrección'}
          </button>
        </>
      }
    >
      <div className="hint" style={{ marginBottom: 10 }}>
        Solo para un requerimiento registrado con un dato equivocado. El estado, la respuesta ORFEO y el PDF
        de soporte no se corrigen aquí. Los que vienen del Excel de control se corrigen en el Excel.
      </div>
      <div className="field">
        <label htmlFor="crRad">Radicado de entrada</label>
        <input
          id="crRad"
          className="mono"
          maxLength={16}
          style={{ textTransform: 'uppercase' }}
          value={rad}
          onChange={e => setRad(e.target.value)}
        />
        <div className="hint">Formatos aceptados: {ejemplosRadicado(r.vigencia)}</div>
      </div>
      <div className="row2">
        <div className="field">
          <label htmlFor="crEnte">Ente de control</label>
          <select id="crEnte" value={ente} onChange={e => setEnte(e.target.value)}>
            {lista(entes, r.ente_id).map(x => (
              <option key={x.id} value={x.id}>
                {x.nombre}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="crDep">Dependencia responsable</label>
          <select id="crDep" value={dep} onChange={e => setDep(e.target.value)}>
            {lista(deps, r.dependencia_id).map(x => (
              <option key={x.id} value={x.id}>
                {x.nombre}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="field">
        <label htmlFor="crAsu">Asunto</label>
        <textarea id="crAsu" value={asunto} onChange={e => setAsunto(e.target.value)} />
      </div>
      <div className="row2">
        <div className="field">
          <label htmlFor="crFr">Fecha de recibo (radicación)</label>
          <input id="crFr" type="date" max={hoy} value={fr} onChange={e => setFr(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="crFl">Fecha de vencimiento</label>
          <input id="crFl" type="date" value={fl} onChange={e => setFl(e.target.value)} />
        </div>
      </div>
      <div className="field">
        <label htmlFor="crMot">Motivo de la corrección (obligatorio)</label>
        <textarea
          id="crMot"
          placeholder="Ej.: el radicado se digitó con un número de más al registrarlo"
          maxLength={MOTIVO_CORRECCION.maximo}
          value={motivo}
          onChange={e => setMotivo(e.target.value)}
        />
        <div className="hint">
          Mínimo {MOTIVO_CORRECCION.minimo} caracteres. Queda en la auditoría con quién corrigió, el dato
          anterior y el nuevo.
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
