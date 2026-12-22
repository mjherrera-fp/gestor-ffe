import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn, exec, type ChildProcess } from 'child_process';
import fs from 'fs';
import os from 'os';
import net from 'net';
import path from 'path';

// ─────────────────────────────────────────────────────────────────────
// GF-96: etiquetas de las tareas (comunes a todas) y a quien se asigna cada
// tarea: el profesor por defecto, y ademas empresas, sus tutores, los alumnos
// asociados o que han aplicado a esas empresas, y los contactos. Las
// etiquetas fijas «Asignada a mí» y «Asignada a otros» se ponen solas segun
// los asignados; no se borran ni se renombran, solo cambian de color.
//
// La BBDD es una copia temporal desechable (PORTABLE_EXECUTABLE_DIR).
// ─────────────────────────────────────────────────────────────────────

const TOKEN = 'a1'.repeat(32);

let hijo: ChildProcess;
let dirTemporal: string;
let base: string;
let salida = '';

const pedir = (ruta: string, metodo = 'GET', cuerpo?: unknown) =>
  fetch(`${base}${ruta}`, {
    method: metodo,
    headers: { 'X-FFE-Token': TOKEN, 'Content-Type': 'application/json' },
    body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
  });

const crear = async (ruta: string, cuerpo: unknown) => {
  const res = await pedir(ruta, 'POST', cuerpo);
  if (!res.ok) {
    throw new Error(`${ruta} devolvio ${res.status}: ${await res.text()}\nSalida:\n${salida}`);
  }
  return res.json();
};

const puertoLibre = () => new Promise<number>((resolver, rejectar) => {
  const s = net.createServer();
  s.once('error', rejectar);
  s.listen(0, '127.0.0.1', () => {
    const p = (s.address() as net.AddressInfo).port;
    s.close(() => resolver(p));
  });
});

const esperarArranque = async (url: string, ms = 45_000) => {
  const limite = Date.now() + ms;
  while (Date.now() < limite) {
    try {
      await fetch(url);
      return true;
    } catch {
      await new Promise(r => setTimeout(r, 300));
    }
  }
  return false;
};

const ids: Record<string, number> = {};

const leerTarea = async (id: number) => {
  const res = await pedir(`/api/tareas/${id}`);
  expect(res.status, `Salida:\n${salida}`).toBe(200);
  return res.json();
};

beforeAll(async () => {
  dirTemporal = fs.mkdtempSync(path.join(os.tmpdir(), 'ffe-tareas-etiquetas-'));
  const puerto = await puertoLibre();
  base = `http://127.0.0.1:${puerto}`;

  const raiz = path.resolve(__dirname, '../..');
  const tsxCli = path.join(raiz, 'node_modules/tsx/dist/cli.mjs');

  hijo = spawn(process.execPath, [tsxCli, 'server.ts'], {
    cwd: raiz,
    env: {
      ...process.env,
      NODE_ENV: 'production',
      PORT: String(puerto),
      PORTABLE_EXECUTABLE_DIR: dirTemporal,
      FFE_SESSION_TOKEN: TOKEN,
    },
    stdio: 'pipe',
  });
  hijo.stdout?.on('data', d => { salida += d.toString(); });
  hijo.stderr?.on('data', d => { salida += d.toString(); });

  if (!(await esperarArranque(`${base}/`))) {
    throw new Error(`El servidor no arrancó. Salida:\n${salida}`);
  }

  await crear('/api/profesor', {
    nombre: 'Profe', apellidos: 'De Prueba', nif: '00000000A', email: 'profe@test.local', telefono: '600000000',
  });
  ids.centro = (await crear('/api/centros', {
    profesorId: 1, nombre: 'IES Prueba', ciudad: 'Madrid', telefono: '900000003', email: 'ies@test.local', codigoCentro: 'C1',
  })).id;
  const curso = await crear('/api/cursos', { descripcion: 'Curso pruebas', fechaInicio: '2025-09-01', fechaFin: '2026-06-30' });
  ids.curso = curso.id;
  ids.empresa = (await crear('/api/empresas', {
    nombre: 'Acme', direccion: 'Calle 1', ciudad: 'Madrid', cif: 'B00000001', email: 'acme@test.local', tlfn: '900000001',
  })).id;
  ids.tutor = (await crear('/api/tutores-empresa', {
    empresaId: ids.empresa, nombre: 'Tere', apellidos: 'Tutora', nif: '00000000B', email: 'tere@test.local', tlfn: '900000002',
  })).id;
  let n = 0;
  const alumno = async (clave: string) => {
    n++;
    ids[clave] = (await crear('/api/alumnos', {
      nombre: clave, apellidos: 'Prueba', dni: `0000000${n}T`, numSS: `00000000000000${n}0`, tlfn: `60000000${n}`,
      emailEduca: `a${n}@educa.local`, emailPersonal: `a${n}@personal.local`, fechaNacimiento: '2005-01-01',
      totalHorasFFE: 100, cursoId: curso.id,
    })).id;
  };
  await alumno('Asociado');
  await alumno('Aplicado');
  await alumno('Ambos');
  await alumno('Ajeno');
  await alumno('Elegido');
  for (const a of ['Aplicado', 'Ambos']) {
    await crear('/api/intereses', { alumnoId: ids[a], empresaId: ids.empresa, interesado: 'alumno' });
  }
  // GF-100: elegido por la empresa (interes de la empresa, sin el del alumno).
  await crear('/api/intereses', { alumnoId: ids.Elegido, empresaId: ids.empresa, interesado: 'empresa' });
  ids.contacto = (await crear('/api/contactos', { nombre: 'Carla Contacto', email: 'carla@test.local' })).id;
  ids.otroContacto = (await crear('/api/contactos', { nombre: 'Otto Otro', email: 'otto@test.local' })).id;
}, 90_000);

