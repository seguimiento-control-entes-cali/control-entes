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
/** Lo que dice el directo cuando la RLS no dejó tocar la fila o no la deja ver (0 filas). */
const YA_NO_ESTA = solo(
  '[sin_permiso] No se guardó: el registro ya no existe o no tiene permiso para cambiarlo. Actualice la página y revise.',
  '[sin_permiso] No se eliminó: el registro ya no existe o no tiene permiso para cambiarlo. Actualice la página y revise.',
  '[sin_permiso] El requerimiento no existe o no tiene permiso para responderlo',
  '[sin_permiso] La acción no existe o no tiene permiso para reportar sus avances',
  '[sin_permiso] El plan no existe o no tiene permiso para cargar el plan firmado',
  '[sin_permiso] El plan del documento no existe o no tiene permiso para guardarle documentos',
  '[otro] No existe el requerimiento que quiere corregir.', // 62_corregir_requerimiento.sql:156
  '[otro] No existe el requerimiento que quiere reabrir.' // 63_reabrir_requerimiento.sql (reabrir_requerimiento)
);
const ACCION_AJENA = (codigo: string) =>
  solo(
    `[${codigo}] No se guardó la acción: no tiene permiso para agregarla a ese hallazgo, porque es de otra dependencia o no pertenece a este plan.`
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
      /permiso|Solo |Tu rol|Su rol|Sesión no válida|row-level security|Control Interno|dependencia responsable|La dependencia/,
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
      /^(sistema\.(vistaPreviaAvisos|vistaPreviaAvisosRequerimientos|probarResumen|crearRespaldo)|cuentas\.(gestionar|claveTemporal))$/,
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
      '[otro] Radicado inválido. Formatos aceptados: 2026EE004812, E-2026-123456 o 16 dígitos seguidos',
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
    id: 'T-06',
    clase: 'tolerada',
    operacion: /^requerimientos\.cerrar$/,
    resultado: 'mensaje',
    directo: /^\[otro\] El radicado ORFEO \d{10,20} ya fue registrado en otro requerimiento$/,
    api: solo('[otro] Este radicado ORFEO ya está asociado a otro requerimiento'),
    motivo: 'Lo mismo, con el radicado ya usado'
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
    operacion: /^sistema\.vistaPreviaAvisos(Requerimientos)?$/,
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
    ruta: /^filas\[\d+\]\.(cerradaApp|regApp)$/,
    porque: new RegExp('^' + SOLO_API + '$'),
    valores: (_d, a) => a === false,
    motivo:
      'El backend manda cerradaApp=false y regApp=false y el directo no los manda en las filas del Excel: son opcionales y se leen como falso'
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
  // ---------- Registros que no están o no se pueden ver ----------
  {
    id: 'T-13',
    clase: 'tolerada',
    operacion:
      /^(catalogos\.guardarEnte|planes\.(guardar|eliminar|eliminarPlan|reportar|cargarPlanFirmado|subirDocumento)|requerimientos\.(cerrar|corregir|reabrir)|sistema\.marcarRevisado|cuentas\.guardar)$/,
    resultado: 'mensaje',
    directo: YA_NO_ESTA,
    api: NO_ESTA,
    motivo: 'Registro ajeno o inexistente: los dos avisan que no se guardó; solo cambia la frase'
  },
  {
    id: 'T-14',
    clase: 'tolerada',
    operacion: /^planes\.guardar$/,
    detalle: /^acción: (observación de Control Interno|calificación|seguimiento del DACI)$/,
    perfil: /^(enlA|secA)$/,
    resultado: 'mensaje',
    directo: YA_NO_ESTA,
    api: solo('[sin_permiso] Tu rol no tiene permiso para esta operación'),
    motivo:
      'La dependencia no escribe lo de Control Interno: los dos lo niegan con sin_permiso; solo cambia la frase'
  },
  {
    id: 'T-18',
    clase: 'tolerada',
    operacion: /^planes\.guardar$/,
    detalle: /^acción: (crear en un hallazgo de la A|hallazgo de otra dependencia)$/,
    resultado: 'mensaje',
    directo: ACCION_AJENA('sin_permiso'),
    api: ACCION_AJENA('otro'),
    motivo: 'La misma frase; el backend la marca como dato rechazado (422), que es como la base lo rechaza'
  },
  {
    id: 'T-15',
    clase: 'tolerada',
    operacion: /^(requerimientos\.cerrar|planes\.reportar)$/,
    perfil: /^(alcalde|ci|admin)$/,
    resultado: 'mensaje',
    directo: solo(
      '[otro] El requerimiento ya está cerrado',
      '[otro] Esta acción ya tiene un avance pendiente de validar'
    ),
    api: SIN_PERMISO,
    motivo:
      'Quien no puede hacerlo lo intenta sobre algo ya hecho: el directo dice el estado y el backend, el permiso'
  },
  {
    id: 'T-16',
    clase: 'tolerada',
    operacion: /^cruces\.(guardarTema|guardarRevision)$/,
    detalle: /^(volver al automático|quitar)$/,
    perfil: /^(inactivo|admin_aal1|alcalde_aal1)$/,
    resultado: 'silencio',
    directo: /^vacío$/,
    api: SIN_PERMISO,
    motivo:
      'Cuenta inactiva o sin segundo factor: no puede leer la decisión, así que el directo no distingue «no estaba» de «no se quitó». Sin ingreso completo no hay pantalla'
  },
  {
    id: 'T-17',
    clase: 'tolerada',
    operacion: /^(directorio\.responsables|catalogos\.dependencias|actividad\.notificaciones)$/,
    perfil: /^(sinDep|enlA|enlB|secA|secB)$/,
    resultado: 'valor',
    ruta: /^\[\d+\]\.(telefono|tel)$/,
    porque: /^texto distinto$/,
    valores: (d, a) => typeof d === 'string' && d.length > 4 && a === '*'.repeat(d.length - 4) + d.slice(-4),
    motivo:
      'Celular oculto (últimos 4) para secretario y enlace, por decisión de la entidad: la 3.0 lo muestra así y nunca lo guarda'
  },
  // ---------- Defectos del camino de hoy que el backend no tiene ----------
  {
    id: 'D-01',
    clase: 'directo',
    operacion: /^planes\.eliminarPlan$/,
    perfil: /^admin$/,
    resultado: 'silencio',
    directo: /^vacío$/,
    api: solo('[otro] El plan no existe'),
    motivo:
      'Eliminar un plan que ya no existe: la función de la base no avisa; el backend sí. No queda nada por borrar'
  },
  {
    id: 'D-02',
    clase: 'directo',
    operacion: /^(requerimientos\.cerrar|planes\.(reportar|cargarPlanFirmado))$/,
    detalle:
      /^(ORFEO con mal formato|fecha futura|fecha anterior a la radicación|descripción muy corta|plan firmado)$/,
    perfil: /^(secA|ci)$/,
    resultado: 'huerfano',
    ruta: ARCHIVO_SUELTO,
    directo: solo(
      '[otro] El radicado ORFEO debe tener entre 10 y 20 dígitos',
      '[otro] La fecha de envío no puede ser futura',
      '[otro] La fecha de envío no puede ser anterior a la radicación',
      '[otro] La fecha de corte no puede ser futura',
      '[otro] Describe el avance (mínimo 10 caracteres)',
      '[otro] Solo la dependencia del plan carga el plan firmado'
    ),
    motivo:
      'Rechazos que la pantalla revisa antes y la capa de datos directa no repite: si se llegara a ella, deja el PDF suelto; el backend no lo sube'
  }
];

/** Pasos con varios perfiles en los que lo correcto es que NADIE pueda (o que la función simulada falle). */
export const SOLO_RECHAZOS: readonly RegExp[] = [
  /^sistema\.probarResumen: /,
  // Corregir sin motivo: nadie puede (62_corregir_requerimiento.sql y validar_correccion del backend)
  /^requerimientos\.corregir: sin motivo /,
  // Reabrir sin motivo: nadie puede (63_reabrir_requerimiento.sql y validar_motivo_reapertura del backend)
  /^requerimientos\.reabrir: sin motivo /,
  // Cerrar con ORFEO sin motivo: nadie puede (70_cerrar_con_radicado_orfeo.sql y validar_motivo_cierre_orfeo del backend)
  /^requerimientos\.cerrarConOrfeo: sin motivo /
];
