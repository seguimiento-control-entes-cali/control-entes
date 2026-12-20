// Ventana con el texto completo del aviso de privacidad (dominio/aviso-privacidad.ts). El texto viene con la app: se lee
// aunque no haya conexión. La abren la pantalla de ingreso y «Mi cuenta y seguridad».
import type { AvisoPrivacidad } from '../../dominio/aviso-privacidad';
import { Modal } from '../../shared/ui';

export function VentanaAvisoPrivacidad({
  aviso,
  alCerrar
}: {
  aviso: AvisoPrivacidad;
  alCerrar: () => void;
}) {
  return (
    <Modal abierto ancha titulo={aviso.titulo + ' · Control de Entes'} alCerrar={alCerrar}>
      {aviso.secciones.map(s => (
        <p key={s.titulo} style={{ margin: '0 0 12px', lineHeight: 1.55, overflowWrap: 'anywhere' }}>
          <b>{s.titulo}.</b>{' '}
          {s.partes.map((p, i) =>
            typeof p === 'string' ? (
              p
            ) : p.url.startsWith('mailto:') ? (
              <a key={i} href={p.url}>
                {p.texto}
              </a>
            ) : (
              <a key={i} href={p.url} target="_blank" rel="noopener noreferrer">
                {p.texto}
              </a>
            )
          )}
        </p>
      ))}
      <p className="hint" style={{ margin: 0 }}>
        {aviso.titulo} · {aviso.version}
      </p>
    </Modal>
  );
}
