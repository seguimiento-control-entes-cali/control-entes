// Marco de la aplicación, con la MISMA estructura y clases de la 2.x (src/index.html, renderNav, renderTabbar y la
// barra superior de src/js/06-interfaz-base.js): menú lateral con escudo e íconos, barra superior con título,
// subtítulo, reloj y estado, aviso de demostración y barra inferior en el celular.
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { NavLink, Navigate, Route, Routes, useLocation, useParams } from 'react-router-dom';
import type { Perfil } from '../../datos/contratos';
import { nombreCorto } from '../../dominio/directorio';
import { ICONO, menuDe, pantallaInicial, pestanasDe, TITULO } from '../../dominio/menu';
import { NOMBRE_ROL, ROLES, type Rol } from '../../dominio/roles';
import { Icono, LimiteErrores, Tarjeta } from '../../shared/ui';
import { useInsignias } from './insignias';
import { useReportarErrores } from './reportar-errores';
import { conDependencia, datosVistaPrevia, type VistaPrevia } from './vista-previa';
import { ContextoDatos, useDatos } from '../sesion/contexto';
import { VentanaMiCuenta } from '../sesion/MiCuenta';
import { PantallaDirectorio } from '../directorio/PantallaDirectorio';
import { PantallaHistorico } from '../historico/PantallaHistorico';
import { PantallaCumplimiento } from '../cumplimiento/PantallaCumplimiento';
import { PantallaAuditoria } from '../auditoria/PantallaAuditoria';
import { PantallaActividad } from '../actividad/PantallaActividad';
import { PantallaCatalogo } from '../catalogos/PantallaCatalogo';
import { PantallaExpediente } from '../dependencia/PantallaExpediente';
import { PantallaCruces } from '../cruces/PantallaCruces';
import { PantallaMando } from '../mando/PantallaMando';
import { PantallaInforme } from '../informe/PantallaInforme';
import { PantallaNotificaciones } from '../notificaciones/PantallaNotificaciones';
import { ProveedorVigencia, SelectorVigencia } from '../requerimientos/comun';
import { PantallaTablero } from '../requerimientos/PantallaTablero';
import { PantallaRequerimientos } from '../requerimientos/PantallaRequerimientos';
import { PantallaCarga } from '../requerimientos/PantallaCarga';
import { PantallaAlertas } from '../requerimientos/PantallaAlertas';
import { PantallaReportes } from '../requerimientos/PantallaReportes';
import { PantallaCuentas } from '../cuentas/PantallaCuentas';
import { PantallaConfiguracion } from '../configuracion/PantallaConfiguracion';
import { PantallaPlanes } from '../planes/PantallaPlanes';
import { VISTAS_CON_VIGENCIA } from '../../dominio/requerimientos';
import escudo from '../../../../src/assets/escudo.png';

function PantallaPendiente({ textos, inicial }: { textos: Map<string, string>; inicial: string }) {
  const { id = '' } = useParams();
  // Igual que la 2.x: una pantalla que el rol no tiene lleva a su pantalla inicial
  if (!textos.has(id)) return <Navigate to={'/' + inicial} replace />;
  return (
    <Tarjeta titulo={textos.get(id)} icono={ICONO[id]}>
      <p className="muted">
        Esta pantalla se construye en las próximas fases de la versión 3.0. Mientras tanto se usa en la
        versión 2.x.
      </p>
    </Tarjeta>
  );
}

/** Reloj de la barra superior (hudTick de la 2.x). */
function Reloj() {
  const texto = () => {
    const d = new Date();
    return (
      d.toLocaleDateString('es-CO', { weekday: 'short', day: '2-digit', month: 'short' }).replace('.', '') +
      ' · ' +
      d.toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })
    );
  };
  const [t, setT] = useState(texto);
  useEffect(() => {
    const i = setInterval(() => setT(texto()), 1000);
    return () => clearInterval(i);
  }, []);
  return <span className="hud">{t}</span>;
}

/** Estado de la conexión (renderMode de la 2.x). */
function Modo({ demo }: { demo: boolean }) {
  const [enLinea, setEnLinea] = useState(() => globalThis.navigator?.onLine ?? true);
  useEffect(() => {
    const si = () => setEnLinea(true),
      no = () => setEnLinea(false);
    window.addEventListener('online', si);
    window.addEventListener('offline', no);
    return () => {
      window.removeEventListener('online', si);
      window.removeEventListener('offline', no);
    };
  }, []);
  const clase = !enLinea ? 'off' : demo ? 'demo' : 'live';
  return (
    <span className={'mode ' + clase}>
      <i className="dot" />
      <span>{!enLinea ? 'SIN CONEXIÓN' : demo ? 'MODO DEMO' : 'EN LÍNEA'}</span>
    </span>
  );
}

