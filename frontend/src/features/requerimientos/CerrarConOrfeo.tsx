// «Cerrar con ORFEO» (decisión de Erika del 29-dic-2026: «necesito que sea sencillo»): el Super administrador cierra
// requerimientos que en ORFEO ya tienen radicado de respuesta, SIN subir el PDF, con un motivo obligatorio. Se pega la
// lista (ORFEO de entrada y radicado de respuesta), se ve la vista previa que arma la base (revisar_cierre_orfeo) y se
// cierran solo las filas válidas, todo o nada (cerrar_con_orfeo, script 70). Desde el detalle de un abierto se cierra
// uno solo. Mismo diseño que «Corregir» y «Reabrir» (clases field, hint, err; Modal).
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import {
  asuntoCorto,
  ESTADO_LINEA_ORFEO,
  leerListaPegada,
  SALIDA_ORFEO,
  type LineaLeida,
  type LineaOrfeo,
  type RevisionCierreOrfeo
} from '../../dominio/cierre-orfeo';
import { formatoCorto } from '../../dominio/fechas';
import {
  MOTIVO_CIERRE_ORFEO,
  validarMotivoCierreOrfeo,
  type RequerimientoVivo
} from '../../dominio/requerimientos';
import { Icono, Modal, useAvisos } from '../../shared/ui';
import { useDatos } from '../sesion/contexto';

