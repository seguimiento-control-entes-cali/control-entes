// «Otras cuentas» (hallazgo L-53, 7-dic-2026): activar una cuenta inactiva pasa SIEMPRE por la función gestion-cuentas
// (acción 'activar'), que asegura las cuentas que no nacieron por invitación; nunca por una escritura directa en
// profiles con activo = true. Desactivar pasa por la acción 'desactivar' (bloque de abajo). Rol y dependencia se
// guardan como antes.
import { describe, expect, it } from 'vitest';
import { guardarOtraCuenta, type AccionCuenta, type Cuenta } from '../src/dominio/cuentas';

const repo = (falla = false) => {
  const llamadas: unknown[] = [];
  return {
    llamadas,
    guardar: async (c: Pick<Cuenta, 'id' | 'rol' | 'dependencia_id' | 'activo'>) => {
      llamadas.push(['guardar', c]);
    },
    gestionar: async (accion: AccionCuenta, datos: Record<string, unknown>) => {
      llamadas.push(['gestionar', accion, datos]);
      if (falla) throw new Error('No se pudo leer la cuenta en Supabase');
      return { mensaje: 'Cuenta activada.' };
    }
  };
};

describe('guardarOtraCuenta', () => {
  it('activar una cuenta inactiva: guarda rol y dependencia sin activarla y activa por la función', async () => {
    const r = repo();
    const m = await guardarOtraCuenta(
      r,
      { id: 'u1', activo: false },
      { rol: 'enlace', dependencia_id: 7, activo: true }
    );
    expect(r.llamadas).toEqual([
      ['guardar', { id: 'u1', rol: 'enlace', dependencia_id: 7, activo: false }],
      ['gestionar', 'activar', { id: 'u1' }]
    ]);
    expect(m).toBe('Cuenta activada.');
  });

  it('si la función falla, la cuenta no queda activa por la escritura directa', async () => {
    const r = repo(true);
    await expect(
      guardarOtraCuenta(r, { id: 'u1', activo: false }, { rol: 'enlace', dependencia_id: null, activo: true })
    ).rejects.toThrow('No se pudo leer la cuenta');
    expect(r.llamadas.filter(l => (l as unknown[])[0] === 'guardar')).toEqual([
      ['guardar', { id: 'u1', rol: 'enlace', dependencia_id: null, activo: false }]
    ]);
  });

  it('cambiar el rol o la dependencia sin tocar el estado: solo guarda, no llama a la función', async () => {
    const r = repo();
    expect(
      await guardarOtraCuenta(
        r,
        { id: 'u2', activo: true },
        { rol: 'alcalde', dependencia_id: null, activo: true }
      )
    ).toBe('Cuenta actualizada');
    expect(
      await guardarOtraCuenta(
        r,
        { id: 'u3', activo: false },
        { rol: 'enlace', dependencia_id: 4, activo: false }
      )
    ).toBe('Cuenta actualizada');
    expect(r.llamadas).toEqual([
      ['guardar', { id: 'u2', rol: 'alcalde', dependencia_id: null, activo: true }],
      ['guardar', { id: 'u3', rol: 'enlace', dependencia_id: 4, activo: false }]
    ]);
  });
});

