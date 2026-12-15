import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn, exec, type ChildProcess } from 'child_process';
import fs from 'fs';
import os from 'os';
import net from 'net';
import path from 'path';

// ─────────────────────────────────────────────────────────────────────
// GF-104: gestor documental de «Otros documentos» de un alumno: cada documento
// con su tipo, y las versiones contadas por tipo.
//
// La BBDD es una copia temporal desechable (PORTABLE_EXECUTABLE_DIR).
// ─────────────────────────────────────────────────────────────────────

const TOKEN = 'd4'.repeat(32);

let hijo: ChildProcess;
let dirTemporal: string;
let base: string;
let salida = '';
let relacionId = 0;
let alumnoId = 0;
let otroAlumnoId = 0;

const pedir = (ruta: string, metodo = 'GET', cuerpo?: unknown) =>
  fetch(`${base}${ruta}`, {
    method: metodo,
    headers: { 'X-FFE-Token': TOKEN, 'Content-Type': 'application/json' },
    body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
  });

const crear = async (ruta: string, cuerpo: unknown) => {
  const res = await pedir(ruta, 'POST', cuerpo);
  if (!res.ok) throw new Error(`${ruta} devolvio ${res.status}: ${await res.text()}\nSalida:\n${salida}`);
  return res.json();
};

