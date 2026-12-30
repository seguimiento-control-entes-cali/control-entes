// Contratos de la capa de datos (plan §7.2, ADR 0003). Las pantallas solo conocen estas interfaces; las
// implementaciones (datos/supabase y datos/demo) se intercambian sin tocar las pantallas.
import type { Rol } from '../../dominio/roles';
import type { Organismo, Responsable } from '../../dominio/directorio';
import type { HistoricoAlDia } from '../../dominio/historico';
import type { EventoAuditoria, ResultadoVerificacion } from '../../dominio/auditoria';
import type { Notificacion, PerfilActividad } from '../../dominio/actividad';
import type { RevisionCruce, TemaManual } from '../../dominio/cruces';
import type { CorreccionRequerimiento, Requerimiento } from '../../dominio/requerimientos';
import type { CierreOrfeoHecho, LineaOrfeo, RevisionCierreOrfeo } from '../../dominio/cierre-orfeo';
import type { SolicitudOrfeo, SolicitudOrfeoPedida } from '../../dominio/solicitud-orfeo';
import type { ArchivoSoporte } from '../../dominio/huella-archivo';
import type { AccionCuenta, Cuenta } from '../../dominio/cuentas';
import type { DatosPlanes } from '../../dominio/planes';
import type { CargaPlan } from '../../dominio/planes-importar';
import type { ElementoPapelera, MetaDocumento } from '../../dominio/planes-memoria';
import type { ArchivoInventario } from '../../dominio/respaldo-archivos';
import type { DocumentoArchivo } from '../../dominio/planes';
/** Archivo elegido para el archivo documental (File del navegador). */
export interface ArchivoDocumento extends ArchivoSoporte {
  name: string;
  size: number;
}
import type { FilaHistorico } from '../../dominio/excel-control/lectura';
import type {
  ArchivoRespaldo,
  CargaExcel,
  ConfiguracionGeneral,
  EventoSistema,
  VistaPreviaAvisos,
  VistaPreviaAvisosRequerimientos
} from '../../dominio/configuracion';

/** Error de la capa de datos con un código estable para la interfaz (el mensaje ya viene en español). */
export type CodigoError = 'credenciales' | 'codigo' | 'sin_permiso' | 'cuenta_inactiva' | 'red' | 'otro';
/** Aviso cuando otra persona cambió el registro después de abrir el formulario (ediciones a la vez). */
export const MENSAJE_CONFLICTO =
  'Otra persona cambió este registro después de que usted lo abrió. No se guardó su cambio para no borrar el de ella: cierre la ventana, revise los datos actualizados y vuelva a hacer su cambio.';
export class ErrorDatos extends Error {
  readonly codigo: CodigoError;
  constructor(codigo: CodigoError, mensaje: string) {
    super(mensaje);
    this.name = 'ErrorDatos';
    this.codigo = codigo;
  }
}

// ---------- auth (hoy: supabase.auth, MFA) ----------
export interface Sesion {
  usuarioId: string;
  correo: string;
  /** Nivel de la sesión: aal2 cuando ya se verificó el código de la app autenticadora. */
  nivel: 'aal1' | 'aal2';
}
export type ResultadoIngreso = { tipo: 'listo'; sesion: Sesion } | { tipo: 'requiere_codigo' };

