import { describe, it, expect } from 'vitest';
import { esTipoRelacionTarea, filaRelacionTarea, textoRelaciones, tipoRelacionDesde, type RelacionTarea } from '../src/lib/tareas.ts';

// GF-122: una sola fila por pareja, que cada tarea lee a su manera.
describe('relaciones entre tareas', () => {
  it('guarda una fila por pareja y cada tarea la lee a su manera', () => {
    expect(filaRelacionTarea(5, 2, 'relacionada')).toEqual({ origenId: 2, destinoId: 5, tipo: 'relacionada' });
    expect(filaRelacionTarea(5, 2, 'bloqueando')).toEqual({ origenId: 5, destinoId: 2, tipo: 'bloquea' });
    expect(filaRelacionTarea(5, 2, 'bloqueada_por')).toEqual({ origenId: 2, destinoId: 5, tipo: 'bloquea' });

    const bloqueo = filaRelacionTarea(5, 2, 'bloqueando');
    expect(tipoRelacionDesde(5, bloqueo)).toBe('bloqueando');
    expect(tipoRelacionDesde(2, bloqueo)).toBe('bloqueada_por');
    const rel = filaRelacionTarea(5, 2, 'relacionada');
    expect([tipoRelacionDesde(5, rel), tipoRelacionDesde(2, rel)]).toEqual(['relacionada', 'relacionada']);
  });

  it('valida el tipo y forma el tooltip del listado', () => {
    expect(esTipoRelacionTarea('bloqueada_por')).toBe(true);
    expect(esTipoRelacionTarea('bloquea')).toBe(false);
    expect(esTipoRelacionTarea('toString')).toBe(false);
    const r = (tipo: RelacionTarea['tipo'], titulo: string, id: number): RelacionTarea => ({ id, tipo, tarea: { id, titulo, estado: 'PENDIENTE' } });
    const rels = [r('bloqueando', 'B', 1), r('bloqueada_por', 'A', 2), r('bloqueando', 'C', 3)];
    expect(textoRelaciones(rels, ['bloqueada_por', 'bloqueando'])).toBe('Bloqueada por:\nA\n\nBloqueando a:\nB\nC');
    expect(textoRelaciones(rels, ['relacionada'])).toBe('');
  });
});
