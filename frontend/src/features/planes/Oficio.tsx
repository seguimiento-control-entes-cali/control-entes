// Planes (entrega 4c-2): oficio de remisión del informe (pmReqHtml/pmEnlazarReq), registrar la suscripción del plan
// (pmAprobarModal/pmAprobar de la 2.x; nombre y cargo de quien firmó: script 43; las dos firmas del PM_01 y el plan
// firmado que carga la dependencia: script 51) y notificar a la dependencia (pmNotifyModal/pmSendNotif) de la 2.x.
// Mismo HTML y clases.
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { textoCorto } from '../../dominio/actividad';
import {
  celularOculto,
  claveOrganismo,
  nombreCorto,
  normalizarCelular,
  normalizarCorreo
} from '../../dominio/directorio';
import { diasEntre, formatoCorto } from '../../dominio/fechas';
import { firmantePorDefecto } from '../../dominio/configuracion';
import { enlaceGmail, enlaceWhatsApp } from '../../dominio/notificaciones';
import { fechaPlan, type DatosPlanes, type Plan } from '../../dominio/planes';
import {
  bloqueosDosFirmas,
  enFirmas,
  errorOrdenador,
  errorPdfFirmado,
  exigeDosFirmas,
  planFirmadoDe,
  puedeCargarPlanFirmado
} from '../../dominio/plan-firmado';
import { useDescargar } from './Memoria';
import {
  errorFirmante,
  mensajeDependencia,
  oficioSugerido,
  revisionAprobacion,
  type OficioReq
} from '../../dominio/planes-oficio';
import { Icono, Modal, useAvisos } from '../../shared/ui';
import { calcularSemaforo } from '../../dominio/semaforo';
import { PildoraSemaforo } from '../requerimientos/comun';
import { useDatos } from '../sesion/contexto';
import { vigenciasOficios } from '../../dominio/vigencias';

type ReqOficio = OficioReq & { orfeo_salida?: string | null };

/** Une las listas de cada vigencia sin repetir (función fija: useQueries solo recalcula si cambia alguna lista). */
const unirOficios = (rs: readonly { data?: readonly unknown[] }[]): ReqOficio[] => {
  const vistos = new Set<string>();
  const filas: ReqOficio[] = [];
  for (const r of rs)
    for (const x of (r.data ?? []) as ReqOficio[])
      if (!vistos.has(String(x.id))) {
        vistos.add(String(x.id));
        filas.push(x);
      }
  return filas;
};

/**
 * Requerimientos para enlazar el oficio de remisión (S.reqs de la 2.x): los del año en curso y los del anterior
 * (`vigenciasOficios`), primero los del año en curso. Antes pedía solo el año en curso: el 1 de enero, sin
 * requerimientos del año nuevo, la lista quedaba vacía y los planes enlazados a un oficio del año anterior dejaban de
 * mostrarlo. Usa la misma llave ['requerimientos', año] que Tablero, Requerimientos y Alertas (comparte la caché) y la
 * misma consulta por vigencia de siempre (sin cambios en el backend ni en su contrato).
 */
export function useOficios(): ReqOficio[] {
  const { requerimientos } = useDatos();
  const anios = useMemo(() => vigenciasOficios(), []);
  return useQueries({
    queries: anios.map(v => ({ queryKey: ['requerimientos', v], queryFn: () => requerimientos.lista(v) })),
    combine: unirOficios
  });
}

function diasTxt(d: number) {
  return d < 0 ? `Vencido hace ${-d} d` : d === 0 ? 'Vence hoy' : d === 1 ? 'Vence mañana' : `En ${d} días`;
}

