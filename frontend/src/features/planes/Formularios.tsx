// Formularios de planes de mejoramiento (2.x: pmPlanModal/pmSavePlan, pmHallModal/pmSaveHall, pmAccModal/pmSaveAcc,
// pmReportModal/pmSaveAv, pmReviewModal/pmDoReview, pmCalModal/pmSaveCal y pmObsModal/pmObsGuardar de
// src/js/19-planes-de-mejoramiento.js). Mismos campos, validaciones y mensajes. Mismo HTML y clases (row2, field,
// pm-ctx, pm-info, pm-quote, pm-checks, pm-note).
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { textoCorto } from '../../dominio/actividad';
import { formatoFechaHora } from '../../dominio/auditoria';
import { fechaColombia } from '../../dominio/fechas';
import { formatoCorto } from '../../dominio/historico';
import { SUJETOS_CONTROL_LISTA } from '../../dominio/planes-exportar';
import {
  CONNOTACIONES,
  ESTADO_PLAN,
  FORMATOS,
  RESOLUCIONES,
  TEXTO_CALIFICACION,
  calificacionAccion,
  columnasInstaladas,
  errorMotivo,
  MOTIVO_MAX,
  MOTIVO_MIN,
  fechaPlan,
  llave,
  masMeses,
  metaTxt,
  numTxt,
  numeroEscrito,
  numeroParaEditar,
  pct,
  pctTxt,
  problemasAccion,
  resolucionInfo,
  textoSeGuardara,
  tiposEjercicioDe,
  txt,
  ultimo,
  validarAccion,
  validarAvance,
  validarDevolucion,
  validarHallazgo,
  validarPlan,
  type Accion,
  type Avance,
  type DatosPlanes,
  type Hallazgo,
  type Plan
} from '../../dominio/planes';
import {
  accionesDeLaDependencia,
  dependenciasParaCompletar,
  estadoDe,
  puedeAsignarDependencia,
  puedeCompletarDependencia
} from '../../dominio/formulacion';
import { errorFirmante, revisionAprobacion } from '../../dominio/planes-oficio';
import { bloqueosDosFirmas } from '../../dominio/plan-firmado';
import { sugerencias, type AccionSugerida } from '../../dominio/planes-plantillas';
import { Icono, Modal, useAvisos } from '../../shared/ui';
import { useDatos } from '../sesion/contexto';
import { useOficios } from './Oficio';
import { BotonVerPdf } from './VerPdf';

type Dep = { id: number; nombre: string; activo?: boolean };

function Campo({
  id,
  label,
  hint,
  children
}: {
  id: string;
  label: string;
  hint?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children}
      {hint && <div className="hint">{hint}</div>}
    </div>
  );
}
function Pie({
  alCerrar,
  guardar,
  ocupado,
  texto = 'Guardar',
  icono = 'fa-floppy-disk'
}: {
  alCerrar: () => void;
  guardar: () => void;
  ocupado?: boolean;
  texto?: string;
  icono?: string;
}) {
  return (
    <>
      <button type="button" className="btn" onClick={alCerrar}>
        Cancelar
      </button>
      <button type="button" className="btn primary" disabled={ocupado} onClick={guardar}>
        <Icono nombre={icono} /> {texto}
      </button>
    </>
  );
}
/**
 * Un solo envío a la vez: el doble clic (o un segundo clic mientras la red responde) no guarda dos veces. La marca
 * se pone antes de cualquier espera, así que el segundo clic se ignora aunque el botón aún no se vea desactivado.
 */
export function useUnaVez() {
  const enCurso = useRef(false);
  const [ocupado, setOcupado] = useState(false);
  const una = (fn: () => Promise<unknown>) => () => {
    if (enCurso.current) return;
    enCurso.current = true;
    setOcupado(true);
    void fn().finally(() => {
      enCurso.current = false;
      setOcupado(false);
    });
  };
  return { ocupado, una };
}
/** Refresca los planes (y lo que depende de ellos) después de guardar. */
function useRefrescar() {
  const cliente = useQueryClient();
  return () => Promise.all([['planes'], ['auditoria']].map(k => cliente.invalidateQueries({ queryKey: k })));
}