export interface RepositorioAuth {
  ingresar(correo: string, clave: string): Promise<ResultadoIngreso>;
  verificarCodigo(codigo: string): Promise<Sesion>;
  sesionActual(): Promise<Sesion | null>;
  /**
   * Cierra la sesión. Sin alcance, como siempre (todas las sesiones de la cuenta). 'local' = solo la de este equipo y
   * también sin conexión: la borra del navegador de inmediato (cierre por inactividad).
   */
  salir(alcance?: 'local'): Promise<void>;
  /** Envía el correo para cambiar la contraseña; `volverA` debe estar en las Redirect URLs de Supabase. */
  recuperarClave(correo: string, volverA: string): Promise<void>;
  /** Cambia la contraseña de quien tiene la sesión (también al llegar por invitación o recuperación). */
  cambiarClave(nueva: string): Promise<void>;
  /** true si la cuenta entró con una clave temporal que debe cambiar (la puso el Super administrador). */
  debeCambiarClave(): Promise<boolean>;
  /**
   * Usa el enlace del correo (invitación o recuperación) cuando la persona oprime «Continuar»: abre su sesión para
   * que defina la contraseña. Error claro si el enlace ya se usó o venció.
   */
  confirmarEnlace(tokenHash: string, tipo: 'invite' | 'recovery'): Promise<void>;
  /** true si la cuenta ya tiene al menos un celular verificado para la verificación en dos pasos. */
  tieneVerificacion(): Promise<boolean>;
  /** Empieza a activar la verificación en dos pasos: código QR y clave para la app autenticadora. */
  iniciarVerificacion(): Promise<InscripcionVerificacion>;
  /** Confirma la activación con el código de 6 dígitos que muestra la app. */
  confirmarVerificacion(factorId: string, codigo: string): Promise<void>;
  /** Deja sin efecto una activación que no se terminó. */
  cancelarVerificacion(factorId: string): Promise<void>;
  /** Celulares con la verificación en dos pasos activa (Mi cuenta). */
  celularesVerificados(): Promise<{ id: string; nombre: string; desde: string }[]>;
  /** Quita un celular de la verificación en dos pasos (mfaQuitar de la 2.x). */
  quitarCelular(factorId: string): Promise<void>;
}
export interface InscripcionVerificacion {
  factorId: string;
  /** Imagen del código QR, lista para usar en <img src>. */
  qr: string;
  /** Clave para escribir a mano en la app si no se puede escanear. */
  secreto: string;
}

// ---------- identidad (hoy: profiles, accesos) ----------
export interface Perfil {
  id: string;
  correo: string;
  nombre: string;
  rol: Rol;
  dependenciaId: number | null;
  activo: boolean;
}
export interface RepositorioIdentidad {
  /** Perfil de quien tiene la sesión, o null si no hay sesión o la cuenta no está activa. */
  miPerfil(): Promise<Perfil | null>;
  registrarAcceso(): Promise<void>;
}

// ---------- catalogos (hoy: entes, dependencias, config) ----------
export interface Ente {
  id: number;
  nombre: string;
  sigla: string;
  tipo: string;
  activo: boolean;
  /** Destinatario del oficio de respuesta (script 30): nombre y cargo del titular del ente. */
  titularNombre?: string;
  titularCargo?: string;
}
export interface Dependencia {
  id: number;
  nombre: string;
  /** Secretario(a) de Despacho y su contacto (columnas secretario_nombre, correo y telefono). */
  secretarioNombre: string;
  correo: string;
  telefono: string;
  activo: boolean;
  /** Cargo de quien firma el oficio de respuesta (script 30), p. ej. «Secretario de Gobierno». */
  cargoRemitente?: string;
}
export interface Configuracion {
  diasRojo: number;
  correoDisciplinario: string;
}
export interface RepositorioCatalogos {
  entes(): Promise<Ente[]>;
  dependencias(): Promise<Dependencia[]>;
  configuracion(): Promise<Configuracion>;
  /** Crea (sin id) o actualiza un ente de control. Solo Super administrador (RLS entes_ins y entes_upd). */
  guardarEnte(e: Omit<Ente, 'id'> & { id?: number }): Promise<void>;
  /** Crea (sin id) o actualiza una dependencia. Solo Super administrador (RLS deps_ins y deps_upd). */
  guardarDependencia(d: Omit<Dependencia, 'id'> & { id?: number }): Promise<void>;
  /** Plantilla Word (.docx) del oficio de respuesta de la dependencia, o null si no tiene (script 30). */
  plantillaOficio(dependenciaId: number): Promise<Uint8Array | null>;
  /** Sube o reemplaza la plantilla de una dependencia. Solo Super administrador (RLS del depósito «plantillas»). */
  subirPlantillaOficio(
    dependenciaId: number,
    archivo: { arrayBuffer(): Promise<ArrayBuffer> }
  ): Promise<void>;
  /** Ids de las dependencias que ya tienen plantilla (lista vacía si el script 30 no está instalado). */
  dependenciasConPlantilla(): Promise<number[]>;
}

