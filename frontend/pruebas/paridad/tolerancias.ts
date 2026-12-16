// B-51: lo ÚNICO que se acepta distinto entre los dos caminos, con su motivo (docs/backend/B51_PARIDAD.md §4 y §5). Cada
// regla dice la operación, el tipo de diferencia y lo que debe responder cada camino; si algo cambia, deja de aplicar y
// la comparación falla. Lo que no esté aquí hace fallar la comparación. Además, los casos EXACTOS (operación, detalle y
// perfil) que cubre cada regla están en aceptadas.json: un caso de más o de menos también falla.
import { SOLO_API, SOLO_DIRECTO } from './comparar';
import type { Resultado } from './ejecutar';

/**
 * `tolerada`: no le quita nada al usuario ni cambia un dato.
 * `directo`: el defecto es del camino de hoy (directo a Supabase) y el backend lo hace bien.
 * `abierta`: diferencia REAL que espera una decisión o un cambio antes de encender el grupo.
 */
export type Clase = 'tolerada' | 'directo' | 'abierta';
export interface Regla {
  id: string;
  clase: Clase;
  /** módulo.método (y opcionalmente el detalle y el perfil) a los que aplica. */
  operacion: RegExp;
  detalle?: RegExp;
  perfil?: RegExp;
  /** Qué resultado de la comparación explica. */
  resultado: Resultado | readonly Resultado[];
  /** Lo que debe decir cada camino. */
  directo?: RegExp;
  api?: RegExp;
  /** La ruta y el motivo de CADA diferencia deben cumplirlas. */
  ruta?: RegExp;
  porque?: RegExp;
  /** Lo que deben cumplir los dos valores de CADA diferencia. */
  valores?: (directo: unknown, api: unknown) => boolean;
  motivo: string;
}

const solo = (...textos: string[]) =>
  new RegExp('^(' + textos.map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')$');
/** Lo que responde el backend cuando el permiso se niega en la ruta (core/permisos.py), antes de tocar la base. */
const SIN_PERMISO = solo(
  '[sin_permiso] Su rol no tiene permiso para esta operación.',
  '[sin_permiso] La sesión no tiene rol efectivo: falta la verificación en dos pasos.',
  '[cuenta_inactiva] La cuenta está inactiva.'
);
/** Lo que dice el backend cuando el registro no existe o la RLS no lo deja ver (404, sin revelar cuál de las dos). */
const NO_ESTA = solo(
  '[otro] El registro no existe',
  '[otro] El plan no existe',
  '[otro] La acción no existe',
  '[otro] El requerimiento no existe',
  '[otro] El documento no existe',
  '[otro] La cuenta no existe.',
  '[otro] No existe un ente de control con ese id.',
  '[otro] El evento no existe o no tiene permiso para verlo.',
  '[otro] El archivo no existe o no tiene permiso para verlo.',
  '[otro] La copia no existe o no tiene permiso para verla.'
);
const SIN_PANTALLA = /^(inactivo|sinDep|admin_aal1|alcalde_aal1|enlA|enlB|secA|secB|alcalde|ci)$/;
const TODAS = /./;
const LLAMADA = /^llamada a la función: /;
const ARCHIVO_SUELTO = /^base: storage\.objects$/;

