// B-51: las operaciones de la 3.0 que se hacen una vez por cada camino, con las mismas cargas que arman las pantallas.
// Las escrituras se intentan con TODOS los perfiles (primero los que no tienen permiso): así se comparan también los
// rechazos. `m` guarda lo que cada lado creó (los ids son distintos en cada base). Datos ficticios.
import type { DatosApi } from '../../src/datos/api';
import type { ArchivoDocumento } from '../../src/datos/contratos';
import type { CorreccionRequerimiento } from '../../src/dominio/requerimientos';
import type { FilaHistorico } from '../../src/dominio/excel-control/lectura';
import type { DocumentoArchivo } from '../../src/dominio/planes';
import type { MetaDocumento } from '../../src/dominio/planes-memoria';

export interface Entrada {
  directo: string;
  backend: string;
  clave: string;
  dependencias: { A: number; B: number };
  /** Nombres oficiales de esas dos dependencias (el directorio solo acepta esos). */
  nombres: { A: string; B: string };
  /** Dirección del Storage del lado del backend (la que sale en sus enlaces firmados). */
  servidorApi: string;
  ente: number;
  ids: Record<string, string>;
  sesiones: Record<string, { token: string; cuenta: string }>;
}
export type Memoria = Record<string, string>;
export type Grupo = 'lectura' | 'requerimientos' | 'planes' | 'sistema_cuentas';
export interface Paso {
  grupo: Grupo;
  /** módulo.método del contrato */
  operacion: string;
  detalle: string;
  perfil: string;
  hacer(d: DatosApi, m: Memoria): Promise<unknown>;
  /**
   * Campo por el que ordena la consulta de la 3.0; entre filas empatadas en él el orden lo da un id al azar (o nada) y no
   * significa nada. Un texto: la respuesta es la lista ('' = la consulta no ordena). Un objeto: cada lista de la respuesta.
   */
  empates?: string | Readonly<Record<string, string>>;
  /** Preparación igual en las dos bases antes del paso (no es de ningún camino). */
  sql?: string;
}

/** Del que menos puede al que más: cada escritura se intenta en este orden. */
export const PERFILES = [
  'inactivo',
  'sinDep',
  'admin_aal1',
  'alcalde_aal1',
  'enlB',
  'secB',
  'enlA',
  'secA',
  'alcalde',
  'ci',
  'admin'
] as const;

const SEM = '00000000-0000-4000-8000-0000000001';
const PLAN_EJEC = SEM + 'b1';
const PLAN_FORM = SEM + 'b2';
const NO_EXISTE = '00000000-0000-4000-8000-00000000ffff';
// Script 60: eliminar un plan, hallazgo o acción lleva motivo (la pantalla lo pide; la base lo exige)
const MOTIVO = 'Registro ficticio de la paridad, creado por error';

const bytes = (texto: string): ArrayBuffer => {
  const t = unescape(encodeURIComponent(texto));
  const b = new Uint8Array(t.length);
  for (let i = 0; i < t.length; i++) b[i] = t.charCodeAt(i);
  return b.buffer;
};
interface ConstructorFile {
  new (partes: ArrayBuffer[], nombre: string, o: { type: string }): ArchivoDocumento;
}
/** Un File de verdad, como el que entrega el navegador al elegir un archivo. */
const archivo = (texto: string, nombre = 'soporte.pdf', type = 'application/pdf'): ArchivoDocumento =>
  new (globalThis as unknown as { File: ConstructorFile }).File([bytes(texto)], nombre, { type });
const pdf = (marca: string) => archivo(`%PDF-1.4\n% PRUEBA ficticia de paridad ${marca}\n%%EOF\n`);
const docx = (marca: string) =>
  archivo(`PK\u0003\u0004 ficticio [Content_Types].xml word/document.xml ${marca}`, 'plantilla.docx');

const falta = (que: string): never => {
  throw new Error('el escenario esperaba ' + que);
};
const de = (m: Memoria, k: string): string => m[k] ?? falta(k);

