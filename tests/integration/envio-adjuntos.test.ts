import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn, exec, type ChildProcess } from 'child_process';
import fs from 'fs';
import os from 'os';
import net from 'net';
import path from 'path';

// ─────────────────────────────────────────────────────────────────────
// Lo que de verdad le llega al destinatario cuando se envia un correo con
// adjuntos. Se levanta el servidor real y un SMTP minimo en local que se
// queda con el mensaje, y se mira cada adjunto como lo veria su cliente de
// correo: el tipo declarado, el nombre y los bytes.
//
// Todos los adjuntos de la aplicacion acaban en /api/send-email como un
// fichero en uploads/temp mas un nombre, asi que aqui se cubren los casos que
// rompian el adjunto venga de donde venga: nombre sin extension (gestor
// documental, que se nombra a mano), extension que no cuadra con el
// contenido, y nombres con tildes subidos a mano.
//
// La BBDD es una copia temporal desechable (PORTABLE_EXECUTABLE_DIR).
// ─────────────────────────────────────────────────────────────────────

const TOKEN = 'd'.repeat(64);

let hijo: ChildProcess;
let smtp: net.Server;
let dirTemporal: string;
let base: string;
let salida = '';
const mensajes: string[] = [];

const pedir = (ruta: string, metodo = 'GET', cuerpo?: unknown) =>
  fetch(`${base}${ruta}`, {
    method: metodo,
    headers: { 'X-FFE-Token': TOKEN, 'Content-Type': 'application/json' },
    body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
  });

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

/**
 * Un servidor SMTP de lo justo para que nodemailer entregue: acepta cualquier
 * usuario y guarda cada mensaje en `mensajes`.
 */
const arrancarSmtp = (puerto: number) => new Promise<net.Server>((resolver) => {
  const servidor = net.createServer((socket) => {
    let enDatos = false;
    let datos = '';
    let pendiente = '';
    let loginPasos = 0;
    socket.write('220 localhost ESMTP prueba\r\n');
    socket.on('data', (trozo) => {
      pendiente += trozo.toString('latin1');
      if (enDatos) {
        const fin = pendiente.indexOf('\r\n.\r\n');
        if (fin < 0) return;
        datos += pendiente.slice(0, fin);
        pendiente = pendiente.slice(fin + 5);
        mensajes.push(datos);
        datos = '';
        enDatos = false;
        socket.write('250 OK\r\n');
      }
      let salto: number;
      while (!enDatos && (salto = pendiente.indexOf('\r\n')) >= 0) {
        const linea = pendiente.slice(0, salto);
        pendiente = pendiente.slice(salto + 2);
        const orden = linea.toUpperCase();
        if (loginPasos > 0) {
          loginPasos--;
          socket.write(loginPasos > 0 ? '334 UGFzc3dvcmQ6\r\n' : '235 OK\r\n');
        } else if (orden.startsWith('EHLO')) {
          socket.write('250-localhost\r\n250-AUTH PLAIN LOGIN\r\n250 8BITMIME\r\n');
        } else if (orden.startsWith('HELO')) {
          socket.write('250 localhost\r\n');
        } else if (orden.startsWith('AUTH PLAIN')) {
          socket.write('235 OK\r\n');
        } else if (orden.startsWith('AUTH LOGIN')) {
          loginPasos = 2;
          socket.write('334 VXNlcm5hbWU6\r\n');
        } else if (orden === 'DATA') {
          enDatos = true;
          socket.write('354 Adelante\r\n');
          const fin = pendiente.indexOf('\r\n.\r\n');
          if (fin >= 0) socket.emit('data', Buffer.alloc(0));
        } else if (orden === 'QUIT') {
          socket.end('221 Adios\r\n');
        } else {
          socket.write('250 OK\r\n');
        }
      }
    });
    socket.on('error', () => {});
  });
  servidor.listen(puerto, '127.0.0.1', () => resolver(servidor));
});

interface AdjuntoRecibido {
  tipo: string;
  nombre: string;
  bytes: Buffer;
}

/** Los adjuntos de un mensaje tal como los leeria el cliente de correo. */
const adjuntosDe = (raw: string): AdjuntoRecibido[] => {
  const limite = raw.match(/boundary="?([^"\r\n;]+)"?/)?.[1];
  if (!limite) return [];
  return raw.split(`--${limite}`)
    .map(parte => {
      const corte = parte.indexOf('\r\n\r\n');
      if (corte < 0) return null;
      // Las cabeceras largas van plegadas en varias lineas.
      const cabeceras = parte.slice(0, corte).replace(/\r\n[ \t]+/g, ' ');
      if (!/Content-Disposition:\s*attachment/i.test(cabeceras)) return null;
      const tipo = cabeceras.match(/Content-Type:\s*([^;\r\n]+)/i)?.[1].trim() ?? '';
      const codificado = cabeceras.match(/filename\*(?:0\*)?=(?:utf-8|UTF-8)''([^;\r\n]+)/)?.[1];
      const nombre = codificado
        ? decodeURIComponent(codificado.replace(/\s/g, ''))
        : (cabeceras.match(/filename="?([^";\r\n]+)"?/)?.[1] ?? '');
      const bytes = Buffer.from(parte.slice(corte + 4).replace(/\s+/g, ''), 'base64');
      return { tipo, nombre, bytes };
    })
    .filter((a): a is AdjuntoRecibido => a !== null);
};

const subir = async (contenido: Buffer, nombre: string) => {
  const form = new FormData();
  form.append('file', new Blob([contenido]), nombre);
  const res = await fetch(`${base}/api/email/upload-attachment`, {
    method: 'POST',
    headers: { 'X-FFE-Token': TOKEN },
    body: form,
  });
  expect(res.status, `Falló la subida. Salida:\n${salida}`).toBe(200);
  return (await res.json()) as { filename: string; path: string; size: number };
};

const PDF = Buffer.concat([
  Buffer.from('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n', 'latin1'),
  Buffer.from(Array.from({ length: 300 }, (_, i) => i % 256)),
  Buffer.from('\n%%EOF\n'),
]);
// Lo justo de un .docx: un zip cuya primera entrada es de la carpeta word/.
const DOCX = Buffer.concat([
  Buffer.from([0x50, 0x4b, 0x03, 0x04]),
  Buffer.alloc(26),
  Buffer.from('word/document.xml'),
  Buffer.from(Array.from({ length: 100 }, (_, i) => (i * 7) % 256)),
]);