const leerContraido = () => {
  try {
    return globalThis.localStorage?.getItem('ce_collapsed') === '1';
  } catch {
    return false;
  }
};

/** Selectores «Mi vista / Vista previa» y dependencia de la barra superior (#demoRole y #demoDep de la 2.x). */
function SelectorVistaPrevia({
  vp,
  cambiar
}: {
  vp: VistaPrevia | null;
  cambiar: (v: VistaPrevia | null) => void;
}) {
  const { catalogos } = useDatos();
  const deps = useQuery({ queryKey: ['dependencias'], queryFn: () => catalogos.dependencias() });
  const lista = (deps.data ?? [])
    .filter(d => d.activo)
    .sort((a, b) => nombreCorto(a.nombre).localeCompare(nombreCorto(b.nombre), 'es'));
  const elegirRol = (r: Rol) =>
    cambiar(
      r === 'admin'
        ? null
        : { rol: r, dependenciaId: conDependencia(r) ? (vp?.dependenciaId ?? lista[0]?.id ?? null) : null }
    );
  return (
    <>
      <select
        className="hide-m"
        title="Vista previa por rol (solo lectura)"
        aria-label="Vista previa por rol"
        value={vp?.rol ?? 'admin'}
        onChange={e => elegirRol(e.target.value as Rol)}
      >
        {ROLES.map(r => (
          <option key={r} value={r}>
            {(r === 'admin' ? 'Mi vista: ' : 'Vista previa: ') + NOMBRE_ROL[r]}
          </option>
        ))}
      </select>
      {vp && conDependencia(vp.rol) && (
        <select
          className="hide-m"
          title="Dependencia de la vista previa"
          aria-label="Dependencia de la vista previa"
          value={vp.dependenciaId ?? ''}
          onChange={e => cambiar({ ...vp, dependenciaId: +e.target.value })}
        >
          {lista.map(d => (
            <option key={d.id} value={d.id}>
              {nombreCorto(d.nombre)}
            </option>
          ))}
        </select>
      )}
    </>
  );
}

export function Marco({
  perfil,
  alSalir,
  demo = false
}: {
  perfil: Perfil;
  alSalir: () => void;
  demo?: boolean;
}) {
  const datos = useDatos();
  const reportar = useReportarErrores(datos.sistema, demo);
  const [vp, setVp] = useState<VistaPrevia | null>(null);
  // Datos de solo lectura y caché aparte: lo que se ve en la vista previa no se mezcla con «Mi vista»
  const datosVp = useMemo(() => (vp ? datosVistaPrevia(datos, vp) : null), [datos, vp]);
  const clienteVp = useMemo(() => (vp ? new QueryClient() : null), [vp]);
  useEffect(() => () => clienteVp?.clear(), [clienteVp]);
  const efectivo: Perfil = vp
    ? { ...perfil, rol: vp.rol, dependenciaId: conDependencia(vp.rol) ? vp.dependenciaId : null }
    : perfil;
  const cuerpo = (
    <Cuerpo
      perfil={efectivo}
      alSalir={alSalir}
      demo={demo}
      reportar={reportar}
      vistaPrevia={perfil.rol === 'admin' ? { vp, cambiar: setVp } : null}
    />
  );
  return (
    <ProveedorVigencia>
      {datosVp && clienteVp ? (
        <ContextoDatos.Provider value={datosVp}>
          <QueryClientProvider client={clienteVp}>{cuerpo}</QueryClientProvider>
        </ContextoDatos.Provider>
      ) : (
        cuerpo
      )}
    </ProveedorVigencia>
  );
}