afterAll(async () => {
  if (hijo && !hijo.killed) {
    if (process.platform === 'win32') {
      await new Promise<void>((resolver) => {
        exec(`taskkill /PID ${hijo.pid} /T /F`, () => resolver());
      });
    } else {
      try { process.kill(-hijo.pid!, 'SIGKILL'); } catch { hijo.kill('SIGKILL'); }
    }
  }
  if (dirTemporal) {
    for (let intento = 0; intento < 5; intento++) {
      try {
        fs.rmSync(dirTemporal, { recursive: true, force: true });
        break;
      } catch {
        await new Promise(r => setTimeout(r, 300));
      }
    }
  }
});

describe('etiquetas de las tareas', () => {
  it('se crean, no se repiten por nombre, se editan y validan el color', async () => {
    ids.urgente = (await crear('/api/etiquetas', { nombre: 'Urgente', color: '#ef4444' })).id;
    ids.llamada = (await crear('/api/etiquetas', { nombre: 'Llamada', color: '#0ea5e9' })).id;

    const repetida = await pedir('/api/etiquetas', 'POST', { nombre: 'urgente', color: '#10b981' });
    expect(repetida.status).toBe(400);
    const sinColor = await pedir('/api/etiquetas', 'POST', { nombre: 'Otra', color: 'rojo' });
    expect(sinColor.status).toBe(400);

    const editada = await pedir(`/api/etiquetas/${ids.llamada}`, 'PUT', { nombre: 'Llamadas', color: '#0ea5e9' });
    expect(editada.status).toBe(200);
    const lista = await (await pedir('/api/etiquetas')).json();
    expect(lista.map((e: any) => e.nombre)).toEqual(['Asignada a mí', 'Asignada a otros', 'Llamadas', 'Urgente']);
    ids.mi = lista[0].id;
    ids.otros = lista[1].id;
    expect(lista.slice(0, 2).map((e: any) => e.sistema)).toEqual(['asignada_mi', 'asignada_otros']);
  });

  it('las fijas no se borran ni se renombran, pero cambian de color', async () => {
    const borrar = await pedir(`/api/etiquetas/${ids.mi}`, 'DELETE');
    expect(borrar.status).toBe(400);
    const editar = await pedir(`/api/etiquetas/${ids.mi}`, 'PUT', { nombre: 'Mías', color: '#f97316' });
    expect(editar.status).toBe(200);
    const mi = (await (await pedir('/api/etiquetas')).json()).find((e: any) => e.id === ids.mi);
    expect(mi).toMatchObject({ nombre: 'Asignada a mí', color: '#f97316', sistema: 'asignada_mi' });
    // Nadie puede crear otra con su nombre.
    expect((await pedir('/api/etiquetas', 'POST', { nombre: 'asignada a mí', color: '#10b981' })).status).toBe(400);
  });
});

describe('grupo de tareas', () => {
  it('existe, va primero, empieza vacio y no se borra ni se renombra', async () => {
    const grupos = await (await pedir('/api/grupos-contactos')).json();
    expect(grupos[0]).toMatchObject({ nombre: 'Grupo de tareas', sistema: 'tareas', miembros: [] });
    ids.grupoTareas = grupos[0].id;
    expect((await pedir(`/api/grupos-contactos/${ids.grupoTareas}`, 'DELETE')).status).toBe(400);
  });

  it('solo admite contactos, aunque sea uno, y conserva su nombre', async () => {
    const res = await pedir(`/api/grupos-contactos/${ids.grupoTareas}`, 'PUT', {
      nombre: 'Otro nombre',
      miembros: [{ tipoOrigen: 'contacto', origenId: ids.contacto }, { tipoOrigen: 'empresa', origenId: ids.empresa }],
    });
    expect(res.status).toBe(200);
    const g = (await (await pedir('/api/grupos-contactos')).json())[0];
    expect(g.nombre).toBe('Grupo de tareas');
    expect(g.miembros.map((m: any) => `${m.tipoOrigen}:${m.nombre}`)).toEqual(['contacto:Carla Contacto']);
  });
});

