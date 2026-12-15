import { describe, it, expect } from 'vitest';
import { claveTipo, etiquetaTipo, nombreOtroDocumento, opcionesTipo, resolverTipo, tiposPresentes } from '../src/lib/otrosDocumentos.ts';

const ADENDAS = [{ id: 5, titulo: 'Cambio de horario', texto: 'x' }];

describe('otros documentos (GF-104)', () => {
  it('ofrece los tipos fijos, las adendas y otro', () => {
    expect(opcionesTipo(ADENDAS).map(o => `${o.clave}|${o.etiqueta}`)).toEqual([
      'calendario|Calendario', 'adenda:5|Adenda: Cambio de horario', 'otro|Otro',
    ]);
  });

  it('resuelve el tipo elegido o dice qué falta', () => {
    expect(resolverTipo('calendario', '', ADENDAS)).toEqual({ tipo: 'calendario', adendaId: null, titulo: 'Calendario' });
    // La carta de inicio es comun a toda la relacion.
    expect(resolverTipo('carta', '', ADENDAS)).toHaveProperty('error');
    expect(resolverTipo('adenda:5', '', ADENDAS)).toEqual({ tipo: 'adenda', adendaId: 5, titulo: 'Cambio de horario' });
    expect(resolverTipo('otro', '  Seguro   escolar ', ADENDAS)).toEqual({ tipo: 'otro', adendaId: null, titulo: 'Seguro escolar' });
    expect(resolverTipo('', '', ADENDAS)).toEqual({ error: 'Elige el tipo de documento.' });
    expect(resolverTipo('otro', ' ', ADENDAS)).toEqual({ error: 'Escribe qué documento es.' });
    expect(resolverTipo('otro', 'x'.repeat(81), ADENDAS)).toHaveProperty('error');
    expect(resolverTipo('adenda:9', '', ADENDAS)).toEqual({ error: 'Esa adenda ya no existe.' });
  });

  it('propone el nombre del fichero según el tipo', () => {
    expect(nombreOtroDocumento({ tipo: 'calendario', titulo: 'Calendario' }, 'G1', '1Z')).toBe('CALE_G1_1Z.pdf');
    expect(nombreOtroDocumento({ tipo: 'adenda', titulo: 'Ampliación: días' }, 'G1', '1Z')).toBe('ADEN_Ampliacion_dias_G1_1Z.pdf');
    expect(nombreOtroDocumento({ tipo: 'otro', titulo: '¿?' }, '', '1Z')).toBe('DOC_1Z.pdf');
  });

  it('agrupa por tipo para el filtro', () => {
    const docs = [
      { tipo: 'otro' as const, adendaId: null, titulo: 'Seguro' }, { tipo: 'otro' as const, adendaId: null, titulo: 'SEGURO' },
      { tipo: 'adenda' as const, adendaId: 5, titulo: 'Cambio' },
    ];
    expect(docs.map(claveTipo)).toEqual(['otro:seguro', 'otro:seguro', 'adenda:5']);
    expect(etiquetaTipo(docs[2])).toBe('Adenda: Cambio');
    expect(tiposPresentes(docs)).toEqual([{ clave: 'adenda:5', etiqueta: 'Adenda: Cambio' }, { clave: 'otro:seguro', etiqueta: 'Seguro' }]);
  });
});
