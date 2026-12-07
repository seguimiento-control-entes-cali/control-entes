// Contadores rojos del menú (renderNav de la 2.x): Alertas = requerimientos en rojo de la vigencia elegida; Planes =
// pmBadge; Cruces y temas = cruceAlertCount. Usan las mismas consultas (y caché) que las pantallas.
import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import type { Perfil } from '../../datos/contratos';
import { alertasCruces, datosCruce } from '../../dominio/cruces';
import { fechaColombia } from '../../dominio/fechas';
import { alcanceOrganismo } from '../../dominio/historico';
import { insigniaPlanes } from '../../dominio/planes';
import { useRequerimientosVivos } from '../requerimientos/comun';
import { useDatos } from '../sesion/contexto';

export function useInsignias(perfil: Perfil, ids: ReadonlySet<string>): Record<string, number> {
  const { planes, historico, cruces, catalogos } = useDatos();
  const { vivos } = useRequerimientosVivos();
  // Los contadores esperan a que la primera pantalla cargue (el histórico y los cruces son lo más pesado)
  const [listo, setListo] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setListo(true), 2500);
    return () => clearTimeout(t);
  }, []);
  const pm = useQuery({
    queryKey: ['planes'],
    queryFn: () => planes.datos(),
    enabled: listo && ids.has('planes')
  });
  const conCruces = listo && ids.has('cruces');
  const hist = useQuery({
    queryKey: ['historico'],
    queryFn: () => historico.radicados(),
    staleTime: 5 * 60_000,
    enabled: conCruces
  });
  const man = useQuery({
    queryKey: ['temas-manuales'],
    queryFn: () => cruces.temasManuales(),
    enabled: conCruces
  });
  const revs = useQuery({
    queryKey: ['revisiones-cruce'],
    queryFn: () => cruces.revisiones(),
    enabled: conCruces
  });
  const deps = useQuery({ queryKey: ['dependencias'], queryFn: () => catalogos.dependencias() });

  const filas = hist.data?.filas;
  const cruce = useMemo(
    () => (filas?.length && man.data ? datosCruce(filas, man.data) : null),
    [filas, man.data]
  );
  const nombreDep = deps.data?.find(x => x.id === perfil.dependenciaId)?.nombre ?? null;

  const n: Record<string, number> = {};
  if (ids.has('alertas')) n.alertas = vivos.filter(r => r.sem === 'rojo').length;
  if (pm.data) n.planes = insigniaPlanes(pm.data, perfil.rol, fechaColombia(new Date()));
  if (cruce && filas && revs.data)
    n.cruces = alertasCruces(cruce, revs.data, alcanceOrganismo(perfil.rol, nombreDep, filas));
  return n;
}
