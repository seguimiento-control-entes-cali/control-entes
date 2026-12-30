// «Conectar con ORFEO» (script 71; pedido de Erika del 30-dic-2026). La aplicación NO se conecta a ORFEO: el botón deja
// una SOLICITUD en la base (solicitar_revision_orfeo) y la atiende el asistente en el equipo de la administradora, con la
// cuenta de ORFEO abierta en el navegador: revisa los requerimientos abiertos, cierra con el radicado de respuesta
// («Cerrar con ORFEO», 70) y deja la solicitud terminada con el resultado. Aquí solo se describe la solicitud y su texto.
import type { Rol } from './roles';

export type EstadoSolicitudOrfeo = 'pendiente' | 'en_curso' | 'terminada' | 'fallida';

/** Una fila de public.orfeo_solicitudes (mismos nombres que la base). */
export interface SolicitudOrfeo {
  id: number;
  pedido_por: string | null;
  pedido_por_email: string;
  rol: string;
  pedido_at: string;
  estado: EstadoSolicitudOrfeo;
  iniciada_at: string | null;
  terminada_at: string | null;
  revisados: number | null;
  cerrados: number | null;
  nota: string | null;
}

/** Respuesta de solicitar_revision_orfeo: la solicitud y si se creó ahora (false = ya había una en cola o en curso). */
export interface SolicitudOrfeoPedida extends SolicitudOrfeo {
  nueva: boolean;
}

/** Quién ve y usa el botón: el Super administrador y Control Interno. Lo decide la base; aquí solo se muestra. */
export const PUEDEN_CONECTAR_ORFEO: readonly Rol[] = ['admin', 'control_interno'];

/** Texto corto del estado para la tarjeta del Centro de mando. */
export function textoEstadoSolicitud(s: SolicitudOrfeo): string {
  switch (s.estado) {
    case 'pendiente':
      return 'En cola';
    case 'en_curso':
      return 'Revisando';
    case 'terminada':
      return `Listo: ${s.revisados ?? 0} revisados, ${s.cerrados ?? 0} cerrados`;
    case 'fallida':
      return `No se pudo${s.nota ? ': ' + s.nota : ''}`;
  }
}

/** true mientras la solicitud espera o se atiende (el botón no pide otra). */
export function solicitudActiva(s: SolicitudOrfeo | null | undefined): boolean {
  return !!s && (s.estado === 'pendiente' || s.estado === 'en_curso');
}
