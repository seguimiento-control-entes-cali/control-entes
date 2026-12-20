// «Ver PDF» del soporte de un avance (pmSoporte de la 2.x, src/js/19-planes-de-mejoramiento.js, con openPdf de
// 18-acciones.js): pide un enlace temporal del depósito «soportes» por el mismo contrato que usan los requerimientos
// (urlSoporte, que deja anotada la descarga) y lo abre en otra pestaña. Así Control Interno puede revisar el soporte
// antes de validar o devolver el avance.
import { useState } from 'react';
import { Icono, useAvisos } from '../../shared/ui';
import { useDatos } from '../sesion/contexto';

export function BotonVerPdf({ path, titulo }: { path: string; titulo?: string }) {
  const { requerimientos } = useDatos();
  const avisar = useAvisos();
  const [ocupado, setOcupado] = useState(false);
  const ver = async () => {
    if (ocupado) return;
    setOcupado(true);
    try {
      window.open(await requerimientos.urlSoporte(path), '_blank', 'noopener');
    } catch (e) {
      avisar((e as Error).message, 'error');
    } finally {
      setOcupado(false);
    }
  };
  return (
    <button
      type="button"
      className="btn sm"
      disabled={ocupado}
      title={titulo || 'Abrir el PDF de soporte'}
      onClick={() => void ver()}
    >
      <Icono nombre="fa-file-pdf" /> {ocupado ? 'Abriendo…' : 'Ver PDF'}
    </button>
  );
}
