import { describe, it, expect } from 'vitest';
import { nombreFicheroInformeRA, resumenInformeRA } from '../src/lib/informeRA.ts';

const ra = (codigo: string, modulo: string, id: string, empresa: boolean, actividad = '') =>
  ({ codigo, modulo, ra: id, nombre: `Resultado ${id}`, impartidoEmpresa: empresa, actividadFormativa: actividad });

describe('resumenInformeRA (GF-105)', () => {
  it('agrupa por módulo, ordena y cuenta dónde se imparte', () => {
    const r = resumenInformeRA([
      ra('0485', 'Programación', 'RA10', true),
      ra('0483', 'Sistemas', 'RA2', false),
      ra('0485', 'Programación', 'RA2', false, '  Ejercicios  '),
      ra('0483', 'Sistemas', 'RA1', true),
    ]);
    expect(r).toMatchObject({ totalRA: 4, enEmpresa: 2, enCentro: 2 });
    expect(r.modulos.map(m => [m.codigo, m.totalRA, m.enEmpresa])).toEqual([['0483', 2, 1], ['0485', 2, 1]]);
    expect(r.modulos[1].ras.map(x => x.ra)).toEqual(['RA2', 'RA10']);
    expect(r.modulos[1].ras[0]).toEqual({ ra: 'RA2', nombre: 'Resultado RA2', empresa: false, actividad: 'Ejercicios' });
  });

  it('sin RA, vacío', () => {
    expect(resumenInformeRA(undefined)).toEqual({ totalRA: 0, enEmpresa: 0, enCentro: 0, modulos: [] });
    expect(resumenInformeRA([])).toEqual({ totalRA: 0, enEmpresa: 0, enCentro: 0, modulos: [] });
  });

  it('nombre del fichero', () => {
    expect(nombreFicheroInformeRA({ codigo: 'IFC303', codigoGrupo: '2º DAW-A', ciclo: 'DAW' })).toBe('Informe_RA_IFC303_2_DAW_A.pdf');
    expect(nombreFicheroInformeRA({ codigo: '', codigoGrupo: '', ciclo: 'Desarrollo Web' })).toBe('Informe_RA_Desarrollo_Web.pdf');
    expect(nombreFicheroInformeRA({})).toBe('Informe_RA.pdf');
  });
});
