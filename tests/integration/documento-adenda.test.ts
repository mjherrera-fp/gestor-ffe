import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn, exec, type ChildProcess } from 'child_process';
import fs from 'fs';
import os from 'os';
import net from 'net';
import path from 'path';
import PizZip from 'pizzip';

// ─────────────────────────────────────────────────────────────────────
// GF-101: tipos de adenda (CRUD en Configuracion > Documentos) y la adenda al
// Anexo I de un alumno de la relacion, con la plantilla adenda.docx.
//
// La BBDD es una copia temporal desechable (PORTABLE_EXECUTABLE_DIR).
// ─────────────────────────────────────────────────────────────────────

const TOKEN = 'c8'.repeat(32);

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

/** Texto del documento, sin etiquetas XML. */
const textoDocx = (buf: ArrayBuffer) =>
  new PizZip(Buffer.from(buf)).file('word/document.xml')!.asText().replace(/<[^>]+>/g, '');

beforeAll(async () => {
  dirTemporal = fs.mkdtempSync(path.join(os.tmpdir(), 'ffe-adenda-'));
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

describe('tipos de adenda', () => {
  it('se crean, validan, editan, listan por título y se borran', async () => {
    expect((await pedir('/api/adendas', 'POST', { titulo: '  ', texto: 'x' })).status).toBe(400);
    expect((await pedir('/api/adendas', 'POST', { titulo: 'Sin texto', texto: ' ' })).status).toBe(400);
    const b = await crear('/api/adendas', { titulo: '  Zeta  ', texto: 'Texto Z' });
    const a = await crear('/api/adendas', { titulo: 'Alfa', texto: 'Texto A' });
    let lista = await (await pedir('/api/adendas')).json();
    expect(lista.map((x: any) => x.titulo)).toEqual(['Alfa', 'Zeta']);

    expect((await pedir(`/api/adendas/${b.id}`, 'PUT', { titulo: 'Beta', texto: 'Otro texto' })).status).toBe(200);
    lista = await (await pedir('/api/adendas')).json();
    expect(lista).toEqual([
      { id: a.id, titulo: 'Alfa', texto: 'Texto A' },
      { id: b.id, titulo: 'Beta', texto: 'Otro texto' },
    ]);
    expect((await pedir('/api/adendas/999999', 'PUT', { titulo: 'X', texto: 'Y' })).status).toBe(404);

    expect((await pedir(`/api/adendas/${a.id}`, 'DELETE')).status).toBe(200);
    expect((await pedir(`/api/adendas/${a.id}`, 'DELETE')).status).toBe(404);
    expect((await (await pedir('/api/adendas')).json()).map((x: any) => x.titulo)).toEqual(['Beta']);
  });
});

describe('adenda al Anexo I', () => {
  it('rellena los datos de la relación, el alumno y el tipo de adenda', async () => {
    const adenda = await crear('/api/adendas', {
      titulo: 'Modalidad de teletrabajo',
      texto: 'El alumno realizará la FFE en modalidad de teletrabajo.\nCon seguimiento semanal.',
    });
    const res = await pedir(`/api/relaciones-alumnos/${relacionId}/adenda?alumnoId=${alumnoId}&adendaId=${adenda.id}&raw=1`);
    expect(res.status, `Salida:\n${salida}`).toBe(200);
    expect(res.headers.get('content-disposition')).toContain('Adenda_Modalidad_de_teletrabajo_Ana_Horas.docx');
    const texto = textoDocx(await res.arrayBuffer());

    expect(texto).toContain('PRÁCTICAS MODALIDAD DE TELETRABAJO');
    expect(texto).toContain('Convenio n.º: CV-1');
    expect(texto).toContain('Anexo I n.º: R-1');
    expect(texto).toContain('Curso académico: 2025/2026');
    expect(texto).toContain('Centro educativo: Centro');
    expect(texto).toContain('Ciclo formativo: ADMINISTRACION');
    expect(texto).toContain('Apellidos y nombre: Horas, Ana');
    expect(texto).toContain('DNI: 12345678Z');
    expect(texto).toContain('Empresa: Acme Teletrabajo');
    expect(texto).toContain('Centro de trabajo: Madrid');
    expect(texto).toContain('Dirección: Calle 1, Madrid');
    expect(texto).toContain('Tutor/a de empresa: Marta Gómez');
    expect(texto).toContain('FFE: Del 01/10/2025 al 30/06/2026');
    expect(texto).toContain('Horario: Lunes a jueves de 09:00 a 14:00; Viernes de 09:00 a 13:00');
    expect(texto).toContain('Total de horas: 370');
    expect(texto).toContain('El alumno realizará la FFE en modalidad de teletrabajo.');
    expect(texto).toContain('Con seguimiento semanal.');
    expect(texto).not.toMatch(/undefined|\{[a-zA-Z_]+\}/);
  });

  it('también se genera en PDF (GF-102)', async () => {
    const adenda = await crear('/api/adendas', { titulo: 'Teletrabajo PDF', texto: 'Texto en PDF.' });
    const res = await pedir(`/api/relaciones-alumnos/${relacionId}/adenda?alumnoId=${alumnoId}&adendaId=${adenda.id}&formato=pdf&raw=1`);
    expect(res.status, `Salida:\n${salida}`).toBe(200);
    expect(res.headers.get('content-type')).toBe('application/pdf');
    expect(res.headers.get('content-disposition')).toContain('Adenda_Teletrabajo_PDF_Ana_Horas.pdf');
    const buf = Buffer.from(await res.arrayBuffer());
    expect(buf.subarray(0, 5).toString()).toBe('%PDF-');
    expect(buf.length).toBeGreaterThan(20_000); // lleva la cabecera con los logos
  }, 60_000);

  it('404 si el alumno no está en la relación o la adenda no existe', async () => {
    const adenda = await crear('/api/adendas', { titulo: 'Cambio de horario', texto: 'Nuevo horario.' });
    expect((await pedir(`/api/relaciones-alumnos/${relacionId}/adenda?alumnoId=${otroAlumnoId}&adendaId=${adenda.id}&raw=1`)).status).toBe(404);
    expect((await pedir(`/api/relaciones-alumnos/${relacionId}/adenda?alumnoId=${alumnoId}&adendaId=999999&raw=1`)).status).toBe(404);
  });
});