describe('asignacion de tareas', () => {
  it('ofrece profesor, centro, empresa (no sus tutores, GF-115), alumnos asociados, elegidos o que han aplicado (una vez) y los contactos del grupo de tareas', async () => {
    const res = await pedir(`/api/tareas/asignables?alumnoIds=${ids.Asociado},${ids.Ambos}&empresaIds=${ids.empresa}`);
    expect(res.status, `Salida:\n${salida}`).toBe(200);
    const lista: Array<{ tipo: string; refId: number; nombre: string }> = await res.json();
    expect(lista.map(a => `${a.tipo}:${a.nombre}`)).toEqual([
      'profesor:Profe De Prueba',
      'centro:IES Prueba',
      'empresa:Acme',
      'alumno:Ambos Prueba',
      'alumno:Aplicado Prueba',
      'alumno:Asociado Prueba',
      'alumno:Elegido Prueba',
      'contacto:Carla Contacto',
    ]);
  });

  it('asignación rápida a los estudiantes elegidos por la empresa (GF-100)', async () => {
    const id = (await crear('/api/tareas', { titulo: 'Rápida', empresaIds: [ids.empresa], alumnoIds: [ids.Asociado] })).id;
    const t = await leerTarea(id);
    expect(t.empresas[0].alumnosElegidos.map((a: any) => a.id)).toEqual([ids.Elegido]);
    expect((await pedir(`/api/tareas/${id}/asignados`, 'PUT', { asignados: [{ tipo: 'alumno', refId: ids.Elegido }] })).status).toBe(200);
    expect((await leerTarea(id)).asignados.map((a: any) => `${a.tipo}:${a.nombre}`)).toEqual(['alumno:Elegido Prueba']);
    expect((await pedir(`/api/tareas/${id}/asignados`, 'PUT', { asignados: [{ tipo: 'empresa', refId: ids.empresa }] })).status).toBe(200);
    expect((await leerTarea(id)).asignados.map((a: any) => `${a.tipo}:${a.nombre}`)).toEqual(['empresa:Acme']);
  });

  it('una tarea nueva sin elegir asignados es del profesor y lleva «Asignada a mí»', async () => {
    ids.tareaSola = (await crear('/api/tareas', { titulo: 'Del profesor', etiquetaIds: [ids.otros] })).id;
    const t = await leerTarea(ids.tareaSola);
    expect(t.asignados).toEqual([{ tipo: 'profesor', refId: 0, nombre: 'Profe De Prueba' }]);
    // La fija no se elige a mano: solo sale la que toca.
    expect(t.etiquetas.map((e: any) => e.nombre)).toEqual(['Asignada a mí']);
  });

  it('asignada a nadie no lleva etiqueta fija', async () => {
    ids.tareaNadie = (await crear('/api/tareas', { titulo: 'De nadie', asignados: [] })).id;
    const t = await leerTarea(ids.tareaNadie);
    expect(t.asignados).toEqual([]);
    expect(t.etiquetas).toEqual([]);
  });

  it('guarda etiquetas y asignados, y salen en el detalle y en el listado', async () => {
    ids.tarea = (await crear('/api/tareas', {
      titulo: 'Llamar a Acme',
      empresaIds: [ids.empresa],
      etiquetaIds: [ids.urgente, ids.llamada],
      asignados: [
        { tipo: 'empresa', refId: ids.empresa },
        // GF-115: al tutor ya no se asigna; se descarta.
        { tipo: 'tutor', refId: ids.tutor },
        { tipo: 'contacto', refId: ids.contacto },
        { tipo: 'contacto', refId: ids.contacto },
        { tipo: 'nadie', refId: 1 },
      ],
    })).id;
    const t = await leerTarea(ids.tarea);
    expect(t.etiquetas.map((e: any) => e.nombre)).toEqual(['Asignada a otros', 'Llamadas', 'Urgente']);
    expect(t.asignados.map((a: any) => `${a.tipo}:${a.nombre}`)).toEqual(['empresa:Acme', 'contacto:Carla Contacto']);

    const listado = await (await pedir('/api/tareas?estado=PENDIENTE')).json();
    const fila = listado.find((x: any) => x.id === ids.tarea);
    expect(fila.etiquetas.map((e: any) => e.sistema ?? null)).toEqual(['asignada_otros', null, null]);
    expect(fila.asignados).toHaveLength(2);
    expect(listado.find((x: any) => x.id === ids.tareaSola).etiquetas[0]).toMatchObject({ sistema: 'asignada_mi', color: '#f97316' });
    expect(listado.find((x: any) => x.id === ids.tareaNadie).etiquetas).toEqual([]);
  });

  it('con el profesor entre los asignados es «Asignada a mí»', async () => {
    const res = await pedir(`/api/tareas/${ids.tareaNadie}`, 'PUT', {
      titulo: 'De nadie', asignados: [{ tipo: 'contacto', refId: ids.contacto }, { tipo: 'profesor', refId: 0 }],
    });
    expect(res.status).toBe(200);
    expect((await leerTarea(ids.tareaNadie)).etiquetas.map((e: any) => e.nombre)).toEqual(['Asignada a mí']);
  });

  it('desde el detalle se cambian solo los asignados, y solo a quien se puede asignar', async () => {
    const id = (await crear('/api/tareas', { titulo: 'Cambiar asignación', descripcion: 'Igual', empresaIds: [ids.empresa], etiquetaIds: [ids.llamada] })).id;
    const res = await pedir(`/api/tareas/${id}/asignados`, 'PUT', {
      asignados: [
        { tipo: 'empresa', refId: ids.empresa },
        { tipo: 'tutor', refId: ids.tutor },           // GF-115: ya no es asignable
        { tipo: 'contacto', refId: ids.otroContacto }, // fuera del grupo de tareas
        { tipo: 'alumno', refId: ids.Ajeno },          // ni asociado ni ha aplicado
      ],
    });
    expect(res.status, `Salida:
${salida}`).toBe(200);
    const t = await leerTarea(id);
    expect(t.asignados.map((a: any) => `${a.tipo}:${a.nombre}`)).toEqual(['empresa:Acme']);
    expect(t.titulo).toBe('Cambiar asignación');
    expect(t.descripcion).toBe('Igual');
    expect(t.etiquetas.map((e: any) => e.nombre)).toEqual(['Asignada a otros', 'Llamadas']);

    // Vacio: sin asignar.
    expect((await pedir(`/api/tareas/${id}/asignados`, 'PUT', { asignados: [] })).status).toBe(200);
    expect((await leerTarea(id)).asignados).toEqual([]);

    // Realizada: no se toca.
    await pedir(`/api/tareas/${id}/estado`, 'PUT', { estado: 'REALIZADA' });
    expect((await pedir(`/api/tareas/${id}/asignados`, 'PUT', { asignados: [{ tipo: 'profesor', refId: 0 }] })).status).toBe(409);
    expect((await pedir('/api/tareas/999999/asignados', 'PUT', { asignados: [] })).status).toBe(404);
  });

  it('al editar sin mandar etiquetas ni asignados se conservan', async () => {
    const res = await pedir(`/api/tareas/${ids.tarea}`, 'PUT', { titulo: 'Llamar a Acme hoy', empresaIds: [ids.empresa] });
    expect(res.status).toBe(200);
    const t = await leerTarea(ids.tarea);
    expect(t.titulo).toBe('Llamar a Acme hoy');
    expect(t.etiquetas).toHaveLength(3);
    expect(t.asignados).toHaveLength(2);
  });

  it('desde el detalle se cambia un campo sin tocar el resto (GF-103)', async () => {
    const e1 = (await crear('/api/etiquetas', { nombre: 'Detalle uno', color: '#2563eb' })).id;
    const e2 = (await crear('/api/etiquetas', { nombre: 'Detalle dos', color: '#16a34a' })).id;
    const { id } = await crear('/api/tareas', {
      titulo: 'Revisar convenio', descripcion: 'Antes del viernes', fechaVencimiento: '2026-12-20',
      prioridad: 'P3', prioridadDinamica: true, empresaIds: [ids.empresa], alumnoIds: [ids.Asociado], etiquetaIds: [e1],
      asignados: [{ tipo: 'profesor', refId: 0 }, { tipo: 'empresa', refId: ids.empresa }],
    });
    const patch = (cuerpo: unknown) => pedir(`/api/tareas/${id}`, 'PATCH', cuerpo);

    let res = await patch({ titulo: '  Revisar convenio Acme  ' });
    expect(res.status, `Salida:\n${salida}`).toBe(200);
    expect((await res.json()).titulo).toBe('Revisar convenio Acme');
    let t = await leerTarea(id);
    expect(t.descripcion).toBe('Antes del viernes');
    expect(t.fechaVencimiento).toBe('2026-12-20');
    expect(t.alumnos.map((a: any) => a.id)).toEqual([ids.Asociado]);
    expect(t.empresas.map((e: any) => e.id)).toEqual([ids.empresa]);
    expect(t.asignados).toHaveLength(2);

    expect((await patch({ descripcion: 'Llamar antes' })).status).toBe(200);
    expect((await patch({ etiquetaIds: [e2] })).status).toBe(200);
    t = await leerTarea(id);
    expect(t.descripcion).toBe('Llamar antes');
    expect(t.titulo).toBe('Revisar convenio Acme');
    // La fija de asignación sigue; la propia se cambia.
    expect(t.etiquetas.filter((e: any) => !e.sistema).map((e: any) => e.id)).toEqual([e2]);
    expect(t.etiquetas.some((e: any) => e.sistema === 'asignada_mi')).toBe(true);

    expect((await patch({ fechaVencimiento: '2027-03-01' })).status).toBe(200);
    t = await leerTarea(id);
    expect(t.fechaVencimiento).toBe('2027-03-01');
    expect(t.prioridadDinamica).toBe(true);
    // Sin fecha deja de ser dinámica.
    expect((await patch({ fechaVencimiento: null })).status).toBe(200);
    t = await leerTarea(id);
    expect(t.fechaVencimiento).toBeNull();
    expect(t.prioridadDinamica).toBe(false);

    // Errores: título vacío, fecha mala, no existe, realizada.
    res = await patch({ titulo: '' });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe('El título es obligatorio.');
    expect((await patch({ fechaVencimiento: '2027-13-40' })).status).toBe(400);
    expect((await leerTarea(id)).titulo).toBe('Revisar convenio Acme');
    expect((await pedir('/api/tareas/999999', 'PATCH', { titulo: 'x' })).status).toBe(404);
    await pedir(`/api/tareas/${id}/estado`, 'PUT', { estado: 'REALIZADA' });
    expect((await patch({ titulo: 'Otra' })).status).toBe(409);
  });

  it('borrar una etiqueta la quita de las tareas; borrar un contacto, de los asignados', async () => {
    expect((await pedir(`/api/etiquetas/${ids.urgente}`, 'DELETE')).status).toBe(200);
    expect((await pedir(`/api/contactos/${ids.contacto}`, 'DELETE')).status).toBe(200);
    const t = await leerTarea(ids.tarea);
    expect(t.etiquetas.map((e: any) => e.nombre)).toEqual(['Asignada a otros', 'Llamadas']);
    expect(t.asignados.map((a: any) => a.tipo)).toEqual(['empresa']);
  });

  it('las tareas de match son del profesor', async () => {
    // Alumno y empresa interesados el uno en el otro: tarea de match.
    await crear('/api/intereses', { alumnoId: ids.Aplicado, empresaId: ids.empresa, interesado: 'empresa' });
    const res = await pedir('/api/tareas?estado=PENDIENTE');
    const automaticas = (await res.json()).filter((x: any) => x.origenTipo);
    expect(automaticas.length).toBeGreaterThan(0);
    for (const a of automaticas) {
      expect(a.asignados.map((x: any) => x.tipo)).toEqual(['profesor']);
      expect(a.etiquetas[0].sistema).toBe('asignada_mi');
    }
  });
});

