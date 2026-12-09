// Exportar el plan en el formato de la contraloría (2.x: pmExportModal, pmAvisoFaltantes y pmDoExport de
// src/js/19-planes-de-mejoramiento.js). Mismo HTML y clases (field, warn-card, hint). La copia en el
// archivo documental se guarda solo con el script 20 y para quien edita (igual que la 2.x).
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { fechaColombia, formatoCorto } from '../../dominio/fechas';
import { fechaPlan, type Accion, type DatosPlanes, type Plan } from '../../dominio/planes';
import {
  avisosPM01,
  faltantesExport,
  firmasPM01,
  hojaAvanceSemestral,
  hojaPM01,
  hojasF14,
  nombreF14,
  nombreSIA
} from '../../dominio/planes-exportar';
import { llenarPlantillaPM01 } from '../../dominio/plantilla-cgsc';
import plantillaPM01Url from '../../../plantillas/FORMATO_202001_PM_CGSC_base.xlsx?url';
import { Icono, Modal, useAvisos } from '../../shared/ui';
import { cargarSheetJS } from '../configuracion/leer-excel';
import { useCopiaDocumento } from './Memoria';

const corto = (t: string) => (t.length > 70 ? t.slice(0, 70) + '…' : t);

/** Aviso cuando no se puede cargar la plantilla oficial: sin ella no se descarga nada (corrección 5 del dictamen). */
export const SIN_PLANTILLA = 'No se pudo cargar el formato oficial; vuelva a intentarlo con conexión';
/** Plantilla oficial del Formato PM_01 CGSC (bytes); null si no se pudo cargar (sin conexión). */
async function plantillaOficial(): Promise<Uint8Array | null> {
  try {
    const r = await fetch(plantillaPM01Url);
    if (!r.ok) return null;
    return new Uint8Array(await r.arrayBuffer());
  } catch {
    return null;
  }
}
/** Descarga un .xlsx en el navegador. */
function bajar(bin: ArrayBuffer, nombre: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(
    new Blob([bin], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
  );
  a.download = nombre;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

export function VentanaExportar({
  p,
  d,
  dep,
  usuario,
  corteInicial,
  edita,
  completar,
  alCerrar
}: {
  p: Plan;
  d: DatosPlanes;
  dep: (id: number | null | undefined) => string;
  usuario: string;
  corteInicial: string;
  edita: boolean;
  completar: (a: Accion) => void;
  alCerrar: () => void;
}) {
  const avisar = useAvisos();
  const [fmt, setFmt] = useState(p.formato === 'F14_CGR' ? 'F14_CGR' : 'PM_01_CGSC');
  const [corte, setCorte] = useState(corteInicial);
  const [ocupado, setOcupado] = useState(false);
  const [archivar, setArchivar] = useState(true);
  const copia = useCopiaDocumento();
  const cliente = useQueryClient();
  const f = faltantesExport(p, d);
  const avisosFormato = fmt === 'F14_CGR' ? [] : avisosPM01(p);
  const descargar = async () => {
    if (!fechaPlan(corte)) return avisar('Indica la fecha de corte', 'error');
    setOcupado(true);
    try {
      const X = await cargarSheetJS();
      const ctx = { d, dep, usuario, v19: d.v19 !== false };
      let bin: ArrayBuffer;
      if (fmt === 'F14_CGR') {
        const wb = X.utils.book_new();
        const [w1, w2] = hojasF14(X, p, corte, ctx);
        X.utils.book_append_sheet(wb, w1, 'Informe Plan de mejoramiento ');
        X.utils.book_append_sheet(wb, w2, 'Avance Plan de Mejoramiento');
        bin = X.write(wb, { type: 'array', bookType: 'xlsx', compression: true }) as ArrayBuffer;
      } else {
        // PM_01 (formulación) e informe semestral: SIEMPRE sobre la plantilla oficial (mismo diseño, listas, hojas
        // LISTA y PM_02 ocultas y el bloque oficial de firmas). Sin la plantilla no se descarga un libro sin diseño.
        const base = await plantillaOficial();
        if (!base) {
          avisar(SIN_PLANTILLA, 'error');
          return;
        }
        const ws =
          fmt === 'PM_01_AVANCE' ? hojaAvanceSemestral(X, p, corte, ctx) : hojaPM01(X, p, corte, ctx);
        bin = llenarPlantillaPM01(X, base, ws, firmasPM01(p)).slice().buffer as ArrayBuffer;
      }
      // CGSC: nombre exigido por el SIA Contralorías (manual «Subida de planes de mejoramiento»)
      const nom =
        fmt === 'F14_CGR'
          ? nombreF14(p, corte)
          : nombreSIA(p, fechaColombia(new Date()), {
              avance: fmt === 'PM_01_AVANCE',
              corte: fmt === 'PM_01_AVANCE' ? corte : null
            });
      bajar(bin, nom);
      if (d.v20 && edita && archivar) {
        await copia(
          { name: nom, size: bin.byteLength, arrayBuffer: () => Promise.resolve(bin) },
          {
            plan_id: p.id,
            tipo: fmt === 'PM_01_AVANCE' ? 'informe_avance' : 'formato_exportado',
            observaciones: 'Exportado con corte ' + formatoCorto(corte)
          },
          d.v20
        );
        await cliente.invalidateQueries({ queryKey: ['planes'] });
      }
      alCerrar();
      avisar('Formato descargado: ' + nom, 'ok');
    } catch (e) {
      avisar((e as Error).message, 'error');
    } finally {
      setOcupado(false);
    }
  };
  return (
    <Modal
      abierto
      titulo="Exportar en el formato de la contraloría"
      alCerrar={alCerrar}
      pie={
        <>
          <button type="button" className="btn" onClick={alCerrar}>
            Cancelar
          </button>
          <button type="button" className="btn primary" disabled={ocupado} onClick={() => void descargar()}>
            <Icono nombre="fa-download" /> Descargar Excel
          </button>
        </>
      }
    >
      <div className="field">
        <label htmlFor="pmEFmt">Formato</label>
        <select id="pmEFmt" value={fmt} onChange={e => setFmt(e.target.value)}>
          <option value="PM_01_CGSC">PM_01 CGSC · formulación y avance (Contraloría de Cali)</option>
          {p.formato === 'PM_01_CGSC' && (
            <option value="PM_01_AVANCE">
              PM_01 CGSC · informe semestral de avance (art. 11: columnas 16, 17 y 18)
            </option>
          )}
          <option value="F14_CGR">Hoja de trabajo para SIRECI (F14/F14.1)</option>
        </select>
      </div>
      {fmt === 'F14_CGR' && (
        <div className="card warn-card" id="pmENotaCgr" style={{ margin: '8px 0', padding: '10px 12px' }}>
          <b>
            <Icono nombre="fa-circle-info" /> No es el formato oficial de la CGR.
          </b>{' '}
          El plan se registra en SIRECI (REG-ORG-0073 de 2026). Este archivo es una hoja de trabajo para
          preparar lo que se digita allí; no se firma.
        </div>
      )}
      {avisosFormato.length > 0 && (
        <div className="card warn-card" id="pmEAvisoLista" style={{ margin: '8px 0', padding: '10px 12px' }}>
          <b>
            <Icono nombre="fa-triangle-exclamation" /> Revise el plan antes de firmarlo.
          </b>
          <ul style={{ margin: '6px 0 4px 18px' }}>
            {avisosFormato.map(t => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        </div>
      )}
      <div className="field">
        <label htmlFor="pmECorte">Fecha de corte / evaluación</label>
        <input id="pmECorte" type="date" value={corte} onChange={e => setCorte(e.target.value)} />
        <div className="hint">
          Se toma el último avance VALIDADO hasta esta fecha. Los avances por validar no se incluyen.
        </div>
      </div>
      {d.v20 && edita && (
        <label className="chk" style={{ margin: '6px 0' }}>
          <input type="checkbox" checked={archivar} onChange={e => setArchivar(e.target.checked)} /> Guardar
          una copia en el archivo documental del plan
        </label>
      )}
      {(f.plan.length > 0 || f.acciones.length > 0) && (
        <div className="card warn-card" id="pmEAviso" style={{ margin: '8px 0', padding: '10px 12px' }}>
          <b>
            <Icono nombre="fa-triangle-exclamation" /> Hay datos incompletos.
          </b>{' '}
          Puede exportar igual: lo que falta queda como celda vacía.
          <ul style={{ margin: '6px 0 4px 18px' }}>
            {f.plan.map(t => (
              <li key={t}>Plan: sin {t}</li>
            ))}
            {f.acciones.map(a => {
              const t = [
                a.faltan.length ? 'falta ' + a.faltan.join(', ') : '',
                a.cero ? 'cantidad 0: en el F14 el porcentaje de avance mostrará #DIV/0!' : ''
              ]
                .filter(Boolean)
                .join(' · ');
              const acc = d.acciones.find(x => x.id === a.id);
              return (
                <li key={a.id}>
                  Hallazgo {a.hallazgo} · «{corto(a.accion)}»: {t}
                  {edita && acc && (
                    <>
                      {' '}
                      <button type="button" className="btn sm" onClick={() => completar(acc)}>
                        Completar
                      </button>
                    </>
                  )}
                </li>
              );
            })}
          </ul>
          <div className="hint">
            El F14 usa la fecha de suscripción, las fechas de inicio y de terminación y la cantidad; PM_01 y
            PM_02 usan la fecha de terminación.
          </div>
        </div>
      )}
      <div className="hint">
        Para la CGSC, el archivo sale en el formato oficial PM_01 y se nombra como lo exige el SIA
        Contralorías (FORMATO_202001_PM_CGSC_…); lo firman el representante legal y el ordenador del gasto de
        la dependencia. Para el informe semestral use como corte el 30 de junio o el 31 de diciembre. La hoja
        de trabajo de la CGR trae los cálculos del Formulario 14.1 como fórmulas de Excel. Revise el archivo
        antes de firmarlo o cargarlo en el aplicativo de la contraloría.
      </div>
    </Modal>
  );
}