// ---------- directorio (hoy: directorio, historico_requerimientos para la lista de dependencias) ----------
export interface RepositorioDirectorio {
  /** Dependencias del histórico con su tipo (Secretaría, Departamento, UAE, Despacho…). */
  organismos(): Promise<Organismo[]>;
  responsables(): Promise<Responsable[]>;
  /** Crea o actualiza el responsable de una dependencia y cargo (solo Super administrador y Despacho, por RLS). */
  guardar(r: Responsable): Promise<void>;
}

// ---------- historico (hoy: historico_requerimientos + cierres hechos en la app en requerimientos) ----------
export interface RepositorioHistorico {
  /**
   * Todos los radicados del histórico con los cierres de la app ya aplicados, lo registrado a mano en la app (unido
   * por número de radicado, sin doble conteo: completarHistorico) y los abiertos con su estado a la fecha de hoy;
   * el corte del Excel de control y la fecha de hoy (Colombia) a la que se calcularon los estados.
   */
  radicados(): Promise<HistoricoAlDia>;
  /**
   * Reemplaza las vigencias con lo leído del Excel de control (función cargar_historico, script 16; solo el Super
   * administrador). Las respuestas registradas en la app con ORFEO y PDF se conservan.
   */
  cargarVigencias(c: {
    vigencias: number[];
    archivos: string[];
    corte: string;
    filas: FilaHistorico[];
  }): Promise<ResultadoCargaExcel>;
}
/** Lo que responde cargar_historico (en la demostración, solo registros y demo). */
export interface ResultadoCargaExcel {
  registros: number;
  abiertos_nuevos?: number;
  abiertos_retirados?: number;
  abiertos_conservados_con_escalamiento?: number;
  respuestas_app_sin_caso?: number;
  demo?: boolean;
}

// ---------- auditoria (hoy: audit_log y la función verificar_cadena_auditoria) ----------
export interface RepositorioAuditoria {
  /** Los 300 eventos más recientes, del más nuevo al más antiguo. */
  eventos(): Promise<EventoAuditoria[]>;
  /** Comprueba toda la cadena de huellas SHA-256. */
  verificar(): Promise<ResultadoVerificacion>;
  /** Solo en la demostración: altera en memoria el evento 2 para mostrar que la verificación lo detecta. */
  simularManipulacion?: () => Promise<boolean>;
}

// ---------- actividad (hoy: profiles, accesos, notificaciones e informes) ----------
export interface InformeGenerado {
  ts: string;
  usuario: string;
  alcance: string;
  vigencias: string;
  n: number;
  huella: string;
}
export interface RepositorioActividad {
  /** Todas las cuentas (solo supervisión las ve, por RLS). */
  perfiles(): Promise<PerfilActividad[]>;
  /** Último ingreso de cada cuenta: { id de la cuenta: fecha y hora }. */
  ultimosAccesos(): Promise<Record<string, string>>;
  /** Las 300 notificaciones más recientes (de la más nueva a la más vieja). */
  notificaciones(): Promise<Notificacion[]>;
  /** Los 100 informes ejecutivos más recientes. */
  informes(): Promise<InformeGenerado[]>;
  /** Registra una notificación enviada (logNotif de la 2.x; tabla notificaciones). */
  registrarNotificacion(n: Omit<Notificacion, 'ts' | 'usuario'>): Promise<void>;
  /** Registra un informe generado con su huella (logInforme de la 2.x; tabla informes). */
  registrarInforme(e: {
    alcance: string;
    vigencias: string;
    corte: string;
    n: number;
    huella: string;
  }): Promise<void>;
}

// ---------- cruces (hoy: tema_manual y cruce_revision; scripts 08) ----------
export interface RepositorioCruces {
  /** Temas corregidos a mano, por llave de fila (vigencia|ORFEO entrada|radicado del ente|organismo). */
  temasManuales(): Promise<Record<string, TemaManual>>;
  /** Cruces confirmados o descartados, por clave del cruce. */
  revisiones(): Promise<Record<string, RevisionCruce>>;
  /** Guarda el tema de un requerimiento; vacío = vuelve al automático. Admin, alcalde y Control Interno (RLS). */
  guardarTema(llave: string, tema: string): Promise<void>;
  /** Confirma o descarta un cruce; vacío = quita la revisión. Admin, alcalde y Control Interno (RLS). */
  guardarRevision(clave: string, estado: '' | RevisionCruce['estado'], nota?: string): Promise<void>;
}