describe('asignación automática según el estado (GF-109)', () => {
  const tareaDe = async (origenTipo: string, origenId: number) => {
    for (const estado of ['PENDIENTE', 'REALIZADA']) {
      const lista = await (await pedir(`/api/tareas?estado=${estado}`)).json();
      const t = lista.find((x: any) => x.origenTipo === origenTipo && x.origenId === origenId);
      if (t) return t;
    }
    return undefined;
  };
  const asignadosDe = async (tipo: string, id: number) =>
    (await tareaDe(tipo, id))?.asignados.map((a: any) => `${a.tipo}:${a.nombre}`);
  const PROFE = ['profesor:Profe De Prueba'];
  const hoy = new Date();
  const dentroDe = (dias: number) => new Date(hoy.getTime() + dias * 86_400_000).toISOString().slice(0, 10);

  let empresa = 0;
  let convenioId = 0;
  let relacionId = 0;
  const convenio = (estado: string) => ({
    empresaId: empresa, cursoId: ids.curso, centroId: ids.centro, numConvenio: 'CV-109', fechaConvenio: '2025-09-01', estado,
  });
  const relacion = (estado: string, conv = convenioId) => ({
    convenioId: conv, tutorEmpresaId: ids.tutor, numRelacion: 'R-109', estado, horario: {},
    alumnos: [{ id: ids.Ajeno, totalHorasFFE: 100, fechaInicio: dentroDe(-30), fechaFin: dentroDe(10), festivosPersonalizados: [] }],
  });
  const pasarConvenio = async (estado: string) =>
    expect((await pedir(`/api/convenios/${convenioId}`, 'PUT', { convenio: convenio(estado) })).status).toBe(200);
  const pasarRelacion = async (estado: string, conv = convenioId) =>
    expect((await pedir(`/api/relaciones-alumnos/${relacionId}`, 'PUT', relacion(estado, conv))).status).toBe(200);

  it('convenio: profesor, empresa, profesor y centro', async () => {
    empresa = (await crear('/api/empresas', {
      nombre: 'Beta', direccion: 'Calle 2', ciudad: 'Madrid', cif: 'B00000002', email: 'beta@test.local', tlfn: '900000004',
    })).id;
    convenioId = (await crear('/api/convenios', { convenio: convenio('PENDIENTE_ENVIAR') })).id;
    expect(await asignadosDe('convenio', convenioId)).toEqual(PROFE);
    await pasarConvenio('PENDIENTE_FIRMA_EMPRESA');
    expect(await asignadosDe('convenio', convenioId)).toEqual(['empresa:Beta']);
    await pasarConvenio('PENDIENTE_ENVIAR_DIRECTOR');
    expect(await asignadosDe('convenio', convenioId)).toEqual(PROFE);
    await pasarConvenio('PENDIENTE_FIRMA_DIRECTOR');
    const t = await tareaDe('convenio', convenioId);
    expect(t.asignados).toEqual([{ tipo: 'centro', refId: ids.centro, nombre: 'IES Prueba' }]);
    expect(t.etiquetas[0].sistema).toBe('asignada_otros');
  });

  it('el cambio a mano vale hasta el siguiente estado, y el centro se puede elegir', async () => {
    const { id } = await tareaDe('convenio', convenioId);
    const asignar = (asignados: any[]) => pedir(`/api/tareas/${id}/asignados`, 'PUT', { asignados });
    await asignar([{ tipo: 'profesor', refId: 0 }]);
    await pasarConvenio('PENDIENTE_FIRMA_DIRECTOR');
    expect(await asignadosDe('convenio', convenioId)).toEqual(PROFE);
    await pasarConvenio('RECIBIDO_DIRECCION');
    expect(await asignadosDe('convenio', convenioId)).toEqual(PROFE);
    expect((await tareaDe('convenio', convenioId)).titulo).toContain('Recibido de dirección');
    // La validacion tambien es del centro.
    await pasarConvenio('PENDIENTE_VALIDACION');
    expect(await asignadosDe('convenio', convenioId)).toEqual(['centro:IES Prueba']);
    await asignar([{ tipo: 'profesor', refId: 0 }]);
    await asignar([{ tipo: 'centro', refId: ids.centro }]);
    expect(await asignadosDe('convenio', convenioId)).toEqual(['centro:IES Prueba']);
    await pasarConvenio('COMPLETADO');
    expect((await tareaDe('convenio', convenioId)).estado).toBe('REALIZADA');
  });

  it('relación: empresa y centro, y sigue a la empresa si cambia de convenio', async () => {
    relacionId = (await crear('/api/relaciones-alumnos', relacion('PENDIENTE_ENVIAR_EMPRESA'))).id;
    expect(await asignadosDe('relacion', relacionId)).toEqual(PROFE);
    await pasarRelacion('PENDIENTE_FIRMA_EMPRESA');
    expect(await asignadosDe('relacion', relacionId)).toEqual(['empresa:Beta']);

    const otro = (await crear('/api/convenios', { convenio: { ...convenio('COMPLETADO'), empresaId: ids.empresa, numConvenio: 'CV-110' } })).id;
    await pasarRelacion('PENDIENTE_FIRMA_EMPRESA', otro);
    expect(await asignadosDe('relacion', relacionId)).toEqual(['empresa:Acme']);
    await pasarRelacion('PENDIENTE_FIRMA_EMPRESA');

    await pasarRelacion('PENDIENTE_FIRMA_DIRECTOR');
    expect(await asignadosDe('relacion', relacionId)).toEqual(['centro:IES Prueba']);
    // GF-111: recibida de direccion (profesor) y pendiente de validar (centro).
    await pasarRelacion('RECIBIDO_DIRECCION');
    expect(await asignadosDe('relacion', relacionId)).toEqual(PROFE);
    await pasarRelacion('PENDIENTE_VALIDACION');
    expect(await asignadosDe('relacion', relacionId)).toEqual(['centro:IES Prueba']);
    // El plan formativo no empieza hasta validarla.
    expect(await tareaDe('plan_formativo', ids.Ajeno)).toBeUndefined();
    await pasarRelacion('COMPLETADO');
  });

  it('plan formativo: alumno, empresa y profesor en la firma del tutor', async () => {
    const pasar = (estadoPlanFormativo: string) => pedir(`/api/alumnos/${ids.Ajeno}/estado-plan-formativo`, 'PUT', { estadoPlanFormativo });
    expect(await asignadosDe('plan_formativo', ids.Ajeno)).toEqual(PROFE);
    await pasar('PENDIENTE_FIRMAR_ESTUDIANTE');
    expect(await asignadosDe('plan_formativo', ids.Ajeno)).toEqual(['alumno:Ajeno Prueba']);
    await pasar('PENDIENTE_FIRMA_EMPRESA');
    expect(await asignadosDe('plan_formativo', ids.Ajeno)).toEqual(['empresa:Beta']);
    await pasar('PENDIENTE_FIRMA_TUTOR');
    expect(await asignadosDe('plan_formativo', ids.Ajeno)).toEqual(PROFE);
  });

  it('seguimiento y valoración: profesor y, enviados, empresa', async () => {
    for (const [tipo, ruta, campo] of [['seguimiento', 'estado-seguimiento', 'estadoSeguimiento'], ['valoracion', 'estado-valoracion', 'estadoValoracion']]) {
      expect(await asignadosDe(tipo, ids.Ajeno)).toEqual(PROFE);
      await pedir(`/api/alumnos/${ids.Ajeno}/${ruta}`, 'PUT', { [campo]: 'ENVIADO_A_EMPRESA' });
      expect(await asignadosDe(tipo, ids.Ajeno)).toEqual(['empresa:Beta']);
    }
  });
});

