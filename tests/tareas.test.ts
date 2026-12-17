import { describe, it, expect } from 'vitest';
import { cumpleFiltroAsignado, cumpleFiltroFecha, FILTROS_ASIGNADO_TIPO, asignacionesRapidas, asignadosAutomaticos, normalizarAsignados, responsableDeEstado, calcularPrioridadDinamica, diasHasta, errorSubtarea, moverSubtarea, ordenarSubtareas, enPlazoSeguimiento, sumarDias, sumarMeses, tareaDeDocumento, tareaDeConvenio, listaNombres, tareaDeMatchConvenio, tareaDeMatchRelacion, tareaDeRelacion, errorTarea, etiquetaDeAsignacion, fechaPospuesta, fusionarCambiosTarea, OPCIONES_POSPONER, fechaCorta, localISO, normalizarDatosTarea, prioridadEfectiva, tareaVencida, textoAvisoTarea } from '../src/lib/tareas.ts';
import { ConvenioEstado, PlanFormativoEstado, RelacionEstado, SeguimientoEstado, ValoracionEstado } from '../src/types/index.ts';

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

describe('posponer (GF-106)', () => {
  const hoy = '2026-12-14';

  it('las cinco opciones, en orden', () => {
    expect(OPCIONES_POSPONER.map(o => o.etiqueta)).toEqual([
      'Posponer 1 día', 'Posponer 3 días', 'Posponer 1 semana', 'Posponer 15 días', 'Posponer 1 mes',
    ]);
  });

  it('desde el vencimiento si aún no ha llegado', () => {
    const f = '2026-12-20';
    expect(fechaPospuesta('1d', f, hoy)).toBe('2026-12-21');
    expect(fechaPospuesta('3d', f, hoy)).toBe('2026-12-23');
    expect(fechaPospuesta('1s', f, hoy)).toBe('2026-12-27');
    expect(fechaPospuesta('15d', f, hoy)).toBe('2027-01-04');
    expect(fechaPospuesta('1m', f, hoy)).toBe('2027-01-20');
  });

  it('desde hoy si ya ha vencido, vence hoy o no tiene fecha', () => {
    for (const f of ['2026-12-01', hoy, null, undefined, '']) {
      expect(fechaPospuesta('1d', f, hoy)).toBe('2026-12-15');
      expect(fechaPospuesta('3d', f, hoy)).toBe('2026-12-17');
      expect(fechaPospuesta('1s', f, hoy)).toBe('2026-12-21');
      expect(fechaPospuesta('15d', f, hoy)).toBe('2026-12-29');
      expect(fechaPospuesta('1m', f, hoy)).toBe('2027-01-14');
    }
  });

  it('GF-112: ninguna opción adelanta el vencimiento', () => {
    for (const f of ['2026-12-15', '2026-12-17', '2027-03-01']) {
      for (const o of OPCIONES_POSPONER) expect(fechaPospuesta(o.id, f, hoy) > f, `${o.id} ${f}`).toBe(true);
    }
    expect(fechaPospuesta('1d', '2026-12-31', hoy)).toBe('2027-01-01');
  });

  it('un mes desde el 31 se queda en el último día del mes', () => {
    expect(fechaPospuesta('1m', '2027-01-31', hoy)).toBe('2027-02-28');
  });
});

describe('fusionarCambiosTarea (GF-103)', () => {
  const tarea = { titulo: 'Llamar', descripcion: 'A Acme', fechaVencimiento: '2026-12-20', prioridad: 'P2' as const, prioridadDinamica: true };

  it('cambia solo lo que llega', () => {
    expect(fusionarCambiosTarea(tarea, { titulo: 'Llamar hoy' })).toEqual({ ...tarea, titulo: 'Llamar hoy', etiquetaIds: undefined });
    expect(fusionarCambiosTarea(tarea, { descripcion: '' }).descripcion).toBe('');
    expect(fusionarCambiosTarea(tarea, { etiquetaIds: [3] })).toMatchObject({ titulo: 'Llamar', etiquetaIds: [3] });
    expect(fusionarCambiosTarea(tarea, {})).toMatchObject(tarea);
    expect(fusionarCambiosTarea(tarea, null)).toMatchObject(tarea);
  });

  it('sin fecha deja de ser dinámica; con otra fecha lo sigue siendo', () => {
    expect(fusionarCambiosTarea(tarea, { fechaVencimiento: null })).toMatchObject({ fechaVencimiento: null, prioridadDinamica: false, prioridad: 'P2' });
    expect(fusionarCambiosTarea(tarea, { fechaVencimiento: '2027-01-10' }).prioridadDinamica).toBe(true);
    expect(errorTarea(fusionarCambiosTarea(tarea, { fechaVencimiento: null }))).toBeNull();
  });

  it('el título no se puede dejar vacío', () => {
    expect(errorTarea(fusionarCambiosTarea(tarea, { titulo: '   ' }))).toBe('El título es obligatorio.');
  });
});