export const REGLAS: readonly Regla[] = [
  // ---------- Los dos niegan, con otras palabras ----------
  {
    id: 'T-01',
    clase: 'tolerada',
    operacion: TODAS,
    resultado: 'mensaje',
    directo:
      /permiso|Solo |Tu rol|Su rol|Sesión no válida|row-level security|Control Interno|dependencia responsable|La dependencia|La acción no corresponde al plan de su hallazgo/,
    api: SIN_PERMISO,
    motivo: 'Los dos niegan el permiso; solo cambia la frase'
  },
  {
    id: 'T-02',
    clase: 'tolerada',
    operacion: TODAS,
    resultado: 'negacion',
    api: SIN_PERMISO,
    motivo: 'Sin permiso, el directo entrega una lista vacía (RLS) y el backend lo dice'
  },
  {
    id: 'T-03',
    clase: 'tolerada',
    operacion:
      /^(planes\.(contenidoDocumento|cargarPlanFirmado|subirDocumento)|requerimientos\.urlSoporte|sistema\.urlRespaldo)$/,
    resultado: 'mensaje',
    directo:
      /^\[(sin_permiso\] No tiene acceso a ese archivo\.|otro\] No se pudo (subir el PDF|guardar el archivo): new row violates row-level security policy)$/,
    api: NO_ESTA,
    motivo: 'Archivo ajeno o inexistente: los dos lo niegan; el backend no revela si existe'
  },
  {
    id: 'T-04',
    clase: 'tolerada',
    operacion:
      /^(sistema\.(vistaPreviaAvisos|probarResumen|crearRespaldo)|cuentas\.(gestionar|claveTemporal))$/,
    perfil: SIN_PANTALLA,
    resultado: 'grave',
    directo:
      /^\[otro\] (Edge Function returned a non-2xx status code|Solo el Super administrador puede hacer esto\.)$/,
    api: SIN_PERMISO,
    ruta: LLAMADA,
    motivo: 'Función del servidor sin permiso: la niega la función (directo) o el backend antes de llamarla'
  },
  // ---------- Textos crudos de PostgreSQL que el backend traduce ----------
  {
    id: 'T-05',
    clase: 'tolerada',
    operacion: /^(catalogos|directorio|cruces|requerimientos|planes|sistema)\.(guardar\w*|crear)$/,
    resultado: 'mensaje',
    directo:
      /^\[otro\] (No se pudo guardar: )?(duplicate key value|new row for relation|insert or update on table) .*violates (unique|check|foreign key) constraint/,
    api: solo(
      '[otro] Ya existe un ente de control con ese nombre.',
      '[otro] Ya existe una dependencia con ese nombre.',
      '[otro] Ese celular ya está registrado para otro responsable del directorio.',
      '[otro] Ese correo ya está registrado para otro responsable del directorio.',
      '[otro] El tema elegido no es uno de los temas de la clasificación.',
      '[otro] Radicado inválido. Ejemplo: 2026EE004812',
      '[otro] La fecha límite no puede ser anterior a la radicación',
      '[otro] El ente o la dependencia no existe',
      '[otro] Los datos no cumplen las reglas de la base de datos.',
      '[otro] El plan, el hallazgo, la dependencia o el oficio indicado no existe',
      '[otro] La nueva fecha debe ser posterior al vencimiento anterior',
      '[otro] El corte del informe semestral debe ser el 30 de junio o el 31 de diciembre',
      '[otro] Los días deben estar entre 1 y 30'
    ),
    motivo: 'El directo muestra el error de PostgreSQL en inglés; el backend, la razón en español'
  },
  {
    id: 'T-06',
    clase: 'tolerada',
    operacion: /^(directorio\.guardar|planes\.guardar|cuentas\.guardar)$/,
    resultado: 'mensaje',
    directo: solo(
      '[otro] No se pudo guardar: El correo debe ser institucional (@cali.gov.co).',
      '[otro] Ya existe un registro con esos datos',
      '[otro] Una cuenta inactiva solo se activa con «Activar» en Gestión de cuentas'
    ),
    api: solo(
      '[otro] El correo debe ser institucional (@cali.gov.co).',
      '[otro] Ya existe una prórroga para este caso: solo se permite una vez',
      '[otro] Para activar una cuenta inactiva use la acción «activar»: la función gestion-cuentas la asegura antes.'
    ),
    motivo: 'El mismo rechazo con la frase del backend'
  },
  {
    id: 'T-07',
    clase: 'tolerada',
    operacion: /^(requerimientos\.escalar|planes\.subirDocumento)$/,
    detalle: /^(canal|tipo de documento) que no existe$/,
    resultado: 'contrato',
    directo: /violates check constraint "(alertas_log_canal_check|archivo_documentos_tipo_check)"$/,
    motivo:
      'Valor que ninguna pantalla ofrece: la base lo rechaza en un camino y el contrato (422) en el otro'
  },
  // ---------- Lecturas que las pantallas no hacen con ese perfil ----------
  {
    id: 'T-08',
    clase: 'tolerada',
    operacion: /^(actividad\.perfiles|cuentas\.lista|catalogos\.configuracion|sistema\.general)$/,
    perfil: SIN_PANTALLA,
    resultado: 'recorte',
    api: SIN_PERMISO,
    motivo:
      'El directo entrega lo propio a quien no tiene la pantalla (menu.ts) o no ha entrado (inactiva, sin segundo factor); el backend lo niega'
  },
  {
    id: 'T-09',
    clase: 'tolerada',
    operacion: /^actividad\.(ultimosAccesos|informes)$/,
    perfil: /^(admin_aal1|alcalde_aal1|enlA|enlB|secA|secB|sinDep|inactivo)$/,
    resultado: 'valor',
    directo: /^responde$/,
    api: /^vacío$/,
    motivo: 'Sus propios ingresos o informes a quien no tiene la pantalla de Actividad: el backend no los da'
  },
  // ---------- Campos que el directo trae de más y el contrato no declara ----------
  {
    id: 'T-10',
    clase: 'tolerada',
    operacion: /^requerimientos\.lista$/,
    resultado: 'valor',
    ruta: /^(\[\d+\]\.)?(created_by|created_at|dias_restantes|semaforo)$/,
    porque: new RegExp('^' + SOLO_DIRECTO + '$'),
    motivo: 'select * del directo: campos que el contrato de la 3.0 no declara y ninguna pantalla usa'
  },
  {
    id: 'T-10',
    clase: 'tolerada',
    operacion: /^sistema\.eventos$/,
    resultado: 'valor',
    ruta: /^(\[\d+\]\.)?revisado$/,
    porque: new RegExp('^' + SOLO_DIRECTO + '$'),
    motivo: 'Lo mismo, en la salud del sistema'
  },
  {
    id: 'T-10',
    clase: 'tolerada',
    operacion: /^sistema\.ultimasCargas$/,
    resultado: 'valor',
    ruta: /^\[\d+\]\.(id|archivos|corte|resultado)$/,
    porque: new RegExp('^' + SOLO_DIRECTO + '$'),
    motivo: 'Lo mismo, en las últimas cargas'
  },
  {
    id: 'T-10',
    clase: 'tolerada',
    operacion: /^sistema\.vistaPreviaAvisos$/,
    resultado: 'valor',
    ruta: /^(ok|vista_previa)$/,
    porque: new RegExp('^' + SOLO_DIRECTO + '$'),
    motivo: 'Lo mismo, en la vista previa de los avisos'
  },
  {
    id: 'T-11',
    clase: 'tolerada',
    operacion: /^historico\.radicados$/,
    resultado: 'valor',
    ruta: /^filas\[\d+\]\.cerradaApp$/,
    porque: new RegExp('^' + SOLO_API + '$'),
    valores: (_d, a) => a === false,
    motivo: 'El backend manda cerradaApp=false y el directo no lo manda: es opcional y se lee como falso'
  },
  {
    id: 'T-12',
    clase: 'tolerada',
    operacion: /^planes\.descargarArchivo$/,
    detalle: /^solo comprobar la huella$/,
    perfil: SIN_PANTALLA,
    resultado: 'valor',
    directo: /^responde$/,
    api: /^vacío$/,
    motivo:
      'Leer un archivo sin registrar la descarga: el backend solo se lo permite al Super administrador, el único que tiene esa pantalla (Configuración)'
  },
  // ---------- Defectos del camino de hoy que el backend no tiene ----------
  {
    id: 'D-01',
    clase: 'directo',
    operacion: TODAS,
    resultado: 'silencio',
    api: /^\[(sin_permiso|cuenta_inactiva|otro)\] /,
    motivo:
      'El directo da por guardado o borrado lo que la RLS no dejó tocar; el backend avisa que no se pudo'
  },
  {
    id: 'D-02',
    clase: 'directo',
    operacion: /^(requerimientos\.cerrar|planes\.(reportar|cargarPlanFirmado|subirDocumento))$/,
    resultado: ['huerfano', 'contrato'],
    ruta: ARCHIVO_SUELTO,
    motivo:
      'Al rechazarse la operación, el directo deja el PDF suelto en el depósito; el backend no lo sube o lo borra'
  },
  {
    id: 'D-03',
    clase: 'directo',
    operacion: /^planes\.purgarDocumento$/,
    detalle: /^sin pasar por la papelera$/,
    resultado: 'grave',
    directo: /^vacío$/,
    api: solo('[otro] Solo se borra definitivamente un documento que está en la papelera'),
    ruta: ARCHIVO_SUELTO,
    motivo: 'El directo borra el archivo aunque la base no borre la ficha; el backend lo rechaza'
  },
  {
    id: 'D-04',
    clase: 'directo',
    operacion: /^cruces\.(temasManuales|revisiones)$/,
    detalle: /^con más de 1000 /,
    resultado: 'valor',
    directo: /^responde 1000$/,
    api: /^responde 11\d\d$/, // el escenario agrega 1100
    motivo: 'El directo se corta en 1000 filas (tope de la API de Supabase); el backend las trae todas'
  },
  // ---------- Abiertas: hay que resolverlas antes de encender el grupo ----------
  {
    id: 'A-01',
    clase: 'abierta',
    operacion: /^(directorio\.responsables|catalogos\.dependencias|actividad\.notificaciones)$/,
    perfil: /^(sinDep|enlA|enlB|secA|secB)$/,
    resultado: 'valor',
    ruta: /^\[\d+\]\.(telefono|tel)$/,
    porque: /^texto distinto$/,
    valores: (d, a) => typeof d === 'string' && d.length > 4 && a === '*'.repeat(d.length - 4) + d.slice(-4),
    motivo:
      'Celular oculto (últimos 4) para secretario y enlace, por decisión de la entidad: la 3.0 debe mostrarlo así (hoy lo vacía y quita el botón)'
  }
];

/** Pasos con varios perfiles en los que lo correcto es que NADIE pueda (o que la función simulada falle). */
export const SOLO_RECHAZOS: readonly RegExp[] = [/^sistema\.probarResumen: /];
