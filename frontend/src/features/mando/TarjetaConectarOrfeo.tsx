// «Conectar con ORFEO» en el Centro de mando (script 71; pedido de Erika del 30-dic-2026). Solo la ven el Super
// administrador y Control Interno (la base lo exige igual: solicitar_revision_orfeo y la política de lectura de
// orfeo_solicitudes). El botón deja una solicitud en cola; la atiende el asistente en el equipo de la administradora,
// con la cuenta de ORFEO abierta en el navegador, y la deja terminada con el resultado. Aquí se muestra su estado.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Perfil } from '../../datos/contratos';
import { formatoFechaHora } from '../../dominio/auditoria';
import {
  PUEDEN_CONECTAR_ORFEO,
  solicitudActiva,
  textoEstadoSolicitud,
  type SolicitudOrfeo
} from '../../dominio/solicitud-orfeo';
import { Icono, useAvisos } from '../../shared/ui';
import { useDatos } from '../sesion/contexto';

const CLAVE = ['solicitud-orfeo'];

function Estado({ s }: { s: SolicitudOrfeo }) {
  const tono = s.estado === 'fallida' ? 't-r' : s.estado === 'terminada' ? 't-b' : 't-y'; // clases que ya existen (07-centro-de-mando.css)
  const cuando = s.terminada_at ?? s.iniciada_at ?? s.pedido_at;
  return (
    <div className="sub" style={{ margin: '6px 0 0' }} data-estado={s.estado}>
      <b className={tono}>{textoEstadoSolicitud(s)}</b>
      <br />
      Pedida el {formatoFechaHora(s.pedido_at)}
      {s.pedido_por_email ? ' por ' + s.pedido_por_email : ''}
      {cuando !== s.pedido_at ? ' · actualizada el ' + formatoFechaHora(cuando) : ''}
    </div>
  );
}

export function TarjetaConectarOrfeo({ perfil }: { perfil: Perfil }) {
  const puede = PUEDEN_CONECTAR_ORFEO.includes(perfil.rol);
  const { requerimientos } = useDatos();
  const cliente = useQueryClient();
  const avisar = useAvisos();
  const ultima = useQuery({
    queryKey: CLAVE,
    queryFn: () => requerimientos.ultimaSolicitudOrfeo(),
    enabled: puede,
    // Mientras está en cola o en curso se vuelve a mirar cada minuto, para ver el resultado sin recargar.
    refetchInterval: q => (solicitudActiva(q.state.data) ? 60_000 : false)
  });
  const pedir = useMutation({
    mutationFn: () => requerimientos.solicitarRevisionOrfeo(),
    onSuccess: s => {
      cliente.setQueryData(CLAVE, s);
      avisar(
        s.nueva
          ? 'Solicitud enviada: la revisión de ORFEO quedó en cola.'
          : 'Ya hay una revisión de ORFEO en cola o en curso; no se pidió otra.',
        'ok'
      );
    },
    onError: (e: unknown) =>
      avisar(e instanceof Error ? e.message : 'No se pudo enviar la solicitud.', 'error')
  });
  if (!puede) return null;
  const s = ultima.data ?? null;
  const ocupada = solicitudActiva(s) || pedir.isPending;
  return (
    <div className="card pm-mando" id="conectar-orfeo">
      <div className="pm-mando-h">
        <div>
          <h3>Revisión en ORFEO</h3>
          <div className="sub" style={{ margin: '2px 0 0' }}>
            La revisión se hace con la cuenta de ORFEO abierta en el equipo de la administradora: busca la
            respuesta de los requerimientos abiertos y cierra los que ya tienen radicado de respuesta. Puede
            tardar unos minutos.
          </div>
          {ultima.isError && (
            <div className="sub" style={{ margin: '6px 0 0' }}>
              {ultima.error instanceof Error
                ? ultima.error.message
                : 'No se pudo leer el estado de la revisión.'}
            </div>
          )}
          {s && <Estado s={s} />}
        </div>
        <button
          type="button"
          className="btn primary sm"
          disabled={ocupada}
          title={ocupada ? 'Ya hay una revisión en cola o en curso' : 'Pide una revisión de ORFEO ahora'}
          onClick={() => pedir.mutate()}
        >
          <Icono nombre="fa-plug" /> Conectar con ORFEO
        </button>
      </div>
    </div>
  );
}