const puertoLibre = () => new Promise<number>((resolver, rechazar) => {
  const s = net.createServer();
  s.once('error', rechazar);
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

beforeAll(async () => {
  dirTemporal = fs.mkdtempSync(path.join(os.tmpdir(), 'ffe-otros-docs-'));
  const puerto = await puertoLibre();
  base = `http://127.0.0.1:${puerto}`;
  const raiz = path.resolve(__dirname, '../..');

  hijo = spawn(process.execPath, [path.join(raiz, 'node_modules/tsx/dist/cli.mjs'), 'server.ts'], {
    cwd: raiz,
    env: { ...process.env, NODE_ENV: 'development', PORT: String(puerto), PORTABLE_EXECUTABLE_DIR: dirTemporal, FFE_SESSION_TOKEN: TOKEN },
    stdio: 'pipe',
  });
  hijo.stdout?.on('data', d => { salida += d.toString(); });
  hijo.stderr?.on('data', d => { salida += d.toString(); });
  if (!(await esperarArranque(`${base}/`))) throw new Error(`El servidor no arrancó. Salida:\n${salida}`);

  const profesor = await crear('/api/profesor', {
    nombre: 'Profe', apellidos: 'Adenda', nif: '00000000A', email: 'profe@test.local', telefono: '600000000',
  });
  const centro = await crear('/api/centros', {
    profesorId: profesor.id, nombre: 'Centro', ciudad: 'Madrid', telefono: '900000001', email: 'centro@test.local', codigoCentro: 'C1',
  });
  const curso = await crear('/api/cursos', { descripcion: '2025/2026', fechaInicio: '2025-09-01', fechaFin: '2026-06-30' });
  const detalle = await crear('/api/detalles-academicos', {
    centroId: centro.id, ciclo: 'ADMINISTRACION', codigo: 'DA1', nivel: '2º', grado: 'Grado Medio',
    regimen: 'Ordinario', codigoGrupo: 'G1', nombreCorto: 'Admin', tutorias: ['2025-10-01'],
  });
  alumnoId = (await crear('/api/alumnos', {
    nombre: 'Ana', apellidos: 'Horas', dni: '12345678Z', numSS: '12345678901', tlfn: '600000010',
    emailEduca: 'ana@edu.test.local', emailPersonal: 'ana@personal.test.local', fechaNacimiento: '2005-01-15',
    totalHorasFFE: 370, detalleAcademicoId: detalle.id, cursoId: curso.id,
  })).id;
  otroAlumnoId = (await crear('/api/alumnos', {
    nombre: 'Otro', apellidos: 'Fuera', dni: '87654321X', numSS: '', tlfn: '600000011',
    emailEduca: 'otro@edu.test.local', emailPersonal: '', fechaNacimiento: '2005-01-15', totalHorasFFE: 370, cursoId: curso.id,
  })).id;
  const empresa = await crear('/api/empresas', {
    nombre: 'Acme Teletrabajo', email: 'acme@test.local', tlfn: '900000002', personaContacto: 'Luis',
    direccion: 'Calle 1', ciudad: 'Madrid', cif: 'B12345678',
  });
  const convenio = await crear('/api/convenios', {
    convenio: { empresaId: empresa.id, cursoId: curso.id, centroId: centro.id, numConvenio: 'CV-1', fechaConvenio: '2025-09-01', estado: 'COMPLETADO' },
  });
  const tutor = await crear('/api/tutores-empresa', {
    empresaId: empresa.id, nombre: 'Marta', apellidos: 'Gómez', email: 'tutor@test.local', tlfn: '600000020', nif: '00000000C',
  });
  relacionId = (await crear('/api/relaciones-alumnos', {
    convenioId: convenio.id, tutorEmpresaId: tutor.id, numRelacion: 'R-1', estado: 'EN_CURSO',
    horario: {
      lunes: { inicio: '09:00', fin: '14:00', horas: 5 }, martes: { inicio: '09:00', fin: '14:00', horas: 5 },
      miercoles: { inicio: '09:00', fin: '14:00', horas: 5 }, jueves: { inicio: '09:00', fin: '14:00', horas: 5 },
      viernes: { inicio: '09:00', fin: '13:00', horas: 4 }, sabado: { inicio: '', fin: '', horas: 0 }, domingo: { inicio: '', fin: '', horas: 0 },
    },
    alumnos: [{ id: alumnoId, totalHorasFFE: 370, fechaInicio: '2025-10-01', fechaFin: '2026-06-30', festivosPersonalizados: [] }],
  })).id;
}, 90_000);

afterAll(async () => {
  if (hijo && !hijo.killed) {
    if (process.platform === 'win32') {
      await new Promise<void>(resolver => { exec(`taskkill /PID ${hijo.pid} /T /F`, () => resolver()); });
    } else {
      try { process.kill(-hijo.pid!, 'SIGKILL'); } catch { hijo.kill('SIGKILL'); }
    }
  }
  if (dirTemporal) {
    for (let intento = 0; intento < 5; intento++) {
      try { fs.rmSync(dirTemporal, { recursive: true, force: true }); break; } catch { await new Promise(r => setTimeout(r, 300)); }
    }
  }
});

const PDF = Buffer.from('%PDF-1.4\nprueba\n%%EOF');

const subir = async (campos: Record<string, string>, alumno = alumnoId) => {
  const fd = new FormData();
  fd.append('file', new Blob([PDF], { type: 'application/pdf' }), 'doc.pdf');
  fd.append('relacionId', String(relacionId));
  fd.append('alumnoId', String(alumno));
  for (const [k, v] of Object.entries(campos)) fd.append(k, v);
  const res = await fetch(`${base}/api/documentos/otros`, { method: 'POST', headers: { 'X-FFE-Token': TOKEN }, body: fd });
  return { status: res.status, cuerpo: await res.json() };
};
const listar = async (alumno = alumnoId) =>
  (await pedir(`/api/documentos/otros?relacionId=${relacionId}&alumnoId=${alumno}`)).json();

describe('gestor documental de otros documentos (GF-104)', () => {
  let adenda = 0;

  it('guarda cada documento con su tipo y cuenta las versiones por tipo', async () => {
    adenda = (await crear('/api/adendas', { titulo: 'Cambio de horario', texto: 'Texto' })).id;
    const versiones: number[] = [];
    for (const c of [
      { tipo: 'calendario' }, { tipo: 'calendario', comentario: 'Firmado' },
      { tipo: `adenda:${adenda}` }, { tipo: `adenda:${adenda}` },
      { tipo: 'otro', titulo: 'Seguro escolar' }, { tipo: 'otro', titulo: 'SEGURO escolar' }, { tipo: 'otro', titulo: 'DNI' },
    ]) {
      const { status, cuerpo } = await subir(c);
      expect(status, `Salida:\n${salida}`).toBe(200);
      versiones.push(cuerpo.version);
    }
    expect(versiones).toEqual([1, 2, 1, 2, 1, 2, 1]);

    const lista = await listar();
    expect(lista).toHaveLength(7);
    expect(lista[0]).toMatchObject({ tipo: 'otro', titulo: 'DNI', version: 1 });
    expect(lista[0]).not.toHaveProperty('contenido');
    expect(lista.find((d: any) => d.comentario === 'Firmado')).toMatchObject({
      tipo: 'calendario', titulo: 'Calendario', version: 2, nombreFichero: 'CALE_G1_12345678Z.pdf',
    });
    expect(await listar(otroAlumnoId)).toEqual([]);
  });

  it('rechaza un tipo que falta o no existe', async () => {
    expect(await subir({})).toEqual({ status: 400, cuerpo: { error: 'Elige el tipo de documento.' } });
    expect((await subir({ tipo: 'otro', titulo: '  ' })).status).toBe(400);
    expect((await subir({ tipo: 'adenda:9999' })).status).toBe(400);
    expect((await subir({ tipo: 'carta' })).status).toBe(400);
    expect((await subir({ tipo: 'calendario' }, 99999)).status).toBe(404);
    expect(await listar()).toHaveLength(7);
  });

  it('se descarga tal cual y se borra', async () => {
    const [primero] = await listar();
    const res = await pedir(`/api/documentos/otros/${primero.id}/download`);
    expect(res.headers.get('content-type')).toContain('application/pdf');
    expect(Buffer.from(await res.arrayBuffer()).equals(PDF)).toBe(true);
    expect((await pedir(`/api/documentos/otros/${primero.id}`, 'DELETE')).status).toBe(200);
    expect((await pedir(`/api/documentos/otros/${primero.id}`, 'DELETE')).status).toBe(404);
    expect(await listar()).toHaveLength(6);
  });

  it('la adenda sigue su título; al borrar el tipo, sus documentos se quedan', async () => {
    const deAdenda = async () => (await listar()).filter((d: any) => d.tipo === 'adenda').map((d: any) => d.titulo);
    await pedir(`/api/adendas/${adenda}`, 'PUT', { titulo: 'Nuevo horario', texto: 'Texto' });
    expect(await deAdenda()).toEqual(['Nuevo horario', 'Nuevo horario']);
    expect((await subir({ tipo: `adenda:${adenda}` })).cuerpo.version).toBe(3);
    await pedir(`/api/adendas/${adenda}`, 'DELETE');
    expect(await deAdenda()).toEqual(['Nuevo horario', 'Cambio de horario', 'Cambio de horario']);
  });

  it('no mezcla documentos con los demás gestores', async () => {
    for (const t of ['seguimiento', 'valoracion', 'plan-formativo']) {
      expect(await (await pedir(`/api/documentos/${t}?relacionId=${relacionId}&alumnoId=${alumnoId}`)).json()).toEqual([]);
    }
  });
});
