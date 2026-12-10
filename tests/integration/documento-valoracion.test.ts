import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn, exec, type ChildProcess } from 'child_process';
import fs from 'fs';
import os from 'os';
import net from 'net';
import path from 'path';
import PizZip from 'pizzip';

// ─────────────────────────────────────────────────────────────────────
// GF-97: la ficha de valoración final llevaba «undefined» en «Nº de horas
// realizadas»: la plantilla usa {TOTAL_HORAS} y no se rellenaba. Como en el
// plan formativo, son las horas de FFE del alumno.
//
// La BBDD es una copia temporal desechable (PORTABLE_EXECUTABLE_DIR).
// ─────────────────────────────────────────────────────────────────────

const TOKEN = 'b7'.repeat(32);

let hijo: ChildProcess;
let dirTemporal: string;
let base: string;
let salida = '';
let relacionId = 0;
let alumnoId = 0;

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
  dirTemporal = fs.mkdtempSync(path.join(os.tmpdir(), 'ffe-valoracion-'));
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
    nombre: 'Profe', apellidos: 'Valoración', nif: '00000000A', email: 'profe@test.local', telefono: '600000000',
  });
  const centro = await crear('/api/centros', {
    profesorId: profesor.id, nombre: 'Centro', ciudad: 'Madrid', telefono: '900000001', email: 'centro@test.local', codigoCentro: 'C1',
  });
  const detalle = await crear('/api/detalles-academicos', {
    centroId: centro.id, ciclo: 'ADMINISTRACION', codigo: 'DA1', nivel: '2º', grado: 'Grado Medio',
    regimen: 'Ordinario', codigoGrupo: 'G1', nombreCorto: 'Admin', tutorias: ['2025-10-01'],
  });
  alumnoId = (await crear('/api/alumnos', {
    nombre: 'Ana', apellidos: 'Horas', dni: '12345678Z', numSS: '12345678901', tlfn: '600000010',
    emailEduca: 'ana@edu.test.local', emailPersonal: 'ana@personal.test.local', fechaNacimiento: '2005-01-15',
    totalHorasFFE: 370, detalleAcademicoId: detalle.id,
  })).id;
  const empresa = await crear('/api/empresas', {
    nombre: 'Acme', email: 'acme@test.local', tlfn: '900000002', personaContacto: 'Luis',
    direccion: 'Calle 1', ciudad: 'Madrid', cif: 'B12345678',
  });
  const convenio = await crear('/api/convenios', {
    convenio: { empresaId: empresa.id, cursoId: null, centroId: centro.id, numConvenio: 'CV-1', fechaConvenio: '2025-09-01', estado: 'COMPLETADO' },
  });
  const tutor = await crear('/api/tutores-empresa', {
    empresaId: empresa.id, nombre: 'Marta', apellidos: 'Gómez', email: 'tutor@test.local', tlfn: '600000020', nif: '00000000C',
  });
  relacionId = (await crear('/api/relaciones-alumnos', {
    convenioId: convenio.id, tutorEmpresaId: tutor.id, numRelacion: 'R-1', horario: {}, estado: 'EN_CURSO',
    alumnos: [{ id: alumnoId, fechaInicio: '2025-10-01', fechaFin: '2026-06-30' }],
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

describe('ficha de valoración final', () => {
  it('lleva las horas de FFE del alumno y ningún «undefined»', async () => {
    const res = await pedir(`/api/relaciones-alumnos/${relacionId}/valoracion?alumnoId=${alumnoId}&raw=1`);
    expect(res.status, `Salida:\n${salida}`).toBe(200);
    const texto = textoDocx(await res.arrayBuffer());
    expect(texto).toMatch(/horas realizadas:\s*370/);
    expect(texto).not.toContain('undefined');
  });
});