describe('procesos iniciados a mano desde Relaciones (GF-116)', () => {
  const tareaDe = async (origenTipo: string, origenId: number) => {
    const lista = await (await pedir('/api/tareas?estado=PENDIENTE')).json();
    return lista.find((x: any) => x.origenTipo === origenTipo && x.origenId === origenId);
  };
  const dentroDe = (dias: number) => new Date(Date.now() + dias * 86_400_000).toISOString().slice(0, 10);

  it('crean su tarea, con su asignación, aunque aún no toque por plazo', async () => {
    const alumnoId = (await crear('/api/alumnos', {
      nombre: 'Manual', apellidos: 'Prueba', dni: '00000099T', numSS: '000000000000990', tlfn: '600000099',
      emailEduca: 'm@educa.local', emailPersonal: 'm@personal.local', fechaNacimiento: '2005-01-01',
      totalHorasFFE: 100, cursoId: ids.curso,
    })).id;
    const convenioId = (await crear('/api/convenios', { convenio: {
      empresaId: ids.empresa, cursoId: ids.curso, centroId: ids.centro, numConvenio: 'CV-116', fechaConvenio: '2025-09-01', estado: 'COMPLETADO',
    } })).id;
    // Relacion sin validar y que acaba dentro de tres meses: nada se crea solo.
    await crear('/api/relaciones-alumnos', {
      convenioId, tutorEmpresaId: ids.tutor, numRelacion: 'R-116', estado: 'PENDIENTE_ENVIAR_EMPRESA', horario: {},
      alumnos: [{ id: alumnoId, totalHorasFFE: 100, fechaInicio: dentroDe(-10), fechaFin: dentroDe(90), festivosPersonalizados: [] }],
    });
    for (const doc of ['plan_formativo', 'seguimiento', 'valoracion']) expect(await tareaDe(doc, alumnoId)).toBeUndefined();

    await pedir(`/api/alumnos/${alumnoId}/estado-plan-formativo`, 'PUT', { estadoPlanFormativo: 'PENDIENTE_FIRMAR_ESTUDIANTE' });
    await pedir(`/api/alumnos/${alumnoId}/estado-seguimiento`, 'PUT', { estadoSeguimiento: 'ENVIADO_A_EMPRESA' });
    await pedir(`/api/alumnos/${alumnoId}/estado-valoracion`, 'PUT', { estadoValoracion: 'ENVIADO_A_EMPRESA' });

    const asignados = async (doc: string) => (await tareaDe(doc, alumnoId))?.asignados.map((a: any) => `${a.tipo}:${a.nombre}`);
    expect(await asignados('plan_formativo')).toEqual(['alumno:Manual Prueba']);
    expect(await asignados('seguimiento')).toEqual(['empresa:Acme']);
    expect(await asignados('valoracion')).toEqual(['empresa:Acme']);
    expect((await tareaDe('seguimiento', alumnoId)).titulo).toMatch(/^Gestionar seguimiento de Manual Prueba en estado/);

    // Al avanzar, la misma tarea sigue al estado.
    const seguimiento = (await tareaDe('seguimiento', alumnoId)).id;
    await pedir(`/api/alumnos/${alumnoId}/estado-plan-formativo`, 'PUT', { estadoPlanFormativo: 'PENDIENTE_ENVIAR_EMPRESA' });
    expect(await asignados('plan_formativo')).toEqual(['profesor:Profe De Prueba']);

    // Devueltos al estado inicial fuera de plazo, sus tareas se quitan.
    await pedir(`/api/alumnos/${alumnoId}/estado-seguimiento`, 'PUT', { estadoSeguimiento: 'PENDIENTE' });
    expect(await tareaDe('seguimiento', alumnoId)).toBeUndefined();
    expect((await pedir(`/api/tareas/${seguimiento}`)).status).toBe(404);
    await pedir(`/api/alumnos/${alumnoId}/estado-plan-formativo`, 'PUT', { estadoPlanFormativo: 'PENDIENTE_FIRMAR_ESTUDIANTE' });
    await pedir(`/api/alumnos/${alumnoId}/estado-plan-formativo`, 'PUT', { estadoPlanFormativo: 'PENDIENTE_ENVIAR_ESTUDIANTE' });
    expect(await tareaDe('plan_formativo', alumnoId)).toBeUndefined();
    // La valoracion no se ha tocado: sigue.
    expect(await asignados('valoracion')).toEqual(['empresa:Acme']);
    // Y se pueden volver a iniciar.
    await pedir(`/api/alumnos/${alumnoId}/estado-seguimiento`, 'PUT', { estadoSeguimiento: 'ENVIADO_A_EMPRESA' });
    expect(await asignados('seguimiento')).toEqual(['empresa:Acme']);
  });

  it('devueltos al estado inicial dentro de plazo, la tarea se queda', async () => {
    const alumnoId = (await crear('/api/alumnos', {
      nombre: 'Plazo', apellidos: 'Prueba', dni: '00000098T', numSS: '000000000000980', tlfn: '600000098',
      emailEduca: 'p@educa.local', emailPersonal: 'p@personal.local', fechaNacimiento: '2005-01-01',
      totalHorasFFE: 100, cursoId: ids.curso,
    })).id;
    const convenioId = (await crear('/api/convenios', { convenio: {
      empresaId: ids.empresa, cursoId: ids.curso, centroId: ids.centro, numConvenio: 'CV-116b', fechaConvenio: '2025-09-01', estado: 'COMPLETADO',
    } })).id;
    // Acaba dentro de diez dias: el seguimiento ya toca.
    await crear('/api/relaciones-alumnos', {
      convenioId, tutorEmpresaId: ids.tutor, numRelacion: 'R-116b', estado: 'PENDIENTE_ENVIAR_EMPRESA', horario: {},
      alumnos: [{ id: alumnoId, totalHorasFFE: 100, fechaInicio: dentroDe(-30), fechaFin: dentroDe(10), festivosPersonalizados: [] }],
    });
    await pedir(`/api/alumnos/${alumnoId}/estado-seguimiento`, 'PUT', { estadoSeguimiento: 'ENVIADO_A_EMPRESA' });
    const id = (await tareaDe('seguimiento', alumnoId)).id;
    await pedir(`/api/alumnos/${alumnoId}/estado-seguimiento`, 'PUT', { estadoSeguimiento: 'PENDIENTE' });
    const t = await tareaDe('seguimiento', alumnoId);
    expect(t.id).toBe(id);
    expect(t.titulo).toMatch(/en estado Pendiente/);
    expect(t.asignados.map((a: any) => a.tipo)).toEqual(['profesor']);
  });
});

