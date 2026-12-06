import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn, exec, type ChildProcess } from 'child_process';
import fs from 'fs';
import os from 'os';
import net from 'net';
import path from 'path';

// ─────────────────────────────────────────────────────────────────────
// GF-93: al subir un convenio completado al cloud se elige a que alumnos va,
// y se proponen marcados los de las relaciones de ese convenio y los que
// tienen match con la empresa y aun no tienen relacion. Aqui se prueba la
// lista que devuelve el servidor para esa eleccion.
//
// La BBDD es una copia temporal desechable (PORTABLE_EXECUTABLE_DIR).
// ─────────────────────────────────────────────────────────────────────

const TOKEN = 'e'.repeat(64);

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

const HORARIO = {
  lunes: { inicio: '09:00', fin: '17:00', horas: 8 },
  martes: { inicio: '09:00', fin: '17:00', horas: 8 },
  miercoles: { inicio: '09:00', fin: '17:00', horas: 8 },
  jueves: { inicio: '09:00', fin: '17:00', horas: 8 },
  viernes: { inicio: '09:00', fin: '17:00', horas: 8 },
  sabado: { inicio: '', fin: '', horas: 0 },
  domingo: { inicio: '', fin: '', horas: 0 },
};

let convenioId = 0;
const ids: Record<string, number> = {};

beforeAll(async () => {
  dirTemporal = fs.mkdtempSync(path.join(os.tmpdir(), 'ffe-conv-cloud-'));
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

  const profesor = await crear('/api/profesor', {
    nombre: 'Profe', apellidos: 'De Prueba', nif: '00000000A', email: 'profe@test.local', telefono: '600000000',
  });
  const curso = await crear('/api/cursos', {
    descripcion: 'Curso pruebas', fechaInicio: '2025-09-01', fechaFin: '2026-06-30',
  });
  const centro = await crear('/api/centros', {
    profesorId: profesor.id, nombre: 'Centro pruebas', ciudad: 'Madrid',
    telefono: '900000000', email: 'centro@test.local', codigoCentro: 'CP1',
  });
  const detalle = await crear('/api/detalles-academicos', {
    centroId: centro.id, ciclo: 'ADMINISTRACION', codigo: 'D1', nivel: '2º',
    grado: 'Grado Medio', regimen: 'Ordinario', codigoGrupo: 'G1',
  });
  const nuevaEmpresa = (n: number) => crear('/api/empresas', {
    nombre: `Empresa ${n}`, direccion: 'Calle Prueba 1', ciudad: 'Madrid',
    cif: `B0000000${n}`, email: `empresa${n}@test.local`, tlfn: `90000000${n}`,
  });
  const empresa = await nuevaEmpresa(1);
  const otraEmpresa = await nuevaEmpresa(2);
  const nuevoConvenio = (empresaId: number, num: string) => crear('/api/convenios', {
    convenio: {
      empresaId, centroId: centro.id, cursoId: curso.id,
      numConvenio: num, fechaConvenio: '2025-09-01', estado: 'COMPLETADO',
    },
  });
  convenioId = (await nuevoConvenio(empresa.id, 'CV-1')).id;
  const otroConvenio = await nuevoConvenio(otraEmpresa.id, 'CV-2');

  let n = 0;
  const nuevoAlumno = async (clave: string, apellidos: string) => {
    n++;
    const a = await crear('/api/alumnos', {
      nombre: clave, apellidos, dni: `0000000${n}T`, numSS: `00000000000000${n}0`,
      tlfn: `60000000${n}`, emailEduca: `a${n}@educa.local`, emailPersonal: `a${n}@personal.local`,
      fechaNacimiento: '2005-01-01', totalHorasFFE: 100, cursoId: curso.id, detalleAcademicoId: detalle.id,
    });
    ids[clave] = a.id;
    return a.id as number;
  };
  // Nombres elegidos para que el orden alfabetico no coincida con el esperado.
  await nuevoAlumno('ConRelacion', 'Zapata');
  await nuevoAlumno('ConMatch', 'Ybarra');
  await nuevoAlumno('SoloAlumno', 'Abad');
  await nuevoAlumno('MatchYRelacionOtra', 'Bueno');
  await nuevoAlumno('Libre', 'Castro');

  const interes = (alumno: string, interesado: 'alumno' | 'empresa') =>
    crear('/api/intereses', { alumnoId: ids[alumno], empresaId: empresa.id, interesado });
  await interes('ConMatch', 'alumno');
  await interes('ConMatch', 'empresa');
  await interes('SoloAlumno', 'alumno');
  await interes('MatchYRelacionOtra', 'alumno');
  await interes('MatchYRelacionOtra', 'empresa');

  const nuevaRelacion = async (convId: number, empresaId: number, num: string, alumno: string) => {
    const tutor = await crear('/api/tutores-empresa', {
      empresaId, nombre: 'Tutor', apellidos: num, nif: `0000000${num.length}B`,
      email: `tutor-${num}@test.local`, tlfn: '900000009',
    });
    await crear('/api/relaciones-alumnos', {
      convenioId: convId, tutorEmpresaId: tutor.id, numRelacion: num,
      estado: 'PENDIENTE_ENVIAR_EMPRESA', horario: HORARIO,
      alumnos: [{ id: ids[alumno], totalHorasFFE: 100, fechaInicio: '2025-10-01', fechaFin: '2025-11-28' }],
    });
  };
  await nuevaRelacion(convenioId, empresa.id, 'R-1', 'ConRelacion');
  await nuevaRelacion(otroConvenio.id, otraEmpresa.id, 'R-2', 'MatchYRelacionOtra');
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

describe('alumnos del convenio para subir al cloud', () => {
  it('marca los de la relacion y los de match sin relacion, y los pone primero', async () => {
    const res = await pedir(`/api/convenios/${convenioId}/alumnos-cloud`);
    expect(res.status, `Salida:\n${salida}`).toBe(200);
    const lista: { id: number; nombre: string; apellidos: string; motivo: string | null }[] = await res.json();

    expect(lista.map(a => [a.nombre, a.motivo])).toEqual([
      ['ConRelacion', 'relacion'],
      ['ConMatch', 'match'],
      // El resto del curso se ofrece sin marcar, por apellidos.
      ['SoloAlumno', null],
      ['MatchYRelacionOtra', null],
      ['Libre', null],
    ]);
  });

  it('devuelve 404 si el convenio no existe', async () => {
    const res = await pedir('/api/convenios/999999/alumnos-cloud');
    expect(res.status).toBe(404);
  });
});
