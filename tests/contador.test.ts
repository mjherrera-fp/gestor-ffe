import { describe, it, expect } from 'vitest';
import { textoContador } from '../src/lib/contador.ts';

describe('textoContador (GF-119)', () => {
  it('sin filtro, el total', () => {
    expect(textoContador(25, 25, 'alumno')).toBe('25 alumnos');
    expect(textoContador(1, 1, 'alumno')).toBe('1 alumno');
    expect(textoContador(0, 0, 'empresa')).toBe('0 empresas');
  });
  it('con filtro, cuantos lo cumplen del total', () => {
    expect(textoContador(10, 25, 'alumno')).toBe('10 de 25 alumnos');
    expect(textoContador(0, 25, 'alumno')).toBe('0 de 25 alumnos');
    expect(textoContador(1, 1, 'relación', 'relaciones')).toBe('1 relación');
    expect(textoContador(1, 3, 'relación', 'relaciones')).toBe('1 de 3 relaciones');
  });
});
