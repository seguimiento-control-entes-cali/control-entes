// Raíz de la 3.0: proveedores (datos, consultas, rutas) y la decisión ingreso / marco según la sesión.
// Después de ingresar, igual que la 2.x (src/js/21-arranque.js, afterLogin): si se llegó desde el correo de
// invitación o de recuperación se pide la contraseña nueva; luego, la verificación en dos pasos según el rol.
import { QueryClient, QueryClientProvider, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { HashRouter } from 'react-router-dom';
import type { Datos, Perfil } from '../datos/contratos';
import { exigenciaVerificacion, type EnlaceConfirmar } from '../dominio/seguridad';
import { ContextoDatos, useDatos } from '../features/sesion/contexto';
import { PantallaIngreso } from '../features/sesion/PantallaIngreso';
import { ActivarVerificacion, ConfirmarEnlace, DefinirClave } from '../features/sesion/PantallasCuenta';
import { Marco } from '../features/navegacion/Marco';
import { MINUTOS_INACTIVIDAD } from '../config/sesion';
import { LimiteErrores, ProveedorAvisos, useAvisos } from '../shared/ui';
import { vigilarCargas } from './cargas';
import {
  actividadVencida,
  AvisoInactividad,
  marcarActividad,
  olvidarActividad,
  useCierrePorInactividad
} from './inactividad';

const AVISO_RECOMENDADA = 'ce_mfa_aviso';
const CIERRE_INACTIVIDAD =
  `Su sesión se cerró por seguridad, tras ${MINUTOS_INACTIVIDAD} minutos sin actividad. Ingrese de nuevo; lo que no ` +
  'alcanzó a guardar debe escribirse otra vez.';
const CIERRE_CREANDO_CLAVE =
  ' Si estaba creando su contraseña, use «¿Olvidaste tu contraseña?» para recibir un enlace nuevo.';

function Inicio({
  llegadaClave,
  demo,
  enlace,
  appPrueba,
  enCurso
}: {
  llegadaClave: boolean;
  demo: boolean;
  enlace: EnlaceConfirmar | null;
  appPrueba?: string;
  enCurso: (topeMs: number) => boolean;
}) {
  const datos = useDatos();
  const cliente = useQueryClient();
  const avisar = useAvisos();
  const [pedirClave, setPedirClave] = useState(llegadaClave);
  const [porConfirmar, setPorConfirmar] = useState(enlace);
  // Se borra todo lo consultado por la cuenta que sale (en un equipo compartido no debe verlo quien entre después)
  const olvidarConsultas = () => cliente.removeQueries({ predicate: q => q.queryKey[0] !== 'perfil' });
  // Inactividad: por qué se cerró la sesión, y qué pasaba al abrir la página. Al reabrir el navegador con una sesión
  // que ya pasó el límite se cierra ANTES de pedir ningún dato. Quien llega por el enlace del correo acaba de entrar.
  const [cierre, setCierre] = useState('');
  const [apertura] = useState(() => ({
    llega: llegadaClave,
    vencida: !demo && !llegadaClave && actividadVencida()
  }));
  const perfil = useQuery({
    queryKey: ['perfil'],
    queryFn: async () => {
      if (apertura.vencida) {
        apertura.vencida = false;
        await datos.auth.salir('local').catch(() => undefined);
        olvidarActividad();
        setCierre(CIERRE_INACTIVIDAD);
        return null;
      }
      if (apertura.llega) {
        apertura.llega = false;
        marcarActividad();
      }
      const p = await datos.identidad.miPerfil();
      // La sesión también puede acabarse o cambiar de cuenta sin oprimir «Salir» (venció, o se hizo en otra pestaña)
      const antes = cliente.getQueryData<Perfil | null>(['perfil']);
      if (antes && antes.id !== p?.id) olvidarConsultas();
      return p;
    }
  });
  const recargar = () => cliente.invalidateQueries({ queryKey: ['perfil'] });
  // Clave temporal puesta por el Super administrador: hay que cambiarla antes de usar la app
  const temporal = useQuery({
    queryKey: ['clave-temporal', perfil.data?.id],
    queryFn: () => datos.auth.debeCambiarClave(),
    enabled: !!perfil.data && !pedirClave
  });
  useEffect(() => {
    if (temporal.data) setPedirClave(true);
  }, [temporal.data]);
  const usuario = perfil.data?.id;
  const exigencia = perfil.data ? exigenciaVerificacion(perfil.data.rol) : 'opcional';
  const verificacion = useQuery({
    queryKey: ['verificacion', usuario],
    queryFn: () => datos.auth.tieneVerificacion(),
    enabled: !!usuario && !pedirClave && exigencia !== 'opcional'
  });
  // Un registro en public.accesos por ingreso (igual que la 2.x); si falla no impide entrar
  useEffect(() => {
    if (usuario) void datos.identidad.registrarAcceso();
  }, [usuario, datos]);
  // Recomendada (Despacho y Control Interno): un aviso por sesión del navegador, como la 2.x
  useEffect(() => {
    if (exigencia !== 'recomendada' || verificacion.data !== false) return;
    try {
      if (sessionStorage.getItem(AVISO_RECOMENDADA)) return;
      sessionStorage.setItem(AVISO_RECOMENDADA, '1');
    } catch {
      // sin almacenamiento de sesión: se avisa igual
    }
    avisar('Recomendado: active la verificación en dos pasos en Mi cuenta.');
  }, [exigencia, verificacion.data, avisar]);

  const salir = async () => {
    await datos.auth.salir();
    olvidarConsultas();
    await recargar();
  };

  // Sin sesión no queda la hora de la última actividad: no debe afectar el próximo ingreso. La demostración (/prueba/)
  // comparte el almacenamiento del navegador con la app real (/v3/): no toca esa hora, que es de la otra sesión.
  const habia = useRef(false);
  useEffect(() => {
    if (habia.current && !usuario && !demo) olvidarActividad();
    // También cuando se ingresó en otra pestaña: el mensaje del cierre anterior ya no viene al caso
    if (usuario) setCierre('');
    habia.current = !!usuario;
  }, [usuario, demo]);
  const inactividad = useCierrePorInactividad({
    // En la demostración no hay sesión real que proteger. Con un enlace del correo sin confirmar, la sesión se está por cambiar
    activo: !!usuario && !demo && !porConfirmar,
    enCurso,
    alCerrar: async () => {
      setCierre(CIERRE_INACTIVIDAD + (pedirClave ? CIERRE_CREANDO_CLAVE : ''));
      // Solo esta sesión, no las de otros equipos de la persona. Se pasa al ingreso sin esperar al servidor ni volver a
      // consultar el perfil: al despertar el equipo suele no haber red todavía, y la pantalla se quedaría a la vista.
      const salida = datos.auth.salir('local').catch(() => undefined);
      await cliente.cancelQueries({ queryKey: ['perfil'] });
      cliente.setQueryData(['perfil'], null);
      olvidarConsultas();
      setPedirClave(false);
      await salida;
    }
  });
  const huboActividad = () => {
    if (!demo) marcarActividad();
  };
  const alIngresar = () => {
    huboActividad();
    setCierre('');
    void recargar();
  };
  // El aviso va DESPUÉS de la pantalla: así queda encima de cualquier ventana abierta
  const conAviso = (pantalla: ReactNode) => (
    <>
      {pantalla}
      <AvisoInactividad faltan={inactividad.faltan} seguir={inactividad.seguir} salir={() => void salir()} />
    </>
  );

  // Enlace protegido del correo: se usa solo cuando la persona oprime «Continuar»
  if (porConfirmar)
    return (
      <ConfirmarEnlace
        tipo={porConfirmar.tipo}
        alConfirmar={async () => {
          await datos.auth.confirmarEnlace(porConfirmar.tokenHash, porConfirmar.tipo);
          // El enlace ya no sirve: se quita de la barra de direcciones (y del historial)
          try {
            history.replaceState(null, '', location.pathname + location.search + '#/');
          } catch {
            // sin historial: no importa
          }
          marcarActividad();
          setCierre('');
          setPedirClave(true);
          setPorConfirmar(null);
          await recargar();
        }}
      />
    );
  if (perfil.isPending) return <p className="cargando">Cargando…</p>;
  if (!perfil.data)
    return (
      <PantallaIngreso
        alIngresar={alIngresar}
        alAceptarClave={huboActividad}
        demo={demo}
        appPrueba={appPrueba}
        cierre={cierre}
      />
    );
  if (pedirClave)
    return conAviso(
      <DefinirClave
        alGuardar={() => {
          setPedirClave(false);
          cliente.setQueryData(['clave-temporal', perfil.data?.id], false);
          avisar('Contraseña actualizada', 'ok');
        }}
      />
    );
  // Si no se puede consultar, se deja entrar (la 2.x tampoco bloquea ante un error de esta consulta)
  if (exigencia === 'obligatoria' && verificacion.isPending) return <p className="cargando">Cargando…</p>;
  if (exigencia === 'obligatoria' && verificacion.data === false)
    return conAviso(
      <ActivarVerificacion
        alActivar={() => {
          avisar('Verificación en dos pasos activada. Desde ahora se pedirá el código al ingresar.', 'ok');
          void cliente.invalidateQueries({ queryKey: ['verificacion'] });
        }}
        alSalir={salir}
      />
    );
  return conAviso(<Marco key={perfil.data.id} perfil={perfil.data} alSalir={salir} demo={demo} />);
}

export function App({
  datos,
  cliente = new QueryClient(),
  llegadaClave = false,
  demo = false,
  enlace = null,
  appPrueba
}: {
  datos: Datos;
  cliente?: QueryClient;
  /** true si la página se abrió desde el correo de invitación o de recuperación de contraseña. */
  llegadaClave?: boolean;
  /** Variante de demostración: muestra "MODO DEMO" y el aviso de datos de ejemplo, como la 2.x. */
  demo?: boolean;
  /** Enlace protegido del correo (#confirmar=1&token_hash=…&tipo=…), si la página se abrió con él. */
  enlace?: EnlaceConfirmar | null;
  /** Solo en la app real: dirección de la app de prueba, adonde se lleva a quien escriba una cuenta de prueba. */
  appPrueba?: string;
}) {
  const vigilados = useMemo(() => vigilarCargas(datos), [datos]);
  return (
    <ContextoDatos.Provider value={vigilados.datos}>
      <QueryClientProvider client={cliente}>
        <ProveedorAvisos>
          <LimiteErrores>
            <HashRouter>
              <Inicio
                llegadaClave={llegadaClave}
                demo={demo}
                enlace={enlace}
                appPrueba={appPrueba}
                enCurso={vigilados.enCurso}
              />
            </HashRouter>
          </LimiteErrores>
        </ProveedorAvisos>
      </QueryClientProvider>
    </ContextoDatos.Provider>
  );
}