beforeAll(async () => {
  dirTemporal = fs.mkdtempSync(path.join(os.tmpdir(), 'ffe-envio-'));
  const puertoSmtp = await puertoLibre();
  smtp = await arrancarSmtp(puertoSmtp);

  const puerto = await puertoLibre();
  base = `http://127.0.0.1:${puerto}`;
  const raiz = path.resolve(__dirname, '../..');
  hijo = spawn(process.execPath, [path.join(raiz, 'node_modules/tsx/dist/cli.mjs'), 'server.ts'], {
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

  const profesor = await pedir('/api/profesor', 'POST', {
    nombre: 'Profe', apellidos: 'Envio', nif: '00000000E', email: 'profe@test.local', telefono: '600000000',
  });
  expect(profesor.status, `Salida:\n${salida}`).toBe(200);
  const config = await pedir('/api/profesor/config/correo', 'POST', {
    smtp_host: '127.0.0.1', smtp_port: String(puertoSmtp), smtp_user: 'profe', smtp_pass: 'clave',
    smtp_secure: '0', smtp_email: 'profe@test.local', guardar_enviados: '0',
  });
  expect(config.status, `Salida:\n${salida}`).toBe(200);
}, 60_000);

afterAll(async () => {
  smtp?.close();
  if (hijo && !hijo.killed) {
    if (process.platform === 'win32') {
      await new Promise<void>((resolver) => exec(`taskkill /PID ${hijo.pid} /T /F`, () => resolver()));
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

/** GF-76: el envio de correos se activa a mano y por defecto esta desactivado. */
describe('activar y desactivar el envío de correos', () => {
  const estado = async () => (await (await pedir('/api/email/estado')).json()) as { activo: boolean; configurado: boolean; habilitado: boolean };
  const configCorreo = async () => (await (await pedir('/api/profesor/config/correo')).json()) as Record<string, string>;
  let smtpGuardado: Record<string, string>;

  it('por defecto está desactivado aunque el SMTP esté configurado', async () => {
    expect(await estado()).toEqual({ activo: false, configurado: true, habilitado: false });
  });

  it('desactivado, el servidor no envía', async () => {
    const res = await pedir('/api/send-email', 'POST', { to: ['empresa@test.local'], subject: 'No', html: '<p>No</p>' });
    expect(res.status).toBe(403);
    expect(mensajes).toHaveLength(0);
  });

  it('al activarlo queda habilitado, y desactivarlo no borra la configuración', async () => {
    smtpGuardado = await configCorreo();
    expect((await pedir('/api/email/estado', 'POST', { activo: true })).status).toBe(200);
    expect(await estado()).toEqual({ activo: true, configurado: true, habilitado: true });

    await pedir('/api/email/estado', 'POST', { activo: false });
    expect(await estado()).toMatchObject({ activo: false, habilitado: false });
    const tras = await configCorreo();
    expect(tras.smtp_user).toBe('profe');
    expect(tras.smtp_pass).toBe('clave');
  });

  it('guardar el formulario SMTP no borra la firma ni el interruptor', async () => {
    await pedir('/api/email/estado', 'POST', { activo: true });
    await pedir('/api/profesor/config/correo/firma', 'POST', { firma_correo: '<p>Un saludo</p>' });
    const { firma_correo: _f, envio_activo: _e, ...formulario } = smtpGuardado;
    expect((await pedir('/api/profesor/config/correo', 'POST', formulario)).status).toBe(200);
    const tras = await configCorreo();
    expect(tras.firma_correo).toBe('<p>Un saludo</p>');
    expect(tras.envio_activo).toBe('1');
  });

  it('activado pero sin usuario ni contraseña no está habilitado', async () => {
    const { smtp_user: _u, smtp_pass: _p, ...sinCredenciales } = smtpGuardado;
    await pedir('/api/profesor/config/correo', 'POST', sinCredenciales);
    expect(await estado()).toEqual({ activo: true, configurado: false, habilitado: false });
    // Se deja como estaba para el resto de pruebas.
    await pedir('/api/profesor/config/correo', 'POST', smtpGuardado);
    expect(await estado()).toEqual({ activo: true, configurado: true, habilitado: true });
  });
});

describe('los adjuntos que llegan al destinatario', () => {
  let recibidos: AdjuntoRecibido[] = [];

  beforeAll(async () => {
    const adjuntos = [
      // Un documento del gestor nombrado a mano, sin extension.
      { ...(await subir(PDF, 'tmp.bin')), filename: 'Convenio firmado' },
      // Subido a mano desde el modal de correo, con tildes.
      await subir(PDF, 'Relación_José_Pérez.pdf'),
      // Un Word al que se le ha puesto .pdf en el nombre.
      { ...(await subir(DOCX, 'tmp.bin')), filename: 'Plan formativo.pdf' },
      // Lo normal, que no debe cambiar.
      { ...(await subir(PDF, 'tmp.bin')), filename: 'Calendario.pdf' },
    ];
    const res = await pedir('/api/send-email', 'POST', {
      to: ['empresa@test.local'], subject: 'Adjuntos', html: '<p>Hola</p>',
      attachments: adjuntos.map(a => ({ filename: a.filename, path: a.path })),
    });
    expect(res.status, `Falló el envío. Salida:\n${salida}`).toBe(200);
    expect(mensajes).toHaveLength(1);
    recibidos = adjuntosDe(mensajes[0]);
    expect(recibidos).toHaveLength(4);
  }, 60_000);

  it('un PDF sin extension llega como PDF, con su .pdf', () => {
    const a = recibidos[0];
    expect(a.tipo).toBe('application/pdf');
    expect(a.nombre).toBe('Convenio firmado.pdf');
    expect(a.bytes.equals(PDF)).toBe(true);
  });

  it('un nombre con tildes subido a mano llega con sus tildes', () => {
    const a = recibidos[1];
    expect(a.nombre).toBe('Relación_José_Pérez.pdf');
    expect(a.tipo).toBe('application/pdf');
    expect(a.bytes.equals(PDF)).toBe(true);
  });

  it('un Word llamado .pdf llega como Word, no como un PDF sospechoso', () => {
    const a = recibidos[2];
    expect(a.tipo).toBe('application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    expect(a.nombre).toBe('Plan formativo.docx');
    expect(a.bytes.equals(DOCX)).toBe(true);
  });

  it('un PDF bien nombrado no se toca', () => {
    const a = recibidos[3];
    expect(a.tipo).toBe('application/pdf');
    expect(a.nombre).toBe('Calendario.pdf');
    expect(a.bytes.equals(PDF)).toBe(true);
  });
});

/**
 * GF-74: "Descargar todos" en la ventana de correo baja los adjuntos en un
 * zip, con los mismos nombres con los que se enviarian, y solo de uploads/temp.
 */
describe('descargar todos los adjuntos en un zip', () => {
  const pedirZip = (adjuntos: { filename: string; path: string }[]) =>
    pedir('/api/email/adjuntos/zip', 'POST', { adjuntos });

  it('trae cada adjunto con su nombre de envio, sin pisarse', async () => {
    const a = await subir(PDF, 'tmp.bin');
    const b = await subir(PDF, 'tmp.bin');
    const c = await subir(DOCX, 'tmp.bin');
    const res = await pedirZip([
      { filename: 'Convenio firmado', path: a.path },
      { filename: 'Convenio firmado.pdf', path: b.path },
      { filename: 'Plan.pdf', path: c.path },
    ]);
    expect(res.status, `Salida:\n${salida}`).toBe(200);
    expect(res.headers.get('content-type')).toContain('application/zip');

    const JSZip = (await import('jszip')).default;
    const zip = await JSZip.loadAsync(Buffer.from(await res.arrayBuffer()));
    expect(Object.keys(zip.files).sort()).toEqual(['Convenio firmado (2).pdf', 'Convenio firmado.pdf', 'Plan.docx']);
    expect((await zip.file('Convenio firmado.pdf')!.async('nodebuffer')).equals(PDF)).toBe(true);
    expect((await zip.file('Plan.docx')!.async('nodebuffer')).equals(DOCX)).toBe(true);
  });

  it('no sirve ficheros de fuera de uploads/temp', async () => {
    const ajeno = path.resolve(__dirname, '../../package.json');
    const res = await pedirZip([{ filename: 'package.json', path: ajeno }]);
    expect(res.status).toBe(404);
  });

  it('una ruta con ../ no escapa de la carpeta', async () => {
    const a = await subir(PDF, 'tmp.bin');
    const res = await pedirZip([
      { filename: 'bueno.pdf', path: a.path },
      { filename: 'malo.json', path: `${path.dirname(a.path)}/../../package.json` },
    ]);
    expect(res.status).toBe(200);
    const JSZip = (await import('jszip')).default;
    const zip = await JSZip.loadAsync(Buffer.from(await res.arrayBuffer()));
    expect(Object.keys(zip.files)).toEqual(['bueno.pdf']);
  });
});

/** GF-75: enlaces personalizados (Configuracion -> Enlaces). */
describe('enlaces personalizados', () => {
  const lista = async () => (await (await pedir('/api/enlaces')).json()) as { id: number; nombre: string; url: string }[];

  it('se crean normalizando la URL y salen en orden de alta', async () => {
    expect(await lista()).toEqual([]);
    expect((await pedir('/api/enlaces', 'POST', { nombre: 'Raíces', url: 'raices.madrid.org' })).status).toBe(200);
    expect((await pedir('/api/enlaces', 'POST', { nombre: 'EducaMadrid', url: 'https://www.educa2.madrid.org/' })).status).toBe(200);
    expect((await lista()).map(e => [e.nombre, e.url])).toEqual([
      ['Raíces', 'https://raices.madrid.org/'],
      ['EducaMadrid', 'https://www.educa2.madrid.org/'],
    ]);
  });

  it('rechaza URLs que no son web y enlaces sin nombre', async () => {
    expect((await pedir('/api/enlaces', 'POST', { nombre: 'Malo', url: 'javascript:alert(1)' })).status).toBe(400);
    expect((await pedir('/api/enlaces', 'POST', { nombre: 'Malo', url: 'file:///C:/Windows' })).status).toBe(400);
    expect((await pedir('/api/enlaces', 'POST', { nombre: '', url: 'https://a.es' })).status).toBe(400);
    expect(await lista()).toHaveLength(2);
  });

  it('se editan, se reordenan y se borran', async () => {
    const [raices, educa] = await lista();
    expect((await pedir(`/api/enlaces/${raices.id}`, 'PUT', { nombre: 'Raíces FFE', url: 'https://raices.madrid.org/ffe' })).status).toBe(200);
    expect((await pedir(`/api/enlaces/${raices.id}`, 'PUT', { nombre: 'X', url: 'javascript:x' })).status).toBe(400);
    await pedir('/api/enlaces/orden', 'PUT', { ids: [educa.id, raices.id] });
    expect((await lista()).map(e => e.nombre)).toEqual(['EducaMadrid', 'Raíces FFE']);
    await pedir(`/api/enlaces/${educa.id}`, 'DELETE');
    expect((await lista()).map(e => e.nombre)).toEqual(['Raíces FFE']);
  });
});

/** GF-78: gestor de tareas y sus avisos de vencimiento. */
describe('tareas', () => {
  const ayer = (() => {
    const d = new Date(); d.setDate(d.getDate() - 1);
    const p = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  })();
  type Aviso = { id: number; estado: string; tarea_id: number | null; asunto: string };
  const avisosDeTarea = async (id: number) =>
    ((await (await pedir('/api/avisos/generate', 'POST')).json()) as Aviso[]).filter(a => a.tarea_id === id);
  let alumnoId: number;
  let empresaId: number;
  let tareaId: number;

  beforeAll(async () => {
    const curso = await (await pedir('/api/cursos', 'POST', { descripcion: 'Tareas', fechaInicio: '2026-09-01', fechaFin: '2027-06-30' })).json();
    alumnoId = (await (await pedir('/api/alumnos', 'POST', {
      nombre: 'Ana', apellidos: 'Tarea', dni: '11111111H', numSS: '', tlfn: '600', emailEduca: 'ana@educa.madrid.org',
      emailPersonal: '', fechaNacimiento: '2000-01-01', fechaInicio: '', fechaFin: '', cursoId: curso.id, totalHorasFFE: 370,
    })).json()).id;
    empresaId = (await (await pedir('/api/empresas', 'POST', {
      nombre: 'Empresa Tarea', direccion: 'C/ Uno', ciudad: 'Madrid', cif: 'B12345678', email: 'e@test.local', tlfn: '600',
    })).json()).id;
    await pedir('/api/tutores-empresa', 'POST', { empresaId, nombre: 'Tutor', apellidos: 'Uno', nif: '1', email: 't@test.local', tlfn: '1' });
    await pedir('/api/intereses', 'POST', { alumnoId, empresaId, interesado: 'alumno' });
  });

  it('valida el título y crea con asociaciones', async () => {
    expect((await pedir('/api/tareas', 'POST', { titulo: ' ' })).status).toBe(400);
    expect((await pedir('/api/tareas', 'POST', { titulo: 'x', fechaVencimiento: '2026-02-30' })).status).toBe(400);
    const res = await pedir('/api/tareas', 'POST', {
      titulo: 'Llamar a la empresa', descripcion: 'Preguntar por Ana', fechaVencimiento: ayer,
      alumnoIds: [alumnoId], empresaIds: [empresaId, 99999],
    });
    expect(res.status).toBe(200);
    tareaId = (await res.json()).id;
    await pedir('/api/tareas', 'POST', { titulo: 'Sin asociar' });

    const pendientes = await (await pedir('/api/tareas?estado=PENDIENTE')).json();
    expect(pendientes.map((t: { titulo: string }) => t.titulo)).toEqual(['Llamar a la empresa', 'Sin asociar']);
    expect(pendientes[0].empresas).toEqual([{ id: empresaId, nombre: 'Empresa Tarea' }]);
  });

  it('el detalle trae la empresa con tutores y alumnos que han aplicado', async () => {
    const d = await (await pedir(`/api/tareas/${tareaId}`)).json();
    expect(d.alumnos.map((a: { nombre: string }) => a.nombre)).toEqual(['Ana']);
    // Sin relacion no ha hecho horas: le quedan todas.
    expect(d.alumnos[0]).toMatchObject({ totalHorasFFE: 370, horasRealizadas: 0, horasPendientes: 370, conRelacion: false });
    expect(d.empresas).toHaveLength(1);
    expect(d.empresas[0].tutores.map((t: { email: string }) => t.email)).toEqual(['t@test.local']);
    // GF-79: los que han aplicado vienen con sus datos y sus horas.
    expect(d.empresas[0].alumnosAplicados).toEqual([expect.objectContaining({
      id: alumnoId, nombre: 'Ana', apellidos: 'Tarea', emailEduca: 'ana@educa.madrid.org', horasPendientes: 370, conRelacion: false,
    })]);
    expect(d.empresas[0].alumnosElegidos).toEqual([]);
  });

  it('al vencer crea un aviso que se pospone pero no se descarta', async () => {
    const [aviso] = await avisosDeTarea(tareaId);
    expect(aviso).toMatchObject({ estado: 'pendiente', asunto: 'Tarea: Llamar a la empresa' });
    expect((await pedir(`/api/avisos/${aviso.id}/descartar`, 'PUT')).status).toBe(409);
    expect((await pedir(`/api/avisos/${aviso.id}/posponer`, 'PUT')).status).toBe(200);
    // Pospuesto no se duplica (y al arrancar vuelve a pendiente).
    expect(await avisosDeTarea(tareaId)).toHaveLength(1);
  });

  it('realizada: desaparece el aviso y no se puede editar; vuelta a pendiente, sí', async () => {
    expect((await pedir(`/api/tareas/${tareaId}/estado`, 'PUT', { estado: 'REALIZADA' })).status).toBe(200);
    expect(await avisosDeTarea(tareaId)).toHaveLength(0);
    expect((await pedir(`/api/tareas/${tareaId}`, 'PUT', { titulo: 'Otro' })).status).toBe(409);
    const realizadas = await (await pedir('/api/tareas?estado=REALIZADA')).json();
    expect(realizadas.map((t: { id: number }) => t.id)).toEqual([tareaId]);

    expect((await pedir(`/api/tareas/${tareaId}/estado`, 'PUT', { estado: 'PENDIENTE' })).status).toBe(200);
    // Sigue vencida: el aviso vuelve.
    expect(await avisosDeTarea(tareaId)).toHaveLength(1);
    expect((await pedir(`/api/tareas/${tareaId}`, 'PUT', { titulo: 'Llamar', fechaVencimiento: '2099-01-01', alumnoIds: [] })).status).toBe(200);
    // Ya no vence: sin aviso, y sin alumnos.
    expect(await avisosDeTarea(tareaId)).toHaveLength(0);
    expect((await (await pedir(`/api/tareas/${tareaId}`)).json()).alumnos).toEqual([]);
  });

  it('prioridad fija o dinámica y el total de pendientes', async () => {
    const enDias = (n: number) => {
      const d = new Date(); d.setDate(d.getDate() + n);
      const p = (x: number) => String(x).padStart(2, '0');
      return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
    };
    const prioridadDe = async (id: number) => {
      const t = await (await pedir(`/api/tareas/${id}`)).json();
      return { prioridad: t.prioridad, prioridadDinamica: t.prioridadDinamica };
    };
    const total = async () => (await (await pedir('/api/tareas/pendientes/total')).json()).pendientes;
    const antes = await total();

    // Por defecto P2 fija; una prioridad desconocida se rechaza, y la dinamica necesita fecha.
    const fija = (await (await pedir('/api/tareas', 'POST', { titulo: 'Fija' })).json()).id;
    expect(await prioridadDe(fija)).toEqual({ prioridad: 'P2', prioridadDinamica: false });
    expect((await pedir('/api/tareas', 'POST', { titulo: 'x', prioridad: 'P9' })).status).toBe(400);
    expect((await pedir('/api/tareas', 'POST', { titulo: 'x', prioridadDinamica: true })).status).toBe(400);
    expect(await total()).toBe(antes + 1);

    // Dinamica: se calcula al guardar con los dias que faltan.
    const din = (await (await pedir('/api/tareas', 'POST', {
      titulo: 'Dinámica', prioridad: 'P3', prioridadDinamica: true, fechaVencimiento: enDias(2),
    })).json()).id;
    expect(await prioridadDe(din)).toEqual({ prioridad: 'P1', prioridadDinamica: true });
    await pedir(`/api/tareas/${din}`, 'PUT', { titulo: 'Dinámica', prioridadDinamica: true, fechaVencimiento: enDias(5) });
    expect((await prioridadDe(din)).prioridad).toBe('P2');
    await pedir(`/api/tareas/${din}`, 'PUT', { titulo: 'Dinámica', prioridad: 'P1', fechaVencimiento: enDias(30) });
    expect(await prioridadDe(din)).toEqual({ prioridad: 'P1', prioridadDinamica: false });

    // Realizadas no cuentan en el total del menu.
    await pedir(`/api/tareas/${fija}/estado`, 'PUT', { estado: 'REALIZADA' });
    expect(await total()).toBe(antes + 1);
    await pedir(`/api/tareas/${fija}`, 'DELETE');
    await pedir(`/api/tareas/${din}`, 'DELETE');
    expect(await total()).toBe(antes);
  });

  it('se borra con su aviso', async () => {
    await pedir(`/api/tareas/${tareaId}`, 'PUT', { titulo: 'Llamar', fechaVencimiento: ayer });
    expect(await avisosDeTarea(tareaId)).toHaveLength(1);
    expect((await pedir(`/api/tareas/${tareaId}`, 'DELETE')).status).toBe(200);
    expect(await avisosDeTarea(tareaId)).toHaveLength(0);
    expect((await pedir(`/api/tareas/${tareaId}`)).status).toBe(404);
  });
});

/** GF-81: tareas automaticas al generar convenios y relaciones. */
describe('tareas automáticas de convenios y relaciones', () => {
  type T = {
    id: number; titulo: string; descripcion: string; estado: string; fechaVencimiento: string;
    prioridad: string; prioridadDinamica: boolean; origenTipo: string | null; origenId: number | null;
  };
  const enDias = (n: number) => {
    const d = new Date(); d.setDate(d.getDate() + n);
    const p = (x: number) => String(x).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  };
  const todas = async (): Promise<T[]> => [
    ...await (await pedir('/api/tareas?estado=PENDIENTE')).json(),
    ...await (await pedir('/api/tareas?estado=REALIZADA')).json(),
  ];
  const deOrigen = async (tipo: string, id: number) => (await todas()).filter(t => t.origenTipo === tipo && t.origenId === id);

  let cursoId: number;
  let empresaId: number;
  let tutorId: number;
  let alumnoId: number;

  beforeAll(async () => {
    cursoId = (await (await pedir('/api/cursos', 'POST', { descripcion: 'Automáticas', fechaInicio: '2026-09-01', fechaFin: '2027-06-30' })).json()).id;
    empresaId = (await (await pedir('/api/empresas', 'POST', {
      nombre: 'Empresa Auto', direccion: 'C/ Dos', ciudad: 'Madrid', cif: 'B87654321', email: 'auto@test.local', tlfn: '601',
    })).json()).id;
    tutorId = (await (await pedir('/api/tutores-empresa', 'POST', { empresaId, nombre: 'Tutor', apellidos: 'Auto', nif: '2', email: 'ta@test.local', tlfn: '2' })).json()).id;
    alumnoId = (await (await pedir('/api/alumnos', 'POST', {
      nombre: 'Bea', apellidos: 'Auto', dni: '22222222J', numSS: '', tlfn: '602', emailEduca: 'bea@educa.madrid.org',
      emailPersonal: 'bea@test.local', fechaNacimiento: '2000-01-01', fechaInicio: '', fechaFin: '', cursoId, totalHorasFFE: 370,
    })).json()).id;
  });

  const convenio = (estado: string) => ({ convenio: { empresaId, cursoId, numConvenio: 'CV-81', fechaConvenio: '2026-09-01', estado } });

  it('el convenio crea su tarea y la va cambiando con el estado', async () => {
    const id = (await (await pedir('/api/convenios', 'POST', convenio('PENDIENTE_ENVIAR'))).json()).id;
    let [t] = await deOrigen('convenio', id);
    expect(t).toMatchObject({
      titulo: 'Gestionar convenio CV-81 en estado Pendiente enviar a empresa de la empresa Empresa Auto',
      descripcion: 'Gestionar para la empresa Empresa Auto el convenio CV-81',
      estado: 'PENDIENTE', fechaVencimiento: enDias(7), prioridad: 'P2', prioridadDinamica: true,
    });
    const detalle = await (await pedir(`/api/tareas/${t.id}`)).json();
    expect(detalle.empresas.map((e: { id: number }) => e.id)).toEqual([empresaId]);

    // Cambio de estado: titulo nuevo y la misma tarea.
    await pedir(`/api/convenios/${id}`, 'PUT', convenio('PENDIENTE_FIRMA_EMPRESA'));
    const tras = await deOrigen('convenio', id);
    expect(tras).toHaveLength(1);
    expect(tras[0]).toMatchObject({ id: t.id, titulo: 'Gestionar convenio CV-81 en estado Pendiente firma empresa de la empresa Empresa Auto', estado: 'PENDIENTE' });

    // Completado: realizada. Vuelta atras: pendiente otra vez.
    await pedir(`/api/convenios/${id}`, 'PUT', convenio('COMPLETADO'));
    [t] = await deOrigen('convenio', id);
    expect(t.estado).toBe('REALIZADA');
    await pedir(`/api/convenios/${id}`, 'PUT', convenio('PENDIENTE_FIRMA_DIRECTOR'));
    [t] = await deOrigen('convenio', id);
    expect(t).toMatchObject({ estado: 'PENDIENTE', fechaVencimiento: enDias(7) });
    expect(t.titulo).toContain('Pendiente firma director');

    // Al borrar el convenio se va su tarea pendiente.
    await pedir(`/api/convenios/${id}`, 'DELETE');
    expect(await deOrigen('convenio', id)).toEqual([]);
    expect((await todas()).some(x => x.id === t.id)).toBe(false);
  });

  it('un convenio que nace completado no crea tarea; si luego cambia de estado, sí', async () => {
    const id = (await (await pedir('/api/convenios', 'POST', convenio('COMPLETADO'))).json()).id;
    expect(await deOrigen('convenio', id)).toEqual([]);
    // Editar sin cambiar el estado no la crea.
    await pedir(`/api/convenios/${id}`, 'PUT', convenio('COMPLETADO'));
    expect(await deOrigen('convenio', id)).toEqual([]);
    await pedir(`/api/convenios/${id}`, 'PUT', convenio('PENDIENTE_ENVIAR_DIRECTOR'));
    expect(await deOrigen('convenio', id)).toHaveLength(1);
    await pedir(`/api/convenios/${id}`, 'PUT', convenio('COMPLETADO'));
  });

  it('la relación crea su tarea con la empresa y los alumnos', async () => {
    const convenioId = (await (await pedir('/api/convenios', 'POST', convenio('COMPLETADO'))).json()).id;
    const horario = Object.fromEntries(['lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado', 'domingo']
      .map(d => [d, { inicio: '', fin: '', horas: 0 }]));
    const relacion = (estado: string) => ({
      convenioId, tutorEmpresaId: tutorId, numRelacion: 'R-81', estado, horario,
      alumnos: [{ id: alumnoId, totalHorasFFE: 370, fechaInicio: '2026-10-01', fechaFin: '2026-12-20', festivosPersonalizados: [] }],
    });
    const id = (await (await pedir('/api/relaciones-alumnos', 'POST', relacion('PENDIENTE_ENVIAR_EMPRESA'))).json()).id;
    let [t] = await deOrigen('relacion', id);
    expect(t).toMatchObject({
      titulo: 'Gestionar relación R-81 en estado Pendiente enviar a empresa de la empresa Empresa Auto',
      descripcion: 'Gestionar para la empresa Empresa Auto la relación R-81 de Bea Auto',
      prioridadDinamica: true, fechaVencimiento: enDias(7),
    });
    const detalle = await (await pedir(`/api/tareas/${t.id}`)).json();
    expect(detalle.alumnos.map((a: { id: number }) => a.id)).toEqual([alumnoId]);
    expect(detalle.empresas.map((e: { id: number }) => e.id)).toEqual([empresaId]);

    await pedir(`/api/relaciones-alumnos/${id}`, 'PUT', relacion('PENDIENTE_FIRMA_DIRECTOR'));
    [t] = await deOrigen('relacion', id);
    expect(t.titulo).toContain('Pendiente firma director');
    await pedir(`/api/relaciones-alumnos/${id}`, 'PUT', relacion('COMPLETADO'));
    [t] = await deOrigen('relacion', id);
    expect(t.estado).toBe('REALIZADA');

    // Borrada la relacion, la tarea realizada se queda, sin origen.
    await pedir(`/api/relaciones-alumnos/${id}`, 'DELETE');
    expect(await deOrigen('relacion', id)).toEqual([]);
    expect((await todas()).find(x => x.id === t.id)).toMatchObject({ estado: 'REALIZADA', origenTipo: null });
  });
});

/** GF-81: tareas de plan formativo, seguimiento y valoracion de cada alumno. */
describe('tareas automáticas de los documentos de cada alumno', () => {
  type T = { id: number; titulo: string; descripcion: string; estado: string; fechaVencimiento: string; prioridadDinamica: boolean; origenTipo: string | null; origenId: number | null };
  const enDias = (n: number) => {
    const d = new Date(); d.setDate(d.getDate() + n);
    const p = (x: number) => String(x).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  };
  const todas = async (): Promise<T[]> => [
    ...await (await pedir('/api/tareas?estado=PENDIENTE')).json(),
    ...await (await pedir('/api/tareas?estado=REALIZADA')).json(),
  ];
  const deAlumno = async (alumnoId: number) => Object.fromEntries((await todas())
    .filter(t => ['plan_formativo', 'seguimiento', 'valoracion'].includes(t.origenTipo ?? '') && t.origenId === alumnoId)
    .map(t => [t.origenTipo!, t])) as Record<string, T>;
  const horario = Object.fromEntries(['lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado', 'domingo']
    .map(d => [d, { inicio: '', fin: '', horas: 0 }]));

  let cursoId: number;
  let convenioId: number;
  let tutorId: number;
  let n = 0;
  const nuevoAlumno = async () => {
    n++;
    return (await (await pedir('/api/alumnos', 'POST', {
      nombre: `Doc${n}`, apellidos: 'Alumno', dni: `3333333${n}X`, numSS: '', tlfn: `61000000${n}`, emailEduca: `doc${n}@educa.madrid.org`,
      emailPersonal: `doc${n}@test.local`, fechaNacimiento: '2000-01-01', fechaInicio: '', fechaFin: '', cursoId, totalHorasFFE: 370,
    })).json()).id as number;
  };
  const relacion = (num: string, estado: string, alumnos: Array<{ id: number; fin: string }>) => ({
    convenioId, tutorEmpresaId: tutorId, numRelacion: num, estado, horario,
    alumnos: alumnos.map(a => ({ id: a.id, totalHorasFFE: 370, fechaInicio: enDias(-60), fechaFin: a.fin, festivosPersonalizados: [] })),
  });

  beforeAll(async () => {
    cursoId = (await (await pedir('/api/cursos', 'POST', { descripcion: 'Documentos', fechaInicio: '2026-09-01', fechaFin: '2027-06-30' })).json()).id;
    const empresaId = (await (await pedir('/api/empresas', 'POST', {
      nombre: 'Empresa Docs', direccion: 'C/ Tres', ciudad: 'Madrid', cif: 'B11223344', email: 'docs@test.local', tlfn: '603',
    })).json()).id;
    tutorId = (await (await pedir('/api/tutores-empresa', 'POST', { empresaId, nombre: 'Tutor', apellidos: 'Docs', nif: '3', email: 'td@test.local', tlfn: '3' })).json()).id;
    convenioId = (await (await pedir('/api/convenios', 'POST', { convenio: { empresaId, cursoId, numConvenio: 'CV-D', fechaConvenio: '2026-09-01', estado: 'COMPLETADO' } })).json()).id;
  });

  it('plan formativo al completar la relación; sigue su estado', async () => {
    const lejos = await nuevoAlumno();
    const relId = (await (await pedir('/api/relaciones-alumnos', 'POST', relacion('R-D1', 'PENDIENTE_FIRMA_EMPRESA', [{ id: lejos, fin: enDias(90) }]))).json()).id;
    // Ni plan (relacion sin completar) ni seguimiento (faltan 3 meses).
    expect(await deAlumno(lejos)).toEqual({});

    await pedir(`/api/relaciones-alumnos/${relId}`, 'PUT', relacion('R-D1', 'COMPLETADO', [{ id: lejos, fin: enDias(90) }]));
    let docs = await deAlumno(lejos);
    expect(Object.keys(docs)).toEqual(['plan_formativo']);
    expect(docs.plan_formativo).toMatchObject({
      titulo: 'Gestionar plan formativo de Doc1 Alumno en estado Pendiente enviar a estudiante de la empresa Empresa Docs',
      descripcion: 'Gestionar para la empresa Empresa Docs el plan formativo de Doc1 Alumno (relación R-D1)',
      estado: 'PENDIENTE', fechaVencimiento: enDias(7), prioridadDinamica: true,
    });

    await pedir(`/api/alumnos/${lejos}/estado-plan-formativo`, 'PUT', { estadoPlanFormativo: 'PENDIENTE_FIRMA_EMPRESA' });
    docs = await deAlumno(lejos);
    expect(docs.plan_formativo.titulo).toContain('en estado Pendiente firma empresa');
    await pedir(`/api/alumnos/${lejos}/estado-plan-formativo`, 'PUT', { estadoPlanFormativo: 'COMPLETADO' });
    expect((await deAlumno(lejos)).plan_formativo.estado).toBe('REALIZADA');
  });

  it('marcar como realizada la tarea de la relación también crea los planes', async () => {
    const alumno = await nuevoAlumno();
    const relId = (await (await pedir('/api/relaciones-alumnos', 'POST', relacion('R-D2', 'PENDIENTE_FIRMA_DIRECTOR', [{ id: alumno, fin: enDias(90) }]))).json()).id;
    const tareaRel = (await todas()).find(t => t.origenTipo === 'relacion' && t.origenId === relId)!;
    await pedir(`/api/tareas/${tareaRel.id}/estado`, 'PUT', { estado: 'REALIZADA' });
    expect(Object.keys(await deAlumno(alumno))).toEqual(['plan_formativo']);
  });

  it('seguimiento y valoración a un mes del fin; se van si el alumno sale de la relación', async () => {
    const cerca = await nuevoAlumno();
    const otro = await nuevoAlumno();
    const relId = (await (await pedir('/api/relaciones-alumnos', 'POST', relacion('R-D3', 'PENDIENTE_ENVIAR_EMPRESA', [
      { id: cerca, fin: enDias(20) }, { id: otro, fin: enDias(60) },
    ]))).json()).id;
    let docs = await deAlumno(cerca);
    expect(Object.keys(docs).sort()).toEqual(['seguimiento', 'valoracion']);
    expect(docs.seguimiento).toMatchObject({
      titulo: expect.stringMatching(/^Gestionar seguimiento de Doc\d+ Alumno en estado Pendiente de la empresa Empresa Docs$/),
      fechaVencimiento: enDias(7), prioridadDinamica: true,
    });
    expect(docs.valoracion.descripcion).toMatch(/la valoración de Doc\d+ Alumno \(relación R-D3, que termina el \d{2}\/\d{2}\/\d{4}\)$/);
    expect(await deAlumno(otro)).toEqual({});

    // Recibido: realizada.
    await pedir(`/api/alumnos/${cerca}/estado-seguimiento`, 'PUT', { estadoSeguimiento: 'RECIBIDO' });
    docs = await deAlumno(cerca);
    expect(docs.seguimiento.estado).toBe('REALIZADA');

    // Al arrancar se crean las que falten (aqui, la valoracion borrada a mano).
    await pedir(`/api/tareas/${docs.valoracion.id}`, 'DELETE');
    await pedir('/api/avisos/generate', 'POST');
    expect((await deAlumno(cerca)).valoracion.estado).toBe('PENDIENTE');

    // El otro alumno sale de la relacion: sus pendientes se van; la realizada se queda sin origen.
    await pedir(`/api/relaciones-alumnos/${relId}`, 'PUT', relacion('R-D3', 'PENDIENTE_ENVIAR_EMPRESA', [{ id: otro, fin: enDias(60) }]));
    expect(await deAlumno(cerca)).toEqual({});
    expect((await todas()).find(t => t.id === docs.seguimiento.id)).toMatchObject({ estado: 'REALIZADA', origenTipo: null });
  });
});

/** GF-82: subtareas. */
describe('subtareas', () => {
  type S = { id: number; titulo: string; descripcion: string; hecha: boolean };
  let tareaId: number;
  const subtareas = async (): Promise<S[]> => (await (await pedir(`/api/tareas/${tareaId}`)).json()).subtareas;
  const titulos = async () => (await subtareas()).map(s => `${s.titulo}${s.hecha ? ' ✓' : ''}`);
  const crear = async (titulo: string, descripcion = '') =>
    (await (await pedir(`/api/tareas/${tareaId}/subtareas`, 'POST', { titulo, descripcion })).json()).id as number;

  beforeAll(async () => {
    tareaId = (await (await pedir('/api/tareas', 'POST', { titulo: 'Con subtareas' })).json()).id;
  });

  it('se crean en orden y se valida el título', async () => {
    expect((await pedir(`/api/tareas/${tareaId}/subtareas`, 'POST', { titulo: ' ' })).status).toBe(400);
    expect((await pedir('/api/tareas/999999/subtareas', 'POST', { titulo: 'x' })).status).toBe(404);
    await crear('A', 'Primera');
    await crear('B');
    await crear('C');
    expect(await titulos()).toEqual(['A', 'B', 'C']);
    expect((await subtareas())[0].descripcion).toBe('Primera');
  });

  it('la hecha pasa al final y tachada; la reabierta, al final de las pendientes', async () => {
    const [a] = await subtareas();
    await pedir(`/api/subtareas/${a.id}/hecha`, 'PUT', { hecha: true });
    expect(await titulos()).toEqual(['B', 'C', 'A ✓']);
    const b = (await subtareas())[0];
    await pedir(`/api/subtareas/${b.id}/hecha`, 'PUT', { hecha: true });
    expect(await titulos()).toEqual(['C', 'A ✓', 'B ✓']);
    await pedir(`/api/subtareas/${a.id}/hecha`, 'PUT', { hecha: false });
    expect(await titulos()).toEqual(['C', 'A', 'B ✓']);
    expect((await pedir(`/api/subtareas/${a.id}/hecha`, 'PUT', { hecha: 'si' })).status).toBe(400);
  });

  it('se reordenan, se editan y se borran; el listado muestra el progreso', async () => {
    await crear('D');
    const [c, a, d, b] = await subtareas();
    expect([c, a, d, b].map(x => x.titulo)).toEqual(['C', 'A', 'D', 'B']);
    await pedir(`/api/tareas/${tareaId}/subtareas/orden`, 'PUT', { ids: [d.id, c.id, a.id, b.id] });
    expect(await titulos()).toEqual(['D', 'C', 'A', 'B ✓']);

    await pedir(`/api/subtareas/${c.id}`, 'PUT', { titulo: 'C bis', descripcion: 'Nota' });
    expect((await subtareas())[1]).toMatchObject({ titulo: 'C bis', descripcion: 'Nota' });
    await pedir(`/api/subtareas/${d.id}`, 'DELETE');
    expect(await titulos()).toEqual(['C bis', 'A', 'B ✓']);

    const fila = (await (await pedir('/api/tareas?estado=PENDIENTE')).json()).find((t: { id: number }) => t.id === tareaId);
    expect(fila).toMatchObject({ subtareasTotal: 3, subtareasHechas: 1 });
  });

  it('con la tarea realizada no se tocan; al borrar la tarea se van', async () => {
    const [primera] = await subtareas();
    await pedir(`/api/tareas/${tareaId}/estado`, 'PUT', { estado: 'REALIZADA' });
    expect((await pedir(`/api/tareas/${tareaId}/subtareas`, 'POST', { titulo: 'x' })).status).toBe(409);
    expect((await pedir(`/api/subtareas/${primera.id}/hecha`, 'PUT', { hecha: true })).status).toBe(409);
    expect((await pedir(`/api/subtareas/${primera.id}`, 'DELETE')).status).toBe(409);

    await pedir(`/api/tareas/${tareaId}`, 'DELETE');
    expect((await pedir(`/api/subtareas/${primera.id}`, 'PUT', { titulo: 'x' })).status).toBe(404);
  });
});

/** GF-84: tareas automaticas al hacer match alumno-empresa. */
describe('tareas automáticas al hacer match', () => {
  type T = { id: number; titulo: string; descripcion: string; estado: string; fechaVencimiento: string; prioridadDinamica: boolean; origenTipo: string | null; origenId: number | null };
  const todas = async (): Promise<T[]> => [
    ...await (await pedir('/api/tareas?estado=PENDIENTE')).json(),
    ...await (await pedir('/api/tareas?estado=REALIZADA')).json(),
  ];
  const deOrigen = async (tipo: string, id: number) => (await todas()).filter(t => t.origenTipo === tipo && t.origenId === id);
  const alumnosDe = async (tareaId: number) =>
    (await (await pedir(`/api/tareas/${tareaId}`)).json()).alumnos.map((a: { id: number }) => a.id).sort();
  const interes = (alumnoId: number, empresaId: number, interesado: 'alumno' | 'empresa', metodo = 'POST') =>
    pedir('/api/intereses', metodo, { alumnoId, empresaId, interesado });
  const match = async (alumnoId: number, empresaId: number) => {
    await interes(alumnoId, empresaId, 'alumno');
    await interes(alumnoId, empresaId, 'empresa');
  };
  const horario = Object.fromEntries(['lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado', 'domingo']
    .map(d => [d, { inicio: '', fin: '', horas: 0 }]));

  let cursoId: number;
  let n = 0;
  const nuevaEmpresa = async (nombre: string) => {
    n++;
    const empresaId = (await (await pedir('/api/empresas', 'POST', {
      nombre, direccion: 'C/ Match', ciudad: 'Madrid', cif: `B7000000${n}`, email: `m${n}@test.local`, tlfn: `603${n}`,
    })).json()).id as number;
    const tutorId = (await (await pedir('/api/tutores-empresa', 'POST', { empresaId, nombre: 'Tutor', apellidos: nombre, nif: `M${n}`, email: `tm${n}@test.local`, tlfn: `3${n}` })).json()).id as number;
    return { empresaId, tutorId };
  };
  const nuevoAlumno = async (nombre: string) => {
    n++;
    return (await (await pedir('/api/alumnos', 'POST', {
      nombre, apellidos: 'Match', dni: `7${String(n).padStart(7, '0')}X`, numSS: '', tlfn: `604${n}`, emailEduca: `al${n}@educa.madrid.org`,
      emailPersonal: `al${n}@test.local`, fechaNacimiento: '2000-01-01', fechaInicio: '', fechaFin: '', cursoId, totalHorasFFE: 370,
    })).json()).id as number;
  };
  const nuevoConvenio = async (empresaId: number, estado = 'COMPLETADO') =>
    (await (await pedir('/api/convenios', 'POST', { convenio: { empresaId, cursoId, numConvenio: `CV-M${n}`, fechaConvenio: '2026-09-01', estado } })).json()).id as number;

  beforeAll(async () => {
    cursoId = (await (await pedir('/api/cursos', 'POST', { descripcion: 'Match', fechaInicio: '2026-09-01', fechaFin: '2027-06-30' })).json()).id;
  });

  it('sin convenio: el match crea la tarea de convenio, sin duplicarla, y al crear el convenio pasa a ser la suya', async () => {
    const { empresaId } = await nuevaEmpresa('Empresa Sin Convenio');
    const ana = await nuevoAlumno('Ana');
    const luis = await nuevoAlumno('Luis');

    // Solo un interes no es match.
    await interes(ana, empresaId, 'alumno');
    expect(await deOrigen('match_convenio', empresaId)).toEqual([]);
    await interes(ana, empresaId, 'empresa');
    const [t] = await deOrigen('match_convenio', empresaId);
    expect(t).toMatchObject({
      titulo: 'Gestionar convenio de la empresa Empresa Sin Convenio',
      descripcion: 'Gestionar el convenio con la empresa Empresa Sin Convenio, que ha hecho match con Ana Match',
      estado: 'PENDIENTE', prioridadDinamica: true,
    });

    // Otro match con la misma empresa: misma tarea, con los dos alumnos, y la
    // descripcion los nombra a los dos (GF-87).
    await match(luis, empresaId);
    expect(await deOrigen('match_convenio', empresaId)).toHaveLength(1);
    expect(await alumnosDe(t.id)).toEqual([ana, luis].sort());
    expect((await deOrigen('match_convenio', empresaId))[0].descripcion)
      .toBe('Gestionar el convenio con la empresa Empresa Sin Convenio, que ha hecho match con Ana Match y Luis Match');

    // Repetir el interes no duplica.
    await interes(ana, empresaId, 'empresa');
    expect(await deOrigen('match_convenio', empresaId)).toHaveLength(1);

    // Al crear el convenio no hay otra tarea: la de match pasa a ser la del convenio.
    const convenioId = await nuevoConvenio(empresaId, 'PENDIENTE_ENVIAR');
    expect(await deOrigen('match_convenio', empresaId)).toEqual([]);
    const delConvenio = await deOrigen('convenio', convenioId);
    expect(delConvenio).toHaveLength(1);
    expect(delConvenio[0].id).toBe(t.id);
    expect(delConvenio[0].titulo).toContain('Gestionar convenio CV-M');
  });

  it('con convenio: el match crea la tarea de relación y al crear la relación pasa a ser la suya', async () => {
    const { empresaId, tutorId } = await nuevaEmpresa('Empresa Con Convenio');
    const convenioId = await nuevoConvenio(empresaId);
    const eva = await nuevoAlumno('Eva');

    await match(eva, empresaId);
    expect(await deOrigen('match_convenio', empresaId)).toEqual([]);
    const [t] = await deOrigen('match_relacion', convenioId);
    expect(t.titulo).toMatch(/^Gestionar relación del convenio CV-M\d+ de la empresa Empresa Con Convenio$/);
    expect(t.descripcion).toBe('Gestionar para la empresa Empresa Con Convenio la relación de Eva Match, que ha hecho match con ella');

    const relacionId = (await (await pedir('/api/relaciones-alumnos', 'POST', {
      convenioId, tutorEmpresaId: tutorId, numRelacion: 'R-84', estado: 'PENDIENTE_ENVIAR_EMPRESA', horario,
      alumnos: [{ id: eva, totalHorasFFE: 370, fechaInicio: '2026-10-01', fechaFin: '2026-12-20', festivosPersonalizados: [] }],
    })).json()).id;
    expect(await deOrigen('match_relacion', convenioId)).toEqual([]);
    const [rel] = await deOrigen('relacion', relacionId);
    expect(rel.id).toBe(t.id);
    expect(rel.titulo).toContain('Gestionar relación R-84 en estado');

    // Ya en una relacion, un nuevo match no crea nada.
    await interes(eva, empresaId, 'empresa', 'DELETE');
    await interes(eva, empresaId, 'empresa');
    expect(await deOrigen('match_relacion', convenioId)).toEqual([]);
  });

  it('al validar el convenio, los matches previos reciben la tarea de relación (GF-98)', async () => {
    const { empresaId } = await nuevaEmpresa('Empresa Validada');
    const ines = await nuevoAlumno('Ines');
    const juan = await nuevoAlumno('Juan');
    await match(ines, empresaId);
    await match(juan, empresaId);
    const convenioId = await nuevoConvenio(empresaId, 'PENDIENTE_VALIDACION');
    // Mientras no se valida, solo la tarea del convenio.
    expect(await deOrigen('match_relacion', convenioId)).toEqual([]);

    const convenio = { empresaId, cursoId, numConvenio: `CV-M${n}`, fechaConvenio: '2026-09-01' };
    await pedir(`/api/convenios/${convenioId}`, 'PUT', { convenio: { ...convenio, estado: 'COMPLETADO' } });
    const [t] = await deOrigen('match_relacion', convenioId);
    expect(t).toMatchObject({ estado: 'PENDIENTE', prioridadDinamica: true });
    expect(t.titulo).toMatch(/^Gestionar relación del convenio CV-M\d+ de la empresa Empresa Validada$/);
    expect(t.descripcion).toBe('Gestionar para la empresa Empresa Validada la relación de Ines Match y Juan Match, que han hecho match con ella');
    expect(await alumnosDe(t.id)).toEqual([ines, juan].sort());
    expect((await deOrigen('convenio', convenioId))[0].estado).toBe('REALIZADA');

    // Guardar otra vez el convenio completado no duplica la tarea.
    await pedir(`/api/convenios/${convenioId}`, 'PUT', { convenio: { ...convenio, estado: 'COMPLETADO' } });
    expect(await deOrigen('match_relacion', convenioId)).toHaveLength(1);
  });

  it('un convenio que se crea ya completado también crea la tarea de relación de los matches (GF-98)', async () => {
    const { empresaId } = await nuevaEmpresa('Empresa Completada');
    const ona = await nuevoAlumno('Ona');
    await match(ona, empresaId);
    const convenioId = await nuevoConvenio(empresaId, 'COMPLETADO');
    const [t] = await deOrigen('match_relacion', convenioId);
    expect(await alumnosDe(t.id)).toEqual([ona]);
  });

  it('con una tarea de relación pendiente en el convenio no se crea otra por el match', async () => {
    const { empresaId, tutorId } = await nuevaEmpresa('Empresa Relación Pendiente');
    const convenioId = await nuevoConvenio(empresaId);
    const pepa = await nuevoAlumno('Pepa');
    const rosa = await nuevoAlumno('Rosa');
    const relacionId = (await (await pedir('/api/relaciones-alumnos', 'POST', {
      convenioId, tutorEmpresaId: tutorId, numRelacion: 'R-84b', estado: 'PENDIENTE_ENVIAR_EMPRESA', horario,
      alumnos: [{ id: pepa, totalHorasFFE: 370, fechaInicio: '2026-10-01', fechaFin: '2026-12-20', festivosPersonalizados: [] }],
    })).json()).id;
    expect(await deOrigen('relacion', relacionId)).toHaveLength(1);

    await match(rosa, empresaId);
    expect(await deOrigen('match_relacion', convenioId)).toEqual([]);
  });

  it('si el profesor ha cambiado la descripción, un nuevo match no la toca (GF-87)', async () => {
    const { empresaId } = await nuevaEmpresa('Empresa Editada');
    const sol = await nuevoAlumno('Sol');
    const tom = await nuevoAlumno('Tom');
    await match(sol, empresaId);
    const [t] = await deOrigen('match_convenio', empresaId);
    const detalle = await (await pedir(`/api/tareas/${t.id}`)).json();
    await pedir(`/api/tareas/${t.id}`, 'PUT', {
      titulo: detalle.titulo, descripcion: 'Mi propia descripción', fechaVencimiento: detalle.fechaVencimiento,
      prioridad: detalle.prioridad, prioridadDinamica: detalle.prioridadDinamica,
      alumnoIds: detalle.alumnos.map((a: { id: number }) => a.id), empresaIds: detalle.empresas.map((e: { id: number }) => e.id),
    });
    await match(tom, empresaId);
    const [tras] = await deOrigen('match_convenio', empresaId);
    expect(tras.descripcion).toBe('Mi propia descripción');
    expect(await alumnosDe(t.id)).toEqual([sol, tom].sort());
  });

  it('al deshacer el match el alumno sale de la tarea, y si no queda nadie se borra', async () => {
    const { empresaId } = await nuevaEmpresa('Empresa Deshacer');
    const leo = await nuevoAlumno('Leo');
    const mar = await nuevoAlumno('Mar');
    await match(leo, empresaId);
    await match(mar, empresaId);
    const [t] = await deOrigen('match_convenio', empresaId);

    expect((await deOrigen('match_convenio', empresaId))[0].descripcion).toContain('con Leo Match y Mar Match');
    await interes(leo, empresaId, 'alumno', 'DELETE');
    expect(await alumnosDe(t.id)).toEqual([mar]);
    expect((await deOrigen('match_convenio', empresaId))[0].descripcion).toMatch(/con Mar Match$/);
    await interes(mar, empresaId, 'empresa', 'DELETE');
    expect(await deOrigen('match_convenio', empresaId)).toEqual([]);
    expect((await todas()).some(x => x.id === t.id)).toBe(false);
  });
});

/**
 * GF-92: al crear un curso nuevo se borran todas las tareas, con sus avisos y
 * subtareas. Va al final: el curso nuevo sustituye a todos los anteriores.
 */
describe('curso nuevo', () => {
  it('borra todas las tareas, sus subtareas y sus avisos; empresas y convenios siguen', async () => {
    const curso = (await (await pedir('/api/cursos', 'POST', { descripcion: 'Viejo', fechaInicio: '2025-09-01', fechaFin: '2026-06-30' })).json()).id;
    const alumnoId = (await (await pedir('/api/alumnos', 'POST', {
      nombre: 'Eva', apellidos: 'Curso', dni: '99999999R', numSS: '', tlfn: '699999999', emailEduca: 'eva@educa.test',
      emailPersonal: 'eva@test.local', fechaNacimiento: '2000-01-01', fechaInicio: '', fechaFin: '', cursoId: curso, totalHorasFFE: 370,
    })).json()).id;
    const empresaId = (await (await pedir('/api/empresas', 'POST', {
      nombre: 'Empresa Curso', cif: 'B99999999', direccion: 'C/ Uno', ciudad: 'Madrid', email: 'ec@test.local', tlfn: '910000000',
    })).json()).id;
    const ayer = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
    const tareaId = (await (await pedir('/api/tareas', 'POST', {
      titulo: 'Del curso viejo', fechaVencimiento: ayer, alumnoIds: [alumnoId], empresaIds: [empresaId],
    })).json()).id;
    await pedir(`/api/tareas/${tareaId}/subtareas`, 'POST', { titulo: 'Sub' });
    const avisos = async () => (await (await pedir('/api/avisos/generate', 'POST')).json()) as Array<{ tarea_id: number | null }>;
    expect((await avisos()).some(a => a.tarea_id === tareaId)).toBe(true);

    expect((await pedir('/api/cursos/reemplazar', 'POST', { descripcion: 'Nuevo', fechaInicio: '2026-09-01', fechaFin: '2027-06-30' })).status).toBe(200);

    const pendientes = await (await pedir('/api/tareas?estado=PENDIENTE')).json();
    const realizadas = await (await pedir('/api/tareas?estado=REALIZADA')).json();
    expect([...pendientes, ...realizadas]).toEqual([]);
    expect((await pedir(`/api/tareas/${tareaId}`)).status).toBe(404);
    expect((await avisos()).filter(a => a.tarea_id !== null && a.tarea_id !== undefined)).toEqual([]);
    const empresas = await (await pedir('/api/empresas')).json();
    expect(empresas.some((e: { id: number }) => e.id === empresaId)).toBe(true);
  });
});
