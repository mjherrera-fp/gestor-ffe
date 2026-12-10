import { describe, it, expect } from 'vitest';
import { errorAdenda, nombreFicheroAdenda, nombreZipAdendas, normalizarAdenda, textoFechas, textoHorario } from '../src/lib/adendas.ts';

const dia = (inicio = '', fin = '') => ({ inicio, fin, horas: 0 });

describe('adendas (GF-101)', () => {
  it('normaliza y valida título y texto', () => {
    expect(normalizarAdenda({ titulo: '  Teletrabajo ', texto: ' Texto \n' })).toEqual({ titulo: 'Teletrabajo', texto: 'Texto' });
    expect(normalizarAdenda(null)).toEqual({ titulo: '', texto: '' });
    expect(errorAdenda({ titulo: '', texto: 'x' })).toBe('El título es obligatorio.');
    expect(errorAdenda({ titulo: 'x'.repeat(121), texto: 'x' })).toMatch(/120/);
    expect(errorAdenda({ titulo: 'T', texto: '' })).toBe('El texto es obligatorio.');
    expect(errorAdenda({ titulo: 'T', texto: 'x' })).toBeNull();
  });

  it('el horario junta los días seguidos con la misma franja', () => {
    const lv = { lunes: dia('09:00', '14:00'), martes: dia('09:00', '14:00'), miercoles: dia('09:00', '14:00'),
      jueves: dia('09:00', '14:00'), viernes: dia('09:00', '14:00'), sabado: dia(), domingo: dia() };
    expect(textoHorario(lv)).toBe('Lunes a viernes de 09:00 a 14:00');
    expect(textoHorario({ ...lv, miercoles: dia() })).toBe('Lunes a martes de 09:00 a 14:00; Jueves a viernes de 09:00 a 14:00');
    expect(textoHorario({ ...lv, viernes: dia('08:00', '13:00') })).toBe('Lunes a jueves de 09:00 a 14:00; Viernes de 08:00 a 13:00');
    expect(textoHorario({ lunes: dia('10:00', '12:00') })).toBe('Lunes de 10:00 a 12:00');
    expect(textoHorario(null)).toBe('');
  });

  it('fechas y nombre del fichero', () => {
    expect(textoFechas('2026-10-01', '2026-12-20')).toBe('Del 01/10/2026 al 20/12/2026');
    expect(textoFechas('2026-10-01', '')).toBe('Desde el 01/10/2026');
    expect(textoFechas(null, null)).toBe('');
    expect(nombreFicheroAdenda('Modalidad de teletrabajo', { nombre: 'Ana María', apellidos: 'López Núñez' }))
      .toBe('Adenda_Modalidad_de_teletrabajo_Ana_Maria_Lopez_Nunez.docx');
    expect(nombreFicheroAdenda('Cambio', { nombre: 'Ana', apellidos: 'Horas' }, 'pdf')).toBe('Adenda_Cambio_Ana_Horas.pdf');
    expect(nombreZipAdendas({ nombre: 'Ana María', apellidos: 'López Núñez' })).toBe('Adendas_Ana_Maria_Lopez_Nunez.zip');
  });
});
