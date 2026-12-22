import { describe, it, expect } from 'vitest';
import { cumpleFiltroCarnet, FILTROS_CARNET } from '../src/lib/carnet.ts';

// GF-123: filtro por carnet de conducir y coche.
describe('filtro de carnet y coche', () => {
  const alumnos = {
    coche: { carnetConducir: 1, coche: 1 },
    carnet: { carnetConducir: 1, coche: 0 },
    nada: { carnetConducir: 0, coche: 0 },
    noConsta: {},
  };
  const cumplen = (f: Parameters<typeof cumpleFiltroCarnet>[1]) =>
    Object.entries(alumnos).filter(([, a]) => cumpleFiltroCarnet(a, f)).map(([k]) => k);

  it('cada opción deja pasar a quien corresponde', () => {
    expect(FILTROS_CARNET.map(f => f.id)).toEqual(['all', 'carnet', 'coche', 'sin_carnet']);
    expect(cumplen('all')).toEqual(['coche', 'carnet', 'nada', 'noConsta']);
    expect(cumplen('carnet')).toEqual(['coche', 'carnet']);
    expect(cumplen('coche')).toEqual(['coche']);
    expect(cumplen('sin_carnet')).toEqual(['nada', 'noConsta']);
    // Coche sin carnet (datos antiguos o a mano) no cuenta como coche.
    expect(cumpleFiltroCarnet({ carnetConducir: 0, coche: 1 }, 'coche')).toBe(false);
  });
});