// ---------- requerimientos (hoy: v_requerimientos, requerimientos; scripts 01 y 22) ----------
export interface RepositorioRequerimientos {
  /** Requerimientos de una vigencia (RLS: secretario y enlace solo los de su dependencia). */
  lista(vigencia: number): Promise<Requerimiento[]>;
  /** Registra uno nuevo (RLS: Super administrador, o enlace en su dependencia). */
  crear(r: {
    radicado: string;
    vigencia: number;
    ente_id: number;
    dependencia_id: number;
    asunto: string;
    fecha_radicacion: string;
    fecha_limite: string;
  }): Promise<void>;
  /**
   * Cierra un requerimiento con su ORFEO de salida, la fecha de envío y el PDF de soporte (closeReq de la 2.x): sube el
   * PDF al depósito soportes y llama a cerrar_requerimiento; si el cierre falla, borra el PDF. Devuelve la huella.
   */
  cerrar(
    r: Pick<Requerimiento, 'id' | 'radicado' | 'vigencia'>,
    orfeo: string,
    fecha: string,
    archivo: ArchivoSoporte
  ): Promise<{ hash: string }>;
  /** Registra un escalamiento (escalar_requerimiento): canal registro, whatsapp, correo o disciplinario. */
  escalar(id: string, canal: string): Promise<void>;
  /**
   * Corrige un requerimiento registrado en la app (corregir_requerimiento, script 62): solo el Super administrador con su
   * código, con motivo; la auditoría guarda el antes, el después y el motivo. No toca el cierre ni el PDF.
   */
  corregir(id: string, c: CorreccionRequerimiento): Promise<void>;
  /**
   * Reabre un requerimiento cerrado por error (reabrir_requerimiento, script 63): solo el Super administrador con su
   * código, con motivo. Vacía el ORFEO de salida, la fecha de cierre y el PDF (que sigue en el depósito); la auditoría
   * guarda el antes, el después y el motivo.
   */
  reabrir(id: string, motivo: string): Promise<void>;
  /**
   * Vista previa de «Cerrar con ORFEO» (revisar_cierre_orfeo, script 70): la base dice, línea por línea, si se puede
   * cerrar o por qué no. No cambia nada. Solo el Super administrador con su código.
   */
  revisarCierreOrfeo(lineas: readonly LineaOrfeo[]): Promise<RevisionCierreOrfeo>;
  /**
   * Cierra uno o varios abiertos con el radicado ORFEO de respuesta, sin PDF (cerrar_con_orfeo, script 70): solo el
   * Super administrador con su código, con motivo, todo o nada; la auditoría guarda el antes, el después y el motivo.
   */
  cerrarConOrfeo(lineas: readonly LineaOrfeo[], motivo: string): Promise<CierreOrfeoHecho>;
  /**
   * «Conectar con ORFEO» (solicitar_revision_orfeo, script 71): deja una solicitud de revisión para el asistente, que la
   * atiende con la cuenta de ORFEO abierta en el equipo de la administradora. Solo el Super administrador (con su código)
   * y Control Interno. Si ya hay una en cola o en curso, devuelve esa (nueva = false).
   */
  solicitarRevisionOrfeo(): Promise<SolicitudOrfeoPedida>;
  /** La última solicitud de «Conectar con ORFEO» (orfeo_solicitudes, script 71), o null si nunca se pidió. */
  ultimaSolicitudOrfeo(): Promise<SolicitudOrfeo | null>;
  /** Enlace temporal (5 minutos) para ver el PDF de soporte del depósito privado soportes. */
  urlSoporte(path: string): Promise<string>;
}

// ---------- cuentas (hoy: profiles y la función gestion-cuentas) ----------
export interface RepositorioCuentas {
  /** Todas las cuentas, por correo (solo el Super administrador las administra). */
  lista(): Promise<Cuenta[]>;
  /** Llama a gestion-cuentas (preparar, invitar, activar_invitar, cambiar_correo, enlace_clave, activar, desactivar). */
  gestionar(accion: AccionCuenta, datos: Record<string, unknown>): Promise<{ mensaje: string }>;
  /**
   * Pone una clave temporal a una cuenta (sin correo: los filtros del correo institucional gastan los enlaces).
   * Devuelve la clave para entregarla en persona; al ingresar, la app obliga a cambiarla.
   */
  claveTemporal(id: string): Promise<{ clave: string; mensaje: string }>;
  /** Cambia rol, dependencia o estado de una cuenta (tabla profiles). */
  guardar(c: Pick<Cuenta, 'id' | 'rol' | 'dependencia_id' | 'activo'>): Promise<void>;
}