describe('tareas vinculadas a su convenio y su relación (GF-117)', () => {
  const dentroDe = (dias: number) => new Date(Date.now() + dias * 86_400_000).toISOString().slice(0, 10);
  const vinculadas = async (tipo: string, id: number) =>
    (await (await pedir(`/api/tareas/vinculadas?tipo=${tipo}&id=${id}`)).json()).map((t: any) => `${t.origenTipo}:${t.estado}`);
  const detalle = async (id: number) => (await pedir(`/api/tareas/${id}`)).json();

  it('la tarea lleva a su convenio o su relación, y estos listan sus tareas', async () => {
    const alumnoId = (await crear('/api/alumnos', {
      nombre: 'Vinculo', apellidos: 'Prueba', dni: '00000097T', numSS: '000000000000970', tlfn: '600000097',
      emailEduca: 'v@educa.local', emailPersonal: 'v@personal.local', fechaNacimiento: '2005-01-01',
      totalHorasFFE: 100, cursoId: ids.curso,
    })).id;
    const convenio = (estado: string) => ({ convenio: {
      empresaId: ids.empresa, cursoId: ids.curso, centroId: ids.centro, numConvenio: 'CV-117', fechaConvenio: '2025-09-01', estado,
    } });
    const convenioId = (await crear('/api/convenios', convenio('PENDIENTE_ENVIAR'))).id;
    const [tConvenio] = await (await pedir(`/api/tareas/vinculadas?tipo=convenio&id=${convenioId}`)).json();
    expect(await vinculadas('convenio', convenioId)).toEqual(['convenio:PENDIENTE']);
    expect((await detalle(tConvenio.id)).vinculo).toEqual({ tipo: 'convenio', id: convenioId });
    // Completado, su tarea queda realizada y sigue en la lista.
    await pedir(`/api/convenios/${convenioId}`, 'PUT', convenio('COMPLETADO'));
    expect(await vinculadas('convenio', convenioId)).toEqual(['convenio:REALIZADA']);

    const relacionId = (await crear('/api/relaciones-alumnos', {
      convenioId, tutorEmpresaId: ids.tutor, numRelacion: 'R-117', estado: 'PENDIENTE_ENVIAR_EMPRESA', horario: {},
      alumnos: [{ id: alumnoId, totalHorasFFE: 100, fechaInicio: dentroDe(-10), fechaFin: dentroDe(90), festivosPersonalizados: [] }],
    })).id;
    await pedir(`/api/alumnos/${alumnoId}/estado-seguimiento`, 'PUT', { estadoSeguimiento: 'ENVIADO_A_EMPRESA' });

    expect(await vinculadas('relacion', relacionId)).toEqual(['relacion:PENDIENTE', 'seguimiento:PENDIENTE']);
    const [tRelacion, tSeguimiento] = await (await pedir(`/api/tareas/vinculadas?tipo=relacion&id=${relacionId}`)).json();
    expect((await detalle(tRelacion.id)).vinculo).toEqual({ tipo: 'relacion', id: relacionId });
    // Las de los documentos del alumno llevan a su relacion.
    expect((await detalle(tSeguimiento.id)).vinculo).toEqual({ tipo: 'relacion', id: relacionId });

    // Las realizadas siguen en la lista, al final.
    await pedir(`/api/alumnos/${alumnoId}/estado-seguimiento`, 'PUT', { estadoSeguimiento: 'RECIBIDO' });
    expect(await vinculadas('relacion', relacionId)).toEqual(['relacion:PENDIENTE', 'seguimiento:REALIZADA']);

    // Una tarea a mano no lleva a ningún sitio.
    const aMano = (await crear('/api/tareas', { titulo: 'A mano' })).id;
    expect((await detalle(aMano)).vinculo).toBeNull();
    expect((await pedir('/api/tareas/vinculadas?tipo=otro&id=1')).status).toBe(400);
  });
});