// ---------- plan ----------
export function VentanaPlan({
  p,
  alCerrar,
  alGuardar,
  d
}: {
  p: Plan | null;
  alCerrar: () => void;
  alGuardar: (id: string) => void;
  d: DatosPlanes;
}) {
  const { planes } = useDatos();
  const refrescar = useRefrescar();
  const avisar = useAvisos();
  const oficios = useOficios();
  const e: Partial<Plan> = p ?? {
    formato: 'PM_01_CGSC',
    contraloria: FORMATOS.PM_01_CGSC?.contraloria,
    entidad: 'Distrito Especial de Santiago de Cali',
    estado: 'formulacion' // un plan nuevo empieza en formulación (script 40, H1); uno ya suscrito entra con «Importar Excel»
  };
  const [f, setF] = useState({
    formato: e.formato ?? 'PM_01_CGSC',
    contraloria: e.contraloria ?? '',
    ejercicio: e.ejercicio ?? '',
    tipo_ejercicio: e.tipo_ejercicio ?? '',
    fecha_suscripcion: e.fecha_suscripcion ?? '',
    vigencia_pvcft: e.vigencia_pvcft ?? '',
    periodo_auditado: e.periodo_auditado ?? '',
    modalidad: e.modalidad ?? '',
    nit: e.nit ?? '',
    numero_informe: e.numero_informe ?? '',
    fecha_informe: e.fecha_informe ?? '',
    radicado_orfeo: e.radicado_orfeo ?? '',
    estado: e.estado ?? 'formulacion',
    resolucion: e.resolucion ?? '',
    fecha_radicacion_informe: e.fecha_radicacion_informe ?? '',
    direccion_tecnica: e.direccion_tecnica ?? '',
    requerimiento_id: e.requerimiento_id ?? '',
    entidad: e.entidad ?? '',
    representante_legal: e.representante_legal ?? '',
    ordenador_gasto: e.ordenador_gasto ?? '',
    observaciones: e.observaciones ?? '',
    // Script 43: quién firmó el plan (solo se envía si el 43 está instalado: columnasInstaladas)
    suscrito_nombre: e.suscrito_nombre ?? '',
    suscrito_cargo: e.suscrito_cargo ?? '',
    // Script 60: por qué se cierra (solo se escribe y se envía al pasar a «Cerrado»)
    cierre_motivo: ''
  });
  const cierra = f.estado === 'cerrado' && (!p || p.estado !== 'cerrado');
  const [ocupado, setOcupado] = useState(false);
  // H1: toda ENTRADA a «En ejecución» (al crear, desde formulación o desde cerrado) pide los mismos requisitos que
  // «Registrar la suscripción»; si falta alguno, la opción no se ofrece y se explica por qué (la base también lo niega).
  // Script 51: desde formulación, un PM_01 pide además el ordenador del gasto (el del formulario) y el plan firmado que
  // cargó la dependencia (reabrir un plan cerrado no los pide, igual que la base).
  const entraAEjecucion = !p || p.estado !== 'en_ejecucion';
  const bloqueosEjecucion =
    p && entraAEjecucion
      ? [
          ...revisionAprobacion(p, d).bloqueos,
          ...(d.v43 && p.estado === 'formulacion'
            ? bloqueosDosFirmas({ ...p, formato: f.formato, ordenador_gasto: f.ordenador_gasto }, d)
            : [])
        ]
      : [];
  const ofrecerEjecucion = !entraAEjecucion || (!!p && bloqueosEjecucion.length === 0);
  const cambiar = (k: keyof typeof f) => (ev: { target: { value: string } }) =>
    setF({ ...f, [k]: ev.target.value });
  const guardar = async () => {
    const o: Record<string, unknown> = Object.fromEntries(Object.entries(f).map(([k, v]) => [k, txt(v)]));
    o.fecha_informe = o.fecha_informe || null;
    // pmSavePlan: las columnas de los scripts 19 y 20 solo se envían si están instalados
    o.requerimiento_id = o.requerimiento_id || null;
    // Script 60: el motivo solo viaja al cerrar; quién y cuándo los anota la base
    if (!cierra) delete o.cierre_motivo;
    else if (d.v60) {
      const errM = errorMotivo(String(o.cierre_motivo));
      if (errM) return avisar(errM.replace('el motivo', 'el motivo del cierre'), 'error');
    }
    columnasInstaladas(o, d);
    // Script 43: un plan nuevo nace en formulación (regla H1); quién firmó se registra al entrar a ejecución, no al crearlo
    if (!p) {
      delete o.suscrito_nombre;
      delete o.suscrito_cargo;
    }
    if (o.fecha_radicacion_informe && !fechaPlan(o.fecha_radicacion_informe))
      return avisar('La fecha de radicación del informe no es válida', 'error');
    o.entidad = o.entidad || 'Distrito Especial de Santiago de Cali';
    const err = validarPlan(
      o as Pick<Plan, 'contraloria' | 'ejercicio' | 'fecha_suscripcion'> & { fecha_informe?: string | null }
    );
    if (err) return avisar(err, 'error');
    // Script 43: al entrar a «En ejecución», o al corregir quién firmó un plan suscrito o cerrado, se exigen nombre y
    // cargo (mismas reglas que la base); los planes de antes sin firmante se siguen editando si no se toca ese dato
    if (d.v43 && p && o.estado !== 'formulacion') {
      const entra = o.estado === 'en_ejecucion' && entraAEjecucion;
      const cambiaFirmante =
        String(o.suscrito_nombre) !== (p?.suscrito_nombre ?? '') ||
        String(o.suscrito_cargo) !== (p?.suscrito_cargo ?? '');
      const errF =
        entra || cambiaFirmante ? errorFirmante(String(o.suscrito_nombre), String(o.suscrito_cargo)) : null;
      if (errF) return avisar(errF, 'error');
    }
    if (p) {
      const fuera = d.acciones.filter(
        a => a.plan_id === p.id && a.fecha_fin < String(o.fecha_suscripcion)
      ).length;
      if (
        fuera &&
        !window.confirm(
          `${fuera} acción(es) terminan antes de la nueva fecha de suscripción. ¿Guardar de todas formas?`
        )
      )
        return;
    }
    setOcupado(true);
    try {
      const id = await planes.guardar('plan', o, p?.id ?? null, p?.updated_at);
      avisar(p ? 'Plan actualizado' : 'Plan creado. Ahora agrega sus hallazgos y acciones.', 'ok');
      await refrescar();
      alGuardar(id);
    } catch (er) {
      avisar((er as Error).message, 'error');
      setOcupado(false);
    }
  };
  // PM_01 CGSC: la lista oficial de la plantilla (GAT 4.0); un nombre guardado antes se conserva y se traduce al exportar
  const lista = tiposEjercicioDe(f.formato);
  const tipos = f.tipo_ejercicio && !lista.includes(f.tipo_ejercicio) ? [...lista, f.tipo_ejercicio] : lista;
  return (
    <Modal
      abierto
      ancha
      titulo={p ? 'Editar plan de mejoramiento' : 'Nuevo plan de mejoramiento'}
      alCerrar={alCerrar}
      pie={<Pie alCerrar={alCerrar} guardar={() => void guardar()} ocupado={ocupado} />}
    >
      <div className="row2">
        <Campo id="pmPFmt" label="Formato">
          <select
            id="pmPFmt"
            value={f.formato}
            onChange={ev => {
              const fm = FORMATOS[ev.target.value];
              setF({ ...f, formato: ev.target.value, contraloria: fm?.contraloria || f.contraloria });
            }}
          >
            {Object.entries(FORMATOS).map(([k, v]) => (
              <option key={k} value={k}>
                {v.nombre}
                {v.contraloria ? ' · ' + v.corto : ''}
              </option>
            ))}
          </select>
        </Campo>
        <Campo id="pmPCtl" label="Contraloría *">
          <input id="pmPCtl" value={f.contraloria} onChange={cambiar('contraloria')} />
        </Campo>
      </div>
      <Campo id="pmPEje" label="Nombre del ejercicio de fiscalización (auditoría) *">
        <textarea id="pmPEje" rows={2} value={f.ejercicio} onChange={cambiar('ejercicio')} />
      </Campo>
      <div className="row2">
        <Campo id="pmPTipo" label="Tipo de ejercicio">
          <select id="pmPTipo" value={f.tipo_ejercicio} onChange={cambiar('tipo_ejercicio')}>
            <option value="" />
            {tipos.map(t => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </Campo>
        <Campo id="pmPFs" label="Fecha de suscripción *">
          <input id="pmPFs" type="date" value={f.fecha_suscripcion} onChange={cambiar('fecha_suscripcion')} />
        </Campo>
      </div>
      <div className="row2">
        <Campo id="pmPVig" label="Vigencia PVCFT (PM_01)">
          <input
            id="pmPVig"
            placeholder="Ej.: 2025"
            value={f.vigencia_pvcft}
            onChange={cambiar('vigencia_pvcft')}
          />
        </Campo>
        <Campo id="pmPPer" label="Periodo fiscal auditado (CGR)">
          <input
            id="pmPPer"
            placeholder="Ej.: 2024"
            value={f.periodo_auditado}
            onChange={cambiar('periodo_auditado')}
          />
        </Campo>
      </div>
      <div className="row2">
        <Campo id="pmPMod" label="Modalidad de auditoría (CGR)">
          <input id="pmPMod" value={f.modalidad} onChange={cambiar('modalidad')} />
        </Campo>
        <Campo id="pmPNit" label="NIT de la entidad">
          <input id="pmPNit" placeholder="890.399.011-3" value={f.nit} onChange={cambiar('nit')} />
        </Campo>
      </div>
      <div className="row2">
        <Campo id="pmPInf" label="N.º del informe final">
          <input id="pmPInf" value={f.numero_informe} onChange={cambiar('numero_informe')} />
        </Campo>
        <Campo id="pmPFi" label="Fecha del informe final">
          <input id="pmPFi" type="date" value={f.fecha_informe} onChange={cambiar('fecha_informe')} />
        </Campo>
      </div>
      <div className="row2">
        <Campo id="pmPOrf" label="Radicado ORFEO del informe o del plan">
          <input id="pmPOrf" value={f.radicado_orfeo} onChange={cambiar('radicado_orfeo')} />
        </Campo>
        <Campo id="pmPEst" label="Estado">
          <select id="pmPEst" value={f.estado} onChange={cambiar('estado')}>
            {Object.entries(ESTADO_PLAN)
              .filter(([k]) => k !== 'en_ejecucion' || ofrecerEjecucion)
              .map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
          </select>
        </Campo>
      </div>
      {cierra && d.v60 && (
        <Campo
          id="pmPCierre"
          label="Motivo del cierre *"
          hint={`Mínimo ${MOTIVO_MIN} caracteres. Queda en la auditoría con su nombre y la fecha, y se ve en el plan.`}
        >
          <textarea
            id="pmPCierre"
            rows={3}
            required
            aria-required="true"
            maxLength={MOTIVO_MAX}
            placeholder="Ej.: se cumplieron todas las acciones y la Contraloría lo dio por cerrado"
            value={f.cierre_motivo}
            onChange={cambiar('cierre_motivo')}
          />
        </Campo>
      )}
      {p && entraAEjecucion && bloqueosEjecucion.length > 0 && (
        <div className="pm-note r" style={{ marginBottom: 8 }}>
          <b>Para pasar a «En ejecución» antes:</b>
          {bloqueosEjecucion.map(b => (
            <div key={b}>{b}</div>
          ))}
        </div>
      )}
      {d.v43 && p && f.estado !== 'formulacion' && (
        <div className="row2">
          <Campo
            id="pmPSNom"
            label="Nombre de quien firmó el plan *"
            hint="Representante legal o su delegado"
          >
            <input
              id="pmPSNom"
              maxLength={200}
              value={f.suscrito_nombre}
              onChange={cambiar('suscrito_nombre')}
            />
          </Campo>
          <Campo id="pmPSCar" label="Cargo de quien firmó el plan *">
            <input
              id="pmPSCar"
              maxLength={200}
              value={f.suscrito_cargo}
              onChange={cambiar('suscrito_cargo')}
            />
          </Campo>
        </div>
      )}
      {d.v19 && (
        <div className="row2">
          <Campo
            id="pmPReq"
            label="Oficio de remisión del informe"
            hint="Su plazo y su cierre se siguen desde el plan"
          >
            <select id="pmPReq" value={f.requerimiento_id} onChange={cambiar('requerimiento_id')}>
              <option value="">— Sin enlazar —</option>
              {oficios
                .filter(
                  r =>
                    /informe|plan de mejoramiento|auditor|fiscalizaci/i.test(r.asunto || '') ||
                    String(r.id) === String(f.requerimiento_id)
                )
                .map(r => (
                  <option key={r.id} value={r.id}>
                    {r.radicado} · {textoCorto(r.asunto, 70)}
                  </option>
                ))}
            </select>
          </Campo>
          <Campo id="pmPDir" label="Dirección técnica de la contraloría (PM_01)">
            <input
              id="pmPDir"
              value={f.direccion_tecnica}
              placeholder="Ej.: Dirección Técnica ante la Administración Central"
              onChange={cambiar('direccion_tecnica')}
            />
          </Campo>
        </div>
      )}
      {d.v20 && (
        <div className="row2">
          <Campo
            id="pmPRes"
            label="Resolución CGSC aplicable"
            hint="Res. 24.043: planes desde el 1-ene-2025 · Res. 24.003: del 24-ene al 31-dic-2024"
          >
            <select id="pmPRes" value={f.resolucion} onChange={cambiar('resolucion')}>
              <option value="">Automática según la fecha de suscripción</option>
              {Object.entries(RESOLUCIONES).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.corta}
                </option>
              ))}
            </select>
          </Campo>
          <Campo
            id="pmPRad"
            label="Fecha de radicación del informe final"
            hint="Desde aquí corren los 15 días hábiles para presentar el plan (art. 7)"
          >
            <input
              id="pmPRad"
              type="date"
              value={f.fecha_radicacion_informe ?? ''}
              onChange={cambiar('fecha_radicacion_informe')}
            />
          </Campo>
        </div>
      )}
      <Campo id="pmPEnt" label="Entidad auditada">
        <input id="pmPEnt" list="pmPEntLista" value={f.entidad} onChange={cambiar('entidad')} />
        <datalist id="pmPEntLista">
          {SUJETOS_CONTROL_LISTA.map(t => (
            <option key={t} value={t.trim()} />
          ))}
        </datalist>
      </Campo>
      <div className="row2">
        <Campo id="pmPRep" label="Representante legal (firma)">
          <input id="pmPRep" value={f.representante_legal} onChange={cambiar('representante_legal')} />
        </Campo>
        <Campo id="pmPOrd" label="Ordenador del gasto del organismo, secretaría o dependencia (firma PM_01)">
          <input id="pmPOrd" value={f.ordenador_gasto} onChange={cambiar('ordenador_gasto')} />
        </Campo>
      </div>
      <Campo id="pmPObs" label="Observaciones">
        <textarea id="pmPObs" rows={2} value={f.observaciones} onChange={cambiar('observaciones')} />
      </Campo>
    </Modal>
  );
}

