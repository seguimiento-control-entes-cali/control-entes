// Abrir en otra pestaña un enlace que tarda en llegar (sin reglas de negocio).
//
// Los navegadores solo dejan abrir una pestaña poco después del clic (Chrome y Edge unos 5 s; Safari de iPhone casi
// nada). Si la pestaña se pide DESPUÉS de esperar a la red, con red lenta se bloquea sin aviso (con `noopener`,
// `window.open` devuelve `null` y no se puede detectar). Por eso la pestaña se abre EN EL MISMO CLIC, vacía y sin
// acceso a esta página (`opener = null`), y se le pone la dirección cuando llega. Si el enlace falla, la pestaña vacía
// se cierra y el error sigue hacia quien llamó (para avisarlo). Si el navegador no dio la pestaña, se intenta como
// antes. Es la corrección V-2 de la validación del PR #254 («Ver PDF» de planes), compartida con «Ver soporte».
//
// Importante: llamar a esta función directamente dentro del manejador del clic, sin esperar nada antes.
export async function abrirEnlaceEnPestana(obtenerEnlace: () => Promise<string>): Promise<void> {
  const pestana = window.open('', '_blank');
  if (pestana) pestana.opener = null;
  let url: string;
  try {
    url = await obtenerEnlace();
  } catch (e) {
    pestana?.close();
    throw e;
  }
  if (pestana && !pestana.closed) pestana.location.href = url;
  else window.open(url, '_blank', 'noopener');
}
