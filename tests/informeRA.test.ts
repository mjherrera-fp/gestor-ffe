import { describe, it, expect } from 'vitest';
import { nombreFicheroInformeRA, resumenInformeRA } from '../src/lib/informeRA.ts';

const ra = (codigo: string, modulo: string, id: string, actividad = '') =>
  ({ codigo, modulo, ra: id, nombre: `Resultado ${id}`, actividadFormativa: actividad });

describe('resumenInformeRA (GF-105)', () => {
  it('agrupa por módulo y ordena, con el ejemplo de actividad', () => {
    const r = resumenInformeRA([
      ra('0485', 'Programación', 'RA10'),
      ra('0483', 'Sistemas', 'RA2'),
      ra('0485', 'Programación', 'RA2', '  Ejercicios  '),
      ra('0483', 'Sistemas', 'RA1'),
    ]);
    expect(r.totalRA).toBe(4);
    expect(r.modulos.map(m => [m.codigo, m.ras.length])).toEqual([['0483', 2], ['0485', 2]]);
    expect(r.modulos[1].ras.map(x => x.ra)).toEqual(['RA2', 'RA10']);
    expect(r.modulos[1].ras[0]).toEqual({ ra: 'RA2', nombre: 'Resultado RA2', actividad: 'Ejercicios' });
  });

  it('sin RA, vacío', () => {
    expect(resumenInformeRA(undefined)).toEqual({ totalRA: 0, modulos: [] });
    expect(resumenInformeRA([])).toEqual({ totalRA: 0, modulos: [] });
  });

  it('nombre del fichero', () => {
    expect(nombreFicheroInformeRA({ codigo: 'IFC303', codigoGrupo: '2º DAW-A', ciclo: 'DAW' })).toBe('Informe_RA_IFC303_2_DAW_A.pdf');
    expect(nombreFicheroInformeRA({ codigo: '', codigoGrupo: '', ciclo: 'Desarrollo Web' })).toBe('Informe_RA_Desarrollo_Web.pdf');
    expect(nombreFicheroInformeRA({})).toBe('Informe_RA.pdf');
  });
});
