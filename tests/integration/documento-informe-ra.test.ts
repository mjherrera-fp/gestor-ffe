import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn, exec, type ChildProcess } from 'child_process';
import fs from 'fs';
import os from 'os';
import net from 'net';
import path from 'path';

// ─────────────────────────────────────────────────────────────────────
// GF-105: informe en PDF de los resultados de aprendizaje de un ciclo, desde
// Centros educativos. Se descarga o se guarda en docs/Informes RA.
//
// La BBDD es una copia temporal desechable (PORTABLE_EXECUTABLE_DIR).
// ─────────────────────────────────────────────────────────────────────

const TOKEN = 'd9'.repeat(32);

let hijo: ChildProcess;
let dirTemporal: string;
let base: string;
let salida = '';
let detalleId = 0;
let vacioId = 0;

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
  dirTemporal = fs.mkdtempSync(path.join(os.tmpdir(), 'ffe-informe-ra-'));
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
    nombre: 'Profe', apellidos: 'Informe', nif: '00000000A', email: 'profe@test.local', telefono: '600000000',
  });
  const centro = await crear('/api/centros', {
    profesorId: profesor.id, nombre: 'IES Pruebas', ciudad: 'Madrid', telefono: '900000001', email: 'centro@test.local', codigoCentro: 'C1',
  });
  const ra = (codigo: string, modulo: string, id: string, empresa: boolean) =>
    ({ id: `${codigo}-${id}`, codigo, modulo, ra: id, nombre: `Resultado ${id} de ${modulo}`, impartidoEmpresa: empresa, actividadFormativa: empresa ? 'Tareas reales' : '' });
  detalleId = (await crear('/api/detalles-academicos', {
    centroId: centro.id, ciclo: 'Desarrollo de Aplicaciones Web', codigo: 'IFC303', nivel: '2º', grado: 'Grado Superior',
    regimen: 'Ordinario', codigoGrupo: 'DAW-A', tutorias: [],
    resultadosAprendizaje: [ra('0485', 'Programación', 'RA1', true), ra('0485', 'Programación', 'RA2', false), ra('0483', 'Sistemas', 'RA1', true)],
  })).id;
  vacioId = (await crear('/api/detalles-academicos', {
    centroId: centro.id, ciclo: 'Sin RA', codigo: 'X1', nivel: '1º', grado: 'Grado Medio', regimen: 'Ordinario', codigoGrupo: 'G1', tutorias: [],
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

describe('informe de RA (GF-105)', () => {
  it('se descarga en PDF con la cabecera de logos', async () => {
    const res = await pedir(`/api/detalles-academicos/${detalleId}/informe-ra?raw=1`);
    expect(res.status, `Salida:\n${salida}`).toBe(200);
    expect(res.headers.get('content-type')).toBe('application/pdf');
    expect(res.headers.get('content-disposition')).toContain('Informe_RA_IFC303_DAW_A.pdf');
    const buf = Buffer.from(await res.arrayBuffer());
    expect(buf.subarray(0, 5).toString()).toBe('%PDF-');
    expect(buf.length).toBeGreaterThan(20_000); // lleva la cabecera con los logos
  }, 60_000);

  it('un ciclo sin RA también se genera; uno que no existe, 404', async () => {
    const res = await pedir(`/api/detalles-academicos/${vacioId}/informe-ra?raw=1`);
    expect(res.status, `Salida:\n${salida}`).toBe(200);
    expect(res.headers.get('content-disposition')).toContain('Informe_RA_X1_G1.pdf');
    expect((await pedir('/api/detalles-academicos/999999/informe-ra?raw=1')).status).toBe(404);
  }, 60_000);

  it('en modo crear se guarda en docs/Informes RA', async () => {
    expect((await pedir('/api/profesor/config/creacion-ficheros', 'POST', { modo: 'crear', carpeta_estudiante: '0' })).status).toBe(200);
    const res = await pedir(`/api/detalles-academicos/${detalleId}/informe-ra`);
    expect(res.status, `Salida:\n${salida}`).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.filename).toBe(path.join('Informes RA', 'Informe_RA_IFC303_DAW_A.pdf'));
    expect(fs.readFileSync(data.path).subarray(0, 5).toString()).toBe('%PDF-');
  }, 60_000);
});