// ---------- sistema (hoy: config, eventos_sistema, historico_cargas, depósito respaldos y las funciones
// resumen-semanal, avisos-planes y respaldo) ----------
export interface RepositorioSistema {
  /** La fila de configuración tal como está en la base (sin las columnas de los scripts no instalados). */
  general(): Promise<ConfiguracionGeneral>;
  /** Registra un error del navegador en eventos_sistema (registrar_error_app del script 17). */
  registrarError(mensaje: string, detalle: Record<string, unknown>): Promise<void>;
  /** Guarda los cambios (solo el Super administrador, por RLS). */
  guardar(c: Partial<ConfiguracionGeneral>): Promise<void>;
  /** Envía el resumen semanal de prueba al correo de quien lo pide; devuelve cuántos correos salieron. */
  probarResumen(): Promise<{ enviados: number }>;
  /** Lo que el aviso diario de planes enviaría hoy (no envía nada). */
  vistaPreviaAvisos(): Promise<VistaPreviaAvisos>;
  /** Lo que el aviso de vencimiento de requerimientos enviaría hoy (no envía nada; script 66). */
  vistaPreviaAvisosRequerimientos(): Promise<VistaPreviaAvisosRequerimientos>;
  /** Copias guardadas en el depósito respaldos (las 20 más recientes). */
  respaldos(): Promise<ArchivoRespaldo[]>;
  /** Crea una copia ahora (función respaldo). */
  crearRespaldo(): Promise<{ registros: number; kb: number }>;
  /** Enlace de descarga (2 minutos) de una copia. */
  urlRespaldo(nombre: string): Promise<string>;
  /** Errores y avisos sin revisar de las funciones automáticas y de la app. */
  eventos(): Promise<EventoSistema[]>;
  marcarRevisado(id: number): Promise<void>;
  /** Las 5 cargas más recientes del Excel de control; null si falta el script 16. */
  ultimasCargas(): Promise<CargaExcel[] | null>;
}