// Hallazgo del 8-dic-2026: desactivar escribía activo = false directo en profiles y no bloqueaba el ingreso en Auth
// (banned_until quedaba nulo). Ahora desactivar pasa por la acción 'desactivar' de gestion-cuentas.
describe('guardarOtraCuenta: desactivar', () => {
  const repoDesactivar = (falla = false) => {
    const llamadas: unknown[] = [];
    return {
      llamadas,
      guardar: async (c: Pick<Cuenta, 'id' | 'rol' | 'dependencia_id' | 'activo'>) => {
        llamadas.push(['guardar', c]);
      },
      gestionar: async (accion: AccionCuenta, datos: Record<string, unknown>) => {
        llamadas.push(['gestionar', accion, datos]);
        if (falla) throw new Error('No puedes desactivar tu propia cuenta.');
        return { mensaje: 'Cuenta desactivada: ya no puede ingresar.' };
      }
    };
  };

  it('desactivar una cuenta activa llama a la acción «desactivar» y no escribe activo = false directo', async () => {
    const r = repoDesactivar();
    const m = await guardarOtraCuenta(
      r,
      { id: 'u2', activo: true },
      { rol: 'alcalde', dependencia_id: null, activo: false }
    );
    expect(r.llamadas).toEqual([
      ['guardar', { id: 'u2', rol: 'alcalde', dependencia_id: null, activo: true }],
      ['gestionar', 'desactivar', { id: 'u2' }]
    ]);
    expect(m).toBe('Cuenta desactivada: ya no puede ingresar.');
  });

  it('si la función falla, no se dice «guardado» ni queda activo = false sin el bloqueo', async () => {
    const r = repoDesactivar(true);
    const promesa = guardarOtraCuenta(
      r,
      { id: 'u2', activo: true },
      { rol: 'alcalde', dependencia_id: null, activo: false }
    );
    await expect(promesa).rejects.toThrow(
      /La cuenta NO se desactivó.*No puedes desactivar tu propia cuenta\./
    );
    // Ninguna escritura directa dejó la cuenta inactiva en profiles
    expect(r.llamadas.filter(l => (l as unknown[])[0] === 'guardar')).toEqual([
      ['guardar', { id: 'u2', rol: 'alcalde', dependencia_id: null, activo: true }]
    ]);
  });
});

// 19-dic-2026 (PR #240): la función bloqueó el ingreso en Auth y solo falló la escritura del perfil.
describe('guardarOtraCuenta: desactivar a medias', () => {
  it('no dice que la persona aún puede ingresar y conserva el estado que informa la función', async () => {
    const motivo =
      'Quedó a medias: el ingreso nuevo ya está bloqueado, pero no se pudo guardar como inactiva en la base de datos (la base no responde). Vuelva a desactivarla.';
    const promesa = guardarOtraCuenta(
      {
        guardar: async () => {},
        gestionar: async () => {
          throw new Error(motivo);
        }
      },
      { id: 'u2', activo: true },
      { rol: 'alcalde', dependencia_id: null, activo: false }
    );
    await expect(promesa).rejects.toThrow(
      'La cuenta NO se terminó de desactivar (el rol y la dependencia sí se guardaron). ' + motivo
    );
    await expect(promesa).rejects.not.toThrow(/aún puede ingresar/);
  });
});

// Validación del PR #232 (19-dic-2026): mutaciones que sobrevivían.
describe('guardarOtraCuenta: mensajes de error exactos', () => {
  it('si falla la primera escritura (rol y dependencia), no se llama a la función ni se dice que el rol se guardó', async () => {
    const llamadas: unknown[] = [];
    const r = {
      guardar: async () => {
        llamadas.push('guardar');
        throw new Error('Tu rol no tiene permiso para esta operación');
      },
      gestionar: async (accion: AccionCuenta) => {
        llamadas.push(['gestionar', accion]);
        return { mensaje: 'no debía llamarse' };
      }
    };
    const promesa = guardarOtraCuenta(
      r,
      { id: 'u2', activo: true },
      { rol: 'enlace', dependencia_id: 3, activo: false }
    );
    await expect(promesa).rejects.toThrow('Tu rol no tiene permiso para esta operación');
    await expect(promesa).rejects.not.toThrow(/se guardaron|NO se desactivó/);
    expect(llamadas).toEqual(['guardar']);
  });

  it('si falla activar, el error no habla de desactivar', async () => {
    const r = repo(true);
    const promesa = guardarOtraCuenta(
      r,
      { id: 'u1', activo: false },
      { rol: 'enlace', dependencia_id: null, activo: true }
    );
    await expect(promesa).rejects.toThrow('No se pudo leer la cuenta');
    await expect(promesa).rejects.not.toThrow(/desactiv/);
  });
});
