// «Cerrar con ORFEO» (decisión de Erika del 29-dic-2026: «necesito que sea sencillo»): el Super administrador cierra
// requerimientos que en ORFEO ya tienen radicado de respuesta, SIN subir el PDF, con un motivo obligatorio. Se pega la
// lista (ORFEO de entrada y radicado de respuesta), se ve la vista previa que arma la base (revisar_cierre_orfeo) y se
// cierran solo las filas válidas, todo o nada (cerrar_con_orfeo, script 70). Desde el detalle de un abierto se cierra
// uno solo. Respondido como ANEXO, sin radicado de salida (decisión de Erika del 30-dic-2026): «SIN_RADICADO» y una nota
// propia por línea; la vista previa los muestra aparte. Mismo diseño que «Corregir» y «Reabrir» (clases field, hint, err; Modal).
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import {
  asuntoCorto,
  ESTADO_LINEA_ORFEO,
  leerListaPegada,
  NOTA_LINEA_ORFEO,
  SALIDA_ORFEO,
  SIN_RADICADO,
  validarNotaLineaOrfeo,
  type LineaLeida,
  type LineaOrfeo,
  type LineaRevisada,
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
  const [sinRadicadoUna, setSinRadicadoUna] = useState(false);
  const [notaUna, setNotaUna] = useState('');
  const [leidas, setLeidas] = useState<LineaLeida[]>([]);
  const [revision, setRevision] = useState<RevisionCierreOrfeo | null>(null);
  const [motivo, setMotivo] = useState('');
  const [error, setError] = useState('');
  const [trabajando, setTrabajando] = useState(false);

  // Las líneas que la base dio por válidas (solo esas se envían)
  const validas: LineaOrfeo[] = (revision?.lineas ?? [])
    .filter(l => l.estado === 'lista' && l.id)
    .map(l => ({
      id: l.id ?? '',
      salida: l.sin_radicado ? SIN_RADICADO : (l.salida ?? ''),
      ...(l.fecha ? { fecha: l.fecha } : {}),
      ...(l.nota ? { nota: l.nota } : {})
    }));
  const conRadicado = (revision?.lineas ?? []).filter(l => !l.sin_radicado);
  const sinRadicado = (revision?.lineas ?? []).filter(l => l.sin_radicado);

  const revisar = async () => {
    setError('');
    setRevision(null);
    let lineas: LineaOrfeo[];
    if (r) {
      if (sinRadicadoUna) {
        const e = validarNotaLineaOrfeo(notaUna);
        if (e) return setError(e);
        lineas = [{ id: r.id, salida: SIN_RADICADO, nota: notaUna.trim() }];
      } else {
        const s = salidaUna.trim();
        if (!SALIDA_ORFEO.test(s)) return setError('El radicado de respuesta debe tener de 10 a 20 números.');
        lineas = [{ id: r.id, salida: s }];
      }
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
          ' con ORFEO' +
          (hecho.sin_radicado ? ' (' + hecho.sin_radicado + ' sin radicado de salida)' : '') +
          '. El motivo quedó en la auditoría.',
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
          <label style={{ display: 'flex', gap: 6, alignItems: 'center', marginTop: 8 }}>
            <input
              type="checkbox"
              checked={sinRadicadoUna}
              onChange={e => {
                setSinRadicadoUna(e.target.checked);
                setRevision(null);
              }}
            />
            Se respondió en ORFEO como anexo, sin radicado de salida
          </label>
          {sinRadicadoUna && (
            <>
              <label htmlFor="coNota">Nota (obligatoria)</label>
              <textarea
                id="coNota"
                placeholder="Ej.: respondido en ORFEO como anexo, sin radicado de salida"
                maxLength={NOTA_LINEA_ORFEO.maximo}
                value={notaUna}
                onChange={e => {
                  setNotaUna(e.target.value);
                  setRevision(null);
                }}
              />
            </>
          )}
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
            agregar una tercera columna con la fecha de la respuesta (AAAA-MM-DD o DD/MM/AAAA). Si se
            respondió como anexo, sin radicado de salida, escriba SIN_RADICADO en la respuesta y después una
            nota: ORFEO, tabulador, SIN_RADICADO, tabulador, nota. Las líneas que empiezan con «#» se ignoran.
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
          {conRadicado.length > 0 && (
            <TablaPrevia titulo="Vista previa del cierre con ORFEO" lineas={conRadicado} hoy={revision.hoy} />
          )}
          {sinRadicado.length > 0 && (
            <>
              <h4 style={{ margin: '6px 0' }}>Sin radicado de salida (respondidos como anexo)</h4>
              <TablaPrevia
                titulo="Vista previa: sin radicado de salida"
                lineas={sinRadicado}
                hoy={revision.hoy}
                conNota
              />
            </>
          )}
          <div className="hint" style={{ marginBottom: 10 }}>
            {validas.length} de {revision.revisadas} se pueden cerrar
            {revision.sin_radicado ? ' (' + revision.sin_radicado + ' sin radicado de salida)' : ''}. Solo se
            envían las válidas.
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

function TablaPrevia({
  titulo,
  lineas,
  hoy,
  conNota = false
}: {
  titulo: string;
  lineas: readonly LineaRevisada[];
  hoy: string;
  conNota?: boolean;
}) {
  return (
    <div className="tbl-wrap" style={{ maxHeight: 300, overflow: 'auto', marginBottom: 10 }}>
      <table className="tbl">
        <caption className="solo-lector">{titulo}</caption>
        <thead>
          <tr>
            <th>ORFEO entrada</th>
            <th>{conNota ? 'Nota' : 'Respuesta'}</th>
            <th>Ente</th>
            <th>Dependencia</th>
            <th>Asunto</th>
            <th>Vigencia</th>
            <th>¿Se puede cerrar?</th>
          </tr>
        </thead>
        <tbody>
          {lineas.map(l => (
            <tr key={l.linea}>
              <td className="mono">{l.entrada || l.radicado || ''}</td>
              {conNota ? <td>{asuntoCorto(l.nota)}</td> : <td className="mono">{l.salida ?? ''}</td>}
              <td>{l.ente ?? ''}</td>
              <td>{l.dependencia ?? ''}</td>
              <td className="asunto">{asuntoCorto(l.asunto)}</td>
              <td>{l.vigencia ?? ''}</td>
              <td title={l.detalle || undefined}>
                {l.estado === 'lista'
                  ? 'Sí · ' + formatoCorto(l.fecha ?? hoy)
                  : ESTADO_LINEA_ORFEO[l.estado] + (l.detalle ? ': ' + l.detalle : '')}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