// ---------- planes de mejoramiento (hoy: pm_planes, pm_hallazgos, pm_acciones, pm_avances, pm_traslados; scripts 13
// y 18) ----------
export interface RepositorioPlanes {
  /** Planes, hallazgos, acciones y avances que el usuario puede ver (RLS); traslados solo para supervisión. */
  datos(): Promise<DatosPlanes>;
  /**
   * Crea (sin id) o actualiza un plan, hallazgo o acción (Super administrador y Control Interno). Devuelve el id.
   * version: el updated_at que tenía el registro cuando se abrió el formulario (plan, hallazgo o acción). Si otra
   * persona lo cambió después, no se guarda y se avisa (ErrorDatos con MENSAJE_CONFLICTO) en vez de pisar su cambio.
   */
  guardar(
    tipo: 'plan' | 'hall' | 'acc' | 'pror' | 'inf' | 'tras',
    datos: Record<string, unknown>,
    id?: string | null,
    version?: string | null
  ): Promise<string>;
  /**
   * Elimina un hallazgo (con sus acciones) o una acción; no se puede si tienen avances reportados. Con motivo (script 60,
   * obligatorio en hallazgos y acciones cuando el 60 está instalado) usa pm_eliminar_con_motivo; sin él, como antes.
   */
  eliminar(tipo: 'hall' | 'acc' | 'tras', id: string, motivo?: string): Promise<void>;
  /** Elimina un plan completo (pm_eliminar_plan); no se puede si las dependencias ya reportaron avances. Motivo: script 60. */
  eliminarPlan(id: string, motivo?: string): Promise<void>;
  /** Reporta un avance con soporte (PDF o radicado ORFEO); queda por validar: lo revisa otra persona (H3-A). */
  reportar(
    a: { id: string; plan_id: string },
    o: {
      fecha_corte: string;
      cantidad: number;
      descripcion: string;
      radicado_orfeo: string;
    },
    archivo: ArchivoSoporte | null
  ): Promise<{ hash: string | null }>;
  /** Valida o devuelve un avance reportado (pm_revisar_avance). */
  revisar(id: string, estado: 'validado' | 'devuelto', observacion: string): Promise<void>;
  /** Crea el plan con sus hallazgos, acciones y avances importados (pm_importar); devuelve el id del plan. */
  importar(carga: CargaPlan): Promise<string>;
  /** Sube un archivo al depósito «archivo» y lo registra con su huella (pmDocSubir; script 20). */
  subirDocumento(archivo: ArchivoDocumento, meta: MetaDocumento): Promise<string>;
  /** Contenido de un documento del archivo (pmDocBlob). */
  contenidoDocumento(d: DocumentoArchivo): Promise<ArrayBuffer>;
  /** Envía un documento a la papelera o lo restaura (pmDocMover). */
  moverDocumento(id: string, aPapelera: boolean): Promise<void>;
  /** Borra un documento definitivamente: solo el Super administrador y solo desde la papelera (pmDocPurgar). */
  purgarDocumento(d: DocumentoArchivo): Promise<void>;
  /** Registra la decisión de la CGSC sobre una prórroga (pm_resolver_prorroga): concedida o negada. */
  resolverProrroga(
    id: string,
    estado: 'concedida' | 'negada',
    radicado: string,
    fecha: string
  ): Promise<void>;
  /** Inventario de archivos con su huella registrada: soportes de respuestas y de avances y archivo documental. */
  inventarioArchivos(): Promise<ArchivoInventario[]>;
  /**
   * Contenido de un archivo del inventario, o null si no está en el depósito. Con uso 'verificacion' solo se comprueba
   * la huella: el archivo no sale al equipo de la persona y no se registra como descarga.
   */
  descargarArchivo(it: ArchivoInventario, uso?: 'descarga' | 'verificacion'): Promise<ArrayBuffer | null>;
  // ---- Script 28: quién hace qué (la dependencia formula, Control Interno valida) ----
  /** La dependencia envía el análisis de causa y las acciones de un hallazgo a Control Interno. */
  enviarFormulacion(hallazgoId: string): Promise<void>;
  /** Control Interno valida o devuelve (con observación) la formulación de un hallazgo. */
  revisarFormulacion(hallazgoId: string, estado: 'validado' | 'devuelto', observacion: string): Promise<void>;
  /** Registra la fecha en que se cargaron en el SIA los hallazgos validados del plan; devuelve cuántos. */
  marcarSia(planId: string, fecha: string): Promise<number>;
  /**
   * Script 51: la dependencia carga el plan firmado (PDF con las dos firmas del PM_01) y el nombre del ordenador del
   * gasto que firmó. Sube el PDF al depósito «archivo» y lo registra con pm_cargar_plan_firmado; devuelve el id del
   * documento. Control Interno registra después la suscripción.
   */
  cargarPlanFirmado(planId: string, archivo: ArchivoSoporte, ordenadorGasto: string): Promise<string>;
  /** ¿Ya se cargó un informe con ese número en esa contraloría? (aunque el plan sea de otra dependencia) */
  buscarInforme(
    contraloria: string,
    numero: string
  ): Promise<{ plan_id: string; ejercicio: string; creado_por: string }[]>;
  /** Planes, hallazgos, acciones y traslados eliminados que se pueden restaurar (pm_papelera; con el 60, con su motivo). */
  papelera(): Promise<ElementoPapelera[]>;
  /** Restaura un elemento con lo que se eliminó junto con él (pm_restaurar); devuelve el resumen. */
  restaurar(auditId: string): Promise<string>;
}

/** Todo lo que la aplicación puede pedir a los datos. Crece módulo por módulo (plan §7.2, tabla de contratos). */
export interface Datos {
  auth: RepositorioAuth;
  identidad: RepositorioIdentidad;
  catalogos: RepositorioCatalogos;
  directorio: RepositorioDirectorio;
  historico: RepositorioHistorico;
  auditoria: RepositorioAuditoria;
  actividad: RepositorioActividad;
  cruces: RepositorioCruces;
  requerimientos: RepositorioRequerimientos;
  cuentas: RepositorioCuentas;
  sistema: RepositorioSistema;
  planes: RepositorioPlanes;
  /** Cuenta institucional desde la que se redactan los correos (remitente de configuracion.json). */
  remitente?: string;
}