describe('histórico: total sin filtros (GF-119)', () => {
  it('devuelve los que cumplen el filtro y todos', async () => {
    const todos = await (await pedir('/api/historico/convenios?page=1&limit=50')).json();
    expect(todos.total).toBeGreaterThan(0);
    expect(todos.totalSinFiltros).toBe(todos.total);
    const borrados = await (await pedir('/api/historico/convenios?page=1&limit=50&tipoOperacion=DELETE')).json();
    expect(borrados.total).toBeLessThan(todos.total);
    expect(borrados.totalSinFiltros).toBe(todos.total);
  });
});

/** GF-121: recalcular los avisos sin volver a sacarlos y posponerlos todos. */
describe('avisos: recalcular y posponer todos (GF-121)', () => {
  type Aviso = { id: number; estado: string; tarea_id: number | null; asunto: string };
  const fecha = (dias: number) => {
    const d = new Date(); d.setDate(d.getDate() + dias);
    const p = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  };
  const recalcular = async () => (await (await pedir('/api/avisos/recalcular', 'POST')).json()) as Aviso[];
  const deTarea = (avisos: Aviso[], id: number) => avisos.filter(a => a.tarea_id === id);
  let a: number;
  let b: number;

  beforeAll(async () => {
    a = (await crear('/api/tareas', { titulo: 'Aviso A', fechaVencimiento: fecha(-1) })).id;
    b = (await crear('/api/tareas', { titulo: 'Aviso B', fechaVencimiento: fecha(-2) })).id;
  });

  it('posponer todos y, al recalcular, siguen pospuestos', async () => {
    const generados = (await (await pedir('/api/avisos/generate', 'POST')).json()) as Aviso[];
    expect(deTarea(generados, a)[0].estado).toBe('pendiente');
    const res = await (await pedir('/api/avisos/posponer-todos', 'PUT')).json();
    expect(res.pospuestos).toBeGreaterThanOrEqual(2);

    // Marcar otra como realizada y recalcular: los demas no vuelven a pantalla.
    await pedir(`/api/tareas/${b}/estado`, 'PUT', { estado: 'REALIZADA' });
    const tras = await recalcular();
    expect(tras.filter(x => x.estado === 'pendiente')).toEqual([]);
    expect(deTarea(tras, a)).toHaveLength(1);
    expect(deTarea(tras, b)).toHaveLength(0);
  });

  it('cambiar la fecha o el título pone al día el aviso sin sacarlo', async () => {
    await pedir(`/api/tareas/${a}`, 'PATCH', { titulo: 'Aviso A2' });
    let [aviso] = deTarea(await recalcular(), a);
    expect(aviso).toMatchObject({ estado: 'pospuesto', asunto: 'Tarea: Aviso A2' });

    // Ya no vence: el aviso se va (solo cambia el número).
    await pedir(`/api/tareas/${a}`, 'PUT', { titulo: 'Aviso A2', fechaVencimiento: fecha(10) });
    expect(deTarea(await recalcular(), a)).toHaveLength(0);

    // Vuelve a vencer: al recalcular se crea, pero pospuesto.
    await pedir(`/api/tareas/${a}`, 'PUT', { titulo: 'Aviso A2', fechaVencimiento: fecha(0) });
    [aviso] = deTarea(await recalcular(), a);
    expect(aviso.estado).toBe('pospuesto');

    // Al arrancar (generar) sí vuelve a salir.
    const generados = (await (await pedir('/api/avisos/generate', 'POST')).json()) as Aviso[];
    expect(deTarea(generados, a)[0].estado).toBe('pendiente');
  });
});