function Cuerpo({
  perfil,
  alSalir,
  demo,
  reportar,
  vistaPrevia
}: {
  perfil: Perfil;
  alSalir: () => void;
  demo: boolean;
  reportar: (mensaje: string, detalle?: Record<string, unknown>) => void;
  vistaPrevia: { vp: VistaPrevia | null; cambiar: (v: VistaPrevia | null) => void } | null;
}) {
  const { catalogos } = useDatos();
  const grupos = menuDe(perfil.rol);
  const textos = new Map(grupos.flatMap(g => g.opciones.map(o => [o.id, o.texto] as const)));
  const ids = useMemo(() => new Set(textos.keys()), [perfil.rol]); // eslint-disable-line react-hooks/exhaustive-deps
  const insignias = useInsignias(perfil, ids);
  const vp = vistaPrevia?.vp ?? null;
  const deps = useQuery({
    queryKey: ['dependencias'],
    queryFn: () => catalogos.dependencias(),
    enabled: !!vp
  });
  const depVp = vp?.dependenciaId != null ? deps.data?.find(d => d.id === vp.dependenciaId)?.nombre : null;
  const pestanas = pestanasDe(perfil.rol);
  const [abierto, setAbierto] = useState(false);
  const [miCuenta, setMiCuenta] = useState(false);
  const [contraido, setContraido] = useState(leerContraido);
  const { pathname } = useLocation();
  const vista = pathname.replace(/^\//, '');
  const [titulo, subtitulo] = (textos.has(vista) && TITULO[vista]) || ['', ''];
  useEffect(() => setAbierto(false), [pathname]);

  const contraer = () => {
    const c = !contraido;
    setContraido(c);
    try {
      globalThis.localStorage?.setItem('ce_collapsed', c ? '1' : '0');
    } catch {
      // sin almacenamiento: solo dura esta sesión
    }
  };

  return (
    <>
      <div className={'app' + (abierto ? ' open' : '') + (contraido ? ' collapsed' : '')}>
        <aside className="sidebar">
          <div className="brand">
            <div className="shield">
              <img src={escudo} alt="Escudo de Santiago de Cali" />
            </div>
            <div className="brand-t">
              <b>Control de Entes</b>
              <small>Alcaldía de Santiago de Cali</small>
            </div>
            <button
              type="button"
              className="icon-btn"
              onClick={contraer}
              title={contraido ? 'Expandir menú' : 'Contraer menú'}
              aria-label={contraido ? 'Expandir menú' : 'Contraer menú'}
            >
              <Icono nombre={contraido ? 'fa-angles-right' : 'fa-angles-left'} />
            </button>
          </div>
          <nav className="nav" aria-label="Menú principal">
            {grupos.map(g => (
              <div key={g.grupo}>
                <div className="nav-group">{g.grupo}</div>
                {g.opciones.map(o => (
                  <NavLink
                    key={o.id}
                    to={`/${o.id}`}
                    className={({ isActive }) => 'nav-item' + (isActive ? ' active' : '')}
                    title={o.texto}
                  >
                    <Icono nombre={ICONO[o.id] ?? 'fa-circle'} />
                    <span className="nav-label">{o.texto}</span>
                    {insignias[o.id] ? (
                      <span className="badge" aria-hidden="true">
                        {insignias[o.id]}
                      </span>
                    ) : null}
                  </NavLink>
                ))}
              </div>
            ))}
          </nav>
          <div className="user">
            <div className="avatar">
              <Icono nombre="fa-user" tipo="regular" />
            </div>
            <div className="user-t">
              <b>{perfil.correo}</b>
              <small>{NOMBRE_ROL[perfil.rol]}</small>
            </div>
            <button
              type="button"
              className="icon-btn logout"
              onClick={() => setMiCuenta(true)}
              title="Mi cuenta y seguridad"
              aria-label="Mi cuenta y seguridad"
            >
              <Icono nombre="fa-key" />
            </button>
            <button
              type="button"
              className="icon-btn logout"
              onClick={alSalir}
              title="Cerrar sesión"
              aria-label="Salir"
            >
              <Icono nombre="fa-right-from-bracket" />
            </button>
          </div>
        </aside>
        <div className="mobile-ov" onClick={() => setAbierto(false)} />
        {miCuenta && <VentanaMiCuenta perfil={perfil} demo={demo} alCerrar={() => setMiCuenta(false)} />}

        <main className="main">
          <header className="topbar">
            <button
              type="button"
              className="icon-btn burger"
              aria-label="Abrir menú"
              onClick={() => setAbierto(true)}
            >
              <Icono nombre="fa-bars" />
            </button>
            <div className="tb-shield">
              <img src={escudo} alt="Escudo de Santiago de Cali" />
            </div>
            <div className="title">
              <h2>{titulo}</h2>
              <small>{subtitulo}</small>
            </div>
            <div className="spacer" />
            {vistaPrevia && <SelectorVistaPrevia vp={vp} cambiar={vistaPrevia.cambiar} />}
            {(VISTAS_CON_VIGENCIA as readonly string[]).includes(vista) && textos.has(vista) && (
              <SelectorVigencia />
            )}
            <Reloj />
            <Modo demo={demo} />
          </header>
          {vp && vistaPrevia && (
            <div className="banner" role="status">
              <b>
                Vista previa: {NOMBRE_ROL[vp.rol]}
                {depVp ? ' · ' + nombreCorto(depVp) : ''}.
              </b>{' '}
              Así ve la app esta persona. Es solo de lectura: no se guarda ni se envía nada.{' '}
              <a
                href="#"
                onClick={e => {
                  e.preventDefault();
                  vistaPrevia.cambiar(null);
                }}
              >
                Volver a mi vista
              </a>
            </div>
          )}
          {demo && !vp && (
            <div className="banner">
              <b>Versión de demostración con datos de ejemplo.</b> Los nombres, cifras y radicados son
              ficticios y no corresponden a la realidad. En la versión institucional los datos reales viven en
              Supabase y cada usuario solo ve lo que le corresponde.
            </div>
          )}
          <section className="content">
            <LimiteErrores alError={reportar}>
              <Routes>
                {textos.has('mando') && (
                  <Route path="/mando" element={<PantallaMando perfil={perfil} demo={demo} />} />
                )}
                {textos.has('tablero') && <Route path="/tablero" element={<PantallaTablero />} />}
                {textos.has('requerimientos') && (
                  <Route
                    path="/requerimientos"
                    element={<PantallaRequerimientos perfil={perfil} demo={demo} />}
                  />
                )}
                {textos.has('carga') && <Route path="/carga" element={<PantallaCarga />} />}
                {textos.has('alertas') && (
                  <Route path="/alertas" element={<PantallaAlertas perfil={perfil} />} />
                )}
                {textos.has('reportes') && <Route path="/reportes" element={<PantallaReportes />} />}
                {textos.has('cuentas') && <Route path="/cuentas" element={<PantallaCuentas />} />}
                {textos.has('planes') && (
                  <Route path="/planes" element={<PantallaPlanes perfil={perfil} demo={demo} />} />
                )}
                {textos.has('config') && (
                  <Route path="/config" element={<PantallaConfiguracion demo={demo} />} />
                )}
                {textos.has('notificaciones') && (
                  <Route path="/notificaciones" element={<PantallaNotificaciones />} />
                )}
                {textos.has('informe') && (
                  <Route path="/informe" element={<PantallaInforme perfil={perfil} demo={demo} />} />
                )}
                {textos.has('directorio') && (
                  <Route path="/directorio" element={<PantallaDirectorio perfil={perfil} />} />
                )}
                {textos.has('dependencia') && (
                  <Route path="/dependencia" element={<PantallaExpediente perfil={perfil} />} />
                )}
                {textos.has('actividad') && <Route path="/actividad" element={<PantallaActividad />} />}
                {textos.has('entes') && (
                  <Route
                    path="/entes"
                    element={<PantallaCatalogo key="entes" tabla="entes" perfil={perfil} />}
                  />
                )}
                {textos.has('dependencias') && (
                  <Route
                    path="/dependencias"
                    element={<PantallaCatalogo key="dependencias" tabla="dependencias" perfil={perfil} />}
                  />
                )}
                {textos.has('cruces') && (
                  <Route path="/cruces" element={<PantallaCruces perfil={perfil} />} />
                )}
                {textos.has('auditoria') && <Route path="/auditoria" element={<PantallaAuditoria />} />}
                {textos.has('cumplimiento') && (
                  <Route path="/cumplimiento" element={<PantallaCumplimiento />} />
                )}
                {textos.has('historico') && (
                  <Route path="/historico" element={<PantallaHistorico perfil={perfil} />} />
                )}
                <Route
                  path="/:id"
                  element={<PantallaPendiente textos={textos} inicial={pantallaInicial(perfil.rol)} />}
                />
                <Route path="*" element={<Navigate to={`/${pantallaInicial(perfil.rol)}`} replace />} />
              </Routes>
            </LimiteErrores>
          </section>
        </main>
      </div>

      <nav className="tabbar" aria-label="Accesos rápidos">
        {pestanas.map(p => (
          <NavLink key={p.id} to={`/${p.id}`} className={({ isActive }) => 'tab' + (isActive ? ' on' : '')}>
            <Icono nombre={ICONO[p.id] ?? 'fa-circle'} />
            <span>{p.texto}</span>
          </NavLink>
        ))}
        <button
          type="button"
          className={'tab' + (pestanas.some(p => p.id === vista) ? '' : ' on')}
          aria-label="Menú administrativo"
          onClick={() => setAbierto(true)}
        >
          <Icono nombre="fa-bars" />
          <span>Menú</span>
        </button>
      </nav>
    </>
  );
}
