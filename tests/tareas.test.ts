import { describe, it, expect } from 'vitest';
import { errorTarea, fechaCorta, localISO, normalizarDatosTarea, tareaVencida, textoAvisoTarea } from '../src/lib/tareas.ts';

describe('errorTarea', () => {
  it('exige título', () => {
    expect(errorTarea({ titulo: '  ' })).toMatch(/título es obligatorio/);
    expect(errorTarea({ titulo: 'Llamar' })).toBeNull();
  });

  it('la fecha es opcional pero debe existir', () => {
    expect(errorTarea({ titulo: 'x', fechaVencimiento: '' })).toBeNull();
    expect(errorTarea({ titulo: 'x', fechaVencimiento: '2026-12-31' })).toBeNull();
    expect(errorTarea({ titulo: 'x', fechaVencimiento: '2026-02-30' })).toMatch(/no es válida/);
    expect(errorTarea({ titulo: 'x', fechaVencimiento: '31/12/2026' })).toMatch(/no es válida/);
  });
});

describe('normalizarDatosTarea', () => {
  it('limpia textos y deja ids únicos y válidos', () => {
    expect(normalizarDatosTarea({ titulo: ' A ', alumnoIds: [3, 3, '4' as unknown as number, -1, 0], empresaIds: undefined }))
      .toEqual({ titulo: 'A', descripcion: '', fechaVencimiento: null, alumnoIds: [3, 4], empresaIds: [] });
  });
});

describe('tareaVencida', () => {
  it('pendiente con fecha hoy o pasada', () => {
    expect(tareaVencida({ estado: 'PENDIENTE', fechaVencimiento: '2026-12-02' }, '2026-12-02')).toBe(true);
    expect(tareaVencida({ estado: 'PENDIENTE', fechaVencimiento: '2026-12-01' }, '2026-12-02')).toBe(true);
    expect(tareaVencida({ estado: 'PENDIENTE', fechaVencimiento: '2026-12-03' }, '2026-12-02')).toBe(false);
    expect(tareaVencida({ estado: 'PENDIENTE', fechaVencimiento: null }, '2026-12-02')).toBe(false);
    expect(tareaVencida({ estado: 'REALIZADA', fechaVencimiento: '2026-12-01' }, '2026-12-02')).toBe(false);
  });
});

describe('textos', () => {
  it('fecha corta y aviso', () => {
    expect(fechaCorta('2026-12-02')).toBe('02/12/2026');
    expect(textoAvisoTarea({ titulo: 'Llamar', descripcion: '', fechaVencimiento: '2026-12-02' }, '2026-12-02'))
      .toEqual({ asunto: 'Tarea: Llamar', descripcion: 'Vence hoy.' });
    expect(textoAvisoTarea({ titulo: 'Llamar', descripcion: 'Al tutor', fechaVencimiento: '2026-11-30' }, '2026-12-02').descripcion)
      .toBe('Venció el 30/11/2026. Al tutor');
  });

  it('localISO usa la fecha local', () => {
    expect(localISO(new Date(2026, 0, 5, 0, 30))).toBe('2026-01-05');
  });
});