export function escenario(e: Entrada): Paso[] {
  const { A, B } = e.dependencias;
  const pasos: Paso[] = [];
  let grupo: Grupo = 'lectura';
  const EMPATES: Readonly<Record<string, NonNullable<Paso['empates']>>> = {
    'directorio.responsables': 'organismo',
    'actividad.notificaciones': 'ts',
    'actividad.informes': 'ts',
    // datos/supabase/index.ts:607-608 y :1097-1098 (campo y luego id)
    'planes.datos': {
      planes: 'fecha_suscripcion',
      hallazgos: 'orden',
      acciones: 'orden',
      avances: 'created_at',
      traslados: 'created_at',
      prorrogas: 'created_at',
      informes: 'created_at',
      documentos: 'created_at'
    },
    'requerimientos.lista': 'fecha_limite',
    // Los dos ordenan por el id, que es un uuid al azar distinto en cada base: el orden entre filas no se puede comparar
    'planes.inventarioArchivos': ''
  };
  const paso = (perfil: string, operacion: string, detalle: string, hacer: Paso['hacer'], sql?: string) =>
    pasos.push({ grupo, perfil, operacion, detalle, hacer, sql, empates: EMPATES[operacion] });
  /** La misma operación con cada perfil; `n` es un número propio de cada intento (igual en los dos lados). */
  let n = 0;
  const cada = (
    operacion: string,
    detalle: string,
    hacer: (d: DatosApi, m: Memoria, n: number, perfil: string) => Promise<unknown>,
    perfiles: readonly string[] = PERFILES
  ) => {
    for (const p of perfiles) {
      const propio = ++n;
      paso(p, operacion, detalle, (d, m) => hacer(d, m, propio, p));
    }
  };

  // ---------- Lecturas de todas las pantallas, con todos los perfiles ----------
  const lecturas = (momento: string) => {
    grupo = 'lectura';
    cada('catalogos.entes', momento, d => d.catalogos.entes());
    cada('catalogos.dependencias', momento, d => d.catalogos.dependencias());
    cada('catalogos.configuracion', momento, d => d.catalogos.configuracion());
    cada('catalogos.dependenciasConPlantilla', momento, d => d.catalogos.dependenciasConPlantilla());
    cada('catalogos.plantillaOficio', momento + ', dependencia A', d => d.catalogos.plantillaOficio(A));
    cada('directorio.organismos', momento, d => d.directorio.organismos());
    cada('directorio.responsables', momento, d => d.directorio.responsables());
    cada('historico.radicados', momento, d => d.historico.radicados());
    cada('auditoria.eventos', momento, d => d.auditoria.eventos());
    cada('actividad.perfiles', momento, d => d.actividad.perfiles());
    cada('actividad.ultimosAccesos', momento, d => d.actividad.ultimosAccesos());
    cada('actividad.notificaciones', momento, d => d.actividad.notificaciones());
    cada('actividad.informes', momento, d => d.actividad.informes());
    cada('cruces.temasManuales', momento, d => d.cruces.temasManuales());
    cada('cruces.revisiones', momento, d => d.cruces.revisiones());
    grupo = 'requerimientos';
    for (const v of [2026, 2025, 1999])
      cada('requerimientos.lista', `${momento}, vigencia ${v}`, d => d.requerimientos.lista(v));
    // Script 71: estado de «Conectar con ORFEO» (solo Super administrador y Control Interno)
    cada('requerimientos.ultimaSolicitudOrfeo', momento, d => d.requerimientos.ultimaSolicitudOrfeo());
    grupo = 'planes';
    cada('planes.datos', momento, d => d.planes.datos());
    cada('planes.papelera', momento, d => d.planes.papelera());
    cada('planes.inventarioArchivos', momento, d => d.planes.inventarioArchivos());
    cada('planes.buscarInforme', momento, d => d.planes.buscarInforme('Contraloría ficticia', 'PARIDAD-1'));
    grupo = 'sistema_cuentas';
    cada('sistema.general', momento, d => d.sistema.general());
    cada('sistema.respaldos', momento, d => d.sistema.respaldos());
    cada('sistema.eventos', momento, d => d.sistema.eventos());
    cada('sistema.ultimasCargas', momento, d => d.sistema.ultimasCargas());
    cada('cuentas.lista', momento, d => d.cuentas.lista());
  };
  lecturas('al empezar');

  // ---------- Grupo 1: catálogos, directorio, cruces, actividad y auditoría ----------
  grupo = 'lectura';
  const ente = (x: number, cambios: Record<string, unknown> = {}) => ({
    nombre: `Ente ficticio de paridad ${x} «ñ»`,
    sigla: 'EP' + x,
    tipo: 'Otro',
    activo: true,
    titularNombre: "Titular O'Ficticio",
    titularCargo: 'Contralor',
    ...cambios
  });
  cada('catalogos.guardarEnte', 'crear', (d, _m, x) => d.catalogos.guardarEnte(ente(x)));
  cada('catalogos.guardarEnte', 'actualizar', (d, _m, x) =>
    d.catalogos.guardarEnte({ id: e.ente, ...ente(x) })
  );
  paso('admin', 'catalogos.guardarEnte', 'sin titular (opcionales)', d =>
    d.catalogos.guardarEnte({ nombre: 'Ente ficticio sin titular', sigla: '', tipo: 'Otro', activo: false })
  );
  paso('admin', 'catalogos.guardarEnte', 'nombre repetido', d =>
    d.catalogos.guardarEnte(ente(0, { nombre: 'Ente ficticio sin titular' }))
  );
  paso('admin', 'catalogos.guardarEnte', 'actualizar uno que no existe', d =>
    d.catalogos.guardarEnte({ id: 999999999, ...ente(0, { nombre: 'No existe' }) })
  );
  const dependencia = (x: number, cambios: Record<string, unknown> = {}) => ({
    nombre: `Dependencia ficticia de paridad ${x}`,
    secretarioNombre: 'Persona Ficticia',
    correo: 'ficticia@cali.gov.co',
    telefono: '573001112233',
    activo: true,
    cargoRemitente: 'Secretaria',
    ...cambios
  });
  cada('catalogos.guardarDependencia', 'crear', (d, _m, x) => d.catalogos.guardarDependencia(dependencia(x)));
  // La busca el administrador: cada camino guarda el id de SU base
  paso('admin', 'catalogos.dependencias', 'buscar la creada', async (d, m) => {
    const x = (await d.catalogos.dependencias()).find(y => /paridad/.test(y.nombre));
    m.dep = String(x?.id ?? falta('la dependencia creada'));
    return x;
  });
  cada(
    'catalogos.guardarDependencia',
    'actualizar la creada por el administrador',
    (d, m, x) => d.catalogos.guardarDependencia({ id: Number(de(m, 'dep')), ...dependencia(x) }),
    ['inactivo', 'enlA', 'secA', 'alcalde', 'ci', 'admin']
  );
  paso('admin', 'catalogos.guardarDependencia', 'nombre repetido', async d => {
    const primera =
      (await d.catalogos.dependencias()).find(x => x.id === A)?.nombre ?? falta('la dependencia A');
    return d.catalogos.guardarDependencia(dependencia(0, { nombre: primera }));
  });
  paso('admin', 'catalogos.guardarDependencia', 'celular y correo vacíos', d =>
    d.catalogos.guardarDependencia(
      dependencia(0, { nombre: 'Dependencia ficticia vacía', correo: '', telefono: '' })
    )
  );
  cada('catalogos.subirPlantillaOficio', 'dependencia A', (d, _m, x) =>
    d.catalogos.subirPlantillaOficio(A, docx(String(x)))
  );
  paso('admin', 'catalogos.subirPlantillaOficio', 'reemplazar la que existe', d =>
    d.catalogos.subirPlantillaOficio(A, docx('reemplazo'))
  );
  cada('catalogos.plantillaOficio', 'ya subida', d => d.catalogos.plantillaOficio(A));
  cada('catalogos.dependenciasConPlantilla', 'ya subida', d => d.catalogos.dependenciasConPlantilla());

  const responsable = (x: number, cambios: Record<string, unknown> = {}) => ({
    organismo: e.nombres.A,
    cargo: 'Cargo ' + x,
    nombre: 'Persona Ficticia Ñ',
    telefono: '5730099' + String(10000 + x),
    correo: `ficticia${x}@cali.gov.co`,
    ...cambios
  });
  cada('directorio.guardar', 'crear', (d, _m, x) => d.directorio.guardar(responsable(x)));
  cada('directorio.guardar', 'cambiar uno que existe', (d, _m, x) =>
    d.directorio.guardar(responsable(0, { cargo: 'Cargo fijo', nombre: 'Persona ' + x }))
  );
  paso('alcalde', 'directorio.guardar', 'celular y correo vacíos', d =>
    d.directorio.guardar(responsable(0, { cargo: 'Sin datos', telefono: '', correo: '' }))
  );
  paso('alcalde', 'directorio.guardar', 'celular y correo de otra persona', d =>
    d.directorio.guardar(responsable(0, { cargo: 'Repetido' }))
  );
  paso('alcalde', 'directorio.guardar', 'celular sin el 57 del país', d =>
    d.directorio.guardar(
      responsable(0, { cargo: 'Malo', telefono: '3001112233', correo: 'malo@cali.gov.co' })
    )
  );
  paso('alcalde', 'directorio.guardar', 'correo que la base no acepta', d =>
    d.directorio.guardar(responsable(0, { cargo: 'Malo', correo: 'persona@gmail.com' }))
  );

  const LLAVE = '2026|2026411000000003|PAR-3|Organismo «ñ»';
  cada('cruces.guardarTema', 'poner', d => d.cruces.guardarTema(LLAVE, 'contractual'));
  cada('cruces.guardarTema', 'cambiar', d => d.cruces.guardarTema(LLAVE, 'obras'));
  cada('cruces.guardarTema', 'volver al automático', d => d.cruces.guardarTema(LLAVE, ''));
  paso('ci', 'cruces.guardarTema', 'tema que no existe', d => d.cruces.guardarTema(LLAVE, 'inventado'));
  paso('ci', 'cruces.guardarTema', 'quitar uno que no está', d => d.cruces.guardarTema('2026|no|esta|x', ''));
  cada('cruces.guardarRevision', 'confirmar', d =>
    d.cruces.guardarRevision('PAR|9', 'confirmado', 'nota "ñ"')
  );
  cada('cruces.guardarRevision', 'descartar sin nota', d => d.cruces.guardarRevision('PAR|9', 'descartado'));
  cada('cruces.guardarRevision', 'quitar', d => d.cruces.guardarRevision('PAR|9', ''));

  cada('actividad.registrarNotificacion', 'WhatsApp', (d, _m, x) =>
    d.actividad.registrarNotificacion({
      org: 'Organismo ficticio',
      n: x,
      nombre: 'Persona',
      tel: '573001112233',
      tpl: 'vencidos',
      mensaje: 'PRUEBA\nmensaje'
    })
  );
  cada('actividad.registrarNotificacion', 'correo, con lo mínimo', (d, _m, x) =>
    d.actividad.registrarNotificacion({
      org: 'Organismo ficticio',
      n: x,
      canal: 'correo',
      correo: 'a@cali.gov.co'
    })
  );
  cada('actividad.registrarInforme', 'con y sin corte', (d, _m, x) =>
    d.actividad.registrarInforme({
      alcance: 'Todas las dependencias',
      vigencias: '2025, 2026',
      corte: x % 2 ? '2026-10-31' : '',
      n: x,
      huella: 'HUELLA-' + x
    })
  );
  cada('auditoria.verificar', 'cadena completa', d => d.auditoria.verificar());

  // ---------- Grupo 2: requerimientos (y la carga del Excel del histórico) ----------
  grupo = 'requerimientos';
  const req = (x: number, cambios: Record<string, unknown> = {}) => ({
    radicado: '2026EE' + String(700000 + x),
    vigencia: 2026,
    ente_id: e.ente,
    dependencia_id: A,
    asunto: 'PRUEBA · paridad "' + x + '" ñ',
    fecha_radicacion: '2026-11-03',
    fecha_limite: '2026-11-20',
    ...cambios
  });
  cada('requerimientos.crear', 'en la dependencia A', (d, _m, x) => d.requerimientos.crear(req(x)));
  paso('enlB', 'requerimientos.crear', 'en su dependencia (B)', d =>
    d.requerimientos.crear(req(90001, { dependencia_id: B }))
  );
  paso('admin', 'requerimientos.crear', 'otro en la B', d =>
    d.requerimientos.crear(req(90002, { dependencia_id: B }))
  );
  paso('admin', 'requerimientos.crear', 'radicado repetido', d => d.requerimientos.crear(req(90002)));
  paso('admin', 'requerimientos.crear', 'radicado con mal formato', d =>
    d.requerimientos.crear(req(0, { radicado: 'abc' }))
  );
  paso('admin', 'requerimientos.crear', 'límite antes de la radicación', d =>
    d.requerimientos.crear(req(90003, { fecha_limite: '2026-11-01' }))
  );
  paso('admin', 'requerimientos.crear', 'ente que no existe', d =>
    d.requerimientos.crear(req(90004, { ente_id: 999999999 }))
  );
  /** Toma el id por el radicado (distinto en cada base cuando se creó en la prueba). */
  const buscar = (clave: string, radicado: string) =>
    paso('admin', 'requerimientos.lista', 'buscar ' + radicado, async (d, m) => {
      const r = (await d.requerimientos.lista(2026)).find(x => x.radicado === radicado);
      m[clave] = r?.id ?? falta(radicado);
      return r;
    });
  buscar('reqA', '2026EE00000101');
  buscar('reqB', '2026EE00000102');
  buscar('reqNuevo', '2026EE' + (700000 + 90002));
  // Script 62 (falla 9): solo el Super administrador corrige, con motivo; la auditoría guarda antes y después
  const correccion = (cambios: Partial<CorreccionRequerimiento> = {}): CorreccionRequerimiento => {
    const { radicado, ente_id, fecha_radicacion, fecha_limite } = req(90002);
    return {
      radicado,
      ente_id,
      dependencia_id: B,
      asunto: 'PRUEBA · paridad corregido ñ',
      fecha_radicacion,
      fecha_limite,
      motivo: 'Corrección de paridad: el asunto quedó mal escrito',
      ...cambios
    };
  };
  cada('requerimientos.corregir', 'sin motivo', (d, m) =>
    d.requerimientos.corregir(de(m, 'reqNuevo'), correccion({ motivo: ' ' }))
  );
  paso('admin', 'requerimientos.corregir', 'uno que no existe', d =>
    d.requerimientos.corregir(NO_EXISTE, correccion())
  );
  cada('requerimientos.corregir', 'el asunto, con motivo', (d, m) =>
    d.requerimientos.corregir(de(m, 'reqNuevo'), correccion())
  );
  const R = (m: Memoria, k: string, radicado: string) => ({ id: de(m, k), radicado, vigencia: 2026 });
  const ORFEO = (x: number) => '20264120' + String(x).padStart(8, '0');
  paso('secA', 'requerimientos.cerrar', 'ORFEO con mal formato', (d, m) =>
    d.requerimientos.cerrar(R(m, 'reqA', '2026EE00000101'), '123', '2026-11-10', pdf('x'))
  );
  paso('secA', 'requerimientos.cerrar', 'fecha futura', (d, m) =>
    d.requerimientos.cerrar(R(m, 'reqA', '2026EE00000101'), ORFEO(1), '2099-01-01', pdf('x'))
  );
  paso('secA', 'requerimientos.cerrar', 'fecha anterior a la radicación', (d, m) =>
    d.requerimientos.cerrar(R(m, 'reqA', '2026EE00000101'), ORFEO(1), '2001-01-01', pdf('x'))
  );
  paso('secA', 'requerimientos.cerrar', 'un requerimiento que no existe', d =>
    d.requerimientos.cerrar(
      { id: NO_EXISTE, radicado: '2026EE999999', vigencia: 2026 },
      ORFEO(1),
      '2026-11-10',
      pdf('x')
    )
  );
  cada('requerimientos.cerrar', 'el de la dependencia A', (d, m, x) =>
    d.requerimientos.cerrar(R(m, 'reqA', '2026EE00000101'), ORFEO(x), '2026-11-28', pdf('cierre ' + x))
  );
  paso('admin', 'requerimientos.lista', 'tras el cierre', async (d, m) => {
    const r = (await d.requerimientos.lista(2026)).find(x => x.id === de(m, 'reqA'));
    m.soporteA = r?.soporte_path ?? falta('el PDF del cierre');
    m.orfeoA = r?.orfeo_salida ?? falta('el ORFEO del cierre');
    return r;
  });
  paso('admin', 'requerimientos.cerrar', 'ORFEO ya usado en otro', (d, m) =>
    d.requerimientos.cerrar(R(m, 'reqB', '2026EE00000102'), de(m, 'orfeoA'), '2026-11-28', pdf('y'))
  );
  cada('requerimientos.urlSoporte', 'PDF del requerimiento de la A', (d, m) =>
    d.requerimientos.urlSoporte(de(m, 'soporteA'))
  );
  paso('admin', 'requerimientos.urlSoporte', 'PDF que no existe', d =>
    d.requerimientos.urlSoporte('2026/inexistente_1765000000000.pdf')
  );
  for (const canal of ['registro', 'whatsapp', 'correo', 'disciplinario'])
    cada('requerimientos.escalar', canal, (d, m) => d.requerimientos.escalar(de(m, 'reqB'), canal), [
      'inactivo',
      'enlA',
      'secB',
      'enlB',
      'alcalde',
      'ci',
      'admin'
    ]);
  paso('admin', 'requerimientos.escalar', 'canal que no existe', (d, m) =>
    d.requerimientos.escalar(de(m, 'reqB'), 'paloma')
  );
  paso('admin', 'requerimientos.escalar', 'uno ya cerrado', (d, m) =>
    d.requerimientos.escalar(de(m, 'reqA'), 'registro')
  );
  paso('admin', 'requerimientos.escalar', 'uno que no existe', d =>
    d.requerimientos.escalar(NO_EXISTE, 'registro')
  );
  // Script 63: solo el Super administrador reabre un cerrado por error, con motivo; después se cierra otra vez
  const MOTIVO_REAPERTURA = 'Paridad: se cerró con el ORFEO de otro requerimiento';
  cada('requerimientos.reabrir', 'sin motivo', (d, m) => d.requerimientos.reabrir(de(m, 'reqA'), ' '));
  paso('admin', 'requerimientos.reabrir', 'uno que no existe', d =>
    d.requerimientos.reabrir(NO_EXISTE, MOTIVO_REAPERTURA)
  );
  paso('admin', 'requerimientos.reabrir', 'uno abierto', (d, m) =>
    d.requerimientos.reabrir(de(m, 'reqB'), MOTIVO_REAPERTURA)
  );
  cada('requerimientos.reabrir', 'el de la dependencia A, con motivo', (d, m) =>
    d.requerimientos.reabrir(de(m, 'reqA'), MOTIVO_REAPERTURA)
  );
  paso('secA', 'requerimientos.cerrar', 'otra vez, tras reabrir', (d, m) =>
    d.requerimientos.cerrar(R(m, 'reqA', '2026EE00000101'), ORFEO(77), '2026-11-28', pdf('de nuevo'))
  );
  // Script 70 y 71: el Super administrador y Control Interno cierran con el radicado ORFEO de respuesta, sin PDF, con
  // motivo (Control Interno lo hace primero: el Super administrador encuentra el requerimiento ya cerrado)
  const MOTIVO_ORFEO = 'Paridad: respondido en ORFEO, cierre sin PDF';
  cada('requerimientos.revisarCierreOrfeo', 'el de la dependencia B, con radicado', (d, m) =>
    d.requerimientos.revisarCierreOrfeo([{ id: de(m, 'reqB'), salida: ORFEO(88) }])
  );
  paso(
    'admin',
    'requerimientos.revisarCierreOrfeo',
    'uno que no existe, uno cerrado y uno sin radicado sin nota',
    (d, m) =>
      d.requerimientos.revisarCierreOrfeo([
        { id: NO_EXISTE, salida: ORFEO(89) },
        { id: de(m, 'reqA'), salida: ORFEO(90) },
        { id: de(m, 'reqB'), salida: 'SIN_RADICADO' }
      ])
  );
  cada('requerimientos.cerrarConOrfeo', 'sin motivo', (d, m) =>
    d.requerimientos.cerrarConOrfeo([{ id: de(m, 'reqB'), salida: ORFEO(88) }], ' ')
  );
  paso('admin', 'requerimientos.cerrarConOrfeo', 'ORFEO de salida ya usado', (d, m) =>
    d.requerimientos.cerrarConOrfeo([{ id: de(m, 'reqB'), salida: ORFEO(77) }], MOTIVO_ORFEO)
  );
  cada('requerimientos.cerrarConOrfeo', 'el de la dependencia B, con motivo', (d, m) =>
    d.requerimientos.cerrarConOrfeo([{ id: de(m, 'reqB'), salida: ORFEO(88) }], MOTIVO_ORFEO)
  );
  // Script 71: «Conectar con ORFEO». Control Interno deja la solicitud en cola; el Super administrador recibe la misma
  // (nunca dos activas)
  cada('requerimientos.solicitarRevisionOrfeo', 'pedir la revisión de ORFEO', d =>
    d.requerimientos.solicitarRevisionOrfeo()
  );

  const fila = (x: number, organismo: string, abierta: boolean): FilaHistorico => ({
    vigencia: 2026,
    hoja_excel: 'CONTROL',
    radicacion_ente: 'CARGA-' + x,
    ente: 'Contraloría ficticia',
    orfeo_entrada: abierta ? '2026411' + String(x).padStart(8, '0') : null,
    fecha_recibo: '2026-10-01',
    organismo,
    tipo_organismo: 'Secretaría',
    asunto: x % 2 ? 'PRUEBA · carga "ñ"' : null,
    termino_dias_habiles: 15,
    fecha_maxima: '2026-10-22',
    orfeo_respuesta: abierta ? null : '2026412' + String(x).padStart(8, '0'),
    fecha_respuesta: abierta ? null : '2026-10-10',
    respondio: abierta ? 'No' : 'Sí',
    tardia: 'No',
    oportunidad: abierta ? 'Sin respuesta (vencida)' : 'A tiempo',
    retraso_dias_habiles: null,
    dias_habiles_responder: abierta ? null : 6,
    estado_excel: null,
    observaciones: 'obs',
    fila_excel: x + 1
  });
  const cargar = async (d: DatosApi, vigencias = [2026], corte = '2026-10-31') => {
    const deps = await d.catalogos.dependencias();
    const organismo = deps.find(x => x.id === A)?.nombre ?? 'Organismo ficticio';
    const filas = Array.from({ length: 12 }, (_, i) => fila(i + 1, organismo, i % 3 === 0));
    return d.historico.cargarVigencias({ vigencias, archivos: ['paridad ñ.xlsx'], corte, filas });
  };
  cada('historico.cargarVigencias', 'vigencia 2026 (reemplaza)', d => cargar(d));
  paso('admin2', 'historico.cargarVigencias', 'filas de otra vigencia', d => cargar(d, [2025]));
  paso('admin3', 'historico.cargarVigencias', 'otra vez la misma vigencia', d => cargar(d));
  paso('admin', 'requerimientos.lista', 'buscar un caso que vino del Excel', async (d, m) => {
    const r = (await d.requerimientos.lista(2026)).find(x => x.radicado === 'CARGA-1');
    m.reqExcel = r?.id ?? falta('un caso abierto del Excel');
    m.radExcel = r?.radicado ?? '';
    return r;
  });
  paso('secA', 'requerimientos.cerrar', 'un caso que vino del Excel', (d, m) =>
    d.requerimientos.cerrar(R(m, 'reqExcel', de(m, 'radExcel')), ORFEO(88), '2026-11-28', pdf('excel'))
  );
  cada('historico.radicados', 'con un cierre hecho en la app', d => d.historico.radicados());
  cada('historico.radicados', 'otra vez, sin cambios (el backend responde 304)', d =>
    d.historico.radicados()
  );

  // ---------- Grupo 3: planes de mejoramiento ----------
  grupo = 'planes';
  const plan = (x: number, cambios: Record<string, unknown> = {}) => ({
    formato: 'PM_01_CGSC',
    contraloria: 'Contraloría ficticia',
    ejercicio: 'PRUEBA · plan de paridad ' + x,
    tipo_ejercicio: 'Actuación especial',
    fecha_suscripcion: '2026-11-15',
    vigencia_pvcft: '2025',
    periodo_auditado: '2024',
    modalidad: '',
    nit: '',
    numero_informe: 'PARIDAD-' + x,
    fecha_informe: null,
    radicado_orfeo: '',
    estado: 'formulacion',
    resolucion: '',
    fecha_radicacion_informe: null,
    direccion_tecnica: '',
    requerimiento_id: null,
    entidad: 'Distrito Especial de Santiago de Cali',
    representante_legal: '',
    ordenador_gasto: '',
    observaciones: 'con "comillas" y ñ',
    ...cambios
  });
  const guardarEn =
    (
      clave: string,
      tipo: 'plan' | 'hall' | 'acc' | 'pror' | 'inf' | 'tras',
      datos: (m: Memoria, x: number) => Record<string, unknown>
    ) =>
    async (d: DatosApi, m: Memoria, x = 0) => {
      const id = await d.planes.guardar(tipo, datos(m, x));
      m[clave] = id;
      return id;
    };
  cada(
    'planes.guardar',
    'plan: crear',
    guardarEn('plan', 'plan', (_m, x) => plan(x))
  );
  paso(
    'admin',
    'planes.guardar',
    'plan: nace en ejecución',
    guardarEn('-', 'plan', () => plan(0, { estado: 'en_ejecucion' }))
  );
  // Script 60: la ventana ofrece «Cerrado» también al crear y entonces manda el motivo (Formularios.tsx, `cierra`)
  paso(
    'ci',
    'planes.guardar',
    'plan: nace cerrado con su motivo',
    guardarEn('-', 'plan', () =>
      plan(0, { estado: 'cerrado', cierre_motivo: 'Cerrado por la Contraloría (dato ficticio)' })
    )
  );
  paso(
    'ci',
    'planes.guardar',
    'plan: ejercicio muy corto',
    guardarEn('-', 'plan', () => plan(0, { ejercicio: 'ab' }))
  );
  cada('planes.guardar', 'plan: actualizar', (d, m, x) =>
    d.planes.guardar('plan', plan(x, { fecha_informe: '2026-11-01' }), de(m, 'plan'))
  );
  paso('admin', 'planes.guardar', 'plan: actualizar uno que no existe', d =>
    d.planes.guardar('plan', plan(0), NO_EXISTE)
  );
  // Ediciones a la vez (PR #254): con la versión vigente se guarda; con una vieja, el mismo aviso en los dos caminos
  paso('ci', 'planes.guardar', 'plan: actualizar con la versión vigente', async (d, m) => {
    const p = (await d.planes.datos()).planes.find(x => x.id === de(m, 'plan')) ?? falta('el plan');
    return d.planes.guardar('plan', { observaciones: 'con versión' }, p.id, p.updated_at);
  });
  paso('admin', 'planes.guardar', 'plan: actualizar con una versión vieja', (d, m) =>
    d.planes.guardar('plan', { observaciones: 'pisaría' }, de(m, 'plan'), '2000-01-01T00:00:00+00:00')
  );
  const hallazgo = (m: Memoria, x: number, cambios: Record<string, unknown> = {}) => ({
    plan_id: de(m, 'plan'),
    numero: 'H' + x,
    descripcion: 'PRUEBA · hallazgo de paridad ' + x,
    causa: '',
    efecto: 'efecto «ñ»',
    connotaciones: ['administrativa', 'fiscal'],
    cuantia: 1234567.5,
    macroproceso: '',
    dependencia_id: A, // la ventana la pide siempre
    orden: x,
    ...cambios
  });
  cada(
    'planes.guardar',
    'hallazgo: crear',
    guardarEn('hall', 'hall', (m, x) => hallazgo(m, x))
  );
  paso('ci', 'planes.guardar', 'hallazgo: número repetido', async (d, m) => {
    await d.planes.guardar('hall', hallazgo(m, 900));
    return d.planes.guardar('hall', hallazgo(m, 900));
  });
  paso(
    'ci',
    'planes.guardar',
    'hallazgo: sin cuantía ni connotaciones',
    guardarEn('hall2', 'hall', m => hallazgo(m, 901, { cuantia: null, connotaciones: [] }))
  );
  paso(
    'ci',
    'planes.guardar',
    'hallazgo: plan que no existe',
    guardarEn('-', 'hall', m => hallazgo(m, 902, { plan_id: NO_EXISTE }))
  );
  cada('planes.guardar', 'hallazgo: cambiar la dependencia', (d, m, x) =>
    d.planes.guardar('hall', { dependencia_id: x % 2 ? A : B, macroproceso: 'cambio ' + x }, de(m, 'hall'))
  );
  paso('ci', 'planes.guardar', 'hallazgo: dependencia que no existe', (d, m) =>
    d.planes.guardar('hall', { dependencia_id: 999999 }, de(m, 'hall'))
  );
  paso(
    'ci',
    'planes.guardar',
    'hallazgo: sin dependencia',
    guardarEn('-', 'hall', m => hallazgo(m, 903, { dependencia_id: null }))
  );
  // Lo que manda la pantalla (Formulacion.tsx:323); `causa` es el texto del informe y no lo toca la dependencia (script 50)
  const analisis = (x: number) => ({
    causa_metodo: 'cinco_porques',
    causa_raiz: 'Raíz del problema de paridad ' + x,
    causa_detalle: { porques: ['uno', 'dós'] }
  });
  cada('planes.guardar', 'hallazgo: la causa (dependencia A)', (d, _m, x) =>
    d.planes.guardar('hall', analisis(x), SEM + 'c3')
  );
  paso('secA', 'planes.guardar', 'hallazgo: el texto del informe', d =>
    d.planes.guardar('hall', { causa: 'otra' }, SEM + 'c3')
  );
  const accion = (x: number, cambios: Record<string, unknown> = {}) => ({
    plan_id: PLAN_FORM,
    hallazgo_id: SEM + 'c3',
    accion: 'PRUEBA · acción de paridad ' + x,
    proposito: 'propósito',
    actividad: 'actividad',
    meta: 'meta',
    unidad_medida: 'Porcentaje',
    cantidad: 2.5,
    fecha_inicio: '2026-11-15',
    fecha_fin: '2026-12-31',
    dependencia_id: A,
    responsable: 'Responsable ficticio',
    fuente_verificacion: '',
    lugar_verificacion: '',
    orden: x,
    ...cambios
  });
  cada(
    'planes.guardar',
    'acción: crear en un hallazgo de la A',
    guardarEn('acc', 'acc', (_m, x) => accion(x))
  );
  paso(
    'secA',
    'planes.guardar',
    'acción: termina antes de empezar',
    guardarEn('-', 'acc', () => accion(0, { fecha_fin: '2026-01-01' }))
  );
  paso(
    'secA',
    'planes.guardar',
    'acción: hallazgo de otra dependencia',
    guardarEn('-', 'acc', () => accion(0, { hallazgo_id: SEM + 'c4' }))
  );
  cada('planes.guardar', 'acción: actualizar', (d, m, x) =>
    // Al editar, la pantalla no manda el orden (Formularios.tsx:629)
    d.planes.guardar('acc', { ...accion(x, { cantidad: 100 }), orden: undefined }, de(m, 'acc'))
  );
  cada('planes.eliminar', 'acción', (d, m) => d.planes.eliminar('acc', de(m, 'acc'), MOTIVO));
  paso('secA', 'planes.eliminar', 'acción que no existe', d => d.planes.eliminar('acc', NO_EXISTE, MOTIVO));
  cada('planes.eliminar', 'hallazgo', (d, m) => d.planes.eliminar('hall', de(m, 'hall'), MOTIVO));

  // El recorrido completo: formular → enviar → devolver → reenviar → validar → plan firmado → suscripción → avance
  cada('planes.enviarFormulacion', 'hallazgo de la A', d => d.planes.enviarFormulacion(SEM + 'c3'));
  cada('planes.revisarFormulacion', 'devolver', d =>
    d.planes.revisarFormulacion(SEM + 'c3', 'devuelto', 'Falta la raíz')
  );
  paso('ci', 'planes.revisarFormulacion', 'devolver sin observación', d =>
    d.planes.revisarFormulacion(SEM + 'c3', 'devuelto', '')
  );
  paso('enlA', 'planes.enviarFormulacion', 'reenviar', d => d.planes.enviarFormulacion(SEM + 'c3'));
  cada('planes.revisarFormulacion', 'validar', d => d.planes.revisarFormulacion(SEM + 'c3', 'validado', ''));
  paso('secA', 'planes.guardar', 'hallazgo: la causa de uno ya validado', d =>
    d.planes.guardar('hall', analisis(0), SEM + 'c3')
  );
  const suscribir = (d: DatosApi) =>
    d.planes.guardar(
      'plan',
      {
        estado: 'en_ejecucion',
        fecha_suscripcion: '2026-11-25',
        radicado_orfeo: '20264110000077',
        suscrito_nombre: 'Alcalde Ficticio',
        suscrito_cargo: 'Alcalde Distrital de Santiago de Cali',
        representante_legal: 'Alcalde Ficticio'
      },
      PLAN_FORM
    );
  paso('ci', 'planes.guardar', 'suscripción: con un hallazgo sin validar', d => suscribir(d));
  paso('secB', 'planes.guardar', 'hallazgo: la causa (dependencia B)', d =>
    d.planes.guardar('hall', analisis(1), SEM + 'c4')
  );
  paso('secB', 'planes.enviarFormulacion', 'hallazgo de la B', d => d.planes.enviarFormulacion(SEM + 'c4'));
  paso('ci', 'planes.revisarFormulacion', 'validar el de la B', d =>
    d.planes.revisarFormulacion(SEM + 'c4', 'validado', '')
  );
  paso('ci', 'planes.guardar', 'suscripción: sin el plan firmado', d => suscribir(d));
  paso('secA', 'planes.cargarPlanFirmado', 'nombre del ordenador muy corto', d =>
    d.planes.cargarPlanFirmado(PLAN_FORM, pdf('firmado'), 'Ana')
  );
  cada(
    'planes.cargarPlanFirmado',
    'plan firmado',
    (d, _m, x) => d.planes.cargarPlanFirmado(PLAN_FORM, pdf('firmado ' + x), 'Ordenador Ficticio ' + x),
    ['inactivo', 'sinDep', 'alcalde', 'ci', 'admin', 'enlA', 'secA']
  );
  cada('planes.marcarSia', 'antes de suscribir', d => d.planes.marcarSia(PLAN_FORM, '2026-11-26'));
  cada('planes.guardar', 'suscripción', d => suscribir(d));
  paso('ci', 'planes.marcarSia', 'plan que no existe', d => d.planes.marcarSia(NO_EXISTE, '2026-11-26'));

  const reportar = (
    d: DatosApi,
    x: number,
    cambios: Record<string, unknown> = {},
    adjunto: ArchivoDocumento | null = pdf('avance ' + x)
  ) =>
    d.planes.reportar(
      { id: SEM + 'd3', plan_id: PLAN_FORM },
      {
        fecha_corte: '2026-11-28',
        cantidad: 1.25,
        descripcion: 'PRUEBA · avance ' + x + ' ñ',
        radicado_orfeo: '',
        ...cambios
      },
      adjunto
    );
  paso('secA', 'planes.reportar', 'sin PDF ni ORFEO', d => reportar(d, 0, {}, null));
  paso('secA', 'planes.reportar', 'fecha futura', d => reportar(d, 0, { fecha_corte: '2099-01-01' }));
  paso('secA', 'planes.reportar', 'descripción muy corta', d => reportar(d, 0, { descripcion: 'corta' }));
  cada('planes.reportar', 'con PDF', (d, _m, x) => reportar(d, x));
  const avancePorRevisar = (perfil: string) =>
    paso(perfil, 'planes.datos', 'buscar el avance por revisar', async (d, m) => {
      const v = (await d.planes.datos()).avances.find(
        y => y.accion_id === SEM + 'd3' && y.estado === 'reportado'
      );
      m.avance = v?.id ?? falta('un avance por revisar');
      m.soporteAvance = v?.soporte_path || m.soporteAvance || '';
      return v;
    });
  avancePorRevisar('admin');
  cada('planes.revisar', 'devolver', (d, m) =>
    d.planes.revisar(de(m, 'avance'), 'devuelto', 'Falta el soporte')
  );
  paso('enlA', 'planes.reportar', 'de nuevo, solo con ORFEO', d =>
    reportar(d, 1, { radicado_orfeo: '20264110000099' }, null)
  );
  avancePorRevisar('admin');
  paso('ci', 'planes.revisar', 'validar', (d, m) => d.planes.revisar(de(m, 'avance'), 'validado', ''));
  paso('ci', 'planes.revisar', 'validar uno ya validado', (d, m) =>
    d.planes.revisar(de(m, 'avance'), 'validado', '')
  );
  paso('enlA', 'planes.reportar', 'cantidad menor que la validada', d => reportar(d, 2, { cantidad: 0.5 }));

  // Seguimiento de Control Interno sobre una acción en ejecución
  const enAccion = (detalle: string, datos: (x: number) => Record<string, unknown>) =>
    cada('planes.guardar', detalle, (d, _m, x) => d.planes.guardar('acc', datos(x), SEM + 'd1'));
  enAccion('acción: observación de Control Interno', x => ({
    obs_ci: 'Observación ' + x,
    obs_ci_estado: 'pendiente',
    obs_ci_at: '2026-11-30T15:00:00.000Z'
  }));
  enAccion('acción: calificación', () => ({ cal_cumplimiento: 2, cal_efectividad: 2 }));
  paso('ci', 'planes.guardar', 'acción: calificación que la norma no admite', d =>
    d.planes.guardar('acc', { cal_cumplimiento: 2, cal_efectividad: 1 }, SEM + 'd1')
  );
  enAccion('acción: seguimiento del DACI', x => ({
    daci_verificacion: 'verificada',
    daci_fecha: '2026-11-30',
    daci_observacion: 'ñ ' + x,
    daci_por: 'ci.ficticio@ficticio.test'
  }));
  cada('planes.guardar', 'plan: evaluación de la CGSC', d =>
    d.planes.guardar('plan', { puntaje_cgsc: 79.55, eval_cgsc_fecha: '2026-11-30' }, PLAN_EJEC)
  );
  cada('planes.guardar', 'hallazgo: evaluación de la CGSC', d =>
    d.planes.guardar(
      'hall',
      { eval_cgsc: 'parcialmente_efectiva', eval_cgsc_obs: 'obs', eval_cgsc_fecha: '2026-11-30' },
      SEM + 'c1'
    )
  );

  const traslado = (x: number, cambios: Record<string, unknown> = {}) => ({
    plan_id: PLAN_EJEC,
    hallazgo_id: SEM + 'c1',
    tipo: 'fiscal',
    estado: 'trasladado',
    destino: 'Destino ficticio ' + x,
    radicado: '',
    fecha: null,
    observaciones: '',
    ...cambios
  });
  cada(
    'planes.guardar',
    'traslado: crear',
    guardarEn('tras', 'tras', (_m, x) => traslado(x))
  );
  cada('planes.guardar', 'traslado: actualizar', (d, m, x) =>
    d.planes.guardar('tras', traslado(x, { estado: 'archivado', fecha: '2026-11-01' }), de(m, 'tras'))
  );
  cada('planes.eliminar', 'traslado', (d, m) => d.planes.eliminar('tras', de(m, 'tras')));
  const prorroga = (cambios: Record<string, unknown> = {}) => ({
    plan_id: PLAN_EJEC,
    accion_id: SEM + 'd1',
    tipo: 'accion',
    corte: null,
    fecha_solicitud: '2026-11-20',
    radicado_solicitud: '20264110000055',
    fecha_vencimiento_anterior: '2026-12-31',
    fecha_nueva: '2027-02-28',
    estado: 'solicitada',
    observaciones: '',
    ...cambios
  });
  cada(
    'planes.guardar',
    'prórroga: solicitar',
    guardarEn('pror', 'pror', () => prorroga())
  );
  paso(
    'ci',
    'planes.guardar',
    'prórroga: fecha nueva anterior',
    guardarEn('-', 'pror', () => prorroga({ fecha_nueva: '2026-01-01' }))
  );
  cada(
    'planes.resolverProrroga',
    'negada',
    (d, m) => d.planes.resolverProrroga(de(m, 'pror'), 'negada', '20264110000066', '2026-11-25'),
    ['inactivo', 'enlA', 'secA', 'alcalde', 'ci']
  );
  paso(
    'ci',
    'planes.guardar',
    'prórroga: solicitar otra',
    guardarEn('pror', 'pror', () => prorroga())
  );
  paso('ci', 'planes.resolverProrroga', 'concedida (cambia la fecha de la acción)', (d, m) =>
    d.planes.resolverProrroga(de(m, 'pror'), 'concedida', '20264110000067', '2026-11-26')
  );
  paso('ci', 'planes.resolverProrroga', 'ya resuelta', (d, m) =>
    d.planes.resolverProrroga(de(m, 'pror'), 'negada', '1', '2026-11-26')
  );
  const informe = (corte: string) => ({
    plan_id: PLAN_EJEC,
    corte,
    fecha_envio: '2026-07-15',
    radicado_orfeo: '',
    documento_id: null,
    observaciones: ''
  });
  cada(
    'planes.guardar',
    'informe semestral: registrar',
    guardarEn('inf', 'inf', () => informe('2026-06-30'))
  );
  paso(
    'ci',
    'planes.guardar',
    'informe semestral: corte que no es',
    guardarEn('-', 'inf', () => informe('2026-05-31'))
  );

  // Archivo documental
  const meta = (cambios: Partial<MetaDocumento> = {}): MetaDocumento => ({
    plan_id: PLAN_EJEC,
    tipo: 'oficio',
    radicado_orfeo: '20264110000044',
    observaciones: 'obs ñ',
    ...cambios
  });
  cada('planes.subirDocumento', 'PDF del plan', async (d, m, x) => {
    const id = await d.planes.subirDocumento(archivo(`%PDF-1.4 doc ${x}`, `Oficio «ñ» ${x}.pdf`), meta());
    m.doc = id;
    return id;
  });
  paso('ci', 'planes.subirDocumento', 'sin plan', d =>
    d.planes.subirDocumento(archivo('%PDF-1.4 suelto', 'suelto.pdf'), { plan_id: null, tipo: '' })
  );
  paso('ci', 'planes.subirDocumento', 'tipo de documento que no existe', d =>
    d.planes.subirDocumento(archivo('%PDF-1.4 x', 'x.pdf'), meta({ tipo: 'inventado' }))
  );
  paso('ci', 'planes.subirDocumento', 'contenido que no es PDF', d =>
    d.planes.subirDocumento(archivo('hola', 'x.pdf'), meta())
  );
  paso('admin', 'planes.datos', 'buscar el documento', async (d, m) => {
    const x = ((await d.planes.datos()).documentos ?? []).find(y => y.id === de(m, 'doc'));
    m.docPath = x?.path ?? falta('el documento');
    return x;
  });
  const documento = (m: Memoria) => ({ id: de(m, 'doc'), path: de(m, 'docPath') }) as DocumentoArchivo;
  cada('planes.contenidoDocumento', 'el del plan', (d, m) => d.planes.contenidoDocumento(documento(m)));
  cada('planes.descargarArchivo', 'del archivo documental', (d, m) =>
    d.planes.descargarArchivo({
      deposito: 'archivo',
      path: de(m, 'docPath'),
      nombre: '',
      sha256: '',
      origen: ''
    })
  );
  cada('planes.descargarArchivo', 'soporte de un avance', (d, m) =>
    d.planes.descargarArchivo({
      deposito: 'soportes',
      path: de(m, 'soporteAvance'),
      nombre: '',
      sha256: '',
      origen: ''
    })
  );
  cada('planes.descargarArchivo', 'solo comprobar la huella', (d, m) =>
    d.planes.descargarArchivo(
      { deposito: 'soportes', path: de(m, 'soporteAvance'), nombre: '', sha256: '', origen: '' },
      'verificacion'
    )
  );
  paso('admin', 'planes.descargarArchivo', 'uno que no existe', d =>
    d.planes.descargarArchivo({
      deposito: 'archivo',
      path: 'general/no_existe.pdf',
      nombre: '',
      sha256: '',
      origen: ''
    })
  );
  cada('planes.moverDocumento', 'a la papelera', (d, m) => d.planes.moverDocumento(de(m, 'doc'), true));
  cada('planes.contenidoDocumento', 'en la papelera', (d, m) => d.planes.contenidoDocumento(documento(m)));
  paso('ci', 'planes.moverDocumento', 'restaurar', (d, m) => d.planes.moverDocumento(de(m, 'doc'), false));
  paso('admin', 'planes.moverDocumento', 'otra vez a la papelera', (d, m) =>
    d.planes.moverDocumento(de(m, 'doc'), true)
  );
  cada('planes.purgarDocumento', 'desde la papelera', (d, m) => d.planes.purgarDocumento(documento(m)));
  // La pantalla solo ofrece borrar lo que está en la papelera; aquí se llama directo con un documento aparte
  paso('admin', 'planes.subirDocumento', 'otro PDF del plan', async (d, m) => {
    m.doc = await d.planes.subirDocumento(archivo('%PDF-1.4 otro', 'otro.pdf'), meta());
    m.docPath =
      ((await d.planes.datos()).documentos ?? []).find(y => y.id === m.doc)?.path ?? falta('el documento');
    return m.doc;
  });
  paso('admin', 'planes.purgarDocumento', 'sin pasar por la papelera', (d, m) =>
    d.planes.purgarDocumento(documento(m))
  );

  // Importar, eliminar un plan y restaurarlo
  const carga = (x: number, hallazgos = true) => ({
    archivo: 'paridad.xlsx',
    plan: {
      formato: 'PM_01_CGSC',
      contraloria: 'Contraloría ficticia',
      entidad: 'Distrito Especial de Santiago de Cali',
      nit: '',
      representante_legal: '',
      ordenador_gasto: '',
      ejercicio: 'PRUEBA · importado ' + x,
      tipo_ejercicio: '',
      modalidad: '',
      vigencia_pvcft: '2025',
      periodo_auditado: '2024',
      numero_informe: 'IMP-' + x,
      radicado_orfeo: '',
      fecha_informe: null,
      fecha_suscripcion: '2026-01-15',
      estado: 'en_ejecucion',
      observaciones: '',
      ente_id: null
    },
    hallazgos: hallazgos
      ? [
          {
            numero: '1',
            descripcion: 'PRUEBA · hallazgo importado',
            causa: 'causa',
            efecto: '',
            connotaciones: ['administrativa'],
            cuantia: 10.5,
            macroproceso: '',
            dependencia_id: A,
            dependencia_texto: 'Dependencia A',
            acciones: [
              {
                dependencia_id: A,
                responsable: 'r',
                accion: 'PRUEBA · acción importada',
                proposito: '',
                actividad: '',
                meta: '',
                unidad_medida: 'Unidades',
                cantidad: 4,
                fuente_verificacion: '',
                lugar_verificacion: '',
                fecha_inicio: '2026-01-15',
                fecha_fin: '2026-12-15',
                avance: 2,
                fecha_corte: '2026-06-30',
                descripcion_avance: 'PRUEBA · avance importado',
                obs_ci: ''
              }
            ]
          }
        ]
      : []
  });
  cada('planes.importar', 'plan con hallazgo, acción y avance', async (d, m, x) => {
    const id = await d.planes.importar(carga(x));
    m.importado = id;
    return id;
  });
  paso('ci', 'planes.importar', 'sin hallazgos', d => d.planes.importar(carga(0, false)));
  cada('planes.eliminarPlan', 'el creado en la prueba', (d, m) =>
    d.planes.eliminarPlan(de(m, 'plan'), MOTIVO)
  );
  paso('admin', 'planes.eliminarPlan', 'uno con avances reportados', d =>
    d.planes.eliminarPlan(PLAN_FORM, MOTIVO)
  );
  paso('admin', 'planes.eliminarPlan', 'uno que no existe', d => d.planes.eliminarPlan(NO_EXISTE, MOTIVO));
  paso('admin', 'planes.papelera', 'buscar el plan eliminado', async (d, m) => {
    const x = (await d.planes.papelera()).find(y => y.tabla === 'pm_planes');
    m.papelera = x?.audit_id ?? falta('el plan en la papelera');
    return x;
  });
  cada('planes.restaurar', 'el plan eliminado', (d, m) => d.planes.restaurar(de(m, 'papelera')));
  paso('admin', 'planes.restaurar', 'algo que no está en la papelera', d => d.planes.restaurar('999999999'));

  // ---------- Grupo 4: configuración, sistema y cuentas ----------
  grupo = 'sistema_cuentas';
  cada('sistema.guardar', 'días en rojo', (d, _m, x) => d.sistema.guardar({ dias_rojo: 1 + (x % 9) }));
  // Las cuatro tarjetas de PantallaConfiguracion.tsx (:49, :109, :146 y :219), cada una con sus campos
  paso('admin', 'sistema.guardar', 'parámetros', d =>
    d.sistema.guardar({ dias_rojo: 7, correo_disciplinario: 'disciplinario@cali.gov.co' })
  );
  paso('admin', 'sistema.guardar', 'quién firma los planes', d =>
    d.sistema.guardar({
      firmante_planes_nombre: 'Alcalde Ficticio',
      firmante_planes_cargo: 'Alcalde Distrital'
    })
  );
  paso('admin', 'sistema.guardar', 'resumen semanal', d => d.sistema.guardar({ resumen_activo: true }));
  paso('admin', 'sistema.guardar', 'aviso diario', d =>
    d.sistema.guardar({ avisos_activo: true, avisos_copia_correo: 'copia@cali.gov.co' })
  );
  paso('admin', 'sistema.guardar', 'lo mismo otra vez (sin cambios)', d =>
    d.sistema.guardar({ avisos_activo: true, avisos_copia_correo: 'copia@cali.gov.co' })
  );
  paso('admin', 'sistema.guardar', 'aviso de vencimiento de requerimientos (script 66)', d =>
    d.sistema.guardar({ avisos_req_activo: true, avisos_req_copia_ci: 'enlace.ci@cali.gov.co' })
  );
  paso('admin', 'sistema.guardar', 'valor que la base no acepta', d => d.sistema.guardar({ dias_rojo: 0 }));
  cada('sistema.registrarError', 'error del navegador', (d, _m, x) =>
    d.sistema.registrarError('PRUEBA · error ' + x, { pantalla: 'planes', linea: x, nulo: null })
  );
  paso('admin', 'sistema.eventos', 'buscar un evento', async (d, m) => {
    const x = (await d.sistema.eventos())[0];
    m.evento = String(x?.id ?? falta('un evento'));
    return x;
  });
  cada('sistema.marcarRevisado', 'un evento', (d, m) => d.sistema.marcarRevisado(Number(de(m, 'evento'))));
  paso('admin', 'sistema.marcarRevisado', 'uno que no existe', d => d.sistema.marcarRevisado(999999999));
  cada('sistema.urlRespaldo', 'una copia que existe', d =>
    d.sistema.urlRespaldo('respaldo_2026-11-29_2300.json.gz')
  );
  paso('admin', 'sistema.urlRespaldo', 'una copia que no existe', d =>
    d.sistema.urlRespaldo('respaldo_2001-01-01_0000.json.gz')
  );
  cada('sistema.vistaPreviaAvisos', 'función con doble', d => d.sistema.vistaPreviaAvisos());
  cada('sistema.vistaPreviaAvisosRequerimientos', 'función con doble', d =>
    d.sistema.vistaPreviaAvisosRequerimientos()
  );
  cada('sistema.probarResumen', 'función con doble: el correo falla', d => d.sistema.probarResumen());
  cada('sistema.crearRespaldo', 'función con doble', d => d.sistema.crearRespaldo());

  cada('cuentas.gestionar', 'invitar (doble)', (d, _m, x) =>
    d.cuentas.gestionar('invitar', {
      correo: `ficticia${x}@cali.gov.co`,
      nombre: 'Persona Ficticia',
      rol: 'enlace',
      dependencia: e.nombres.A // el nombre, como PantallaCuentas.tsx:179-184
    })
  );
  paso('admin', 'cuentas.gestionar', 'invitar con otro dominio (doble)', d =>
    d.cuentas.gestionar('invitar', {
      correo: 'alguien@gmail.com',
      nombre: 'X',
      rol: 'enlace',
      dependencia: e.nombres.A
    })
  );
  for (const a of ['preparar', 'activar_invitar', 'enlace_clave', 'activar', 'desactivar'] as const)
    paso('admin', 'cuentas.gestionar', a + ' (doble)', d => d.cuentas.gestionar(a, { id: e.ids.enlB }));
  paso('admin', 'cuentas.gestionar', 'cambiar_correo (doble)', d =>
    d.cuentas.gestionar('cambiar_correo', { id: e.ids.enlB, correo: 'otra@cali.gov.co' })
  );
  cada('cuentas.claveTemporal', 'función con doble', d => d.cuentas.claveTemporal(e.ids.enlB ?? ''));
  const cuenta = (
    id: string | undefined,
    rol: 'enlace' | 'secretario' | 'admin',
    dependencia_id: number | null,
    activo = true
  ) => ({
    id: id ?? '',
    rol,
    dependencia_id,
    activo
  });
  cada('cuentas.guardar', 'cambiar el rol de otra cuenta', d =>
    d.cuentas.guardar(cuenta(e.ids.ci2, 'secretario', B))
  );
  paso('enlA', 'cuentas.guardar', 'volverse administrador', d =>
    d.cuentas.guardar(cuenta(e.ids.enlA, 'admin', null))
  );
  paso('admin', 'cuentas.guardar', 'activar directo una cuenta inactiva', d =>
    d.cuentas.guardar(cuenta(e.ids.inactivo, 'enlace', A, true))
  );
  paso('admin', 'cuentas.guardar', 'desactivar otra cuenta', d =>
    d.cuentas.guardar(cuenta(e.ids.ci2, 'secretario', B, false))
  );
  paso('admin', 'cuentas.guardar', 'quitarse a sí misma el rol', d =>
    d.cuentas.guardar(cuenta(e.ids.admin3, 'enlace', null))
  );
  paso('admin', 'cuentas.guardar', 'una cuenta que no existe', d =>
    d.cuentas.guardar(cuenta(NO_EXISTE, 'enlace', A))
  );

  // ---------- Otra vez todas las lecturas, con lo que cambió ----------
  lecturas('al terminar');

  // ---------- Más de 1000 filas: el tope por defecto de la API de Supabase ----------
  grupo = 'lectura';
  paso(
    'admin',
    'cruces.temasManuales',
    'con más de 1000 temas',
    async d => {
      const t = await d.cruces.temasManuales();
      return Object.keys(t).length;
    },
    "insert into public.tema_manual (row_key, tema) select 'VOLUMEN|' || g, 'fiscal' from generate_series(1, 1100) g"
  );
  paso(
    'admin',
    'cruces.revisiones',
    'con más de 1000 revisiones',
    async d => Object.keys(await d.cruces.revisiones()).length,
    "insert into public.cruce_revision (clave, estado) select 'VOLUMEN|' || g, 'confirmado' from generate_series(1, 1100) g"
  );
  return pasos;
}