// ---------- hallazgo ----------
export function VentanaHallazgo({
  h,
  planId,
  deps,
  rol,
  d,
  alCerrar
}: {
  h: Hallazgo | null;
  planId: string;
  deps: readonly Dep[];
  rol: string;
  d: DatosPlanes;
  alCerrar: () => void;
}) {
  const { planes } = useDatos();
  const refrescar = useRefrescar();
  const avisar = useAvisos();
  const [numeroH, setNumero] = useState(h?.numero ?? '');
  const [cuantia, setCuantia] = useState(numeroParaEditar(h?.cuantia));
  const [descripcion, setDescripcion] = useState(h?.descripcion ?? '');
  const [causa, setCausa] = useState(h?.causa ?? '');
  const [efecto, setEfecto] = useState(h?.efecto ?? '');
  const [conn, setConn] = useState<string[]>(h?.connotaciones ?? ['administrativa']);
  const [macro, setMacro] = useState(h?.macroproceso ?? '');
  // Dependencia responsable: la base solo la deja asignar en borrador o devuelto (script 50)
  const depAntes = h?.dependencia_id ?? null;
  const [depId, setDepId] = useState(String(depAntes ?? ''));
  const [pasarAcciones, setPasarAcciones] = useState(true);
  const [ocupado, setOcupado] = useState(false);
  const asigna = puedeAsignarDependencia(h, rol);
  const depNueva = depId ? Number(depId) : null;
  const cambiaDep = !!h && asigna && depNueva !== depAntes;
  const nombreDep = (id: number | null) =>
    id == null ? 'ninguna dependencia' : (deps.find(x => x.id === id)?.nombre ?? 'la dependencia anterior');
  const opcionesDep = deps
    .filter(x => x.activo !== false || x.id === depAntes)
    .sort((x, y) => x.nombre.localeCompare(y.nombre));
  const accionesH = h ? d.acciones.filter(a => a.hallazgo_id === h.id) : [];
  const siguen = h ? accionesDeLaDependencia(h, accionesH) : [];
  // Las que ya están a nombre de la nueva dependencia no son «de otras»
  const deOtras = accionesH.filter(a => !siguen.includes(a) && a.dependencia_id !== depNueva).length;
  const tieneAnalisis = !!h && !!(h.causa_metodo || txt(h.causa_raiz));
  // Lo que pasa con lo ya trabajado si se cambia la dependencia (se muestra antes de guardar y se confirma)
  const efectos: string[] = [];
  if (cambiaDep) {
    if (depNueva == null) efectos.push('El hallazgo queda sin dependencia: nadie podrá formularlo.');
    if (tieneAnalisis && depNueva != null)
      efectos.push(`${nombreDep(depNueva)} recibe el análisis de causa ya escrito y lo podrá cambiar.`);
    if (depAntes != null && depNueva != null)
      efectos.push(`${nombreDep(depAntes)} ya no podrá formular este hallazgo.`);
    if (siguen.length && (depNueva == null || !pasarAcciones))
      efectos.push(
        depAntes == null
          ? `Las acciones ya escritas (${siguen.length}) siguen sin dependencia: ninguna las podrá cambiar.`
          : `Las acciones ya escritas (${siguen.length}) se quedan como están: solo su dependencia actual las puede cambiar.`
      );
    if (siguen.length && depNueva != null && pasarAcciones)
      efectos.push(`Las acciones ya escritas (${siguen.length}) pasan a ${nombreDep(depNueva)}.`);
    if (deOtras) efectos.push(`Las acciones de otras dependencias (${deOtras}) siguen a nombre de ellas.`);
  }
  const advertir = efectos.length > 0 && (tieneAnalisis || accionesH.length > 0 || depNueva == null);
  /** Si el hallazgo no alcanzó a cambiar, las acciones vuelven a su dependencia. Devuelve false si no se pudo. */
  const devolverAcciones = async (pasadas: readonly Accion[]) => {
    if (!h || !pasadas.length) return true;
    try {
      // Con la respuesta perdida el cambio pudo quedar guardado: se mira antes de devolver nada
      const real = (await planes.datos()).hallazgos.find(x => x.id === h.id);
      if (real && real.dependencia_id !== depNueva)
        for (const a of pasadas)
          await planes.guardar('acc', { dependencia_id: a.dependencia_id ?? null }, a.id);
      return true;
    } catch {
      return false;
    }
  };
  const guardar = async () => {
    const cu = txt(cuantia);
    const o: Record<string, unknown> = {
      plan_id: planId,
      numero: txt(numeroH),
      descripcion: txt(descripcion),
      causa: txt(causa),
      efecto: txt(efecto),
      connotaciones: conn,
      cuantia: cu ? numeroEscrito(cu) : null,
      macroproceso: txt(macro)
    };
    const err = validarHallazgo({
      numero: String(o.numero),
      descripcion: String(o.descripcion),
      cuantiaTexto: cu,
      cuantia: o.cuantia as number | null
    });
    if (err) return avisar(err, 'error');
    if (!h && depNueva == null)
      return avisar(
        'Elija la dependencia responsable: es la que escribe el análisis de causa y las acciones',
        'error'
      );
    if (
      advertir &&
      !window.confirm(
        `¿Cambiar la dependencia responsable del hallazgo ${h?.numero}?\n\n• ${efectos.join('\n• ')}`
      )
    )
      return;
    // Solo se envía si se asigna o cambia: con el hallazgo enviado o validado la base no la deja tocar
    if (!h || cambiaDep) o.dependencia_id = depNueva;
    if (!h) o.orden = d.hallazgos.filter(x => x.plan_id === planId).length + 1;
    setOcupado(true);
    const pasadas: Accion[] = [];
    try {
      // Son varias escrituras seguidas (no una sola transacción). Primero las acciones: si algo falla, el hallazgo no
      // cambió, las acciones vuelven a su dependencia y se puede guardar otra vez
      if (cambiaDep && depNueva != null && pasarAcciones)
        for (const a of siguen) {
          pasadas.push(a);
          await planes.guardar('acc', { dependencia_id: depNueva }, a.id);
        }
      await planes.guardar('hall', o, h?.id ?? null, h?.updated_at);
      avisar(h ? 'Hallazgo actualizado' : 'Hallazgo agregado', 'ok');
      await refrescar();
      alCerrar();
    } catch (er) {
      const aviso = (er as Error).message;
      avisar(
        (await devolverAcciones(pasadas))
          ? aviso
          : `Algunas acciones pudieron quedar a nombre de ${nombreDep(depNueva)}: guarde otra vez para terminar el cambio. ${aviso}`,
        'error'
      );
      setOcupado(false);
      if (cambiaDep) await refrescar();
    }
  };
  return (
    <Modal
      abierto
      ancha
      titulo={h ? 'Editar hallazgo' : 'Agregar hallazgo'}
      alCerrar={alCerrar}
      pie={<Pie alCerrar={alCerrar} guardar={() => void guardar()} ocupado={ocupado} />}
    >
      <div className="row2">
        <Campo id="pmHNum" label="N.º o código del hallazgo *">
          <input id="pmHNum" value={numeroH} onChange={e => setNumero(e.target.value)} />
        </Campo>
        <Campo
          id="pmHCua"
          label="Cuantía del presunto detrimento (si es fiscal)"
          hint={textoSeGuardara(cuantia) || 'Punto para los miles y coma para los decimales: 300.000.000,50'}
        >
          <input
            id="pmHCua"
            inputMode="decimal"
            placeholder="0"
            value={cuantia}
            onChange={e => setCuantia(e.target.value)}
          />
        </Campo>
      </div>
      <Campo
        id="pmHDep"
        label={'Dependencia responsable' + (h ? '' : ' *')}
        hint={
          asigna
            ? 'Es la que escribe el análisis de causa y las acciones, y las envía a Control Interno'
            : h && puedeCompletarDependencia(h, rol)
              ? 'El hallazgo ya está validado y no tiene dependencia. Se completa aparte, con el botón «Asignar dependencia» del hallazgo.'
              : `No se puede cambiar: el hallazgo ya está ${h && estadoDe(h) === 'enviado' ? 'enviado a Control Interno' : 'validado'}. Se asigna mientras está en formulación o devuelto.`
        }
      >
        <select id="pmHDep" value={depId} disabled={!asigna} onChange={e => setDepId(e.target.value)}>
          <option value="">{h ? 'Sin dependencia asignada' : 'Seleccione…'}</option>
          {opcionesDep.map(x => (
            <option key={x.id} value={x.id}>
              {x.nombre}
            </option>
          ))}
        </select>
      </Campo>
      {h && depAntes == null && h.dependencia_texto && (
        <div className="hint">En el informe figura: {h.dependencia_texto}</div>
      )}
      {advertir && (
        <div className="pm-note y" role="status" style={{ marginBottom: 8 }}>
          <b>Antes de cambiar la dependencia:</b>
          {efectos.map(x => (
            <div key={x}>{x}</div>
          ))}
          {siguen.length > 0 && depNueva != null && (
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 6 }}>
              <input
                type="checkbox"
                style={{ width: 'auto', flex: 'none' }}
                checked={pasarAcciones}
                onChange={e => setPasarAcciones(e.target.checked)}
              />{' '}
              Pasar también las acciones a la nueva dependencia
            </label>
          )}
        </div>
      )}
      <Campo id="pmHDes" label="Descripción de la condición del hallazgo *">
        <textarea id="pmHDes" rows={4} value={descripcion} onChange={e => setDescripcion(e.target.value)} />
      </Campo>
      <div className="row2">
        <Campo id="pmHCau" label="Causa">
          <textarea id="pmHCau" rows={2} value={causa} onChange={e => setCausa(e.target.value)} />
        </Campo>
        <Campo id="pmHEfe" label="Efecto">
          <textarea id="pmHEfe" rows={2} value={efecto} onChange={e => setEfecto(e.target.value)} />
        </Campo>
      </div>
      <div className="field">
        <label>Connotación</label>
        <div className="pm-checks">
          {Object.entries(CONNOTACIONES).map(([k, v]) => (
            <label key={k}>
              <input
                type="checkbox"
                checked={conn.includes(k)}
                onChange={e => setConn(e.target.checked ? [...conn, k] : conn.filter(x => x !== k))}
              />{' '}
              {v}
            </label>
          ))}
        </div>
      </div>
      <Campo id="pmHMac" label="Macroproceso, criterio u otro">
        <input id="pmHMac" value={macro} onChange={e => setMacro(e.target.value)} />
      </Campo>
    </Modal>
  );
}