/** pmReqHtml: oficio enlazado o, para quien edita, el posible oficio para enlazar. */
export function TarjetaOficio({
  p,
  d,
  edita,
  hoy
}: {
  p: Plan;
  d: DatosPlanes;
  edita: boolean;
  hoy: string;
}) {
  const { planes } = useDatos();
  const avisar = useAvisos();
  const cliente = useQueryClient();
  const ir = useNavigate();
  const reqs = useOficios();
  const { catalogos } = useDatos();
  const config = useQuery({ queryKey: ['configuracion'], queryFn: () => catalogos.configuracion() });
  if (!d.v19) return null;
  const r = p.requerimiento_id ? reqs.find(x => String(x.id) === String(p.requerimiento_id)) : null;
  if (!r) {
    const sug = edita ? oficioSugerido(p, reqs) : null;
    if (!sug) return null;
    const enlazar = async () => {
      try {
        await planes.guardar('plan', { requerimiento_id: sug.id }, p.id);
        avisar('Oficio enlazado al plan', 'ok');
        await cliente.invalidateQueries({ queryKey: ['planes'] });
      } catch (e) {
        avisar((e as Error).message, 'error');
      }
    };
    return (
      <div className="pm-note b" style={{ marginTop: 10 }}>
        <Icono nombre="fa-link" /> Posible oficio de remisión: <span className="mono">{sug.radicado}</span> ·{' '}
        {textoCorto(sug.asunto, 90)}.{' '}
        <button type="button" className="btn sm" onClick={() => void enlazar()}>
          Enlazar
        </button>
      </div>
    );
  }
  const cerrado = r.estado === 'cerrado';
  const diasRojo = config.data?.diasRojo ?? 5;
  const dias = r.fecha_limite ? diasEntre(hoy, r.fecha_limite) : 0;
  return (
    <div className="pm-req">
      <Icono nombre="fa-envelope-open-text" />
      <div>
        <small>Oficio de remisión del informe</small>
        <span>
          <span className="mono">{r.radicado}</span> · {textoCorto(r.asunto, 90)}
        </span>
      </div>
      <PildoraSemaforo
        sem={
          calcularSemaforo(
            { estado: cerrado ? 'cerrado' : 'abierto', fechaLimite: r.fecha_limite ?? hoy },
            hoy,
            diasRojo
          ).semaforo
        }
      />
      <span className="muted">
        {cerrado
          ? 'Respondido' + (r.orfeo_salida ? ' con ' + r.orfeo_salida : '')
          : 'Límite ' + formatoCorto(r.fecha_limite) + ' · ' + diasTxt(dias)}
      </span>
      <button type="button" className="btn sm" onClick={() => ir('/requerimientos', { state: { id: r.id } })}>
        Ver
      </button>
    </div>
  );
}