/** Con `r`, cierra solo ese requerimiento (por su id); sin `r`, la lista pegada. */
export function CerrarConOrfeo({
  r,
  alCerrar,
  alGuardar
}: {
  r?: RequerimientoVivo;
  alCerrar: () => void;
  alGuardar: () => void;
}) {
  const { requerimientos } = useDatos();
  const cliente = useQueryClient();
  const avisar = useAvisos();
  const [texto, setTexto] = useState('');
  const [salidaUna, setSalidaUna] = useState('');
  const [leidas, setLeidas] = useState<LineaLeida[]>([]);
  const [revision, setRevision] = useState<RevisionCierreOrfeo | null>(null);
  const [motivo, setMotivo] = useState('');
  const [error, setError] = useState('');
  const [trabajando, setTrabajando] = useState(false);

  // Las líneas que la base dio por válidas (solo esas se envían)
  const validas: LineaOrfeo[] = (revision?.lineas ?? [])
    .filter(l => l.estado === 'lista' && l.id)
    .map(l => ({ id: l.id ?? '', salida: l.salida, ...(l.fecha ? { fecha: l.fecha } : {}) }));

  const revisar = async () => {
    setError('');
    setRevision(null);
    let lineas: LineaOrfeo[];
    if (r) {
      const s = salidaUna.trim();
      if (!SALIDA_ORFEO.test(s)) return setError('El radicado de respuesta debe tener de 10 a 20 números.');
      lineas = [{ id: r.id, salida: s }];
      setLeidas([]);
    } else {
      const l = leerListaPegada(texto);
      setLeidas(l);
      lineas = l.flatMap(x => (x.linea ? [x.linea] : []));
      if (!lineas.length) return setError('No hay ninguna línea bien escrita para revisar.');
    }
    setTrabajando(true);
    try {
      setRevision(await requerimientos.revisarCierreOrfeo(lineas));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setTrabajando(false);
    }
  };

  const cerrar = async () => {
    const e = validarMotivoCierreOrfeo(motivo);
    if (e) return setError(e);
    if (!validas.length) return setError('No hay ningún requerimiento que se pueda cerrar.');
    setTrabajando(true);
    setError('');
    try {
      const hecho = await requerimientos.cerrarConOrfeo(validas, motivo.trim());
      void cliente.invalidateQueries({ queryKey: ['requerimientos'] });
      void cliente.invalidateQueries({ queryKey: ['historico'] });
      avisar(
        (hecho.cerrados === 1 ? '1 requerimiento cerrado' : hecho.cerrados + ' requerimientos cerrados') +
          ' con el radicado ORFEO. El motivo quedó en la auditoría.',
        'ok'
      );
      alGuardar();
    } catch (er) {
      setError((er as Error).message);
      setTrabajando(false);
    }
  };

  const malEscritas = leidas.filter(l => l.error);
  return (
    <Modal
      abierto
      titulo={r ? 'Cerrar ' + r.radicado + ' con radicado ORFEO' : 'Cerrar con ORFEO'}
      alCerrar={alCerrar}
      pie={
        <>
          <button type="button" className="btn" onClick={alCerrar}>
            Cancelar
          </button>
          <button type="button" className="btn" disabled={trabajando} onClick={() => void revisar()}>
            <Icono nombre="fa-magnifying-glass" /> Revisar
          </button>
          {revision && (
            <button
              type="button"
              className="btn primary"
              disabled={trabajando || !validas.length}
              onClick={() => void cerrar()}
            >
              <Icono nombre="fa-check" />{' '}
              {trabajando
                ? 'Cerrando…'
                : validas.length === 1
                  ? 'Cerrar 1 requerimiento'
                  : 'Cerrar ' + validas.length + ' requerimientos'}
            </button>
          )}
        </>
      }
    >
      <div className="hint" style={{ marginBottom: 10 }}>
        Para requerimientos que en ORFEO ya tienen radicado de respuesta. Se cierran sin subir el PDF, con la
        fecha de hoy (o la que escriba) y un motivo que queda en la auditoría. Si algo sale mal, se puede
        reabrir.
      </div>
      {r ? (
        <div className="field">
          <label htmlFor="coSal">Radicado ORFEO de respuesta</label>
          <input
            id="coSal"
            inputMode="numeric"
            value={salidaUna}
            onChange={e => {
              setSalidaUna(e.target.value);
              setRevision(null);
            }}
          />
          <div className="hint">De 10 a 20 números.</div>
        </div>
      ) : (
        <div className="field">
          <label htmlFor="coLista">Lista: ORFEO de entrada y radicado de respuesta</label>
          <textarea
            id="coLista"
            rows={6}
            placeholder={'Una línea por requerimiento, p. ej.:\n202641730100000001\t202641460100000001'}
            value={texto}
            onChange={e => {
              setTexto(e.target.value);
              setRevision(null);
            }}
          />
          <div className="hint">
            Pegue las dos columnas copiadas de Excel o escríbalas separadas por espacio, «;» o «,». Puede
            agregar una tercera columna con la fecha de la respuesta (AAAA-MM-DD o DD/MM/AAAA). Las líneas que
            empiezan con «#» se ignoran.
          </div>
        </div>
      )}
      {malEscritas.length > 0 && (
        <div className="err" role="alert" style={{ marginBottom: 10 }}>
          {malEscritas.length === 1 ? '1 línea mal escrita' : malEscritas.length + ' líneas mal escritas'} (no
          se envían):
          <ul style={{ margin: '4px 0 0 18px' }}>
            {malEscritas.map(l => (
              <li key={l.renglon}>
                Renglón {l.renglon} «{l.texto}»: {l.error}
              </li>
            ))}
          </ul>
        </div>
      )}
      {revision && (
        <>
          <div className="tbl-wrap" style={{ maxHeight: 300, overflow: 'auto', marginBottom: 10 }}>
            <table className="tbl">
              <caption className="solo-lector">Vista previa del cierre con ORFEO</caption>
              <thead>
                <tr>
                  <th>ORFEO entrada</th>
                  <th>Respuesta</th>
                  <th>Ente</th>
                  <th>Dependencia</th>
                  <th>Asunto</th>
                  <th>Vigencia</th>
                  <th>¿Se puede cerrar?</th>
                </tr>
              </thead>
              <tbody>
                {revision.lineas.map(l => (
                  <tr key={l.linea}>
                    <td className="mono">{l.entrada || l.radicado || ''}</td>
                    <td className="mono">{l.salida}</td>
                    <td>{l.ente ?? ''}</td>
                    <td>{l.dependencia ?? ''}</td>
                    <td className="asunto">{asuntoCorto(l.asunto)}</td>
                    <td>{l.vigencia ?? ''}</td>
                    <td title={l.detalle || undefined}>
                      {l.estado === 'lista'
                        ? 'Sí · ' + formatoCorto(l.fecha ?? revision.hoy)
                        : ESTADO_LINEA_ORFEO[l.estado] + (l.detalle ? ': ' + l.detalle : '')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="hint" style={{ marginBottom: 10 }}>
            {validas.length} de {revision.revisadas} se pueden cerrar. Solo se envían las válidas.
          </div>
          <div className="field">
            <label htmlFor="coMot">Motivo del cierre con ORFEO (obligatorio)</label>
            <textarea
              id="coMot"
              placeholder="Ej.: la respuesta ya está radicada en ORFEO; no se descargaron los PDF"
              maxLength={MOTIVO_CIERRE_ORFEO.maximo}
              value={motivo}
              onChange={e => setMotivo(e.target.value)}
            />
            <div className="hint">
              Mínimo {MOTIVO_CIERRE_ORFEO.minimo} caracteres. Queda en la auditoría con quién cerró.
            </div>
          </div>
        </>
      )}
      {error && (
        <div className="err" role="alert">
          {error}
        </div>
      )}
    </Modal>
  );
}