// ---------- completar la dependencia de un hallazgo validado (script 55) ----------
/** Guarda SOLO la dependencia que falta. Es definitivo: se confirma antes y se comprueba después que la base la guardó. */
export function VentanaCompletarDependencia({
  hallazgo,
  deps,
  rol,
  d,
  alCerrar
}: {
  hallazgo: Hallazgo;
  deps: readonly Dep[];
  rol: string;
  d: DatosPlanes;
  alCerrar: () => void;
}) {
  const { planes } = useDatos();
  const cliente = useQueryClient();
  const refrescar = useRefrescar();
  const avisar = useAvisos();
  const [elegida, setElegida] = useState('');
  const [ocupado, setOcupado] = useState(false);
  // Si la persona cierra esta ventana mientras se guarda y abre otra, al terminar no se le cierra la nueva
  const abierta = useRef(false);
  useEffect(() => {
    abierta.current = true;
    return () => {
      abierta.current = false;
    };
  }, []);
  // Lo que hay ahora, no lo que había al abrir: otra persona pudo completarla mientras tanto
  const h = d.hallazgos.find(x => x.id === hallazgo.id) ?? hallazgo;
  const conAcciones = d.acciones.some(a => a.hallazgo_id === h.id);
  const opciones = dependenciasParaCompletar(h, d.acciones, deps);
  // Si la base solo acepta una, se propone
  const nueva =
    opciones.find(x => String(x.id) === elegida) ?? (opciones.length === 1 ? opciones[0] : undefined);
  const puede = puedeCompletarDependencia(h, rol);
  const guardar = async () => {
    if (!nueva) return avisar('Elija la dependencia responsable del hallazgo', 'error');
    if (
      !window.confirm(
        `¿Asignar el hallazgo ${h.numero} a ${nueva.nombre}?\n\n«${textoCorto(h.descripcion, 120)}»\n\nEs definitivo: después nadie podrá cambiar la dependencia desde la aplicación.`
      )
    )
      return;
    setOcupado(true);
    let error = '';
    try {
      // Ningún otro campo: la base rechaza el guardado si cambia algo más
      await planes.guardar('hall', { dependencia_id: nueva.id }, h.id);
    } catch (er) {
      error = (er as Error).message;
    }
    // Se mira lo que quedó en la base: con la respuesta perdida pudo guardarse, y sin error pudo no guardarse
    await refrescar();
    const q = cliente.getQueryState<DatosPlanes>(['planes']);
    // Sin conexión, o si ya se pasó a otra pantalla, los planes no se vuelven a leer: siguen los de antes, por renovar
    const leido = q?.status === 'success' && !q.isInvalidated;
    const real = leido ? q.data?.hallazgos.find(x => x.id === h.id) : undefined;
    if (real && real.dependencia_id === nueva.id) {
      avisar(`Hallazgo ${h.numero} asignado a ${nueva.nombre}`, 'ok');
      if (abierta.current) alCerrar();
      return;
    }
    if (leido) avisar(error || 'La dependencia no quedó guardada. Intente de nuevo.', 'error');
    else {
      if (error) avisar(error, 'error');
      avisar(
        'No se pudo comprobar si la dependencia quedó guardada. Vuelva a cargar los planes y revise el hallazgo.',
        'error'
      );
    }
    setOcupado(false);
  };
  return (
    <Modal
      abierto
      titulo="Asignar dependencia responsable"
      alCerrar={alCerrar}
      pie={
        puede && deps.length && opciones.length ? (
          <Pie alCerrar={alCerrar} guardar={() => void guardar()} ocupado={ocupado} texto="Asignar" />
        ) : undefined
      }
    >
      <div className="pm-ctx">
        <small>Hallazgo {h.numero} · validado</small>
        <b>{textoCorto(h.descripcion, 160)}</b>
        {h.dependencia_texto && <div className="muted">En el informe figura: {h.dependencia_texto}</div>}
      </div>
      {!puede ? (
        <div className="pm-note b" role="status">
          Este hallazgo ya tiene dependencia responsable
          {h.dependencia_id != null && `: ${deps.find(x => x.id === h.dependencia_id)?.nombre ?? ''}`}. No hay
          nada por asignar.
        </div>
      ) : !deps.length ? (
        <div className="pm-note y" role="status">
          No se pudo cargar la lista de dependencias. Cierre esta ventana, actualice la página e intente de
          nuevo.
        </div>
      ) : !opciones.length ? (
        <div className="pm-note y" role="status">
          Las acciones de este hallazgo no tienen dependencia, y la del hallazgo debe ser la de alguna de
          ellas. Primero hay que asignar la de las acciones, y eso todavía no se hace desde la aplicación:
          pídalo a quien le da soporte.
        </div>
      ) : (
        <>
          <Campo
            id="pmDepCompletar"
            label="Dependencia responsable *"
            hint={
              !conAcciones
                ? 'El hallazgo no tiene acciones: elija la dependencia que responde por él. Desde ese momento verá el plan y este hallazgo.'
                : opciones.length === 1
                  ? 'Es la única que tiene acciones en este hallazgo.'
                  : 'Solo aparecen las que tienen acciones en este hallazgo.'
            }
          >
            <select
              id="pmDepCompletar"
              value={nueva ? String(nueva.id) : ''}
              disabled={ocupado}
              onChange={e => setElegida(e.target.value)}
            >
              {opciones.length > 1 && <option value="">Seleccione…</option>}
              {opciones.map(x => (
                <option key={x.id} value={x.id}>
                  {x.nombre}
                </option>
              ))}
            </select>
          </Campo>
          <div className="pm-note y">
            <b>Es definitivo.</b> Después de asignarla, nadie podrá cambiarla desde la aplicación. El resto
            del hallazgo y sus acciones quedan igual.
          </div>
        </>
      )}
    </Modal>
  );
}