/** GF-122: relacionar tareas. */
describe('relaciones entre tareas (GF-122)', () => {
  type Rel = { id: number; tipo: string; tarea: { id: number; titulo: string; estado: string } };
  const relaciones = async (id: number): Promise<Rel[]> => (await (await pedir(`/api/tareas/${id}`)).json()).relaciones;
  const resumen = async (id: number) => (await relaciones(id)).map(r => `${r.tipo}:${r.tarea.titulo}`);
  let a: number;
  let b: number;
  let c: number;

  beforeAll(async () => {
    a = (await crear('/api/tareas', { titulo: 'Rel A' })).id;
    b = (await crear('/api/tareas', { titulo: 'Rel B' })).id;
    c = (await crear('/api/tareas', { titulo: 'Rel C' })).id;
  });

  it('valida el tipo y la otra tarea', async () => {
    expect((await pedir(`/api/tareas/${a}/relaciones`, 'POST', { tipo: 'bloquea', tareaId: b })).status).toBe(400);
    expect((await pedir(`/api/tareas/${a}/relaciones`, 'POST', { tipo: 'relacionada', tareaId: a })).status).toBe(400);
    expect((await pedir(`/api/tareas/${a}/relaciones`, 'POST', { tipo: 'relacionada', tareaId: 99999 })).status).toBe(404);
  });

  it('relacionada se lee igual en las dos; el bloqueo, al revés en la otra', async () => {
    await crear(`/api/tareas/${a}/relaciones`, { tipo: 'relacionada', tareaId: b });
    await crear(`/api/tareas/${c}/relaciones`, { tipo: 'bloqueada_por', tareaId: a });
    expect(await resumen(a)).toEqual(['bloqueando:Rel C', 'relacionada:Rel B']);
    expect(await resumen(b)).toEqual(['relacionada:Rel A']);
    expect(await resumen(c)).toEqual(['bloqueada_por:Rel A']);

    // El listado trae las mismas.
    const lista = await (await pedir('/api/tareas?estado=PENDIENTE')).json();
    expect(lista.find((t: { id: number }) => t.id === c).relaciones.map((r: Rel) => r.tipo)).toEqual(['bloqueada_por']);
  });

  it('una nueva entre las mismas tareas sustituye a la anterior', async () => {
    await crear(`/api/tareas/${b}/relaciones`, { tipo: 'bloqueando', tareaId: a });
    expect(await resumen(a)).toEqual(['bloqueada_por:Rel B', 'bloqueando:Rel C']);
    expect(await resumen(b)).toEqual(['bloqueando:Rel A']);
  });

  it('se quita desde cualquiera de las dos y se va al borrar la tarea', async () => {
    const [deB] = await relaciones(b);
    expect((await pedir(`/api/tareas/${c}/relaciones/${deB.id}`, 'DELETE')).status).toBe(404);
    expect((await pedir(`/api/tareas/${a}/relaciones/${deB.id}`, 'DELETE')).status).toBe(200);
    expect(await resumen(b)).toEqual([]);

    await pedir(`/api/tareas/${c}`, 'DELETE');
    expect(await resumen(a)).toEqual([]);
  });
});

/** GF-123: carnet de conducir y coche del alumno. */
describe('alumnos: carnet de conducir y coche (GF-123)', () => {
  const base = {
    nombre: 'Conductor', apellidos: 'Prueba', dni: '00000077T', numSS: '000000000000770', tlfn: '600000077',
    emailEduca: 'c77@educa.local', emailPersonal: 'c77@personal.local', fechaNacimiento: '2005-01-01', totalHorasFFE: 100,
  };
  const datos = async (id: number) => {
    const a = ((await (await pedir(`/api/alumnos?cursoId=${ids.curso}`)).json()) as Array<{ id: number; carnetConducir: number; coche: number }>)
      .find(x => x.id === id)!;
    return { carnet: a.carnetConducir, coche: a.coche };
  };

  it('opcionales; sin carnet no se guarda el coche', async () => {
    const sin = (await crear('/api/alumnos', { ...base, cursoId: ids.curso })).id;
    expect(await datos(sin)).toEqual({ carnet: 0, coche: 0 });
    await pedir(`/api/alumnos/${sin}`, 'PUT', { ...base, cursoId: ids.curso, carnetConducir: false, coche: true });
    expect(await datos(sin)).toEqual({ carnet: 0, coche: 0 });

    await pedir(`/api/alumnos/${sin}`, 'PUT', { ...base, cursoId: ids.curso, carnetConducir: true, coche: true });
    expect(await datos(sin)).toEqual({ carnet: 1, coche: 1 });
    // Una edicion que no los envia los deja como estaban.
    await pedir(`/api/alumnos/${sin}`, 'PUT', { ...base, cursoId: ids.curso, comentario: 'otro' });
    expect(await datos(sin)).toEqual({ carnet: 1, coche: 1 });
    // Quitar el carnet quita el coche.
    await pedir(`/api/alumnos/${sin}`, 'PUT', { ...base, cursoId: ids.curso, carnetConducir: false });
    expect(await datos(sin)).toEqual({ carnet: 0, coche: 0 });
  });
});
