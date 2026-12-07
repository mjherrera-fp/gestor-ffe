import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn, exec, type ChildProcess } from 'child_process';
import fs from 'fs';
import os from 'os';
import net from 'net';
import path from 'path';

// ─────────────────────────────────────────────────────────────────────
// GF-96: etiquetas de las tareas (comunes a todas) y a quien se asigna cada
// tarea: el profesor por defecto, y ademas empresas, sus tutores, los alumnos
// asociados o que han aplicado a esas empresas, y los contactos.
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
  const curso = await crear('/api/cursos', { descripcion: 'Curso pruebas', fechaInicio: '2025-09-01', fechaFin: '2026-06-30' });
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
  for (const a of ['Aplicado', 'Ambos']) {
    await crear('/api/intereses', { alumnoId: ids[a], empresaId: ids.empresa, interesado: 'alumno' });
  }
  ids.contacto = (await crear('/api/contactos', { nombre: 'Carla Contacto', email: 'carla@test.local' })).id;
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
    expect(lista.map((e: any) => e.nombre)).toEqual(['Llamadas', 'Urgente']);
  });
});

describe('asignacion de tareas', () => {
  it('ofrece profesor, empresa, tutor, alumnos asociados o que han aplicado (una vez) y contactos', async () => {
    const res = await pedir(`/api/tareas/asignables?alumnoIds=${ids.Asociado},${ids.Ambos}&empresaIds=${ids.empresa}`);
    expect(res.status, `Salida:\n${salida}`).toBe(200);
    const lista: Array<{ tipo: string; refId: number; nombre: string }> = await res.json();
    expect(lista.map(a => `${a.tipo}:${a.nombre}`)).toEqual([
      'profesor:Profe De Prueba',
      'empresa:Acme',
      'tutor:Tere Tutora',
      'alumno:Ambos Prueba',
      'alumno:Aplicado Prueba',
      'alumno:Asociado Prueba',
      'contacto:Carla Contacto',
    ]);
  });

  it('una tarea nueva sin asignar es del profesor', async () => {
    ids.tareaSola = (await crear('/api/tareas', { titulo: 'Sin asignar' })).id;
    const t = await leerTarea(ids.tareaSola);
    expect(t.asignados).toEqual([{ tipo: 'profesor', refId: 0, nombre: 'Profe De Prueba' }]);
    expect(t.etiquetas).toEqual([]);
  });

  it('guarda etiquetas y asignados, y salen en el detalle y en el listado', async () => {
    ids.tarea = (await crear('/api/tareas', {
      titulo: 'Llamar a Acme',
      empresaIds: [ids.empresa],
      etiquetaIds: [ids.urgente, ids.llamada],
      asignados: [
        { tipo: 'tutor', refId: ids.tutor },
        { tipo: 'contacto', refId: ids.contacto },
        { tipo: 'contacto', refId: ids.contacto },
        { tipo: 'nadie', refId: 1 },
      ],
    })).id;
    const t = await leerTarea(ids.tarea);
    expect(t.etiquetas.map((e: any) => e.nombre)).toEqual(['Llamadas', 'Urgente']);
    expect(t.asignados.map((a: any) => `${a.tipo}:${a.nombre}`)).toEqual(['tutor:Tere Tutora', 'contacto:Carla Contacto']);

    const listado = await (await pedir('/api/tareas?estado=PENDIENTE')).json();
    const fila = listado.find((x: any) => x.id === ids.tarea);
    expect(fila.etiquetas).toHaveLength(2);
    expect(fila.asignados).toHaveLength(2);
    expect(listado.find((x: any) => x.id === ids.tareaSola).asignados[0].tipo).toBe('profesor');
  });

  it('al editar sin mandar etiquetas ni asignados se conservan', async () => {
    const res = await pedir(`/api/tareas/${ids.tarea}`, 'PUT', { titulo: 'Llamar a Acme hoy', empresaIds: [ids.empresa] });
    expect(res.status).toBe(200);
    const t = await leerTarea(ids.tarea);
    expect(t.titulo).toBe('Llamar a Acme hoy');
    expect(t.etiquetas).toHaveLength(2);
    expect(t.asignados).toHaveLength(2);
  });

  it('borrar una etiqueta la quita de las tareas; borrar un contacto, de los asignados', async () => {
    expect((await pedir(`/api/etiquetas/${ids.urgente}`, 'DELETE')).status).toBe(200);
    expect((await pedir(`/api/contactos/${ids.contacto}`, 'DELETE')).status).toBe(200);
    const t = await leerTarea(ids.tarea);
    expect(t.etiquetas.map((e: any) => e.nombre)).toEqual(['Llamadas']);
    expect(t.asignados.map((a: any) => a.tipo)).toEqual(['tutor']);
  });
});