// ---------- acción ----------
export function VentanaAccion({
  a,
  h,
  p,
  deps,
  d,
  alCerrar
}: {
  a: Accion | null;
  h: Hallazgo;
  p: Plan;
  deps: readonly Dep[];
  d: DatosPlanes;
  alCerrar: () => void;
}) {
  const { planes } = useDatos();
  const refrescar = useRefrescar();
  const avisar = useAvisos();
  const { ocupado, una } = useUnaVez();
  const [f, setF] = useState({
    accion: a?.accion ?? '',
    proposito: a?.proposito ?? '',
    actividad: a?.actividad ?? '',
    meta: a?.meta ?? '',
    unidad_medida: a?.unidad_medida ?? 'Porcentaje',
    cantidad: a?.cantidad == null ? '100' : numeroParaEditar(a.cantidad),
    fecha_inicio: a?.fecha_inicio ?? (p.fecha_suscripcion || fechaColombia(new Date())),
    fecha_fin: a?.fecha_fin ?? '',
    dependencia_id: String(a?.dependencia_id ?? h.dependencia_id ?? ''),
    responsable: a?.responsable ?? '',
    fuente_verificacion: a?.fuente_verificacion ?? '',
    lugar_verificacion: a?.lugar_verificacion ?? ''
  });
  const cambiar = (k: keyof typeof f) => (ev: { target: { value: string } }) =>
    setF({ ...f, [k]: ev.target.value });
  const activas = deps
    .filter(x => x.activo !== false)
    .slice()
    .sort((x, y) => x.nombre.localeCompare(y.nombre));
  const guardar = async () => {
    const o = {
      plan_id: h.plan_id,
      hallazgo_id: h.id,
      accion: txt(f.accion),
      proposito: txt(f.proposito),
      actividad: txt(f.actividad),
      meta: txt(f.meta),
      unidad_medida: txt(f.unidad_medida),
      cantidad: numeroEscrito(f.cantidad),
      fecha_inicio: txt(f.fecha_inicio),
      fecha_fin: txt(f.fecha_fin),
      dependencia_id: f.dependencia_id ? +f.dependencia_id : null,
      responsable: txt(f.responsable),
      fuente_verificacion: txt(f.fuente_verificacion),
      lugar_verificacion: txt(f.lugar_verificacion)
    };
    if (o.accion.length < 4) return avisar('Describe la acción', 'error');
    const avisos = problemasAccion(
      {
        ...(a ?? {}),
        ...o,
        id: a?.id ?? '',
        avance: a?.avance ?? 0,
        fecha_corte: a?.fecha_corte ?? null
      } as Accion,
      p
    );
    if (
      avisos.length &&
      !window.confirm('Revise la formulación:\n\n• ' + avisos.join('\n• ') + '\n\n¿Guardar de todas formas?')
    )
      return;
    const err = validarAccion(o);
    if (err) return avisar(err, 'error');
    if (
      p.fecha_suscripcion &&
      o.fecha_fin < p.fecha_suscripcion &&
      !window.confirm('La acción termina antes de la suscripción del plan. ¿Guardar de todas formas?')
    )
      return;
    if (
      a &&
      Number(a.avance) > o.cantidad &&
      !window.confirm('El avance validado supera la nueva cantidad de la meta. ¿Guardar de todas formas?')
    )
      return;
    const datos: Record<string, unknown> = { ...o };
    if (!a) datos.orden = d.acciones.filter(x => x.plan_id === h.plan_id).length + 1;
    try {
      await planes.guardar('acc', datos, a?.id ?? null, a?.updated_at);
      avisar(a ? 'Acción actualizada' : 'Acción agregada', 'ok');
      await refrescar();
      alCerrar();
    } catch (er) {
      avisar((er as Error).message, 'error');
    }
  };
  return (
    <Modal
      abierto
      ancha
      titulo={(a ? 'Editar acción' : 'Agregar acción') + ' · hallazgo ' + h.numero}
      alCerrar={alCerrar}
      pie={<Pie alCerrar={alCerrar} guardar={una(guardar)} ocupado={ocupado} />}
    >
      {!a && (
        <Sugerencias
          h={h}
          usar={x => {
            setF({
              ...f,
              accion: x.accion,
              meta: x.meta,
              unidad_medida: x.unidad,
              cantidad: numeroParaEditar(x.cantidad),
              fuente_verificacion: x.fuente,
              fecha_fin: masMeses(f.fecha_inicio || fechaColombia(new Date()), x.meses)
            });
            avisar('Sugerencia cargada: revise y ajuste antes de guardar', 'ok');
          }}
        />
      )}
      <Campo
        id="pmAAcc"
        label={(p.formato === 'F14_CGR' ? 'Acción de mejoramiento' : 'Acción correctiva') + ' *'}
      >
        <textarea id="pmAAcc" rows={2} value={f.accion} onChange={cambiar('accion')} />
      </Campo>
      {p.formato !== 'PM_01_CGSC' && (
        <div className="row2">
          <Campo id="pmAPro" label="Propósito de la acción de mejora">
            <textarea id="pmAPro" rows={2} value={f.proposito} onChange={cambiar('proposito')} />
          </Campo>
          <Campo id="pmAAct" label="Descripción de las actividades">
            <textarea id="pmAAct" rows={2} value={f.actividad} onChange={cambiar('actividad')} />
          </Campo>
        </div>
      )}
      <Campo id="pmAMeta" label="Meta">
        <input
          id="pmAMeta"
          placeholder="Ej.: 100% de los supervisores capacitados"
          value={f.meta}
          onChange={cambiar('meta')}
        />
      </Campo>
      <div className="row2">
        <Campo id="pmAUni" label="Unidad de medida *">
          <input id="pmAUni" list="pmUnis" value={f.unidad_medida} onChange={cambiar('unidad_medida')} />
          <datalist id="pmUnis">
            {['Porcentaje', 'Informes', 'Capacitaciones', 'Actas', 'Documentos', 'Procedimientos'].map(u => (
              <option key={u}>{u}</option>
            ))}
          </datalist>
        </Campo>
        <Campo
          id="pmACan"
          label="Cantidad de la meta *"
          hint={(textoSeGuardara(f.cantidad) || 'Escriba la cantidad') + ' · Con «Porcentaje», use 100'}
        >
          <input id="pmACan" inputMode="decimal" value={f.cantidad} onChange={cambiar('cantidad')} />
        </Campo>
      </div>
      <div className="row2">
        <Campo
          id="pmAFi"
          label="Fecha de inicio *"
          hint="PM_01 no tiene esta columna: por defecto es la fecha de suscripción"
        >
          <input id="pmAFi" type="date" value={f.fecha_inicio} onChange={cambiar('fecha_inicio')} />
        </Campo>
        <Campo id="pmAFf" label="Fecha de terminación *">
          <input id="pmAFf" type="date" value={f.fecha_fin} onChange={cambiar('fecha_fin')} />
        </Campo>
      </div>
      <div className="row2">
        <Campo id="pmADep" label="Dependencia responsable *">
          <select id="pmADep" value={f.dependencia_id} onChange={cambiar('dependencia_id')}>
            <option value="">Seleccione…</option>
            {activas.map(x => (
              <option key={x.id} value={x.id}>
                {x.nombre}
              </option>
            ))}
          </select>
        </Campo>
        <Campo id="pmARes" label="Responsable (nombre y cargo)">
          <input id="pmARes" value={f.responsable} onChange={cambiar('responsable')} />
        </Campo>
      </div>
      <div className="row2">
        <Campo id="pmAFue" label="Fuente de verificación">
          <input id="pmAFue" value={f.fuente_verificacion} onChange={cambiar('fuente_verificacion')} />
        </Campo>
        <Campo id="pmALug" label="Lugar de verificación">
          <input id="pmALug" value={f.lugar_verificacion} onChange={cambiar('lugar_verificacion')} />
        </Campo>
      </div>
    </Modal>
  );
}

