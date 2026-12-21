// «Ver PDF» del soporte de un avance (pmSoporte de la 2.x, src/js/19-planes-de-mejoramiento.js, con openPdf de
// 18-acciones.js): pide un enlace temporal del depósito «soportes» por el mismo contrato que usan los requerimientos
// (urlSoporte, que deja anotada la descarga) y lo abre en otra pestaña. Así Control Interno puede revisar el soporte
// antes de validar o devolver el avance.
//
// Ventana emergente (validación del PR #254): el enlace tarda dos viajes a la red (registrar la descarga y firmar la
// dirección). Los navegadores solo dejan abrir una pestaña poco después del clic (Chrome y Edge unos 5 s; Safari de
// iPhone casi nada), así que la pestaña se abre EN EL MISMO CLIC, vacía, y se le pone la dirección cuando llega. Si el
// enlace falla, la pestaña vacía se cierra. Si el navegador no dio la pestaña, se intenta como antes (como la 2.x).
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
    const pestana = window.open('', '_blank');
    if (pestana) pestana.opener = null;
    try {
      const url = await requerimientos.urlSoporte(path);
      if (pestana && !pestana.closed) pestana.location.href = url;
      else window.open(url, '_blank', 'noopener');
    } catch (e) {
      pestana?.close();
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
