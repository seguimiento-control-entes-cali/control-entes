// Script 43 («Registrar la suscripción»): nombre y cargo de quien firmó el plan. Mismos textos y límites que la base
// (supabase/43_registrar_suscripcion.sql, pm_planes_suscripcion_guard) y envío solo si el 43 está instalado.
import { describe, expect, it } from 'vitest';
import { columnasInstaladas } from './planes';
import { errorFirmante } from './planes-oficio';
import {
  CARGO_ALCALDE,
  firmantePorDefecto,
  tieneFirmantePlanes,
  validarFirmantePlanes
} from './configuracion';

describe('errorFirmante (textos de la base, script 43)', () => {
  it('pide el nombre (5 caracteres o más sin contar espacios)', () => {
    const m = 'Indique el nombre de quien firmó el plan (representante legal o su delegado)';
    expect(errorFirmante('', 'Alcalde')).toBe(m);
    expect(errorFirmante(null, 'Alcalde')).toBe(m);
    expect(errorFirmante('   Ana   ', 'Alcalde')).toBe(m);
    expect(errorFirmante('Ana M', 'Alcalde')).toBeNull();
  });
  it('pide el cargo (3 caracteres o más) después del nombre', () => {
    const m = 'Indique el cargo de quien firmó el plan';
    expect(errorFirmante('Nombre Ficticio', '')).toBe(m);
    expect(errorFirmante('Nombre Ficticio', ' J ')).toBe(m);
    expect(errorFirmante('Nombre Ficticio', 'Jef')).toBeNull();
    expect(errorFirmante('', '')).toMatch(/nombre/);
  });
  it('hasta 200 caracteres', () => {
    const m = 'El nombre y el cargo de quien firmó admiten hasta 200 caracteres';
    expect(errorFirmante('N'.repeat(201), 'Alcalde')).toBe(m);
    expect(errorFirmante('Nombre Ficticio', 'C'.repeat(201))).toBe(m);
    expect(errorFirmante('N'.repeat(200), 'C'.repeat(200))).toBeNull();
  });
});

describe('columnasInstaladas con el script 43', () => {
  const plan = () => ({
    estado: 'en_ejecucion',
    suscrito_nombre: 'Nombre Ficticio',
    suscrito_cargo: 'Alcalde'
  });
  it('sin el 43 no envía nombre ni cargo (la 3.0 funciona como antes)', () => {
    const o = columnasInstaladas(plan(), { v19: true, v20: true, v28: true });
    expect('suscrito_nombre' in o || 'suscrito_cargo' in o).toBe(false);
  });
  it('con el 43 los envía', () => {
    const o = columnasInstaladas(plan(), { v19: true, v20: true, v28: true, v43: true });
    expect([o.suscrito_nombre, o.suscrito_cargo]).toEqual(['Nombre Ficticio', 'Alcalde']);
  });
});

// Validador (8-dic-2026): decisión de Erika, los planes los firma el Alcalde (firmante por defecto en Configuración)
describe('firmante por defecto: el Alcalde (Configuración, script 43)', () => {
  it('sin configuración: nombre vacío y el cargo del Alcalde', () => {
    expect(firmantePorDefecto(null)).toEqual({ nombre: '', cargo: CARGO_ALCALDE });
    expect(firmantePorDefecto({ dias_rojo: 5, correo_disciplinario: '' })).toEqual({
      nombre: '',
      cargo: 'Alcalde Distrital de Santiago de Cali'
    });
  });
  it('con configuración: el nombre y el cargo guardados (sin espacios sobrantes)', () => {
    const c = {
      dias_rojo: 5,
      correo_disciplinario: '',
      firmante_planes_nombre: '  Nombre Ficticio ',
      firmante_planes_cargo: '  '
    };
    expect(firmantePorDefecto(c)).toEqual({ nombre: 'Nombre Ficticio', cargo: CARGO_ALCALDE });
    expect(tieneFirmantePlanes(c)).toBe(true);
    expect(tieneFirmantePlanes({ dias_rojo: 5, correo_disciplinario: '' })).toBe(false);
  });
  it('el firmante por defecto cumple las reglas de la base cuando hay nombre', () => {
    expect(errorFirmante(firmantePorDefecto(null).nombre, firmantePorDefecto(null).cargo)).toMatch(/nombre/);
    const def = firmantePorDefecto({
      dias_rojo: 5,
      correo_disciplinario: '',
      firmante_planes_nombre: 'Nombre Ficticio'
    });
    expect(errorFirmante(def.nombre, def.cargo)).toBeNull();
  });
  it('validarFirmantePlanes: nombre vacío o de 5 a 200; cargo de 3 a 200', () => {
    expect(validarFirmantePlanes('', CARGO_ALCALDE)).toBeNull();
    expect(validarFirmantePlanes('Ana', CARGO_ALCALDE)).toMatch(/al menos 5/);
    expect(validarFirmantePlanes('Nombre Ficticio', ' a ')).toMatch(/cargo/);
    expect(validarFirmantePlanes('N'.repeat(201), CARGO_ALCALDE)).toMatch(/200/);
    expect(validarFirmantePlanes('Nombre Ficticio', CARGO_ALCALDE)).toBeNull();
  });
});