// ---------- reportar avance ----------
export function VentanaAvance({ a, d, alCerrar }: { a: Accion; d: DatosPlanes; alCerrar: () => void }) {
  const { planes } = useDatos();
  const refrescar = useRefrescar();
  const avisar = useAvisos();
  const hoy = fechaColombia(new Date());
  const h = d.hallazgos.find(x => x.id === a.hallazgo_id);
  const u = ultimo(a, d.avances);
  const esPct = !!a.unidad_medida && llave(a.unidad_medida).startsWith('porcent');
  const [fecha, setFecha] = useState(hoy);
  const [cant, setCant] = useState('');
  const [desc, setDesc] = useState('');
  const [orfeo, setOrfeo] = useState('');
  const [archivo, setArchivo] = useState<File | null>(null);
  const { ocupado, una } = useUnaVez();
  const v = numeroEscrito(cant);
  const p = Number(a.cantidad) > 0 ? v / Number(a.cantidad) : 0;
  const enviar = async () => {
    const o = {
      fecha_corte: txt(fecha),
      cantidad: numeroEscrito(cant),
      descripcion: txt(desc),
      radicado_orfeo: txt(orfeo).replace(/\s+/g, '')
    };
    const cabecera = archivo
      ? String.fromCharCode(...new Uint8Array(await archivo.slice(0, 5).arrayBuffer()))
      : '';
    const err = validarAvance(
      o,
      archivo ? { nombre: archivo.name, tipo: archivo.type, tamano: archivo.size, cabecera } : null,
      hoy
    );
    if (err) return avisar(err, 'error');
    if (
      o.cantidad < Number(a.avance) &&
      !window.confirm('El avance acumulado es menor que el ya validado. ¿Enviarlo de todas formas?')
    )
      return;
    if (
      o.cantidad > Number(a.cantidad) &&
      !window.confirm('El avance supera la cantidad de la meta. ¿Enviarlo de todas formas?')
    )
      return;
    try {
      await planes.reportar(a, o, archivo);
      // H3-A: un avance siempre lo valida otra persona (Control Interno); ya no existe «validar de inmediato»
      avisar('Avance enviado. Queda pendiente de validación por Control Interno.', 'ok');
      await refrescar();
      alCerrar();
    } catch (er) {
      avisar((er as Error).message, 'error');
    }
  };
  return (
    <Modal
      abierto
      ancha
      titulo="Reportar avance"
      alCerrar={alCerrar}
      pie={
        <Pie
          alCerrar={alCerrar}
          guardar={una(enviar)}
          ocupado={ocupado}
          texto={ocupado ? 'Enviando…' : 'Enviar avance'}
          icono={ocupado ? 'fa-spinner fa-spin' : 'fa-paper-plane'}
        />
      }
    >
      <div className="pm-ctx">
        <small>Hallazgo {h?.numero ?? ''}</small>
        <b>{a.accion}</b>
        <div className="muted">
          Meta: {metaTxt(a)} · termina el {formatoCorto(a.fecha_fin)}
        </div>
        <div className="muted">
          Avance validado actual: <b>{numTxt(a.avance)}</b> ({pctTxt(pct(a))})
          {a.fecha_corte ? ' con corte ' + formatoCorto(a.fecha_corte) : ''}
        </div>
      </div>
      {u && u.estado === 'devuelto' && (
        <div className="pm-note r" style={{ margin: '10px 0' }}>
          <Icono nombre="fa-rotate-left" /> El último reporte fue devuelto: {u.observacion}
        </div>
      )}
      <div className="row2">
        <Campo id="pmVFc" label="Fecha de corte *">
          <input id="pmVFc" type="date" max={hoy} value={fecha} onChange={e => setFecha(e.target.value)} />
        </Campo>
        <Campo
          id="pmVCan"
          label={`Avance acumulado a la fecha de corte * (${esPct ? '0 a 100' : 'de ' + numTxt(a.cantidad) + ' ' + (a.unidad_medida ?? '')})`}
          hint={
            <span id="pmVPct">
              {isNaN(v) ? (
                cant.trim() ? (
                  textoSeGuardara(cant)
                ) : (
                  'Escribe el total logrado hasta la fecha, no solo lo de este periodo'
                )
              ) : (
                <>
                  {textoSeGuardara(cant)} · Equivale a <b>{pctTxt(Math.min(1, p))}</b> de la meta
                  {p > 1 ? ' (supera la meta; para los indicadores cuenta como 100%)' : ''}
                  {v < Number(a.avance) ? (
                    <>
                      {' · '}
                      <span style={{ color: 'var(--redink)' }}>es menor que el avance ya validado</span>
                    </>
                  ) : null}
                </>
              )}
            </span>
          }
        >
          <input
            id="pmVCan"
            inputMode="decimal"
            autoComplete="off"
            value={cant}
            onChange={e => setCant(e.target.value)}
          />
        </Campo>
      </div>
      <Campo
        id="pmVDes"
        label="Descripción del avance de la acción *"
        hint="Qué se hizo, con qué evidencia y dónde se puede verificar"
      >
        <textarea id="pmVDes" rows={4} value={desc} onChange={e => setDesc(e.target.value)} />
      </Campo>
      <div className="row2">
        <Campo id="pmVOrf" label="Radicado ORFEO del soporte">
          <input
            id="pmVOrf"
            inputMode="numeric"
            placeholder="Ej.: 202641320100012345"
            value={orfeo}
            onChange={e => setOrfeo(e.target.value)}
          />
        </Campo>
        <Campo id="pmVPdf" label="Soporte en PDF (máx. 10 MB)">
          <input
            id="pmVPdf"
            type="file"
            accept="application/pdf,.pdf"
            onChange={e => setArchivo(e.target.files?.[0] ?? null)}
          />
        </Campo>
      </div>
      <div className="hint" style={{ marginTop: -6 }}>
        Adjunte el PDF del soporte o indique el radicado ORFEO donde reposa: al menos uno de los dos es
        obligatorio.
      </div>
    </Modal>
  );
}