export function VentanaAprobar({
  p,
  d,
  hoy,
  rol,
  alCerrar
}: {
  p: Plan;
  d: DatosPlanes;
  hoy: string;
  rol: string;
  alCerrar: () => void;
}) {
  const { planes, sistema } = useDatos();
  const avisar = useAvisos();
  const cliente = useQueryClient();
  const ir = useNavigate();
  const reqs = useOficios();
  const rev = revisionAprobacion(p, d);
  // Script 51: en un PM_01, además, el ordenador del gasto y el plan firmado que cargó la dependencia
  const dosFirmas = !!d.v43 && !!d.v51 && exigeDosFirmas(p);
  const bloqueos = [...rev.bloqueos, ...(d.v43 ? bloqueosDosFirmas(p, d) : [])];
  const avisos = rev.avisos;
  const pdf = planFirmadoDe(p, d);
  const descargar = useDescargar();
  const r = p.requerimiento_id ? reqs.find(x => String(x.id) === String(p.requerimiento_id)) : null;
  const [fs, setFs] = useState(hoy);
  const [orfeo, setOrfeo] = useState(p.radicado_orfeo ?? '');
  // Script 43: nombre y cargo de quien firmó. Decisión de Erika (8-dic-2026): los planes los firma el Alcalde; por
  // defecto se registra el firmante de Configuración y otro (un delegado) solo como excepción.
  const cfg = useQuery({ queryKey: ['sistema'], queryFn: () => sistema.general(), enabled: !!d.v43 });
  const def = firmantePorDefecto(cfg.data);
  const [excepcion, setExcepcion] = useState(false);
  const [nombre, setNombre] = useState('');
  const [cargo, setCargo] = useState('');
  const firmante = excepcion ? { nombre, cargo } : def;
  const marcarExcepcion = (si: boolean) => {
    setExcepcion(si);
    if (si && !nombre && !cargo) {
      setNombre(def.nombre);
      setCargo(def.cargo);
    }
  };
  const aprobar = async () => {
    const orf = orfeo.replace(/\D/g, '');
    if (!fechaPlan(fs)) return avisar('Indique la fecha de suscripción', 'error');
    if (fs > hoy) return avisar('La fecha de suscripción no puede ser futura', 'error');
    const errF = d.v43 ? errorFirmante(firmante.nombre, firmante.cargo) : null;
    if (errF) return avisar(errF, 'error');
    try {
      await planes.guardar(
        'plan',
        {
          estado: 'en_ejecucion',
          fecha_suscripcion: fs,
          radicado_orfeo: orf || p.radicado_orfeo || '',
          ...(d.v43
            ? { suscrito_nombre: firmante.nombre.trim(), suscrito_cargo: firmante.cargo.trim() }
            : {}),
          // Script 51: el representante legal que firmó es el que imprime el PM_01
          ...(dosFirmas ? { representante_legal: firmante.nombre.trim() } : {})
        },
        p.id
      );
      avisar('Suscripción registrada: el plan queda en ejecución', 'ok');
      await cliente.invalidateQueries({ queryKey: ['planes'] });
      alCerrar();
      // canClose de la 2.x: Super administrador, secretaría o enlace
      if (
        r &&
        r.estado === 'abierto' &&
        ['admin', 'secretario', 'enlace'].includes(rol) &&
        window.confirm(`¿Registrar ahora la respuesta del oficio ${r.radicado} con el radicado del plan?`)
      )
        ir('/carga', { state: { id: r.id, orfeo: orf, fecha: fs } });
    } catch (e) {
      avisar((e as Error).message, 'error');
    }
  };
  return (
    <Modal
      abierto
      titulo="Registrar la suscripción del plan"
      alCerrar={alCerrar}
      pie={
        <>
          <button type="button" className="btn" onClick={alCerrar}>
            Cancelar
          </button>
          <button
            type="button"
            className="btn primary"
            disabled={bloqueos.length > 0}
            onClick={() => void aprobar()}
          >
            <Icono nombre="fa-file-signature" /> Registrar la suscripción
          </button>
        </>
      }
    >
      {bloqueos.length ? (
        <div className="pm-note r">
          <b>Antes de registrar la suscripción:</b>
          {bloqueos.map(b => (
            <div key={b}>{b}</div>
          ))}
        </div>
      ) : (
        <div className="pm-note g">
          <Icono nombre="fa-circle-check" /> Todos los hallazgos están validados y tienen acciones, y no hay
          observaciones pendientes.
        </div>
      )}
      {avisos.length > 0 && (
        <div className="pm-note y" style={{ marginTop: 8 }}>
          <b>Revise también (no impide registrarla):</b>
          {avisos.map(a => (
            <div key={a}>{a}</div>
          ))}
        </div>
      )}
      <div className="hint" style={{ marginTop: 12 }}>
        {!d.v51
          ? 'El plan lo firma el representante legal o su delegado.'
          : exigeDosFirmas(p)
            ? 'El PM_01 lo firman el Alcalde (representante legal) y el ordenador del gasto de la dependencia; la dependencia recoge las firmas y carga el plan firmado.'
            : 'El plan lo suscribe el Alcalde (representante legal) en SIRECI.'}{' '}
        Aquí se registra quién lo firmó y cuándo; Control Interno no lo aprueba ni lo refrenda (Ley 87 de
        1993, art. 12, parágrafo).
      </div>
      {dosFirmas && (
        <div className="pm-info" style={{ marginTop: 12 }}>
          <div>
            <small>Firma 2 · Ordenador del gasto (dependencia)</small>
            <span>{(p.ordenador_gasto ?? '').trim() || 'Sin indicar'}</span>
          </div>
          <div>
            <small>Plan firmado (PDF)</small>
            <span>
              {pdf ? (
                <>
                  Cargado el {formatoCorto(pdf.created_at.slice(0, 10))}
                  {pdf.subido_email ? ' por ' + pdf.subido_email : ''}{' '}
                  <button type="button" className="btn sm" onClick={() => void descargar(pdf)}>
                    <Icono nombre="fa-file-pdf" /> Ver
                  </button>
                </>
              ) : (
                'Aún no lo carga la dependencia'
              )}
            </span>
          </div>
        </div>
      )}
      {d.v43 && (
        <>
          {dosFirmas && (
            <div className="hint" style={{ marginTop: 12 }}>
              <b>Firma 1 · Representante legal</b> (el Alcalde o su delegado)
            </div>
          )}
          <div className="row2" style={{ marginTop: 12 }}>
            <div className="field">
              <label htmlFor="pmApNom">Nombre de quien firmó *</label>
              <input
                id="pmApNom"
                maxLength={200}
                readOnly={!excepcion}
                value={firmante.nombre}
                onChange={e => setNombre(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="pmApCar">Cargo de quien firmó *</label>
              <input
                id="pmApCar"
                maxLength={200}
                readOnly={!excepcion}
                value={firmante.cargo}
                onChange={e => setCargo(e.target.value)}
              />
            </div>
          </div>
          <label className="hint" style={{ display: 'block' }}>
            <input
              id="pmApExc"
              type="checkbox"
              checked={excepcion}
              onChange={e => marcarExcepcion(e.target.checked)}
            />{' '}
            Lo firmó otra persona (delegado): excepción
          </label>
          {!excepcion && !def.nombre && !cfg.isPending && (
            <div className="pm-note y" style={{ marginTop: 8 }}>
              Falta el nombre del Alcalde en Configuración (lo escribe el Super administrador). Mientras
              tanto, marque la excepción y escriba quién firmó.
            </div>
          )}
        </>
      )}
      <div className="row2" style={{ marginTop: 12 }}>
        <div className="field">
          <label htmlFor="pmApFs">Fecha de suscripción *</label>
          <input id="pmApFs" type="date" value={fs} onChange={e => setFs(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="pmApOrf">Radicado ORFEO con el que se envió el plan</label>
          <input id="pmApOrf" inputMode="numeric" value={orfeo} onChange={e => setOrfeo(e.target.value)} />
        </div>
      </div>
      {r && r.estado === 'abierto' && (
        <div className="hint">
          Al registrar la suscripción podrá registrar la respuesta del oficio{' '}
          <span className="mono">{r.radicado}</span> con este radicado.
        </div>
      )}
    </Modal>
  );
}

/**
 * Script 51: el plan «En firmas (dependencia)». Control Interno ya validó todos los hallazgos y el plan vuelve a la
 * dependencia, que imprime el PM_01, recoge las firmas del ordenador del gasto (secretario) y del Alcalde
 * (representante legal) y carga el PDF firmado. Después Control Interno registra la suscripción. El Despacho del
 * Alcalde solo consulta.
 */
export function TarjetaFirmas({
  p,
  d,
  rol,
  depPropia,
  uid,
  alCargar
}: {
  p: Plan;
  d: DatosPlanes;
  rol: string;
  depPropia: number | null;
  uid: string;
  alCargar: () => void;
}) {
  const descargar = useDescargar();
  if (!enFirmas(p, d)) return null;
  const pm01 = exigeDosFirmas(p);
  const pdf = d.v51 ? planFirmadoDe(p, d) : null;
  const carga = puedeCargarPlanFirmado(p, d, rol, depPropia, uid);
  return (
    <div className="pm-note b" style={{ marginTop: 14 }}>
      <Icono nombre="fa-file-signature" /> <b>Validado por Control Interno: en firmas (dependencia).</b>{' '}
      {pm01
        ? 'La dependencia imprime el PM_01 (Exportar formato) y recoge la firma del ordenador del gasto (el secretario de la dependencia) y la del Alcalde (representante legal)' +
          // Sin el script 51 la base no tiene dónde guardar el PDF: no se pide cargarlo aquí
          (d.v51 ? ' y carga aquí el PDF firmado.' : '.') +
          ' Después Control Interno registra la suscripción.'
        : 'El plan lo suscribe el Alcalde (representante legal) en SIRECI. Después Control Interno registra la suscripción.'}
      {d.v51 && pm01 && (
        <div style={{ marginTop: 8 }}>
          <div>
            Ordenador del gasto: <b>{(p.ordenador_gasto ?? '').trim() || 'sin indicar'}</b>
          </div>
          <div>
            Plan firmado:{' '}
            {pdf ? (
              <>
                cargado el {formatoCorto(pdf.created_at.slice(0, 10))}
                {pdf.subido_email ? ' por ' + pdf.subido_email : ''}{' '}
                <button type="button" className="btn sm" onClick={() => void descargar(pdf)}>
                  <Icono nombre="fa-file-pdf" /> Ver
                </button>
              </>
            ) : p.plan_firmado_doc_id ? (
              'cargado'
            ) : (
              'aún no se ha cargado'
            )}
          </div>
        </div>
      )}
      {carga && (
        <div style={{ marginTop: 8 }}>
          <button type="button" className="btn sm primary" onClick={alCargar}>
            <Icono nombre="fa-upload" />{' '}
            {p.plan_firmado_doc_id ? 'Cargar otra vez el plan firmado' : 'Cargar el plan firmado'}
          </button>
        </div>
      )}
    </div>
  );
}

/** Script 51: la dependencia carga el PDF del plan firmado y el nombre del ordenador del gasto que firmó. */
export function VentanaPlanFirmado({ p, alCerrar }: { p: Plan; alCerrar: () => void }) {
  const { planes } = useDatos();
  const avisar = useAvisos();
  const cliente = useQueryClient();
  const pm01 = exigeDosFirmas(p);
  const [ord, setOrd] = useState(p.ordenador_gasto ?? '');
  const [archivo, setArchivo] = useState<File | null>(null);
  const [enviando, setEnviando] = useState(false);
  const cargar = async () => {
    const errO = pm01 ? errorOrdenador(ord) : null;
    if (errO) return avisar(errO, 'error');
    const cabecera = archivo
      ? String.fromCharCode(...new Uint8Array(await archivo.slice(0, 5).arrayBuffer()))
      : '';
    const errP = errorPdfFirmado(
      archivo ? { nombre: archivo.name, tipo: archivo.type, tamano: archivo.size, cabecera } : null
    );
    if (errP || !archivo) return avisar(errP ?? 'Adjunte el PDF del plan firmado', 'error');
    setEnviando(true);
    try {
      await planes.cargarPlanFirmado(p.id, archivo, ord.trim());
      avisar('Plan firmado cargado: Control Interno ya puede registrar la suscripción', 'ok');
      await cliente.invalidateQueries({ queryKey: ['planes'] });
      alCerrar();
    } catch (e) {
      avisar((e as Error).message, 'error');
    } finally {
      setEnviando(false);
    }
  };
  return (
    <Modal
      abierto
      titulo="Cargar el plan firmado"
      alCerrar={alCerrar}
      pie={
        <>
          <button type="button" className="btn" onClick={alCerrar}>
            Cancelar
          </button>
          <button type="button" className="btn primary" disabled={enviando} onClick={() => void cargar()}>
            <Icono nombre="fa-upload" /> Cargar el plan firmado
          </button>
        </>
      }
    >
      <div className="hint">
        {pm01
          ? 'Cargue el PM_01 impreso con las dos firmas: la del ordenador del gasto de la dependencia (el secretario) y la del Alcalde (representante legal).'
          : 'Cargue el plan suscrito por el Alcalde (representante legal).'}{' '}
        Control Interno lo revisa y registra la suscripción.
      </div>
      {pm01 && (
        <div className="field" style={{ marginTop: 12 }}>
          <label htmlFor="pmPfOrd">Nombre del ordenador del gasto que firmó *</label>
          <input id="pmPfOrd" maxLength={200} value={ord} onChange={e => setOrd(e.target.value)} />
        </div>
      )}
      <div className="field" style={{ marginTop: 12 }}>
        <label htmlFor="pmPfPdf">Plan firmado en PDF (máx. 10 MB) *</label>
        <input
          id="pmPfPdf"
          type="file"
          accept="application/pdf,.pdf"
          onChange={e => setArchivo(e.target.files?.[0] ?? null)}
        />
      </div>
    </Modal>
  );
}

/** pmNotifyModal y pmSendNotif: mensaje a la dependencia por WhatsApp o correo, registrado en la bitácora. */
export function VentanaNotificarPlanes({
  depId,
  depNombre,
  d,
  hoy,
  alCerrar
}: {
  depId: number;
  depNombre: string;
  d: DatosPlanes;
  hoy: string;
  alCerrar: () => void;
}) {
  const { directorio, actividad, remitente = '' } = useDatos();
  const avisar = useAvisos();
  const cliente = useQueryClient();
  const resp = useQuery({ queryKey: ['directorio'], queryFn: () => directorio.responsables() });
  const cts = (resp.data ?? []).filter(x => claveOrganismo(x.organismo) === claveOrganismo(depNombre));
  const m = mensajeDependencia(depId, d, depNombre, hoy);
  const [ci, setCi] = useState(0);
  const c = cts[ci];
  const [tel, setTel] = useState<string | null>(null);
  const [correo, setCorreo] = useState<string | null>(null);
  const [msg, setMsg] = useState(m.txt);
  const telV = tel ?? normalizarCelular(c?.telefono) ?? '';
  const correoV = correo ?? c?.correo ?? '';
  const enviar = async (canal: 'whatsapp' | 'correo') => {
    const texto = msg.trim();
    if (!texto) return avisar('El mensaje está vacío', 'error');
    const base = {
      org: depNombre,
      nombre: c?.nombre ?? '',
      tpl: 'Plan de mejoramiento',
      n: m.n,
      mensaje: texto
    };
    if (canal === 'whatsapp') {
      const t = normalizarCelular(telV);
      if (!t) return avisar('Ingresa un celular válido para abrir WhatsApp', 'error');
      window.open(enlaceWhatsApp(t, texto), '_blank', 'noopener');
      await actividad.registrarNotificacion({ ...base, tel: t }).catch(() => undefined);
    } else {
      const to = normalizarCorreo(correoV);
      if (!to) return avisar('Ingresa el correo institucional (@cali.gov.co) del destinatario', 'error');
      const su = 'Planes de mejoramiento · acciones pendientes · ' + nombreCorto(depNombre);
      window.open(enlaceGmail(remitente, to, su, texto), '_blank', 'noopener');
      await actividad
        .registrarNotificacion({ ...base, tel: '', correo: to, canal: 'correo' })
        .catch(() => undefined);
    }
    void cliente.invalidateQueries({ queryKey: ['notificaciones'] });
    alCerrar();
    avisar('Notificación preparada y registrada en la bitácora', 'ok');
  };
  return (
    <Modal
      abierto
      ancha
      titulo={'Notificar a ' + nombreCorto(depNombre)}
      alCerrar={alCerrar}
      pie={
        <>
          <button type="button" className="btn" onClick={alCerrar}>
            Cancelar
          </button>
          <button type="button" className="btn" onClick={() => void enviar('correo')}>
            <Icono nombre="fa-envelope" /> Correo
          </button>
          <button type="button" className="btn primary" onClick={() => void enviar('whatsapp')}>
            <i className="fa-brands fa-whatsapp" aria-hidden="true" /> WhatsApp
          </button>
        </>
      }
    >
      {cts.length > 1 ? (
        <div className="field">
          <label htmlFor="pmNCt">Destinatario</label>
          <select
            id="pmNCt"
            value={ci}
            onChange={e => {
              setCi(Number(e.target.value));
              setTel(null);
              setCorreo(null);
            }}
          >
            {cts.map((x, i) => (
              <option key={i} value={i}>
                {x.cargo || ''}: {x.nombre || 'sin nombre'}
              </option>
            ))}
          </select>
        </div>
      ) : (
        <div className="muted" style={{ marginBottom: 10 }}>
          Destinatario:{' '}
          <b style={{ color: 'var(--ink)' }}>{c?.nombre || 'sin responsable en el directorio'}</b>
          {c?.cargo ? ' · ' + c.cargo : ''}
        </div>
      )}
      <div className="row2">
        <div className="field">
          <label htmlFor="pmNTel">Celular (WhatsApp)</label>
          <input id="pmNTel" inputMode="tel" value={telV} onChange={e => setTel(e.target.value)} />
          {c && celularOculto(c.telefono) && !normalizarCelular(telV) && (
            <div className="hint">
              El celular registrado ({c.telefono}) está oculto para su rol. Escriba el número completo para
              usar WhatsApp
            </div>
          )}
        </div>
        <div className="field">
          <label htmlFor="pmNMail">Correo institucional</label>
          <input id="pmNMail" type="email" value={correoV} onChange={e => setCorreo(e.target.value)} />
        </div>
      </div>
      <div className="field">
        <label htmlFor="pmNMsg">Mensaje</label>
        <textarea id="pmNMsg" rows={12} value={msg} onChange={e => setMsg(e.target.value)} />
      </div>
    </Modal>
  );
}