describe('normalizarDatosTarea', () => {
  it('limpia textos y deja ids únicos y válidos', () => {
    expect(normalizarDatosTarea({ titulo: ' A ', alumnoIds: [3, 3, '4' as unknown as number, -1, 0], empresaIds: undefined }))
      .toEqual({ titulo: 'A', descripcion: '', fechaVencimiento: null, prioridad: 'P2', prioridadDinamica: false, alumnoIds: [3, 4], empresaIds: [] });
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

describe('prioridad (GF-79)', () => {
  it('valida la prioridad y exige fecha si es dinámica', () => {
    expect(errorTarea({ titulo: 'x', prioridad: 'P1' })).toBeNull();
    expect(errorTarea({ titulo: 'x', prioridad: 'P4' as never })).toMatch(/prioridad no es válida/);
    expect(errorTarea({ titulo: 'x', prioridadDinamica: true })).toMatch(/necesita una fecha/);
    expect(errorTarea({ titulo: 'x', prioridadDinamica: true, fechaVencimiento: '2026-12-10' })).toBeNull();
  });

  it('días hasta la fecha, también al cambiar de mes y de hora', () => {
    expect(diasHasta('2026-12-03', '2026-12-03')).toBe(0);
    expect(diasHasta('2027-01-02', '2026-12-30')).toBe(3);
    expect(diasHasta('2026-03-30', '2026-03-28')).toBe(2);
    expect(diasHasta('2026-12-01', '2026-12-03')).toBe(-2);
  });

  it('dinámica: 3 días o menos P1, de 4 a 7 P2, más de 7 P3', () => {
    const hoy = '2026-12-03';
    expect(calcularPrioridadDinamica('2026-11-20', hoy)).toBe('P1');
    expect(calcularPrioridadDinamica('2026-12-03', hoy)).toBe('P1');
    expect(calcularPrioridadDinamica('2026-12-06', hoy)).toBe('P1');
    expect(calcularPrioridadDinamica('2026-12-07', hoy)).toBe('P2');
    expect(calcularPrioridadDinamica('2026-12-10', hoy)).toBe('P2');
    expect(calcularPrioridadDinamica('2026-12-11', hoy)).toBe('P3');
  });

  it('la efectiva es la elegida salvo que sea dinámica', () => {
    const hoy = '2026-12-03';
    expect(prioridadEfectiva({ prioridad: 'P3', prioridadDinamica: false, fechaVencimiento: '2026-12-04' }, hoy)).toBe('P3');
    expect(prioridadEfectiva({ prioridad: 'P3', prioridadDinamica: true, fechaVencimiento: '2026-12-04' }, hoy)).toBe('P1');
    expect(prioridadEfectiva({ prioridad: 'P2', prioridadDinamica: true, fechaVencimiento: null }, hoy)).toBe('P2');
  });
});

describe('tareas automáticas (GF-81)', () => {
  it('sumarDias cruza meses y años', () => {
    expect(sumarDias('2026-12-28', 7)).toBe('2027-01-04');
    expect(sumarDias('2026-02-25', 7)).toBe('2026-03-04');
  });

  it('textos del convenio', () => {
    expect(tareaDeConvenio({ numConvenio: 'CV-1', estado: 'PENDIENTE_FIRMA_EMPRESA', empresaId: 4 }, 'TK')).toEqual({
      titulo: 'Gestionar convenio CV-1 en estado Pendiente firma empresa de la empresa TK',
      descripcion: 'Gestionar para la empresa TK el convenio CV-1',
      estado: 'PENDIENTE_FIRMA_EMPRESA', completado: false, alumnoIds: [], empresaIds: [4], centroId: null,
    });
    expect(tareaDeConvenio({ numConvenio: ' ', estado: 'COMPLETADO', empresaId: 4 }, 'TK'))
      .toMatchObject({ titulo: 'Gestionar convenio (sin número) en estado Completado de la empresa TK', completado: true });
  });

  it('textos de la relación con sus alumnos', () => {
    const t = tareaDeRelacion({ numRelacion: 'R-2', estado: 'PENDIENTE_ENVIAR_EMPRESA' }, { id: 4, nombre: 'TK' },
      [{ id: 1, nombre: 'Ana', apellidos: 'López' }, { id: 2, nombre: 'Luis', apellidos: 'Gil' }]);
    expect(t).toEqual({
      titulo: 'Gestionar relación R-2 en estado Pendiente enviar a empresa de la empresa TK',
      descripcion: 'Gestionar para la empresa TK la relación R-2 de Ana López, Luis Gil',
      estado: 'PENDIENTE_ENVIAR_EMPRESA', completado: false, alumnoIds: [1, 2], empresaIds: [4], centroId: null,
    });
  });
});

describe('tareas de documentos del alumno (GF-81)', () => {
  it('sumarMeses ajusta el fin de mes', () => {
    expect(sumarMeses('2026-12-05', 1)).toBe('2027-01-05');
    expect(sumarMeses('2027-01-31', 1)).toBe('2027-02-28');
  });

  it('seguimiento en plazo a un mes o menos del fin', () => {
    expect(enPlazoSeguimiento('2027-01-05', '2026-12-05')).toBe(true);
    expect(enPlazoSeguimiento('2027-01-06', '2026-12-05')).toBe(false);
    expect(enPlazoSeguimiento('2026-11-01', '2026-12-05')).toBe(true);
    expect(enPlazoSeguimiento(null, '2026-12-05')).toBe(false);
  });

  it('textos de plan, seguimiento y valoración', () => {
    const a = {
      alumnoId: 7, nombre: 'Ana', apellidos: 'López', fechaFin: '2027-01-20', numRelacion: 'R-1', empresaId: 3, empresaNombre: 'TK',
      estadoPlanFormativo: 'PENDIENTE_FIRMA_TUTOR', estadoSeguimiento: 'ENVIADO_A_EMPRESA', estadoValoracion: 'RECIBIDO',
    };
    expect(tareaDeDocumento('plan_formativo', a)).toEqual({
      titulo: 'Gestionar plan formativo de Ana López en estado Pendiente firma tutor de la empresa TK',
      descripcion: 'Gestionar para la empresa TK el plan formativo de Ana López (relación R-1)',
      estado: 'PENDIENTE_FIRMA_TUTOR', completado: false, alumnoIds: [7], empresaIds: [3],
    });
    expect(tareaDeDocumento('seguimiento', a)).toMatchObject({
      titulo: 'Gestionar seguimiento de Ana López en estado Enviado a empresa de la empresa TK',
      descripcion: 'Gestionar para la empresa TK el seguimiento de Ana López (relación R-1, que termina el 20/01/2027)',
      completado: false,
    });
    expect(tareaDeDocumento('valoracion', a)).toMatchObject({
      titulo: 'Gestionar valoración de Ana López en estado Recibido de empresa de la empresa TK', completado: true,
    });
  });
});

describe('subtareas (GF-82)', () => {
  it('pendientes en su orden y hechas al final', () => {
    const s = [
      { id: 1, orden: 2, hecha: false }, { id: 2, orden: 0, hecha: true },
      { id: 3, orden: 1, hecha: false }, { id: 4, orden: 5, hecha: true },
    ];
    expect(ordenarSubtareas(s).map(x => x.id)).toEqual([3, 1, 2, 4]);
  });

  it('mover arrastrando', () => {
    expect(moverSubtarea([1, 2, 3, 4], 4, 1)).toEqual([4, 1, 2, 3]);
    expect(moverSubtarea([1, 2, 3, 4], 1, 3)).toEqual([2, 3, 1, 4]);
    expect(moverSubtarea([1, 2, 3], 2, 2)).toEqual([1, 2, 3]);
    expect(moverSubtarea([1, 2, 3], 9, 2)).toEqual([1, 2, 3]);
  });

  it('título obligatorio', () => {
    expect(errorSubtarea({ titulo: ' ' })).toMatch(/obligatorio/);
    expect(errorSubtarea({ titulo: 'x'.repeat(201) })).toMatch(/200/);
    expect(errorSubtarea({ titulo: 'Llamar' })).toBeNull();
  });
});

describe('tareas de match (GF-84)', () => {
  const empresa = { id: 3, nombre: 'Acme' };
  const alumno = { id: 7, nombre: 'Ana', apellidos: 'López' };

  it('sin convenio: tarea de convenio con el alumno y la empresa', () => {
    expect(tareaDeMatchConvenio(empresa, [alumno])).toEqual({
      titulo: 'Gestionar convenio de la empresa Acme',
      descripcion: 'Gestionar el convenio con la empresa Acme, que ha hecho match con Ana López',
      estado: 'MATCH', completado: false, alumnoIds: [7], empresaIds: [3],
    });
  });

  it('con convenio: tarea de relación del convenio', () => {
    const t = tareaDeMatchRelacion({ numConvenio: 'CV-1' }, empresa, [alumno]);
    expect(t.titulo).toBe('Gestionar relación del convenio CV-1 de la empresa Acme');
    expect(t.descripcion).toBe('Gestionar para la empresa Acme la relación de Ana López, que ha hecho match con ella');
    expect(tareaDeMatchRelacion({ numConvenio: '' }, empresa, [alumno]).titulo).toContain('(sin número)');
  });
});

describe('tareas de match con varios alumnos (GF-87)', () => {
  const empresa = { id: 3, nombre: 'Acme' };
  const ana = { id: 7, nombre: 'Ana', apellidos: 'López' };
  const luis = { id: 8, nombre: 'Luis', apellidos: 'Gil' };
  const eva = { id: 9, nombre: 'Eva', apellidos: 'Sanz' };

  it('listaNombres une con comas y una «y» al final', () => {
    expect(listaNombres([])).toBe('');
    expect(listaNombres(['Ana'])).toBe('Ana');
    expect(listaNombres(['Ana', 'Luis'])).toBe('Ana y Luis');
    expect(listaNombres(['Ana', 'Luis', 'Eva'])).toBe('Ana, Luis y Eva');
  });

  it('la descripción nombra a todos los alumnos del match', () => {
    const c = tareaDeMatchConvenio(empresa, [ana, luis, eva]);
    expect(c.descripcion).toBe('Gestionar el convenio con la empresa Acme, que ha hecho match con Ana López, Luis Gil y Eva Sanz');
    expect(c.alumnoIds).toEqual([7, 8, 9]);
    const r = tareaDeMatchRelacion({ numConvenio: 'CV-1' }, empresa, [ana, luis]);
    expect(r.descripcion).toBe('Gestionar para la empresa Acme la relación de Ana López y Luis Gil, que han hecho match con ella');
  });
});

describe('etiquetaDeAsignacion (GF-96)', () => {
  it('a mí si el profesor está; a otros si solo hay otros; ninguna sin asignar', () => {
    expect(etiquetaDeAsignacion([{ tipo: 'contacto' }, { tipo: 'profesor' }])).toBe('asignada_mi');
    expect(etiquetaDeAsignacion([{ tipo: 'tutor' }, { tipo: 'alumno' }])).toBe('asignada_otros');
    expect(etiquetaDeAsignacion([])).toBeNull();
  });
});

describe('asignación rápida (GF-100)', () => {
  const al = (id: number) => ({ id }) as any;
  const emp = (id: number, elegidos: number[] = [], aplicados: number[] = []) =>
    ({ id, alumnosElegidos: elegidos.map(al), alumnosAplicados: aplicados.map(al) }) as any;
  const destinos = (t: any) => asignacionesRapidas(t).map(r => `${r.destino}:${r.asignados.map(a => `${a.tipo}${a.refId}`).join(',')}`);

  it('asignada a mí: enlaces a empresa y estudiantes', () => {
    expect(destinos({ alumnos: [], empresas: [emp(1, [5])], asignados: [{ tipo: 'profesor', refId: 0 }] }))
      .toEqual(['empresa:empresa1', 'alumnos:alumno5']);
  });

  it('asignada a la empresa: enlaces a mí y estudiantes; a los estudiantes: a mí y empresa', () => {
    expect(destinos({ alumnos: [], empresas: [emp(1, [5])], asignados: [{ tipo: 'empresa', refId: 1 }] }))
      .toEqual(['profesor:profesor0', 'alumnos:alumno5']);
    expect(destinos({ alumnos: [], empresas: [emp(1, [5])], asignados: [{ tipo: 'alumno', refId: 5 }] }))
      .toEqual(['profesor:profesor0', 'empresa:empresa1']);
  });

  it('estudiantes: elegidos por la empresa, si no asociados, si no los que han aplicado, sin repetir', () => {
    const sinAsignar = { asignados: [] };
    expect(destinos({ ...sinAsignar, alumnos: [al(7)], empresas: [emp(1, [5, 6], [8]), emp(2, [6])] }).at(-1)).toBe('alumnos:alumno5,alumno6');
    expect(destinos({ ...sinAsignar, alumnos: [al(7)], empresas: [emp(1, [], [8])] }).at(-1)).toBe('alumnos:alumno7');
    expect(destinos({ ...sinAsignar, alumnos: [], empresas: [emp(1, [], [8])] }).at(-1)).toBe('alumnos:alumno8');
  });

  it('sin alumnos ni empresas no salen esos enlaces', () => {
    expect(destinos({ alumnos: [], empresas: [emp(1)], asignados: [] })).toEqual(['profesor:profesor0', 'empresa:empresa1']);
    expect(destinos({ alumnos: [], empresas: [], asignados: [{ tipo: 'profesor', refId: 0 }] })).toEqual([]);
  });

  it('con una asignación mixta salen todos los enlaces', () => {
    expect(destinos({ alumnos: [al(7)], empresas: [emp(1)], asignados: [{ tipo: 'profesor', refId: 0 }, { tipo: 'empresa', refId: 1 }] }))
      .toEqual(['profesor:profesor0', 'empresa:empresa1', 'alumnos:alumno7']);
  });
});

describe('asignación automática (GF-109)', () => {
  const responsables = (e: Record<string, string>) => Object.fromEntries(Object.values(e).map(x => [x, responsableDeEstado(x)]));

  it('cada estado es de quien tiene que hacerlo avanzar', () => {
    expect(responsables(ConvenioEstado)).toEqual({
      PENDIENTE_ENVIAR: 'profesor', PENDIENTE_FIRMA_EMPRESA: 'empresa', PENDIENTE_ENVIAR_DIRECTOR: 'profesor',
      PENDIENTE_FIRMA_DIRECTOR: 'centro', RECIBIDO_DIRECCION: 'profesor', PENDIENTE_VALIDACION: 'centro', COMPLETADO: 'profesor',
    });
    expect(responsables(RelacionEstado)).toEqual({
      PENDIENTE_ENVIAR_EMPRESA: 'profesor', PENDIENTE_FIRMA_EMPRESA: 'empresa', PENDIENTE_ENVIAR_DIRECTOR: 'profesor',
      PENDIENTE_FIRMA_DIRECTOR: 'centro', RECIBIDO_DIRECCION: 'profesor', PENDIENTE_VALIDACION: 'centro', COMPLETADO: 'profesor',
    });
    expect(responsables(PlanFormativoEstado)).toEqual({
      PENDIENTE_ENVIAR_ESTUDIANTE: 'profesor', PENDIENTE_FIRMAR_ESTUDIANTE: 'alumno', PENDIENTE_ENVIAR_EMPRESA: 'profesor',
      PENDIENTE_FIRMA_EMPRESA: 'empresa', PENDIENTE_FIRMA_TUTOR: 'profesor', COMPLETADO: 'profesor',
    });
    for (const e of [SeguimientoEstado, ValoracionEstado]) {
      expect(responsables(e)).toEqual({ PENDIENTE: 'profesor', ENVIADO_A_EMPRESA: 'empresa', RECIBIDO: 'profesor' });
    }
    expect(responsableDeEstado('MATCH')).toBe('profesor');
  });

  it('da los asignados, y el profesor si no hay a quién', () => {
    const datos = { alumnoIds: [5, 6], empresaIds: [2], centroId: 3 };
    expect(asignadosAutomaticos({ ...datos, estado: 'PENDIENTE_FIRMA_DIRECTOR' })).toEqual([{ tipo: 'centro', refId: 3 }]);
    expect(asignadosAutomaticos({ ...datos, estado: 'PENDIENTE_FIRMA_EMPRESA' })).toEqual([{ tipo: 'empresa', refId: 2 }]);
    expect(asignadosAutomaticos({ ...datos, estado: 'PENDIENTE_FIRMAR_ESTUDIANTE' })).toEqual([{ tipo: 'alumno', refId: 5 }, { tipo: 'alumno', refId: 6 }]);
    expect(asignadosAutomaticos({ ...datos, centroId: null, estado: 'PENDIENTE_FIRMA_DIRECTOR' })).toEqual([{ tipo: 'profesor', refId: 0 }]);
  });

  it('el centro es un asignado válido', () => {
    expect(normalizarAsignados([{ tipo: 'centro', refId: 3 }, { tipo: 'centro', refId: 0 }])).toEqual([{ tipo: 'centro', refId: 3 }]);
  });
});

describe('filtros de tareas (GF-115)', () => {
  const alumno = { tipo: 'alumno' as const, refId: 3 };
  const empresa = { tipo: 'empresa' as const, refId: 7 };
  const tutor = { tipo: 'tutor' as const, refId: 9 };

  it('los genéricos van en este orden', () => {
    expect(FILTROS_ASIGNADO_TIPO.map(f => f.etiqueta)).toEqual(['Asignadas a estudiantes', 'Asignadas a empresas']);
  });

  it('a estudiantes y a empresas cogen cualquiera de ese tipo', () => {
    expect(cumpleFiltroAsignado([alumno], 'tipo:alumno')).toBe(true);
    expect(cumpleFiltroAsignado([empresa, alumno], 'tipo:alumno')).toBe(true);
    expect(cumpleFiltroAsignado([empresa], 'tipo:alumno')).toBe(false);
    expect(cumpleFiltroAsignado([empresa], 'tipo:empresa')).toBe(true);
    // El tutor no es la empresa.
    expect(cumpleFiltroAsignado([tutor], 'tipo:empresa')).toBe(false);
    expect(cumpleFiltroAsignado([], 'tipo:empresa')).toBe(false);
  });

  it('un asignado concreto y cualquiera siguen igual', () => {
    expect(cumpleFiltroAsignado([alumno], 'alumno:3')).toBe(true);
    expect(cumpleFiltroAsignado([alumno], 'alumno:4')).toBe(false);
    expect(cumpleFiltroAsignado([], '')).toBe(true);
  });

  it('fecha: el día exacto o hasta el día, incluido', () => {
    expect(cumpleFiltroFecha('2026-12-20', 'el', '2026-12-20')).toBe(true);
    expect(cumpleFiltroFecha('2026-12-19', 'el', '2026-12-20')).toBe(false);
    expect(cumpleFiltroFecha('2026-12-19', 'hasta', '2026-12-20')).toBe(true);
    expect(cumpleFiltroFecha('2026-12-20', 'hasta', '2026-12-20')).toBe(true);
    expect(cumpleFiltroFecha('2026-12-21', 'hasta', '2026-12-20')).toBe(false);
  });

  it('fecha: sin modo o sin día no filtra; con filtro, sin vencimiento no pasa', () => {
    expect(cumpleFiltroFecha(null, '', '2026-12-20')).toBe(true);
    expect(cumpleFiltroFecha(null, 'hasta', '')).toBe(true);
    expect(cumpleFiltroFecha(null, 'hasta', '2026-12-20')).toBe(false);
    expect(cumpleFiltroFecha(undefined, 'el', '2026-12-20')).toBe(false);
  });
});