// ---------- revisar avance ----------
export function VentanaRevision({
  v,
  d,
  dep,
  demo = false,
  alCerrar
}: {
  v: Avance;
  d: DatosPlanes;
  dep: (id: number | null) => string;
  demo?: boolean;
  alCerrar: () => void;
}) {
  const { planes } = useDatos();
  const refrescar = useRefrescar();
  const avisar = useAvisos();
  const { ocupado, una } = useUnaVez();
  const a = d.acciones.find(x => x.id === v.accion_id);
  const h = d.hallazgos.find(x => x.id === a?.hallazgo_id);
  const [obs, setObs] = useState('');
  const decidir = async (estado: 'validado' | 'devuelto') => {
    const err = validarDevolucion(estado, obs);
    if (err) return avisar(err, 'error');
    try {
      await planes.revisar(v.id, estado, txt(obs));
      avisar(
        estado === 'validado'
          ? 'Avance validado: el indicador de la acción quedó actualizado'
          : 'Avance devuelto a la dependencia',
        'ok'
      );
      await refrescar();
      alCerrar();
    } catch (er) {
      avisar((er as Error).message, 'error');
    }
  };
  if (!a) return null;
  return (
    <Modal
      abierto
      ancha
      titulo="Revisar avance reportado"
      alCerrar={alCerrar}
      pie={
        <>
          <button type="button" className="btn" onClick={alCerrar}>
            Cancelar
          </button>
          <button
            type="button"
            className="btn danger"
            disabled={ocupado}
            onClick={una(() => decidir('devuelto'))}
          >
            <Icono nombre="fa-rotate-left" /> Devolver
          </button>
          <button
            type="button"
            className="btn primary"
            disabled={ocupado}
            onClick={una(() => decidir('validado'))}
          >
            <Icono nombre="fa-check" /> Validar
          </button>
        </>
      }
    >
      <div className="pm-ctx">
        <small>
          Hallazgo {h?.numero ?? ''} · {dep(a.dependencia_id)}
        </small>
        <b>{a.accion}</b>
        <div className="muted">
          Meta: {metaTxt(a)} · termina el {formatoCorto(a.fecha_fin)}
        </div>
      </div>
      <div className="pm-info" style={{ margin: '12px 0' }}>
        <div>
          <small>Fecha de corte</small>
          <span>{formatoCorto(v.fecha_corte)}</span>
        </div>
        <div>
          <small>Avance acumulado</small>
          <span>
            {numTxt(v.cantidad)} · {pctTxt(pct(a, v.cantidad))}
          </span>
        </div>
        <div>
          <small>Avance validado anterior</small>
          <span>
            {numTxt(a.avance)} · {pctTxt(pct(a))}
          </span>
        </div>
        <div>
          <small>Reportado por</small>
          <span>
            {v.reportado_email || '—'} · {formatoFechaHora(v.created_at)}
          </span>
        </div>
      </div>
      <div className="field">
        <label>Descripción del avance</label>
        <div className="pm-quote">{v.descripcion}</div>
      </div>
      <div className="field">
        <label>Soporte</label>
        <div>
          {v.soporte_path ? textoCorto(v.soporte_path, 40) : ''}
          {v.soporte_path && !demo && (
            <>
              {' '}
              <BotonVerPdf path={v.soporte_path} />
            </>
          )}
          {v.radicado_orfeo ? ' · ORFEO ' + v.radicado_orfeo : ''}
          {!v.soporte_path && !v.radicado_orfeo ? '—' : ''}
          {v.soporte_hash && (
            <div className="muted mono" style={{ fontSize: '.7rem', marginTop: 4 }}>
              SHA-256 {v.soporte_hash}
            </div>
          )}
        </div>
      </div>
      <Campo
        id="pmRObs"
        label="Observación de la revisión"
        hint="Obligatoria si devuelve el avance: la dependencia la verá para corregir"
      >
        <textarea id="pmRObs" rows={3} value={obs} onChange={e => setObs(e.target.value)} />
      </Campo>
    </Modal>
  );
}

// ---------- calificar (CGSC) ----------
export function VentanaCalificacion({
  a,
  p,
  d,
  fev,
  alCerrar
}: {
  a: Accion;
  p: Plan | undefined;
  d: DatosPlanes;
  fev: string;
  alCerrar: () => void;
}) {
  const { planes } = useDatos();
  const refrescar = useRefrescar();
  const avisar = useAvisos();
  const r = calificacionAccion(a, fev, d.avances);
  const ri =
    resolucionInfo(p ?? null) ?? (RESOLUCIONES['24.003'] as NonNullable<ReturnType<typeof resolucionInfo>>);
  const [c, setC] = useState(a.cal_cumplimiento == null ? '' : String(a.cal_cumplimiento));
  const [e, setE] = useState(a.cal_efectividad == null ? '' : String(a.cal_efectividad));
  const { ocupado, una } = useUnaVez();
  const guardar = async () => {
    const val = (x: string) => (x === '' ? null : +x);
    try {
      await planes.guardar('acc', { cal_cumplimiento: val(c), cal_efectividad: val(e) }, a.id);
      avisar('Calificación guardada', 'ok');
      await refrescar();
      alCerrar();
    } catch (er) {
      avisar((er as Error).message, 'error');
    }
  };
  return (
    <Modal
      abierto
      titulo="Calificar acción · metodología CGSC"
      alCerrar={alCerrar}
      pie={<Pie alCerrar={alCerrar} guardar={una(guardar)} ocupado={ocupado} />}
    >
      <div className="muted" style={{ marginBottom: 10 }}>
        {textoCorto(a.accion, 160)}
      </div>
      <div className="row2">
        <Campo id="pmCalC" label="Cumplimiento (20 %)" hint="Se cumplió la meta en el plazo">
          <select id="pmCalC" value={c} onChange={ev => setC(ev.target.value)}>
            <option value="">
              Automático
              {r.sug != null ? ` (sugerido: ${r.sug} · ${TEXTO_CALIFICACION[r.sug]})` : ' (aún en término)'}
            </option>
            {ri.escala.map(x => (
              <option key={x} value={x}>
                {x} · {TEXTO_CALIFICACION[x]}
              </option>
            ))}
          </select>
        </Campo>
        <Campo id="pmCalE" label="Efectividad (80 %)" hint="La acción eliminó la causa del hallazgo">
          <select id="pmCalE" value={e} onChange={ev => setE(ev.target.value)}>
            <option value="">Sin calificar</option>
            {ri.escala.map(x => (
              <option key={x} value={x}>
                {x} · {TEXTO_CALIFICACION[x]}
              </option>
            ))}
          </select>
        </Campo>
      </div>
      <div className="pm-note b" style={{ marginTop: 4 }}>
        {ri.nombre}, artículo 12:{' '}
        {ri.escala.length === 2
          ? 'cada acción se califica con dos (2) si cumple o cero (0) si no cumple.'
          : 'cero (0) no cumple, uno (1) cumple parcialmente y dos (2) sí cumple. El uno (1) solo aplica a acciones a las que se les fijaron metas parciales.'}
      </div>
      <div className="hint">
        El estado de la acción queda «Cerrada (C)» cuando cumplimiento y efectividad son 2; si no, «Abierta
        (A)», como en el formato de la Contraloría.
      </div>
    </Modal>
  );
}

// ---------- observación de Control Interno ----------
export function VentanaObservacion({ a, alCerrar }: { a: Accion; alCerrar: () => void }) {
  const { planes } = useDatos();
  const refrescar = useRefrescar();
  const avisar = useAvisos();
  const [t, setT] = useState(a.obs_ci ?? '');
  const { ocupado, una } = useUnaVez();
  const guardar = async (modo?: 'quitar') => {
    const o =
      modo === 'quitar'
        ? { obs_ci: '', obs_ci_estado: '', obs_ci_at: null }
        : { obs_ci: txt(t), obs_ci_estado: 'pendiente', obs_ci_at: new Date().toISOString() };
    if (!modo && String(o.obs_ci).length < 4) return avisar('Escriba la observación', 'error');
    try {
      await planes.guardar('acc', o, a.id);
      avisar(modo === 'quitar' ? 'Observación quitada' : 'Observación registrada', 'ok');
      await refrescar();
      alCerrar();
    } catch (er) {
      avisar((er as Error).message, 'error');
    }
  };
  return (
    <Modal
      abierto
      titulo="Observación de Control Interno"
      alCerrar={alCerrar}
      pie={
        <>
          {a.obs_ci && (
            <button
              type="button"
              className="btn"
              style={{ marginRight: 'auto' }}
              disabled={ocupado}
              onClick={una(() => guardar('quitar'))}
            >
              <Icono nombre="fa-eraser" /> Quitar
            </button>
          )}
          <button type="button" className="btn" onClick={alCerrar}>
            Cancelar
          </button>
          <button type="button" className="btn primary" disabled={ocupado} onClick={una(() => guardar())}>
            <Icono nombre="fa-floppy-disk" /> Guardar como pendiente
          </button>
        </>
      }
    >
      <div className="muted" style={{ marginBottom: 10 }}>
        {textoCorto(a.accion, 160)}
      </div>
      <Campo
        id="pmObsT"
        label="Observación a la formulación *"
        hint="Por ejemplo: ajustar la redacción, la meta no es medible, el plazo supera seis meses"
      >
        <textarea id="pmObsT" rows={4} value={t} onChange={e => setT(e.target.value)} />
      </Campo>
    </Modal>
  );
}

/** Marca atendida la observación de Control Interno (pmObsGuardar con modo "atendida"). */
export function useMarcarAtendida() {
  const { planes } = useDatos();
  const refrescar = useRefrescar();
  const avisar = useAvisos();
  return async (a: Accion) => {
    try {
      await planes.guardar('acc', { obs_ci_estado: 'atendida', obs_ci_at: new Date().toISOString() }, a.id);
      avisar('Observación marcada como atendida', 'ok');
      await refrescar();
    } catch (er) {
      avisar((er as Error).message, 'error');
    }
  };
}

/** pmSugHtml: sugerencias según la causa del hallazgo (solo al agregar una acción). */
function Sugerencias({ h, usar }: { h: Hallazgo; usar: (x: AccionSugerida) => void }) {
  return (
    <div className="pm-sug">
      <div className="pm-sug-h">
        <Icono nombre="fa-lightbulb" /> Sugerencias según la causa del hallazgo{' '}
        <span className="muted">(un punto de partida: ajústelas a su caso)</span>
      </div>
      {sugerencias(h).map(g => (
        <div className="pm-sug-g" key={g.id}>
          <b>{g.tema}</b>
          {g.acciones.map(x => (
            <div className="pm-sug-a" key={x.accion}>
              <span>
                {x.accion}
                <span className="muted">
                  {' '}
                  · Meta: {x.meta} · Plazo: {x.meses} meses
                </span>
              </span>
              <button type="button" className="btn sm" onClick={() => usar(x)}>
                Usar
              </button>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
