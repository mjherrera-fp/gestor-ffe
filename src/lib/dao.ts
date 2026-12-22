import {db, lockDB, unlockDB} from './db.ts';
import { safeParse } from './json.ts';
import { contarDiasCotizacion } from './seguridadSocial.ts';
import type { Enlace } from './enlaces.ts';
import type { Adenda } from './adendas.ts';
import { claveTipo, type OtroDocumento, type TipoDocumento } from './otrosDocumentos.ts';
import { asignadosAutomaticos, calcularPrioridadDinamica, DOCUMENTOS_ALUMNO, ESTADO_INICIAL_DOCUMENTO, etiquetaDeAsignacion, ordenarSubtareas, enPlazoSeguimiento, localISO, sumarMeses, tareaDeDocumento, normalizarDatosTarea, fusionarCambiosTarea, type CambiosTarea, PLAZO_TAREA_AUTOMATICA_DIAS, prioridadEfectiva, sumarDias, ESTADO_MATCH, tareaDeConvenio, tareaDeMatchConvenio, tareaDeMatchRelacion, tareaDeRelacion, tareaVencida, textoAvisoTarea, filaRelacionTarea, tipoRelacionDesde, type RelacionTarea, type TipoRelacionTarea } from './tareas.ts';
import type { AlumnoDocumentos, OrigenMatch, Subtarea, DatosTarea, Etiqueta, Asignado, AsignadoResumen, DatosTareaAutomatica, DocumentoAlumno, EstadoTarea, OrigenTarea, Tarea, TareaDetalle, TareaListado, TareaVinculada, VinculoTarea, EmpresaTarea, AlumnoTarea, TutorTarea } from './tareas.ts';
import {
  Alumno,
  AnulacionFFE,
  AnulacionPreview,
  Aviso,
  CentroEducativo,
  Convenio,
  Curso,
  DetalleAcademico,
  DocComunicacionDAT,
  DocConvenio,
  DocPlanFormativo,
  DocRelacion,
  DocSeguimiento,
  DocValoracion,
  FestivoPersonalizado,
  Empresa,
  EmpresaEstadistica,
  FFEEvaluacion,
  FFEInformeRow,
  FFEMotivoNoRealizacion,
  FFEResultadoRA,
  FFEValoracionFinal,
  InteresAlumnoEmpresa,
  PanelResumenRow,
  PlanFormativoEstado,
  Profesor,
  RelacionAlumno,
  ResultadoAprendizaje,
  SeguimientoEstado,
  SeguridadSocialData,
  TipoFestivoPersonalizado,
  TutorEmpresa,
  ValoracionEstado
} from '../types/index.ts';
import { conjuntoSaltar } from './festivosAlumno.ts';
import {
  Contacto,
  GrupoContacto,
  GrupoMiembro,
  GrupoMiembroResolved,
  MarcadorPersonalizado,
  PlantillaCorreoDB
} from '../types/email.ts';

// --- HORAS REALIZADAS DE FFE ---

const formatDateLocalStr = (date: Date): string => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

const HORARIO_DIAS = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'] as const;

const horasDelDia = (horario: any, dayOfWeek: number): number => {
  if (!horario || typeof horario !== 'object') return 0;
  const key = HORARIO_DIAS[dayOfWeek];
  return Number(horario[key]?.horas) || 0;
};

interface FFEHorasContext {
  fechaInicio?: string | null;
  totalHorasFFE: number;
  horario: any;
  festivosSkip: Set<string>;
}

// Suma las horas programadas en el horario de la relación desde fechaInicio
// hasta "hasta" (ambos inclusive), saltando festivos de centro/empresa según
// configuración, sin superar las horas totales.
function calcularHorasRealizadasFFE(ctx: FFEHorasContext, hasta: Date): number {
  const { fechaInicio, totalHorasFFE, horario, festivosSkip } = ctx;
  const total = Number(totalHorasFFE) || 0;
  if (!fechaInicio || total <= 0) return 0;
  const startParts = fechaInicio.split('-').map(Number);
  if (startParts.length < 3) return 0;
  const start = new Date(startParts[0], startParts[1] - 1, startParts[2]);
  const top = new Date(hasta.getFullYear(), hasta.getMonth(), hasta.getDate());
  if (start > top) return 0;

  let horas = 0;
  const current = new Date(start);
  const MAX_DIAS = 1100;
  let iter = 0;
  while (current <= top && iter < MAX_DIAS) {
    if (!festivosSkip.has(formatDateLocalStr(current))) {
      horas += horasDelDia(horario, current.getDay());
      if (horas >= total) return total;
    }
    current.setDate(current.getDate() + 1);
    iter++;
  }
  return Math.min(horas, total);
}

interface FestivosCache {
  centroFestivosByConvenio: Record<number, string[] | undefined>;
  empresaCiudadByConvenio: Record<number, string>;
  festivosSkipByConvenio: Record<number, Set<string>>;
}

const createFestivosCache = (): FestivosCache => ({
  centroFestivosByConvenio: {},
  empresaCiudadByConvenio: {},
  festivosSkipByConvenio: {},
});

// Calcula (y cachea) el conjunto de festivos a saltar para un convenio,
// combinando los festivos del centro y los de la ciudad de la empresa según
// configuración. El cache debe ser compartido entre llamadas de una misma petición.
function getFestivosSkipConvenio(
  cache: FestivosCache,
  convenioId: number | null | undefined,
  usarFestivos: boolean,
  usarFestivosEmpresa: boolean,
  empresaFestivosByCiudad: Record<string, string[]>
): Set<string> {
  if (convenioId == null) return new Set<string>();
  if (cache.festivosSkipByConvenio[convenioId]) return cache.festivosSkipByConvenio[convenioId];
  const set = new Set<string>();
  if (cache.centroFestivosByConvenio[convenioId] === undefined) {
    const conv = db.prepare('SELECT centroId, empresaId FROM convenios WHERE id = ?').get(convenioId) as any;
    if (conv) {
      cache.centroFestivosByConvenio[convenioId] = [];
      if (conv.centroId) {
        const centro = db.prepare('SELECT festivos FROM centros_educativos WHERE id = ?').get(conv.centroId) as any;
        cache.centroFestivosByConvenio[convenioId] = centro?.festivos ? safeParse(centro.festivos, []) : [];
      }
      if (conv.empresaId) {
        const empresa = db.prepare('SELECT ciudad FROM empresas WHERE id = ?').get(conv.empresaId) as any;
        if (empresa?.ciudad) cache.empresaCiudadByConvenio[convenioId] = empresa.ciudad;
      }
    } else {
      cache.centroFestivosByConvenio[convenioId] = [];
    }
  }
  if (usarFestivos) (cache.centroFestivosByConvenio[convenioId] || []).forEach(f => set.add(f));
  if (usarFestivosEmpresa) {
    const ciudad = cache.empresaCiudadByConvenio[convenioId];
    if (ciudad) (empresaFestivosByCiudad[ciudad] || []).forEach(f => set.add(f));
  }
  cache.festivosSkipByConvenio[convenioId] = set;
  return set;
}

const parseFechaLocal = (iso: string): Date | null => {
  const parts = iso.split('-').map(Number);
  if (parts.length < 3 || parts.some(p => Number.isNaN(p))) return null;
  return new Date(parts[0], parts[1] - 1, parts[2]);
};

// --- LÓGICA DE CIFRADO ---

let databaseHadKeyAtStartup = false;
let sessionKeyApplied = false;

// Función interna para comprobar el estado real del archivo
const checkFileLocked = (): boolean => {
  try {
    db.prepare('SELECT count(*) FROM sqlite_master').get();
    return false;
  } catch (error) {
    return true;
  }
};

// Guardamos si al arrancar el servidor el archivo estaba cifrado
databaseHadKeyAtStartup = checkFileLocked();

export const isDatabaseLocked = () => checkFileLocked();

// NUEVA FUNCIÓN: Nos dice si el archivo TIENE cifrado (aunque esté desbloqueado ahora)
export const isDatabaseEncrypted = () => {
  return databaseHadKeyAtStartup || sessionKeyApplied;
};

// Función para desbloquear al arrancar
export const unlockDatabase = (password: string): boolean => {
  try {
    unlockDB(password);
    return true
  } catch (error) {
    console.error("🔴 Error REAL al intentar desbloquear:", error);
    return false; // Contraseña incorrecta
  }
};

export const lockDatabase = (): boolean => {
  try {
    lockDB();
    return true
  } catch (error) {
    console.error("🔴 Error REAL al intentar bloquear:", error);
    return false; // Contraseña incorrecta
  }
};

// Función para cifrar o cambiar la contraseña (se usa en el Perfil)
export const encryptDatabase = (password: string) => {
  db.pragma(`cipher='sqlcipher'`);
  db.pragma(`legacy=4`);
  db.pragma(`page_size=4096`);
  db.pragma(`rekey='${password}'`);
  sessionKeyApplied = true; // <--- Marcamos que ahora tiene clave
};

// Función para eliminar el cifrado de la base de datos (se usa en el Perfil)
export const decryptDatabase = () => {
  db.pragma("rekey=''");
  sessionKeyApplied = false;
  databaseHadKeyAtStartup = false;
};

export const ProfesorDAO = {
  get: () => db.prepare('SELECT * FROM profesores LIMIT 1').get() as Profesor | undefined,
  create: (profesor: Profesor) => {
    const stmt = db.prepare(`
      INSERT INTO profesores (nombre, apellidos, nif, email, telefono)
      VALUES (?, ?, ?, ?, ?)
    `);
    const info = stmt.run(profesor.nombre, profesor.apellidos, profesor.nif, profesor.email, profesor.telefono);
    return info.lastInsertRowid;
  },
  update: (id: number, profesor: Profesor) => {
    const stmt = db.prepare(`
      UPDATE profesores SET 
        nombre = ?, apellidos = ?, nif = ?, email = ?, telefono = ?
      WHERE id = ?
    `);
    stmt.run(profesor.nombre, profesor.apellidos, profesor.nif, profesor.email, profesor.telefono, id);
  },
  updateConfigEmail: (id: number, config: Partial<Profesor>) => {
    const stmt = db.prepare(`
      UPDATE profesores SET 
        smtp_host = ?, smtp_port = ?, smtp_user = ?, smtp_pass = ?, smtp_secure = ?, send_delay_ms = ?
      WHERE id = ?
    `);
    stmt.run(config.smtp_host, config.smtp_port, config.smtp_user, config.smtp_pass, config.smtp_secure ? 1 : 0, config.send_delay_ms ?? 1500, id);
  },
};

export const ConfiguracionDAO = {
  getConfig: (profesorId: number, tipo: string): Record<string, string> => {
    const rows = db.prepare('SELECT clave, valor FROM configuracion WHERE profesorId = ? AND tipo = ?').all(profesorId, tipo) as { clave: string; valor: string }[];
    const result: Record<string, string> = {};
    for (const row of rows) {
      result[row.clave] = row.valor;
    }
    return result;
  },
  setConfig: (profesorId: number, tipo: string, data: Record<string, string | number | boolean | null | undefined>) => {
    const del = db.prepare('DELETE FROM configuracion WHERE profesorId = ? AND tipo = ?');
    const insert = db.prepare('INSERT INTO configuracion (profesorId, tipo, clave, valor) VALUES (?, ?, ?, ?)');
    const transaction = db.transaction(() => {
      del.run(profesorId, tipo);
      for (const [clave, valor] of Object.entries(data)) {
        if (valor !== undefined && valor !== null && valor !== '') {
          insert.run(profesorId, tipo, clave, typeof valor === 'boolean' ? (valor ? '1' : '0') : String(valor));
        }
      }
    });
    transaction();
  },
  upsertConfigKey: (profesorId: number, tipo: string, clave: string, valor: string) => {
    const existing = db.prepare('SELECT id FROM configuracion WHERE profesorId = ? AND tipo = ? AND clave = ?').get(profesorId, tipo, clave) as {
      id: number
    } | undefined;
    if (existing) {
      db.prepare('UPDATE configuracion SET valor = ? WHERE id = ?').run(valor, existing.id);
    } else {
      db.prepare('INSERT INTO configuracion (profesorId, tipo, clave, valor) VALUES (?, ?, ?, ?)').run(profesorId, tipo, clave, valor);
    }
  },
};

export const AceptacionUsoDAO = {
  getAceptado: (): boolean => {
    const existing = db.prepare('SELECT id FROM profesores LIMIT 1').get() as { id: number } | undefined;
    if (!existing) return false;
    const row = db.prepare(
      "SELECT valor FROM configuracion WHERE profesorId = ? AND tipo = 'app' AND clave = 'aceptacion_uso'"
    ).get(existing.id) as { valor: string } | undefined;
    return !!row;
  },
  setAceptado: (profesorId: number): void => {
    db.prepare(
      "INSERT OR REPLACE INTO configuracion (profesorId, tipo, clave, valor) VALUES (?, 'app', 'aceptacion_uso', datetime('now'))"
    ).run(profesorId);
  },
  crearProfesorSiNoExiste: (): number => {
    const existing = db.prepare('SELECT id FROM profesores LIMIT 1').get() as { id: number } | undefined;
    if (existing) return existing.id;
    const info = db.prepare(
      "INSERT INTO profesores (nombre, apellidos, nif, email, telefono) VALUES ('', '', '', '', '')"
    ).run();
    return info.lastInsertRowid as number;
  },
};

interface PaginacionFiltros {
  page: number;
  limit: number;
  [key: string]: any;
}

function buildPaginacion(baseSql: string, countSql: string, params: any[], filtros: PaginacionFiltros): { sql: string; countParams: any[]; total: number; page: number; limit: number } {
  const countParams = [...params];
  const total = (db.prepare(countSql).get(...countParams) as { total: number }).total;
  const page = Math.max(1, filtros.page || 1);
  const limit = Math.min(200, Math.max(1, filtros.limit || 50));
  const offset = (page - 1) * limit;
  const sql = `${baseSql} LIMIT ? OFFSET ?`;
  return { sql, countParams, total, page, limit };
}

interface PaginacionResultado<T> {
  data: T[];
  total: number;
  /** GF-119: todos los registros, sin filtros, para el «10 de 25». */
  totalSinFiltros?: number;
  page: number;
  limit: number;
  totalPages: number;
}

const contarTabla = (tabla: string): number =>
  (db.prepare(`SELECT count(*) AS n FROM ${tabla}`).get() as { n: number }).n;

export const HistoricoDAO = {
  logComunicacion(para: string, cc: string, cco: string, asunto: string, cuerpo: string, ficheros: string[]): void {
    db.prepare(
      "INSERT INTO historico_comunicaciones (para, cc, cco, asunto, cuerpo, ficheros_adjuntos) VALUES (?, ?, ?, ?, ?, ?)"
    ).run(para, cc, cco, asunto, cuerpo, JSON.stringify(ficheros));
  },

  logOperacionConvenio(tipo: string, convenioId?: number, referencia?: string): void {
    db.prepare(
      "INSERT INTO historico_operaciones_convenio (tipo_operacion, convenio_id, referencia) VALUES (?, ?, ?)"
    ).run(tipo, convenioId || null, referencia || null);
  },

  logOperacionRelacion(tipo: string, relacionId?: number, referencia?: string): void {
    db.prepare(
      "INSERT INTO historico_operaciones_relacion (tipo_operacion, relacion_id, referencia) VALUES (?, ?, ?)"
    ).run(tipo, relacionId || null, referencia || null);
  },

  logCambioEstado(tipoProceso: string, estadoOrigen: string, estadoDestino: string, entidadId?: number, referencia?: string): void {
    db.prepare(
      "INSERT INTO historico_cambios_estado (tipo_proceso, estado_origen, estado_destino, entidad_id, referencia) VALUES (?, ?, ?, ?, ?)"
    ).run(tipoProceso, estadoOrigen, estadoDestino, entidadId || null, referencia || null);
  },

  getEmailsContactados(): string[] {
    const rows = db.prepare("SELECT para, cc, cco FROM historico_comunicaciones").all() as { para: string; cc: string; cco: string }[];
    const emails = new Set<string>();
    for (const row of rows) {
      for (const field of [row.para, row.cc, row.cco]) {
        if (field) {
          field.split(',').map(e => e.trim().toLowerCase()).filter(Boolean).forEach(e => emails.add(e));
        }
      }
    }
    return [...emails];
  },

  getComunicaciones(filtros: PaginacionFiltros): PaginacionResultado<{
    id: number; para: string; cc: string; cco: string; fecha_hora: string;
    asunto: string; cuerpo: string; ficheros_adjuntos: string
  }> {
    const conditions: string[] = [];
    const params: any[] = [];

    if (filtros.destinatario) {
      conditions.push("(para LIKE ? OR cc LIKE ? OR cco LIKE ?)");
      const q = `%${filtros.destinatario}%`;
      params.push(q, q, q);
    }
    if (filtros.fechaDesde) {
      conditions.push("fecha_hora >= ?");
      params.push(filtros.fechaDesde);
    }
    if (filtros.fechaHasta) {
      conditions.push("fecha_hora <= ?");
      params.push(filtros.fechaHasta + ' 23:59:59');
    }
    if (filtros.correo) {
      conditions.push("(asunto LIKE ? OR cuerpo LIKE ? OR ficheros_adjuntos LIKE ?)");
      const q = `%${filtros.correo}%`;
      params.push(q, q, q);
    }
    if (filtros.tieneAdjuntos !== undefined && filtros.tieneAdjuntos !== '') {
      if (filtros.tieneAdjuntos === 'true' || filtros.tieneAdjuntos === true) {
        conditions.push("ficheros_adjuntos IS NOT NULL AND ficheros_adjuntos != '[]'");
      } else {
        conditions.push("(ficheros_adjuntos IS NULL OR ficheros_adjuntos = '[]')");
      }
    }

    const where = conditions.length > 0 ? ' WHERE ' + conditions.join(' AND ') : '';
    const baseSql = `SELECT * FROM historico_comunicaciones${where} ORDER BY fecha_hora DESC`;
    const countSql = `SELECT count(*) as total FROM historico_comunicaciones${where}`;
    const { sql, countParams, total, page, limit } = buildPaginacion(baseSql, countSql, params, filtros);
    const data = db.prepare(sql).all(...countParams, limit, (page - 1) * limit) as any[];
    return { data, total, page, limit, totalPages: Math.ceil(total / limit), totalSinFiltros: contarTabla('historico_comunicaciones') };
  },

  getOperacionesConvenio(filtros: PaginacionFiltros): PaginacionResultado<{
    id: number; tipo_operacion: string; fecha_hora: string; convenio_id: number; referencia: string
  }> {
    const conditions: string[] = [];
    const params: any[] = [];

    if (filtros.tipoOperacion) {
      conditions.push("tipo_operacion = ?");
      params.push(filtros.tipoOperacion);
    }
    if (filtros.fechaDesde) {
      conditions.push("fecha_hora >= ?");
      params.push(filtros.fechaDesde);
    }
    if (filtros.fechaHasta) {
      conditions.push("fecha_hora <= ?");
      params.push(filtros.fechaHasta + ' 23:59:59');
    }

    const where = conditions.length > 0 ? ' WHERE ' + conditions.join(' AND ') : '';
    const baseSql = `SELECT * FROM historico_operaciones_convenio${where} ORDER BY fecha_hora DESC`;
    const countSql = `SELECT count(*) as total FROM historico_operaciones_convenio${where}`;
    const { sql, countParams, total, page, limit } = buildPaginacion(baseSql, countSql, params, filtros);
    const data = db.prepare(sql).all(...countParams, limit, (page - 1) * limit) as any[];
    return { data, total, page, limit, totalPages: Math.ceil(total / limit), totalSinFiltros: contarTabla('historico_operaciones_convenio') };
  },

  getOperacionesRelacion(filtros: PaginacionFiltros): PaginacionResultado<{
    id: number; tipo_operacion: string; fecha_hora: string; relacion_id: number; referencia: string
  }> {
    const conditions: string[] = [];
    const params: any[] = [];

    if (filtros.tipoOperacion) {
      conditions.push("tipo_operacion = ?");
      params.push(filtros.tipoOperacion);
    }
    if (filtros.fechaDesde) {
      conditions.push("fecha_hora >= ?");
      params.push(filtros.fechaDesde);
    }
    if (filtros.fechaHasta) {
      conditions.push("fecha_hora <= ?");
      params.push(filtros.fechaHasta + ' 23:59:59');
    }

    const where = conditions.length > 0 ? ' WHERE ' + conditions.join(' AND ') : '';
    const baseSql = `SELECT * FROM historico_operaciones_relacion${where} ORDER BY fecha_hora DESC`;
    const countSql = `SELECT count(*) as total FROM historico_operaciones_relacion${where}`;
    const { sql, countParams, total, page, limit } = buildPaginacion(baseSql, countSql, params, filtros);
    const data = db.prepare(sql).all(...countParams, limit, (page - 1) * limit) as any[];
    return { data, total, page, limit, totalPages: Math.ceil(total / limit), totalSinFiltros: contarTabla('historico_operaciones_relacion') };
  },

  getCambiosEstado(filtros: PaginacionFiltros): PaginacionResultado<{
    id: number; tipo_proceso: string; fecha_hora: string;
    estado_origen: string; estado_destino: string; entidad_id: number; referencia: string
  }> {
    const conditions: string[] = [];
    const params: any[] = [];

    if (filtros.tipoProceso) {
      conditions.push("tipo_proceso = ?");
      params.push(filtros.tipoProceso);
    }
    if (filtros.fechaDesde) {
      conditions.push("fecha_hora >= ?");
      params.push(filtros.fechaDesde);
    }
    if (filtros.fechaHasta) {
      conditions.push("fecha_hora <= ?");
      params.push(filtros.fechaHasta + ' 23:59:59');
    }

    const where = conditions.length > 0 ? ' WHERE ' + conditions.join(' AND ') : '';
    const baseSql = `SELECT * FROM historico_cambios_estado${where} ORDER BY fecha_hora DESC`;
    const countSql = `SELECT count(*) as total FROM historico_cambios_estado${where}`;
    const { sql, countParams, total, page, limit } = buildPaginacion(baseSql, countSql, params, filtros);
    const data = db.prepare(sql).all(...countParams, limit, (page - 1) * limit) as any[];
    return { data, total, page, limit, totalPages: Math.ceil(total / limit), totalSinFiltros: contarTabla('historico_cambios_estado') };
  },

  getAnulacionesFFE(filtros: PaginacionFiltros): PaginacionResultado<AnulacionFFE> {
    const conditions: string[] = [];
    const params: any[] = [];

    if (filtros.alumnoId) {
      conditions.push("alumno_id = ?");
      params.push(filtros.alumnoId);
    }
    if (filtros.texto) {
      conditions.push("(nombre_alumno LIKE ? OR apellidos_alumno LIKE ? OR dni_alumno LIKE ? OR empresa LIKE ? OR tutor LIKE ? OR motivo LIKE ?)");
      const q = `%${filtros.texto}%`;
      params.push(q, q, q, q, q, q);
    }
    if (filtros.fechaDesde) {
      conditions.push("fecha_anulacion >= ?");
      params.push(filtros.fechaDesde);
    }
    if (filtros.fechaHasta) {
      conditions.push("fecha_anulacion <= ?");
      params.push(filtros.fechaHasta);
    }

    const where = conditions.length > 0 ? ' WHERE ' + conditions.join(' AND ') : '';
    const baseSql = `SELECT * FROM historico_anulaciones_ffe${where} ORDER BY fecha_anulacion DESC, id DESC`;
    const countSql = `SELECT count(*) as total FROM historico_anulaciones_ffe${where}`;
    const { sql, countParams, total, page, limit } = buildPaginacion(baseSql, countSql, params, filtros);
    const data = db.prepare(sql).all(...countParams, limit, (page - 1) * limit) as any[];
    return { data: data.map(mapAnulacionRow), total, page, limit, totalPages: Math.ceil(total / limit), totalSinFiltros: contarTabla('historico_anulaciones_ffe') };
  },

  countAnulacionesPorAlumno(alumnoIds: number[]): Record<number, number> {
    if (!alumnoIds.length) return {};
    const placeholders = alumnoIds.map(() => '?').join(',');
    const rows = db.prepare(
      `SELECT alumno_id, count(*) as total FROM historico_anulaciones_ffe WHERE alumno_id IN (${placeholders}) GROUP BY alumno_id`
    ).all(...alumnoIds) as { alumno_id: number; total: number }[];
    const counts: Record<number, number> = {};
    for (const row of rows) counts[row.alumno_id] = row.total;
    return counts;
  },
};

export const CentroDAO = {
  getAllByProfesor: (profesorId: number) => (db.prepare('SELECT * FROM centros_educativos WHERE profesorId = ?').all(profesorId) as any[]).map(c => ({
    ...c,
    codigoCentro: c.codigo_centro,
    // safeParse y no JSON.parse: si la columna `festivos` esta corrupta, esto
    // no debe dejar al profesor sin lista de centros ni sin su calendario.
    festivos: safeParse(c.festivos, [])
  })) as CentroEducativo[],
  getById: (id: number) => {
    const c = db.prepare('SELECT * FROM centros_educativos WHERE id = ?').get(id) as any;
    if (!c) return undefined;
    return {
      ...c,
      codigoCentro: c.codigo_centro,
      festivos: safeParse(c.festivos, [])
    } as CentroEducativo;
  },
  create: (centro: CentroEducativo) => {
    const stmt = db.prepare(`
      INSERT INTO centros_educativos (profesorId, nombre, ciudad, telefono, email, codigo_centro, festivos)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    const info = stmt.run(centro.profesorId, centro.nombre, centro.ciudad, centro.telefono, centro.email, centro.codigoCentro || null, JSON.stringify(centro.festivos || []));
    return info.lastInsertRowid;
  },
  update: (id: number, centro: CentroEducativo) => {
    const stmt = db.prepare(`
      UPDATE centros_educativos SET 
        nombre = ?, ciudad = ?, telefono = ?, email = ?, codigo_centro = ?, festivos = ?
      WHERE id = ?
    `);
    stmt.run(centro.nombre, centro.ciudad, centro.telefono, centro.email, centro.codigoCentro || null, JSON.stringify(centro.festivos || []), id);
  },
  delete: (id: number) => db.prepare('DELETE FROM centros_educativos WHERE id = ?').run(id)
};

export const DetalleAcademicoDAO = {
  getAll: () => (db.prepare(`
    SELECT d.*, c.nombre as centroNombre 
    FROM detalles_academicos d 
    JOIN centros_educativos c ON d.centroId = c.id
  `).all() as any[]).map(d => ({
    ...d,
    resultadosAprendizaje: d.resultadosAprendizaje ? JSON.parse(d.resultadosAprendizaje) : [],
    tutorias: d.tutorias ? JSON.parse(d.tutorias) : []
  })),
  getAllByCentro: (centroId: number) => (db.prepare('SELECT * FROM detalles_academicos WHERE centroId = ?').all(centroId) as any[]).map(d => ({
    ...d,
    resultadosAprendizaje: d.resultadosAprendizaje ? JSON.parse(d.resultadosAprendizaje) : [],
    tutorias: d.tutorias ? JSON.parse(d.tutorias) : []
  })),
  getById: (id: number) => {
    const d = db.prepare('SELECT * FROM detalles_academicos WHERE id = ?').get(id) as any;
    if (!d) return undefined;
    return {
      ...d,
      resultadosAprendizaje: d.resultadosAprendizaje ? JSON.parse(d.resultadosAprendizaje) : [],
      tutorias: d.tutorias ? JSON.parse(d.tutorias) : []
    } as DetalleAcademico;
  },
  create: (detalle: DetalleAcademico) => {
    const stmt = db.prepare(`
      INSERT INTO detalles_academicos (centroId, ciclo, codigo, nivel, grado, regimen, codigoGrupo, nombreCorto, resultadosAprendizaje, tutorias)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const info = stmt.run(detalle.centroId, detalle.ciclo, detalle.codigo, detalle.nivel, detalle.grado, detalle.regimen, detalle.codigoGrupo, detalle.nombreCorto || null, JSON.stringify(detalle.resultadosAprendizaje || []), JSON.stringify(detalle.tutorias || []));
    return info.lastInsertRowid;
  },
  update: (id: number, detalle: DetalleAcademico) => {
    const stmt = db.prepare(`
      UPDATE detalles_academicos SET 
        ciclo = ?, codigo = ?, nivel = ?, grado = ?, regimen = ?, codigoGrupo = ?, nombreCorto = ?, resultadosAprendizaje = ?, tutorias = ?
      WHERE id = ?
    `);
    stmt.run(detalle.ciclo, detalle.codigo, detalle.nivel, detalle.grado, detalle.regimen, detalle.codigoGrupo, detalle.nombreCorto || null, JSON.stringify(detalle.resultadosAprendizaje || []), JSON.stringify(detalle.tutorias || []), id);
  },
  /**
   * Sustituir solo los RA, dejando el resto del ciclo como estaba.
   *
   * `update` reescribe todas las columnas del ciclo, asi que un guardado que
   * mande solo la lista de RA vaciaria el nombre, el codigo y las tutorias: las
   * columnas obligatorias recibirian `undefined` y las que no, un null. Los RA
   * se editan en su propia pantalla, y desde ahi no se conoce el resto del
   * ciclo, asi que se escribe una columna y no la fila entera.
   */
  updateResultados: (id: number, resultadosAprendizaje: ResultadoAprendizaje[]) => {
    return db.prepare('UPDATE detalles_academicos SET resultadosAprendizaje = ? WHERE id = ?')
      .run(JSON.stringify(resultadosAprendizaje || []), id).changes;
  },
  delete: (id: number) => db.prepare('DELETE FROM detalles_academicos WHERE id = ?').run(id)
};

/**
 * Los festivos son datos del curso, no ajustes permanentes: al empezar un
 * curso nuevo hay que reaplicarlos, porque los del curso anterior ya no valen.
 * Se limpian los dos origenes:
 *
 *   - `configuracion.tipo = 'festivos_empresa'`, indexados por ciudad.
 *   - `centros_educativos.festivos`, los del centro de trabajo.
 *
 * Se vacia solo la lista de festivos del centro: la fila se conserva, con su
 * nombre, codigo y datos de contacto, porque eso no es del curso anterior.
 */
const limpiarFestivos = () => {
  db.prepare('DELETE FROM configuracion WHERE tipo = ?').run('festivos_empresa');
  db.prepare("UPDATE centros_educativos SET festivos = '[]'").run();
};

/**
 * GF-92: las tareas son del curso. Con el curso se van sus alumnos, relaciones
 * e intereses, y las tareas se quedaban sin alumnos y, las automaticas,
 * apuntando a matches y relaciones que ya no existen. Se borran todas, con sus
 * avisos, subtareas y asociaciones (igual que `TareasDAO.borrar`, sin fiarse
 * del ON DELETE CASCADE).
 */
const borrarTareas = () => {
  db.prepare('DELETE FROM avisos WHERE tarea_id IS NOT NULL').run();
  db.prepare('DELETE FROM tarea_relaciones').run();
  db.prepare('DELETE FROM tarea_subtareas').run();
  db.prepare('DELETE FROM tarea_alumnos').run();
  db.prepare('DELETE FROM tarea_empresas').run();
  db.prepare('DELETE FROM tareas').run();
};

export const CursoDAO = {
  getAll: () => db.prepare('SELECT * FROM cursos').all() as Curso[],
  getById: (id: number) => db.prepare('SELECT * FROM cursos WHERE id = ?').get(id) as Curso | undefined,
  create: (curso: Curso) => {
    const stmt = db.prepare('INSERT INTO cursos (descripcion, fechaInicio, fechaFin) VALUES (?, ?, ?)');
    const info = stmt.run(curso.descripcion, curso.fechaInicio, curso.fechaFin);
    return info.lastInsertRowid;
  },
  update: (id: number, curso: Curso) => {
    const stmt = db.prepare('UPDATE cursos SET descripcion = ?, fechaInicio = ?, fechaFin = ? WHERE id = ?');
    stmt.run(curso.descripcion, curso.fechaInicio, curso.fechaFin, id);
  },
  delete: (id: number) => {
    const delRelaciones = db.prepare('DELETE FROM relaciones WHERE convenioId IN (SELECT id FROM convenios WHERE cursoId = ?)');
    const delAlumnos = db.prepare('DELETE FROM alumnos WHERE cursoId = ?');
    const delCurso = db.prepare('DELETE FROM cursos WHERE id = ?');
    db.transaction(() => {
      delRelaciones.run(id);
      delAlumnos.run(id);
      limpiarFestivos();
      borrarTareas();
      delCurso.run(id);
    })();
  },
  /**
   * Sustituye todos los cursos por uno nuevo en una sola transaccion.
   *
   * Es lo que permite que el formulario de nuevo curso se pueda cancelar sin
   * perdida: el borrado ocurre aqui, al guardar, y si algo falla se deshace
   * entero. Antes se borraba al abrir el formulario, de modo que cancelar
   * dejaba la aplicacion sin curso y con los alumnos ya perdidos.
   *
   * Comparte `limpiarFestivos` y `borrarTareas` con `delete`: las dos rutas
   * dejan la aplicacion lista para el curso nuevo, con los festivos por
   * reaplicar y sin las tareas del anterior.
   */
  replaceAll: (curso: Curso) => {
    const delRelaciones = db.prepare(
      'DELETE FROM relaciones WHERE convenioId IN (SELECT id FROM convenios WHERE cursoId IN (SELECT id FROM cursos))'
    );
    const delAlumnos = db.prepare('DELETE FROM alumnos WHERE cursoId IN (SELECT id FROM cursos)');
    const delCurso = db.prepare('DELETE FROM cursos');
    const insCurso = db.prepare('INSERT INTO cursos (descripcion, fechaInicio, fechaFin) VALUES (?, ?, ?)');
    return db.transaction(() => {
      delRelaciones.run();
      delAlumnos.run();
      limpiarFestivos();
      borrarTareas();
      delCurso.run();
      return insCurso.run(curso.descripcion, curso.fechaInicio, curso.fechaFin).lastInsertRowid;
    })();
  },
};

/**
 * GF-123: carnet y coche como 0/1. Sin carnet no hay coche: el coche solo se
 * guarda si tiene carnet.
 */
const siNo = (v: unknown) => (v === true || v === 1 || v === '1' || v === 'true' ? 1 : 0);
const carnetYCoche = (a: Pick<Alumno, 'carnetConducir' | 'coche'>): [number, number] => {
  const carnet = siNo(a.carnetConducir);
  return [carnet, carnet ? siNo(a.coche) : 0];
};
/**
 * Al editar, lo que no llega (otra pantalla que no envia estos campos) se
 * queda como estaba: [carnet, carnet (para decidir el coche), coche], con
 * null donde no llega.
 */
const carnetYCocheParcial = (a: Pick<Alumno, 'carnetConducir' | 'coche'>): [number | null, number | null, number | null] => {
  const carnet = a.carnetConducir === undefined ? null : siNo(a.carnetConducir);
  const coche = a.coche === undefined ? null : siNo(a.coche);
  return [carnet, carnet, coche];
};

export const AlumnoDAO = {
  getAll: (cursoId?: number, detalleAcademicoId?: number) => {
    const subqueries = `
      (SELECT COUNT(*) FROM intereses i WHERE i.alumnoId = a.id AND i.interesado = 'alumno') as cvEnvioCount,
      (SELECT COUNT(*) FROM intereses i WHERE i.alumnoId = a.id AND i.interesado = 'empresa') as empresasInteresadasCount,
      EXISTS(
        SELECT 1 FROM intereses i1
        JOIN intereses i2 ON i1.alumnoId = i2.alumnoId AND i1.empresaId = i2.empresaId
        WHERE i1.alumnoId = a.id AND i1.interesado = 'alumno' AND i2.interesado = 'empresa'
      ) as tieneMatch,
      CASE WHEN
        COALESCE(TRIM(a.apellidos), '') = '' OR
        COALESCE(TRIM(a.dni), '') = '' OR
        COALESCE(TRIM(a.numSS), '') = '' OR
        COALESCE(TRIM(a.tlfn), '') = '' OR
        COALESCE(TRIM(a.fechaNacimiento), '') = '' OR
        COALESCE(TRIM(a.emailEduca), '') = '' OR
        COALESCE(TRIM(a.emailPersonal), '') = '' OR
        a.totalHorasFFE IS NULL OR a.totalHorasFFE = 0
      THEN 1 ELSE 0 END AS alumnoIncompleto
    `;
    const base = `SELECT a.*, ${subqueries} FROM alumnos a`;
    if (cursoId && detalleAcademicoId) return db.prepare(`${base} WHERE a.cursoId = ? AND a.detalleAcademicoId = ?`).all(cursoId, detalleAcademicoId) as Alumno[];
    if (cursoId) return db.prepare(`${base} WHERE a.cursoId = ?`).all(cursoId) as Alumno[];
    if (detalleAcademicoId) return db.prepare(`${base} WHERE a.detalleAcademicoId = ?`).all(detalleAcademicoId) as Alumno[];
    return db.prepare(base).all() as Alumno[];
  },
  getById: (id: number) => db.prepare('SELECT * FROM alumnos WHERE id = ?').get(id) as Alumno,
  getByRelacionId: (id: number) => db.prepare('SELECT * FROM alumnos WHERE relacionId = ?').get(id) as Alumno[],
  create: (alumno: Alumno) => {
    const stmt = db.prepare('INSERT INTO alumnos (nombre, apellidos, dni, numSS, tlfn, emailEduca, emailPersonal, fechaNacimiento, cursoId, detalleAcademicoId, totalHorasFFE, fechaInicio, fechaFin, estadoPlanFormativo, estadoSeguimiento, estadoValoracion, comentario, carnetConducir, coche) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
    const info = stmt.run(alumno.nombre, alumno.apellidos, alumno.dni, alumno.numSS, alumno.tlfn, alumno.emailEduca, alumno.emailPersonal, alumno.fechaNacimiento, alumno.cursoId, alumno.detalleAcademicoId || null, alumno.totalHorasFFE, alumno.fechaInicio, alumno.fechaFin, alumno.estadoPlanFormativo || 'PENDIENTE_ENVIAR_ESTUDIANTE', alumno.estadoSeguimiento || 'PENDIENTE', alumno.estadoValoracion || 'PENDIENTE', alumno.comentario?.trim() || null, ...carnetYCoche(alumno));
    return info.lastInsertRowid;
  },
  update: (id: number, alumno: Alumno) => {
    const stmt = db.prepare('UPDATE alumnos SET nombre = ?, apellidos = ?, dni = ?, numSS = ?, tlfn = ?, emailEduca = ?, emailPersonal = ?, fechaNacimiento = ?, cursoId = ?, detalleAcademicoId = ?, totalHorasFFE = ?, fechaInicio = ?, fechaFin = ?, estadoPlanFormativo = ?, estadoSeguimiento = ?, estadoValoracion = ?, comentario = ?, carnetConducir = COALESCE(?, carnetConducir), coche = CASE WHEN COALESCE(?, carnetConducir) = 0 THEN 0 ELSE COALESCE(?, coche) END WHERE id = ?');
    stmt.run(alumno.nombre, alumno.apellidos, alumno.dni, alumno.numSS, alumno.tlfn, alumno.emailEduca, alumno.emailPersonal, alumno.fechaNacimiento, alumno.cursoId, alumno.detalleAcademicoId || null, alumno.totalHorasFFE, alumno.fechaInicio, alumno.fechaFin, alumno.estadoPlanFormativo, alumno.estadoSeguimiento, alumno.estadoValoracion, alumno.comentario?.trim() || null, ...carnetYCocheParcial(alumno), id);
  },
  updateEstadoPlanFormativo: (id: number, estadoPlanFormativo: PlanFormativoEstado) => {
    const stmt = db.prepare('UPDATE alumnos SET estadoPlanFormativo = ? WHERE id = ?');
    stmt.run(estadoPlanFormativo, id);
  },
  updateEstadoSeguimiento: (id: number, estadoSeguimiento: SeguimientoEstado) => {
    const stmt = db.prepare('UPDATE alumnos SET estadoSeguimiento = ? WHERE id = ?');
    stmt.run(estadoSeguimiento, id);
  },
  updateEstadoValoracion: (id: number, estadoValoracion: ValoracionEstado) => {
    const stmt = db.prepare('UPDATE alumnos SET estadoValoracion = ? WHERE id = ?');
    stmt.run(estadoValoracion, id);
  },
  linkDetalle: (alumnoId: number, detalleId: number | null) => {
    db.prepare('UPDATE alumnos SET detalleAcademicoId = ? WHERE id = ?').run(detalleId, alumnoId);
  },
  delete: (id: number) => db.prepare('DELETE FROM alumnos WHERE id = ?').run(id),
  updateCV: (id: number, cvPath: string | null) => db.prepare('UPDATE alumnos SET cvPath = ? WHERE id = ?').run(cvPath, id),
  findByDNIEmailPhone: (dni: string, emailEduca: string, emailPersonal: string, tlfn: string, excludeId?: number) => {
    const stmt = db.prepare(`
      SELECT id, nombre, apellidos, dni, emailEduca, emailPersonal, tlfn FROM alumnos
      WHERE (dni = ? OR emailEduca = ? OR emailPersonal = ? OR tlfn = ?)
      ${excludeId ? 'AND id != ?' : ''}
    `);
    const params = [dni, emailEduca, emailPersonal, tlfn];
    if (excludeId) params.push(String(excludeId));
    return stmt.all(...params) as { id: number; nombre: string; apellidos: string; dni: string; emailEduca: string; emailPersonal: string; tlfn: string }[];
  }
};

export const EmailContactsDAO = {
  getAll: () => {
    const empresas = db.prepare('SELECT id, nombre, email FROM empresas').all() as { id: number; nombre: string; email: string }[];
    const tutores = db.prepare(`
      SELECT t.id, t.nombre, t.apellidos, t.email, e.nombre as empresaNombre
      FROM empresa_tutores t JOIN empresas e ON e.id = t.empresaId
    `).all() as { id: number; nombre: string; apellidos: string; email: string; empresaNombre: string }[];
    const alumnos = db.prepare('SELECT id, nombre, apellidos, emailEduca, emailPersonal FROM alumnos').all() as { id: number; nombre: string; apellidos: string; emailEduca: string; emailPersonal: string }[];
    const contactos = db.prepare('SELECT id, nombre, email, telefono FROM contactos ORDER BY nombre ASC').all() as Contacto[];
    const grupos = GrupoContactoDAO.getAllConMiembros();
    return { empresas, tutores, alumnos, contactos, grupos };
  },
};

/** Tipos de adenda (GF-101), por titulo. */
export const AdendaDAO = {
  getAll: (): Adenda[] => db.prepare('SELECT id, titulo, texto FROM adendas ORDER BY titulo COLLATE NOCASE, id').all() as Adenda[],
  getById: (id: number): Adenda | undefined => db.prepare('SELECT id, titulo, texto FROM adendas WHERE id = ?').get(id) as Adenda | undefined,
  create: (a: Adenda): number => Number(db.prepare('INSERT INTO adendas (titulo, texto) VALUES (?, ?)').run(a.titulo, a.texto).lastInsertRowid),
  update: (id: number, a: Adenda): boolean => db.prepare('UPDATE adendas SET titulo = ?, texto = ? WHERE id = ?').run(a.titulo, a.texto, id).changes > 0,
  delete: (id: number): boolean => db.prepare('DELETE FROM adendas WHERE id = ?').run(id).changes > 0,
};

export const ContactoDAO = {
  getAll: (): Contacto[] => {
    return db.prepare('SELECT * FROM contactos ORDER BY nombre ASC').all() as Contacto[];
  },
  getById: (id: number): Contacto | undefined => {
    return db.prepare('SELECT * FROM contactos WHERE id = ?').get(id) as Contacto | undefined;
  },
  create: (data: Omit<Contacto, 'id'>) => {
    const stmt = db.prepare('INSERT INTO contactos (nombre, email, telefono) VALUES (?, ?, ?)');
    const info = stmt.run(data.nombre, data.email, data.telefono);
    return info.lastInsertRowid;
  },
  update: (id: number, data: Partial<Contacto>) => {
    const fields: string[] = [];
    const params: any[] = [];
    for (const [key, value] of Object.entries(data)) {
      if (key === 'id') continue;
      fields.push(`${key} = ?`);
      params.push(value);
    }
    if (fields.length === 0) return;
    params.push(id);
    db.prepare(`UPDATE contactos SET ${fields.join(', ')} WHERE id = ?`).run(...params);
  },
  delete: (id: number) => {
    db.prepare('DELETE FROM contactos WHERE id = ?').run(id);
  },
};

export const GrupoContactoDAO = {
  getAll: (): GrupoContacto[] => {
    // Los fijos (GF-96) primero.
    return db.prepare('SELECT * FROM grupos_contactos ORDER BY sistema IS NULL, nombre ASC').all() as GrupoContacto[];
  },
  getById: (id: number): GrupoContacto | undefined => {
    return db.prepare('SELECT * FROM grupos_contactos WHERE id = ?').get(id) as GrupoContacto | undefined;
  },
  resolveMiembros: (grupoId: number): GrupoMiembroResolved[] => {
    const miembros = db.prepare('SELECT * FROM grupo_miembros WHERE grupoId = ?').all(grupoId) as GrupoMiembro[];
    const resolved: GrupoMiembroResolved[] = [];
    for (const m of miembros) {
      let nombre = '';
      let email = '';
      if (m.tipoOrigen === 'contacto') {
        const c = db.prepare('SELECT nombre, email FROM contactos WHERE id = ?').get(m.origenId) as { nombre: string; email: string } | undefined;
        if (c) { nombre = c.nombre; email = c.email; }
      } else if (m.tipoOrigen === 'empresa') {
        const e = db.prepare('SELECT nombre, email FROM empresas WHERE id = ?').get(m.origenId) as { nombre: string; email: string } | undefined;
        if (e) { nombre = e.nombre; email = e.email; }
      } else if (m.tipoOrigen === 'estudiante') {
        const a = db.prepare('SELECT nombre, apellidos, emailEduca, emailPersonal FROM alumnos WHERE id = ?').get(m.origenId) as { nombre: string; apellidos: string; emailEduca: string; emailPersonal: string } | undefined;
        if (a) { nombre = `${a.nombre} ${a.apellidos}`; email = a.emailEduca || a.emailPersonal || ''; }
      } else if (m.tipoOrigen === 'tutor') {
        const t = db.prepare('SELECT nombre, apellidos, email FROM empresa_tutores WHERE id = ?').get(m.origenId) as { nombre: string; apellidos: string; email: string } | undefined;
        if (t) { nombre = `${t.nombre} ${t.apellidos}`; email = t.email; }
      }
      if (email) {
        resolved.push({ ...m, nombre, email });
      }
    }
    return resolved;
  },
  getAllConMiembros: (): GrupoContacto[] => {
    const grupos = GrupoContactoDAO.getAll();
    for (const g of grupos) {
      g.miembros = GrupoContactoDAO.resolveMiembros(g.id);
    }
    return grupos;
  },
  create: (data: { nombre: string; miembros: Array<{ tipoOrigen: string; origenId: number }> }) => {
    const stmt = db.prepare('INSERT INTO grupos_contactos (nombre) VALUES (?)');
    const info = stmt.run(data.nombre);
    const grupoId = info.lastInsertRowid;
    const insertMiembro = db.prepare('INSERT INTO grupo_miembros (grupoId, tipoOrigen, origenId) VALUES (?, ?, ?)');
    for (const m of data.miembros) {
      insertMiembro.run(grupoId, m.tipoOrigen, m.origenId);
    }
    return grupoId;
  },
  update: (id: number, data: { nombre?: string; miembros?: Array<{ tipoOrigen: string; origenId: number }> }) => {
    if (data.nombre !== undefined) {
      // Los fijos conservan su nombre.
      db.prepare('UPDATE grupos_contactos SET nombre = ? WHERE id = ? AND sistema IS NULL').run(data.nombre, id);
    }
    if (data.miembros !== undefined) {
      db.prepare('DELETE FROM grupo_miembros WHERE grupoId = ?').run(id);
      const insertMiembro = db.prepare('INSERT INTO grupo_miembros (grupoId, tipoOrigen, origenId) VALUES (?, ?, ?)');
      for (const m of data.miembros) {
        insertMiembro.run(id, m.tipoOrigen, m.origenId);
      }
    }
  },
  delete: (id: number) => {
    db.prepare('DELETE FROM grupo_miembros WHERE grupoId = ?').run(id);
    db.prepare('DELETE FROM grupos_contactos WHERE id = ?').run(id);
  },
};

export const EmpresaDAO = {
  getAll: () => db.prepare(`
    SELECT e.*,
      CASE WHEN EXISTS (
        SELECT 1 FROM empresa_tutores t
        WHERE t.empresaId = e.id AND (
          TRIM(t.apellidos) = '' OR
          TRIM(t.nif) = '' OR
          TRIM(t.email) = '' OR
          TRIM(t.tlfn) = ''
        )
      ) THEN 1 ELSE 0 END AS tutoresIncompletos,
      CASE WHEN
        COALESCE(TRIM(e.cif), '') = '' OR
        COALESCE(TRIM(e.direccion), '') = '' OR
        COALESCE(TRIM(e.comunidad), '') = '' OR
        COALESCE(TRIM(e.provincia), '') = '' OR
        COALESCE(TRIM(e.ciudad), '') = '' OR
        COALESCE(TRIM(e.tlfn), '') = '' OR
        COALESCE(TRIM(e.email), '') = ''
      THEN 1 ELSE 0 END AS empresaIncompleta
    FROM empresas e
  `).all() as Empresa[],
  getById: (id: number) => db.prepare('SELECT * FROM empresas WHERE id = ?').get(id) as Empresa,
  // El CIF no es obligatorio (empresas contactadas de las que aun no se tiene):
  // sin CIF no hay nada con lo que comparar, y dos empresas sin CIF no son la
  // misma empresa.
  getByCif: (cif: string | null | undefined): Empresa | undefined => {
    if (!cif?.trim()) return undefined;
    return db.prepare("SELECT * FROM empresas WHERE LOWER(TRIM(cif)) = LOWER(TRIM(?))").get(cif) as Empresa | undefined;
  },
  create: (empresa: Empresa) => {
    const stmt = db.prepare('INSERT INTO empresas (nombre, direccion, ciudad, cif, email, tlfn, comentarios, personaContacto, comunidad, provincia) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
    const info = stmt.run(empresa.nombre, empresa.direccion, empresa.ciudad, (empresa.cif ?? '').trim(), empresa.email, empresa.tlfn, empresa.comentarios ?? null, empresa.personaContacto ?? null, empresa.comunidad ?? null, empresa.provincia ?? null);
    return info.lastInsertRowid;
  },
  update: (id: number, empresa: Empresa) => {
    const stmt = db.prepare('UPDATE empresas SET nombre = ?, direccion = ?, ciudad = ?, cif = ?, email = ?, tlfn = ?, comentarios = ?, personaContacto = ?, comunidad = ?, provincia = ? WHERE id = ?');
    stmt.run(empresa.nombre, empresa.direccion, empresa.ciudad, (empresa.cif ?? '').trim(), empresa.email, empresa.tlfn, empresa.comentarios ?? null, empresa.personaContacto ?? null, empresa.comunidad ?? null, empresa.provincia ?? null, id);
  },
  delete: (id: number) => db.prepare('DELETE FROM empresas WHERE id = ?').run(id),
  getLocalidadesConRelaciones: (): string[] => {
    const rows = db.prepare(`
      SELECT DISTINCT e.ciudad FROM empresas e
      JOIN convenios c ON e.id = c.empresaId
      JOIN relaciones r ON c.id = r.convenioId
      JOIN alumnos a ON a.relacionId = r.id
      WHERE e.ciudad IS NOT NULL AND e.ciudad != ''
      ORDER BY e.ciudad
    `).all() as { ciudad: string }[];
    return rows.map(r => r.ciudad);
  }
};

export const EmpresaFestivosDAO = {
  getAll: (profesorId: number): Record<string, string[]> => {
    const rows = db.prepare('SELECT clave, valor FROM configuracion WHERE profesorId = ? AND tipo = ?').all(profesorId, 'festivos_empresa') as { clave: string; valor: string }[];
    const result: Record<string, string[]> = {};
    for (const row of rows) {
      result[row.clave] = safeParse(row.valor, []);
    }
    return result;
  },
  getByCiudad: (profesorId: number, ciudad: string): string[] => {
    const row = db.prepare('SELECT valor FROM configuracion WHERE profesorId = ? AND tipo = ? AND clave = ?').get(profesorId, 'festivos_empresa', ciudad) as { valor: string } | undefined;
    return row ? safeParse(row.valor, []) : [];
  },
  setByCiudad: (profesorId: number, ciudad: string, festivos: string[]) => {
    const existing = db.prepare('SELECT id FROM configuracion WHERE profesorId = ? AND tipo = ? AND clave = ?').get(profesorId, 'festivos_empresa', ciudad) as any;
    if (existing) {
      db.prepare('UPDATE configuracion SET valor = ? WHERE id = ?').run(JSON.stringify(festivos), existing.id);
    } else {
      db.prepare('INSERT INTO configuracion (profesorId, tipo, clave, valor) VALUES (?, ?, ?, ?)').run(profesorId, 'festivos_empresa', ciudad, JSON.stringify(festivos));
    }
  },
  deleteByCiudad: (profesorId: number, ciudad: string) => {
    db.prepare('DELETE FROM configuracion WHERE profesorId = ? AND tipo = ? AND clave = ?').run(profesorId, 'festivos_empresa', ciudad);
  },
};

/**
 * Desvio de cada alumno respecto a los dias no lectivos que hereda.
 *
 * Se guarda solo la diferencia, no la lista completa: `QUITAR` para un festivo
 * heredado al que el alumno asiste y `ANADIR` para un dia en el que no asiste
 * aunque no sea festivo. Asi los cambios del profesor en el centro llegan a
 * todos los alumnos sin reescribir sus filas.
 *
 * Ver `src/lib/festivosAlumno.ts` para el algebra de aplicar el desvio.
 */
export const AlumnoFestivosDAO = {
  getByAlumno: (alumnoId: number): FestivoPersonalizado[] => {
    const rows = db.prepare(
      'SELECT fecha, tipo FROM alumnos_festivos_personalizados WHERE alumnoId = ? ORDER BY fecha'
    ).all(alumnoId) as { fecha: string; tipo: string }[];
    return rows.map(r => ({ fecha: r.fecha, tipo: r.tipo as TipoFestivoPersonalizado }));
  },

  /**
   * El desvio de varios alumnos en una sola consulta.
   *
   * Los llamantes recorren listas de alumnos enteros (un panel, un recálculo, un
   * documento); preguntar uno a uno sería una consulta por alumno. Los que no
   * tienen ninguna fila no aparecen en el `Map`, que es lo mismo que no tener
   * ninguna preferencia.
   */
  getMapByAlumnos: (alumnoIds: number[]): Map<number, FestivoPersonalizado[]> => {
    const mapa = new Map<number, FestivoPersonalizado[]>();
    if (alumnoIds.length === 0) return mapa;
    // Los ids vienen del codigo, no de entrada del usuario, y aun asi se
    // validan porque un id invalido haria que la consulta se trunque en
    // silencio. better-sqlite3 no admite secuencias de este tamano.
    const marcadores = alumnoIds.map(() => '?').join(',');
    const rows = db.prepare(
      `SELECT alumnoId, fecha, tipo FROM alumnos_festivos_personalizados
        WHERE alumnoId IN (${marcadores}) ORDER BY alumnoId, fecha`
    ).all(...alumnoIds) as { alumnoId: number; fecha: string; tipo: string }[];
    for (const r of rows) {
      const lista = mapa.get(r.alumnoId) ?? [];
      lista.push({ fecha: r.fecha, tipo: r.tipo as TipoFestivoPersonalizado });
      mapa.set(r.alumnoId, lista);
    }
    return mapa;
  },

  /**
   * Sustituye por completo el desvio de un alumno.
   *
   * Borra e inserta en una transaccion en lugar de hacer un diff: la lista es de
   * unos pocos dias y asi no puede quedar medio desvio aplicado si algo falla a
   * mitad.
   */
  setForAlumno: (alumnoId: number, personalizados: FestivoPersonalizado[]) => {
    db.transaction(() => {
      db.prepare('DELETE FROM alumnos_festivos_personalizados WHERE alumnoId = ?').run(alumnoId);
      if (personalizados.length === 0) return;
      const stmt = db.prepare(
        'INSERT INTO alumnos_festivos_personalizados (alumnoId, fecha, tipo) VALUES (?, ?, ?)'
      );
      for (const p of personalizados) {
        stmt.run(alumnoId, p.fecha, p.tipo);
      }
    })();
  },

  /** Desvios de varios alumnos a la vez, para el guardado de una relacion. */
  setForAlumnos: (personalizadosPorAlumno: Map<number, FestivoPersonalizado[]>) => {
    if (personalizadosPorAlumno.size === 0) return;
    db.transaction(() => {
      const borrar = db.prepare('DELETE FROM alumnos_festivos_personalizados WHERE alumnoId = ?');
      const insertar = db.prepare(
        'INSERT INTO alumnos_festivos_personalizados (alumnoId, fecha, tipo) VALUES (?, ?, ?)'
      );
      for (const [alumnoId, personalizados] of personalizadosPorAlumno) {
        borrar.run(alumnoId);
        for (const p of personalizados) insertar.run(alumnoId, p.fecha, p.tipo);
      }
    })();
  },

  deleteByAlumno: (alumnoId: number) => {
    db.prepare('DELETE FROM alumnos_festivos_personalizados WHERE alumnoId = ?').run(alumnoId);
  },
};

/**
 * Attache el desvio de dias a los alumnos de una relacion.
 *
 * `RelacionAlumnoDAO` lee con `SELECT * FROM alumnos`, que no puede traer las
 * filas de la tabla de desvios. Sin esto el formulario de edicion las perderia:
 * `handleOpenForm` reemplaza `alumnos` por lo que llega del servidor, asi que
 * unos dias guardados que no volvicen se borrarian en silencio al abrir y
 * guardar la relacion otra vez.
 */
const conFestivosPersonalizados = (alumnos: Alumno[]): Alumno[] => {
  const ids = alumnos.map(a => a.id).filter((id): id is number => typeof id === 'number');
  const mapa = AlumnoFestivosDAO.getMapByAlumnos(ids);
  return alumnos.map(a => ({
    ...a,
    festivosPersonalizados: mapa.get(a.id!) ?? [],
  }));
};

export const TutorEmpresaDAO = {
  getAllByEmpresa: (empresaId: number) => db.prepare('SELECT * FROM empresa_tutores WHERE empresaId = ?').all(empresaId) as TutorEmpresa[],
  getById: (id: number) => db.prepare('SELECT * FROM empresa_tutores WHERE id = ?').get(id) as TutorEmpresa,
  create: (tutor: TutorEmpresa) => {
    const stmt = db.prepare('INSERT INTO empresa_tutores (empresaId, nombre, apellidos, nif, email, tlfn) VALUES (?, ?, ?, ?, ?, ?)');
    const info = stmt.run(tutor.empresaId, tutor.nombre, tutor.apellidos, tutor.nif, tutor.email, tutor.tlfn);
    return info.lastInsertRowid;
  },
  update: (id: number, tutor: TutorEmpresa) => {
    const stmt = db.prepare('UPDATE empresa_tutores SET nombre = ?, apellidos = ?, nif = ?, email = ?, tlfn = ? WHERE id = ?');
    stmt.run(tutor.nombre, tutor.apellidos, tutor.nif, tutor.email, tutor.tlfn, id);
  },
  delete: (id: number) => db.prepare('DELETE FROM empresa_tutores WHERE id = ?').run(id)
};

export const EmpresaEstadisticaDAO = {
  getAll: () => db.prepare('SELECT * FROM empresa_estadisticas ORDER BY empresaId, curso DESC').all() as EmpresaEstadistica[],
  getAllByEmpresa: (empresaId: number) => db.prepare('SELECT * FROM empresa_estadisticas WHERE empresaId = ? ORDER BY curso DESC').all(empresaId) as EmpresaEstadistica[],
  getById: (id: number) => db.prepare('SELECT * FROM empresa_estadisticas WHERE id = ?').get(id) as EmpresaEstadistica,
  getByEmpresaAndCurso: (empresaId: number, curso: string) => db.prepare('SELECT * FROM empresa_estadisticas WHERE empresaId = ? AND curso = ?').get(empresaId, curso) as EmpresaEstadistica | undefined,
  create: (est: EmpresaEstadistica) => {
    const stmt = db.prepare('INSERT INTO empresa_estadisticas (empresaId, curso, numAlumnos, contratados, valoracion) VALUES (?, ?, ?, ?, ?)');
    const info = stmt.run(est.empresaId, est.curso, est.numAlumnos, est.contratados ?? 0, est.valoracion ?? null);
    return info.lastInsertRowid;
  },
  update: (id: number, est: EmpresaEstadistica) => {
    const stmt = db.prepare('UPDATE empresa_estadisticas SET curso = ?, numAlumnos = ?, contratados = ?, valoracion = ? WHERE id = ?');
    stmt.run(est.curso, est.numAlumnos, est.contratados ?? 0, est.valoracion ?? null, id);
  },
  delete: (id: number) => db.prepare('DELETE FROM empresa_estadisticas WHERE id = ?').run(id),
  upsert: (empresaId: number, curso: string, data: { numAlumnos?: number; contratados?: number; valoracion?: number }) => {
    const existing = db.prepare('SELECT id FROM empresa_estadisticas WHERE empresaId = ? AND curso = ?').get(empresaId, curso) as any;
    if (existing) {
      const sets: string[] = [];
      const vals: any[] = [];
      if (data.numAlumnos !== undefined) { sets.push('numAlumnos = ?'); vals.push(data.numAlumnos); }
      if (data.contratados !== undefined) { sets.push('contratados = ?'); vals.push(data.contratados); }
      if (data.valoracion !== undefined) { sets.push('valoracion = ?'); vals.push(data.valoracion); }
      if (sets.length > 0) {
        vals.push(existing.id);
        db.prepare(`UPDATE empresa_estadisticas SET ${sets.join(', ')} WHERE id = ?`).run(...vals);
      }
      return existing.id;
    } else {
      const info = db.prepare('INSERT INTO empresa_estadisticas (empresaId, curso, numAlumnos, contratados, valoracion) VALUES (?, ?, ?, ?, ?)').run(
        empresaId, curso, data.numAlumnos ?? 0, data.contratados ?? 0, data.valoracion ?? null
      );
      return info.lastInsertRowid;
    }
  }
};

export const ConvenioDAO = {
  getAll: (cursoId?: number, centroId?: number) => {
    let query = "SELECT c.*, e.nombre as empresaNombre, e.ciudad as empresaCiudad, ce.nombre as centroNombre, CASE WHEN c.centroId IS NULL OR COALESCE(TRIM(c.numConvenio), '') = '' OR COALESCE(TRIM(c.fechaConvenio), '') = '' THEN 1 ELSE 0 END AS convenioIncompleto FROM convenios c JOIN empresas e ON c.empresaId = e.id LEFT JOIN centros_educativos ce ON c.centroId = ce.id";
    const params: any[] = [];
    const conditions: string[] = [];
    if (cursoId) { conditions.push('c.cursoId = ?'); params.push(cursoId); }
    if (centroId) { conditions.push('c.centroId = ?'); params.push(centroId); }
    if (conditions.length > 0) query += ' WHERE ' + conditions.join(' AND ');
    return db.prepare(query).all(...params) as (Convenio & { empresaNombre: string, empresaCiudad?: string, centroNombre?: string, convenioIncompleto?: number })[];
  },
  getById: (id: number) => db.prepare('SELECT * FROM convenios WHERE id = ?').get(id) as Convenio,
  create: (convenio: Convenio) => {
    const stmt = db.prepare('INSERT INTO convenios (numConvenio, fechaConvenio, estado, empresaId, cursoId, centroId, tipoFirma) VALUES (?, ?, ?, ?, ?, ?, ?)');
    const info = stmt.run(convenio.numConvenio, convenio.fechaConvenio, convenio.estado, convenio.empresaId, convenio.cursoId, convenio.centroId ?? null, convenio.tipoFirma || 'SIN_ASIGNAR');
    return info.lastInsertRowid;
  },
  update: (id: number, convenio: Convenio) => {
    const stmt = db.prepare('UPDATE convenios SET numConvenio = ?, fechaConvenio = ?, estado = ?, centroId = ?, tipoFirma = ? WHERE id = ?');
    stmt.run(convenio.numConvenio, convenio.fechaConvenio, convenio.estado, convenio.centroId ?? null, convenio.tipoFirma || 'SIN_ASIGNAR', id);
  },
  delete: (id: number) => db.prepare('DELETE FROM convenios WHERE id = ?').run(id),
  getEmpresaIdsConConvenio: (): number[] => {
    return (db.prepare('SELECT DISTINCT empresaId FROM convenios').all() as { empresaId: number }[]).map(r => r.empresaId);
  },
  /**
   * Alumnos del curso del convenio que pueden recibir el convenio en su
   * carpeta del cloud. Se marcan como sugeridos los que estan en una relacion
   * de este convenio ('relacion') y los que tienen match con la empresa y aun
   * no tienen relacion ('match'). Los sugeridos van primero.
   */
  getAlumnosCloud: (convenioId: number) => {
    const conv = db.prepare('SELECT empresaId, cursoId FROM convenios WHERE id = ?').get(convenioId) as { empresaId: number; cursoId: number } | undefined;
    if (!conv) return undefined;
    const rows = db.prepare(`
      SELECT a.id, a.nombre, a.apellidos, a.dni, a.detalleAcademicoId,
        CASE
          WHEN r.convenioId = ? THEN 'relacion'
          WHEN a.relacionId IS NULL AND (
            SELECT COUNT(DISTINCT i.interesado) FROM intereses i
            WHERE i.alumnoId = a.id AND i.empresaId = ? AND i.interesado IN ('alumno', 'empresa')
          ) = 2 THEN 'match'
          ELSE NULL
        END AS motivo
      FROM alumnos a
      LEFT JOIN relaciones r ON r.id = a.relacionId
      WHERE a.cursoId = ?
    `).all(convenioId, conv.empresaId, conv.cursoId) as { id: number; nombre: string; apellidos: string; dni: string; detalleAcademicoId: number | null; motivo: 'relacion' | 'match' | null }[];
    const orden = (m: string | null) => (m === 'relacion' ? 0 : m === 'match' ? 1 : 2);
    return rows.sort((x, y) =>
      orden(x.motivo) - orden(y.motivo)
      || x.apellidos.localeCompare(y.apellidos, 'es')
      || x.nombre.localeCompare(y.nombre, 'es'));
  },
};

export const ComunicacionDATDAO = {
  getAllByDetalleAcademico: (detalleAcademicoId: number): any[] => {
    const rows = db.prepare('SELECT * FROM comunicaciones_dat WHERE detalleAcademicoId = ? ORDER BY fecha DESC').all(detalleAcademicoId) as any[];
    return rows.map((r: any) => ({
      ...r,
      alumnos: db.prepare('SELECT * FROM alumnos WHERE comunicacionDAT = ?').all(r.id) as any[],
    }));
  },
  getById: (id: number): any | undefined =>
      db.prepare('SELECT * FROM comunicaciones_dat WHERE id = ?').get(id),
  create: (fecha: string, detalleAcademicoId: number, alumnoIds: number[]): number => {
    const stmt = db.prepare('INSERT INTO comunicaciones_dat (fecha, estado, detalleAcademicoId) VALUES (?, ?, ?)');
    const info = stmt.run(fecha, 'PENDIENTE_ENVIAR_DIRECTOR', detalleAcademicoId);
    const newId = info.lastInsertRowid as number;
    for (const alumnoId of alumnoIds) {
      db.prepare('UPDATE alumnos SET comunicacionDAT = ? WHERE id = ?').run(newId, alumnoId);
    }
    return newId;
  },
  update: (id: number, fecha: string) => {
    db.prepare('UPDATE comunicaciones_dat SET fecha = ? WHERE id = ?').run(fecha, id);
  },
  updateEstado: (id: number, estado: string) => {
    db.prepare('UPDATE comunicaciones_dat SET estado = ? WHERE id = ?').run(estado, id);
  },
  delete: (id: number) => {
    db.prepare('UPDATE alumnos SET comunicacionDAT = NULL WHERE comunicacionDAT = ?').run(id);
    db.prepare('DELETE FROM comunicaciones_dat WHERE id = ?').run(id);
  },
};

export const DocComunicacionDATDAO = {
  getByComunicacionId: (comunicacionDatId: number): DocComunicacionDAT[] =>
      db.prepare('SELECT * FROM doc_comunicaciones_dat WHERE comunicacionDatId = ? ORDER BY version DESC').all(comunicacionDatId) as DocComunicacionDAT[],
  getById: (id: number): DocComunicacionDAT | undefined =>
      db.prepare('SELECT * FROM doc_comunicaciones_dat WHERE id = ?').get(id) as DocComunicacionDAT | undefined,
  create: (doc: DocComunicacionDAT) => {
    const stmt = db.prepare('INSERT INTO doc_comunicaciones_dat (comunicacionDatId, nombreFichero, contenido, comentario, version) VALUES (?, ?, ?, ?, ?)');
    const info = stmt.run(doc.comunicacionDatId, doc.nombreFichero, doc.contenido, doc.comentario || null, doc.version);
    return info.lastInsertRowid;
  },
  getNextVersion: (comunicacionDatId: number): number => {
    const row = db.prepare('SELECT COALESCE(MAX(version),0) + 1 as next FROM doc_comunicaciones_dat WHERE comunicacionDatId = ?').get(comunicacionDatId) as any;
    return row.next;
  },
  delete: (id: number) => db.prepare('DELETE FROM doc_comunicaciones_dat WHERE id = ?').run(id),
};

export const DocConvenioDAO = {
  getByConvenioId: (convenioId: number): DocConvenio[] =>
      db.prepare('SELECT * FROM doc_convenio WHERE convenioId = ? ORDER BY version DESC').all(convenioId) as DocConvenio[],
  /**
   * La última versión subida, que es la que se manda por correo.
   *
   * Igual que en `DocRelacionDAO`: las versiones van de más a menos nueva, así
   * que la primera es la última. El `LIMIT 1` no es un detalle: sin él la
   * consulta traería el historial entero con su contenido en base64 para
   * descartar casi todo en el cliente.
   */
  getUltimo: (convenioId: number): DocConvenio | undefined =>
      db.prepare('SELECT * FROM doc_convenio WHERE convenioId = ? ORDER BY version DESC LIMIT 1').get(convenioId) as DocConvenio | undefined,
  getById: (id: number): DocConvenio | undefined =>
      db.prepare('SELECT * FROM doc_convenio WHERE id = ?').get(id) as DocConvenio | undefined,
  create: (doc: DocConvenio) => {
    const stmt = db.prepare('INSERT INTO doc_convenio (convenioId, nombreFichero, contenido, comentario, version) VALUES (?, ?, ?, ?, ?)');
    const info = stmt.run(doc.convenioId, doc.nombreFichero, doc.contenido, doc.comentario || null, doc.version);
    return info.lastInsertRowid;
  },
  getNextVersion: (convenioId: number): number => {
    const row = db.prepare('SELECT COALESCE(MAX(version),0) + 1 as next FROM doc_convenio WHERE convenioId = ?').get(convenioId) as any;
    return row.next;
  },
  delete: (id: number) => db.prepare('DELETE FROM doc_convenio WHERE id = ?').run(id),
};

export const DocRelacionDAO = {
    getByRelacionId: (relacionId: number): DocRelacion[] =>
        db.prepare('SELECT * FROM doc_relacion WHERE relacionId = ? ORDER BY version DESC').all(relacionId) as DocRelacion[],
    /**
     * La última versión subida, que es la que se manda por correo.
     *
     * Las versiones van de más a menos nueva, así que la primera es la última.
     * Sin `LIMIT 1` la consulta traería el historial entero, y con él todo el
     * contenido en base64, solo para descartar casi todo.
     */
    getUltimo: (relacionId: number): DocRelacion | undefined =>
        db.prepare('SELECT * FROM doc_relacion WHERE relacionId = ? ORDER BY version DESC LIMIT 1').get(relacionId) as DocRelacion | undefined,
    getById: (id: number): DocRelacion | undefined =>
        db.prepare('SELECT * FROM doc_relacion WHERE id = ?').get(id) as DocRelacion | undefined,
  create: (doc: DocRelacion) => {
    const stmt = db.prepare('INSERT INTO doc_relacion (relacionId, nombreFichero, contenido, comentario, version) VALUES (?, ?, ?, ?, ?)');
    const info = stmt.run(doc.relacionId, doc.nombreFichero, doc.contenido, doc.comentario || null, doc.version);
    return info.lastInsertRowid;
  },
  getNextVersion: (relacionId: number): number => {
    const row = db.prepare('SELECT COALESCE(MAX(version),0) + 1 as next FROM doc_relacion WHERE relacionId = ?').get(relacionId) as any;
    return row.next;
  },
  delete: (id: number) => db.prepare('DELETE FROM doc_relacion WHERE id = ?').run(id),
};

function createDocAlumnoDAO(tableName: string, typeName: string) {
  const fkField = 'relacionId';
  return {
    getByRelacionIdAndAlumnoId: (relacionId: number, alumnoId: number): any[] =>
        db.prepare(`SELECT * FROM ${tableName} WHERE relacionId = ? AND alumnoId = ? ORDER BY version DESC`).all(relacionId, alumnoId),
    /** Última versión del alumno en esta relación, la que se manda por correo. */
    getUltimo: (relacionId: number, alumnoId: number): any | undefined =>
        db.prepare(`SELECT * FROM ${tableName} WHERE relacionId = ? AND alumnoId = ? ORDER BY version DESC LIMIT 1`).get(relacionId, alumnoId),
    getById: (id: number): any | undefined =>
        db.prepare(`SELECT * FROM ${tableName} WHERE id = ?`).get(id),
    create: (doc: any) => {
      const stmt = db.prepare(`INSERT INTO ${tableName} (relacionId, alumnoId, nombreFichero, contenido, comentario, version) VALUES (?, ?, ?, ?, ?, ?)`);
      const info = stmt.run(doc.relacionId, doc.alumnoId, doc.nombreFichero, doc.contenido, doc.comentario || null, doc.version);
      return info.lastInsertRowid;
    },
    getNextVersion: (relacionId: number, alumnoId: number): number => {
      const row = db.prepare(`SELECT COALESCE(MAX(version),0) + 1 as next FROM ${tableName} WHERE relacionId = ? AND alumnoId = ?`).get(relacionId, alumnoId) as any;
      return row.next;
    },
    delete: (id: number) => db.prepare(`DELETE FROM ${tableName} WHERE id = ?`).run(id),
  };
}

export const DocPlanFormativoDAO = createDocAlumnoDAO('doc_planes_formativos', 'DocPlanFormativo');
export const DocSeguimientoDAO = createDocAlumnoDAO('doc_seguimiento', 'DocSeguimiento');
export const DocValoracionDAO = createDocAlumnoDAO('doc_valoracion', 'DocValoracion');

/** GF-104: otros documentos de un alumno. Las versiones se cuentan por tipo. */
export const DocOtrosDAO = {
  /**
   * Sin el contenido, que aqui no hace falta y pesa. La adenda sale con su
   * titulo de ahora; si se ha borrado, con el que tenia al subir el documento.
   */
  listar: (relacionId: number, alumnoId: number): OtroDocumento[] => db.prepare(`
    SELECT d.id, d.relacionId, d.alumnoId, d.tipo, d.adendaId, COALESCE(a.titulo, d.titulo) AS titulo,
      d.nombreFichero, d.comentario, d.version, d.fechaSubida
    FROM doc_otros d LEFT JOIN adendas a ON d.tipo = 'adenda' AND a.id = d.adendaId
    WHERE d.relacionId = ? AND d.alumnoId = ? ORDER BY d.fechaSubida DESC, d.id DESC
  `).all(relacionId, alumnoId) as OtroDocumento[],
  getById: (id: number) => db.prepare('SELECT id, nombreFichero, contenido FROM doc_otros WHERE id = ?').get(id) as
    { id: number; nombreFichero: string; contenido: string } | undefined,
  crear: (d: TipoDocumento & { relacionId: number; alumnoId: number; nombreFichero: string; contenido: string; comentario: string | null }) =>
    db.transaction(() => {
      const clave = claveTipo(d);
      const version = Math.max(0, ...DocOtrosDAO.listar(d.relacionId, d.alumnoId)
        .filter(x => claveTipo(x) === clave).map(x => x.version)) + 1;
      const info = db.prepare(`
        INSERT INTO doc_otros (relacionId, alumnoId, tipo, adendaId, titulo, nombreFichero, contenido, comentario, version)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(d.relacionId, d.alumnoId, d.tipo, d.adendaId, d.titulo, d.nombreFichero, d.contenido, d.comentario, version);
      return { id: Number(info.lastInsertRowid), version };
    })(),
  delete: (id: number): boolean => db.prepare('DELETE FROM doc_otros WHERE id = ?').run(id).changes > 0,
};

export const InteresDAO = {
  getIntereses: (detalleAcademicoId?: number) => {
    if (detalleAcademicoId) {
      return db.prepare(`
        SELECT i.* FROM intereses i
        JOIN alumnos a ON i.alumnoId = a.id
        WHERE a.detalleAcademicoId = ?
      `).all(detalleAcademicoId) as InteresAlumnoEmpresa[];
    }
    return db.prepare('SELECT * FROM intereses').all() as InteresAlumnoEmpresa[];
  },
  add: (interes: InteresAlumnoEmpresa) => {
    db.prepare('INSERT INTO intereses (alumnoId, empresaId, interesado) VALUES (?, ?, ?)').run(interes.alumnoId, interes.empresaId, interes.interesado);
  },
  remove: (alumnoId: number, empresaId: number, interesado: string) => {
    db.prepare('DELETE FROM intereses WHERE alumnoId = ? AND empresaId = ? AND interesado = ?').run(alumnoId, empresaId, interesado);
  }
};

function syncEmpresaEstadistica(convenioId: number) {
  const convenio = db.prepare('SELECT * FROM convenios WHERE id = ?').get(convenioId) as Convenio | undefined;
  if (!convenio) return;

  const total = db.prepare(`
    SELECT COUNT(*) as total FROM alumnos a
    JOIN relaciones r ON a.relacionId = r.id
    WHERE r.convenioId = ?
  `).get(convenioId) as any;

  const curso = db.prepare('SELECT * FROM cursos WHERE id = ?').get(convenio.cursoId) as any;
  if (!curso) return;

  const cursoStr = `${new Date(curso.fechaInicio).getFullYear()}/${new Date(curso.fechaFin).getFullYear()}`;

  const existing = db.prepare('SELECT id FROM empresa_estadisticas WHERE empresaId = ? AND curso = ?').get(convenio.empresaId, cursoStr) as any;
  if (existing) {
    if (total.total === 0) {
      db.prepare('DELETE FROM empresa_estadisticas WHERE id = ?').run(existing.id);
    } else {
      db.prepare('UPDATE empresa_estadisticas SET numAlumnos = ? WHERE id = ?').run(total.total, existing.id);
    }
  } else if (total.total > 0) {
    db.prepare('INSERT INTO empresa_estadisticas (empresaId, curso, numAlumnos, contratados) VALUES (?, ?, ?, 0)').run(convenio.empresaId, cursoStr, total.total);
  }
}

export const RelacionAlumnoDAO = {
  getAll: (detalleAcademicoId?: number): RelacionAlumno[] => {
    const relaciones = detalleAcademicoId
      ? db.prepare(`
          SELECT DISTINCT r.* FROM relaciones r
          JOIN alumnos a ON a.relacionId = r.id
          WHERE a.detalleAcademicoId = ?
        `).all(detalleAcademicoId) as any[]
      : db.prepare('SELECT * FROM relaciones').all() as any[];

    return relaciones.map(r => {
      const alumnosRelacionados = db.prepare('SELECT * FROM alumnos WHERE relacionId = ?').all(r.id) as Alumno[];
      const empresa = db.prepare('SELECT e.* FROM empresas e INNER JOIN convenios c ON e.id = c.empresaId INNER JOIN relaciones r ON c.id = r.convenioId WHERE r.id = ?').get(r.id) as Empresa;

      return {
        ...r,
        horario: safeParse(r.horario, {}),
        empresa: empresa,
        alumnos: conFestivosPersonalizados(alumnosRelacionados)
      } as RelacionAlumno;
    });
  },
  getById: (id: number): RelacionAlumno | null => {
    const r = db.prepare('SELECT * FROM relaciones WHERE id = ?').get(id) as any;
    if (!r) return null;

    // Obtenemos los alumnos asociados a esta relación
    const alumnosRelacionados = db.prepare('SELECT * FROM alumnos WHERE relacionId = ?').all(id) as Alumno[];
    const empresa = db.prepare('SELECT e.* FROM empresas e INNER JOIN convenios c ON e.id = c.empresaId INNER JOIN relaciones r ON c.id = r.convenioId WHERE r.id = ?').get(r.id) as Empresa;

    return {
      ...r,
      horario: safeParse(r.horario, {}),
      empresa: empresa,
      alumnos: conFestivosPersonalizados(alumnosRelacionados)
    } as RelacionAlumno;
  },

  getByConvenio: (convenioId: number): RelacionAlumno[] => {
    const relaciones = db.prepare('SELECT * FROM relaciones WHERE convenioId = ?').all(convenioId) as any[];

    return relaciones.map(r => {
      // Obtenemos los alumnos asociados a cada relación
      const alumnosRelacionados = db.prepare('SELECT * FROM alumnos WHERE relacionId = ?').all(r.id) as Alumno[];
      const empresa = db.prepare('SELECT e.* FROM empresas e INNER JOIN convenios c ON e.id = c.empresaId WHERE c.id = ?').get(convenioId) as Empresa;

      return {
        ...r,
        horario: safeParse(r.horario, {}),
        empresa: empresa,
        alumnos: conFestivosPersonalizados(alumnosRelacionados)
      } as RelacionAlumno;
    });
  },

  create: (rel: RelacionAlumno) => {
    // Usamos una transacción para asegurar la integridad de ambas tablas
    return db.transaction(() => {
      // 1. Insertar la relación en 'relaciones'
      const stmtRel = db.prepare(`
        INSERT INTO relaciones (
          convenioId, tutorEmpresaId, numRelacion, horario, estado,
          firmaRelacion, firmaPlanFormativo, firmaSeguimiento, firmaValoracion
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);

      const info = stmtRel.run(
        rel.convenioId,
        rel.tutorEmpresaId,
        rel.numRelacion,
        JSON.stringify(rel.horario),
        rel.estado,
        rel.firmaRelacion || 'SIN_ASIGNAR',
        rel.firmaPlanFormativo || 'SIN_ASIGNAR',
        rel.firmaSeguimiento || 'SIN_ASIGNAR',
        rel.firmaValoracion || 'SIN_ASIGNAR'
      );

      const relacionId = info.lastInsertRowid as number;

      // 2. Actualizar cada alumno vinculado
      const stmtAlumno = db.prepare(`
        UPDATE alumnos SET 
          relacionId = ?, 
          fechaInicio = ?,
          fechaFin = ?,
          estadoPlanFormativo = ?,
          estadoSeguimiento = ?,
          estadoValoracion = ?
        WHERE id = ?
      `);

      for (const alu of rel.alumnos) {
        stmtAlumno.run(relacionId, alu.fechaInicio, alu.fechaFin, 'PENDIENTE_ENVIAR_ESTUDIANTE', 'PENDIENTE', 'PENDIENTE', alu.id);
      }

      // 3. Desvio de dias no lectivos de cada alumno.
      // Lo calcula la interfaz con `deltaPersonalizados`, que es quien tiene el
      // conjunto efectivo que se mostró en el editor. Aqui solo se persiste.
      AlumnoFestivosDAO.setForAlumnos(
        new Map(rel.alumnos.map(alu => [alu.id!, alu.festivosPersonalizados ?? []]))
      );

      // 4. Sincronizar empresa_estadisticas
      syncEmpresaEstadistica(rel.convenioId);

      return relacionId;
    })();
  },

  update: (id: number, rel: RelacionAlumno) => {
    db.transaction(() => {
      // 1. Actualizar la tabla de relaciones
      const stmtRel = db.prepare(`
        UPDATE relaciones SET 
          convenioId = ?, tutorEmpresaId = ?, numRelacion = ?, 
          horario = ?, estado = ?,
          firmaRelacion = ?, firmaPlanFormativo = ?, firmaSeguimiento = ?,
          firmaValoracion = ?
        WHERE id = ?
      `);

      stmtRel.run(
        rel.convenioId, rel.tutorEmpresaId, rel.numRelacion,
        JSON.stringify(rel.horario), rel.estado,
        rel.firmaRelacion || 'SIN_ASIGNAR',
        rel.firmaPlanFormativo || 'SIN_ASIGNAR',
        rel.firmaSeguimiento || 'SIN_ASIGNAR',
        rel.firmaValoracion || 'SIN_ASIGNAR',
        id
      );

      // 2. Gestionar alumnos: Primero desvinculamos a los que ya no están
      // Los que salen de la relación pierden sus días personalizados, igual que
      // su fechaInicio y fechaFin: days quite about to the days of a
      // relationship that no longer exists, and keeping them would resurrect
      // them silently if the student were linked back later.
      const losQueSeVan = db.prepare('SELECT id FROM alumnos WHERE relacionId = ?').all(id) as { id: number }[];
      db.prepare('UPDATE alumnos SET relacionId = NULL, fechaInicio = NULL, fechaFin = NULL WHERE relacionId = ?').run(id);

      // 3. Vinculamos a los nuevos/actuales (conservando su estado individual)
      const stmtAlumno = db.prepare(`
        UPDATE alumnos SET
          relacionId = ?,
          fechaInicio = ?,
          fechaFin = ?
        WHERE id = ?
      `);

      for (const alu of rel.alumnos) {
        stmtAlumno.run(id, alu.fechaInicio, alu.fechaFin, alu.id);
      }

      // 4. Desvio de dias no lectivos: se sustituye el de cada alumno
      // vinculado, y se borra el de los que se han quedado fuera.
      const nuevosIds = new Set(rel.alumnos.map(alu => alu.id!));
      for (const { id: alumnoId } of losQueSeVan) {
        if (!nuevosIds.has(alumnoId)) AlumnoFestivosDAO.deleteByAlumno(alumnoId);
      }
      AlumnoFestivosDAO.setForAlumnos(
        new Map(rel.alumnos.map(alu => [alu.id!, alu.festivosPersonalizados ?? []]))
      );

      // 5. Sincronizar empresa_estadisticas
      syncEmpresaEstadistica(rel.convenioId);
    })();
  },

  delete: (id: number) => {
    // Obtenemos datos antes de borrar
    const rel = db.prepare('SELECT * FROM relaciones WHERE id = ?').get(id) as any;

    db.transaction(() => {
      // 1. Limpiamos la referencia en los alumnos antes de borrar la relación
      const alumnos = db.prepare('SELECT id FROM alumnos WHERE relacionId = ?').all(id) as { id: number }[];
      db.prepare(`UPDATE alumnos SET relacionId = NULL, fechaInicio = NULL, fechaFin = NULL, estadoPlanFormativo = 'PENDIENTE_ENVIAR_ESTUDIANTE', estadoSeguimiento = 'PENDIENTE', estadoValoracion = 'PENDIENTE' WHERE relacionId = ?`).run(id);

      // Los días personalizados se pierden con la relación, por el mismo motivo
      // que las fechas: describen las horas de un convenio que ya no existe.
      for (const { id: alumnoId } of alumnos) AlumnoFestivosDAO.deleteByAlumno(alumnoId);

      // 2. Borramos la relación
      db.prepare('DELETE FROM relaciones WHERE id = ?').run(id);

      // 3. Sincronizar empresa_estadisticas
      if (rel) syncEmpresaEstadistica(rel.convenioId);
    })();
  }
};

export const PanelDAO = {
  resumen: (profesorId?: number, cursoId?: number, detalleAcademicoId?: number): PanelResumenRow[] => {
    const baseQuery = `SELECT 
        a.id as alumnoId, a.nombre, a.apellidos,
        a.fechaInicio, a.fechaFin, a.totalHorasFFE, a.relacionId,
        a.estadoPlanFormativo, a.estadoSeguimiento, a.estadoValoracion,
        e.nombre as empresaNombre,
        c.numConvenio, c.estado as estadoConvenio, c.id as convenioId,
        c.tipoFirma as tipoFirmaConvenio,
        r.numRelacion, r.estado as estadoRelacion, r.horario,
        cd.fecha as fechaEnvioDAT, cd.estado as estadoDAT,
        r.firmaRelacion, r.firmaPlanFormativo, r.firmaSeguimiento,
        r.firmaValoracion,
        -- Lo mismo que cuenta la pantalla de Intereses: a cuantas empresas se
        -- ha enviado el CV, y si alguna empresa ha solicitado al alumno.
        (SELECT COUNT(DISTINCT i.empresaId) FROM intereses i
          WHERE i.alumnoId = a.id AND i.interesado = 'alumno') as envios,
        CASE WHEN EXISTS (SELECT 1 FROM intereses i
          WHERE i.alumnoId = a.id AND i.interesado = 'empresa')
          THEN 'SELECCIONADO' ELSE 'PENDIENTE' END as estadoSeleccion,
        -- Match: ha enviado el CV a una empresa y esa misma empresa lo ha solicitado.
        CASE WHEN EXISTS (SELECT 1 FROM intereses ia JOIN intereses ie
          ON ie.alumnoId = ia.alumnoId AND ie.empresaId = ia.empresaId
          WHERE ia.alumnoId = a.id AND ia.interesado = 'alumno' AND ie.interesado = 'empresa')
          THEN 1 ELSE 0 END as tieneMatch
      FROM alumnos a
      LEFT JOIN relaciones r ON a.relacionId = r.id
      LEFT JOIN convenios c ON r.convenioId = c.id
      LEFT JOIN empresas e ON c.empresaId = e.id
      LEFT JOIN comunicaciones_dat cd ON cd.id = a.comunicacionDAT`;
    const conditions: string[] = [];
    const params: any[] = [];
    if (cursoId) { conditions.push('a.cursoId = ?'); params.push(cursoId); }
    if (detalleAcademicoId) { conditions.push('a.detalleAcademicoId = ?'); params.push(detalleAcademicoId); }
    const query = conditions.length > 0 ? baseQuery + ' WHERE ' + conditions.join(' AND ') : baseQuery;
    const rows = db.prepare(query).all(...params) as any[];

    const pid = profesorId || 0;
    const config = ConfiguracionDAO.getConfig(pid, 'festivos');
    const usarFestivos = config.usar_festivos !== '0';
    const usarFestivosEmpresa = config.usar_festivos_empresa === '1';
    const empresaFestivosByCiudad = usarFestivosEmpresa ? EmpresaFestivosDAO.getAll(pid) : {};
    const festivosCache = createFestivosCache();

    // El desvio de dias se lee de una vez para toda la tabla. Son unos pocos
    // dias por alumno y la consulta es una, no una por fila.
    const personalizadosPorAlumno = AlumnoFestivosDAO.getMapByAlumnos(rows.map(r => r.alumnoId));

    const hoy = new Date();
    return rows.map(r => {
      const total = Number(r.totalHorasFFE) || 0;
      let realizadas = 0;
      if (r.relacionId) {
        realizadas = calcularHorasRealizadasFFE({
          fechaInicio: r.fechaInicio,
          totalHorasFFE: total,
          horario: safeParse(r.horario, {}),
          // Los dias propios del alumno se aplican encima de los heredados del
          // convenio, asi que las horas que ve el panel son las mismas que
          // consumieron las de Seguridad Social y las del documento.
          festivosSkip: conjuntoSaltar(
            getFestivosSkipConvenio(festivosCache, r.convenioId, usarFestivos, usarFestivosEmpresa, empresaFestivosByCiudad),
            personalizadosPorAlumno.get(r.alumnoId)
          ),
        }, hoy);
      }
      return {
        ...r,
        horasRealizadas: realizadas,
        horasPendientes: Math.max(0, total - realizadas),
      };
    });
  },

  seguridadSocial: (cursoId: number, detalleAcademicoId?: number): SeguridadSocialData => {
    const filtroAlumno = detalleAcademicoId ? 'AND a.detalleAcademicoId = ?' : '';
    const paramsAlumno: any[] = detalleAcademicoId ? [cursoId, detalleAcademicoId] : [cursoId];

    // Leer configuración de festivos
    const profesor = ProfesorDAO.get();
    let usarFestivos = true;
    let usarFestivosEmpresa = false;
    if (profesor?.id) {
      const config = ConfiguracionDAO.getConfig(profesor.id, 'festivos');
      usarFestivos = config.usar_festivos !== '0';
      usarFestivosEmpresa = config.usar_festivos_empresa === '1';
    }

    const alumnos = db.prepare(
      `SELECT id, nombre, apellidos, fechaInicio, fechaFin FROM alumnos a WHERE a.cursoId = ? ${filtroAlumno}`
    ).all(...paramsAlumno) as { id: number; nombre: string; apellidos: string; fechaInicio: string | null; fechaFin: string | null }[];

    const relaciones = db.prepare(`
      SELECT r.id, r.horario, r.convenioId, a.id as alumnoId, a.fechaInicio as aluInicio, a.fechaFin as aluFin
      FROM relaciones r
      JOIN alumnos a ON a.relacionId = r.id
      WHERE a.cursoId = ? ${filtroAlumno}
    `).all(...paramsAlumno) as any[];

    // Build per-centro festivos map
    const convenioIds = [...new Set(relaciones.map(r => r.convenioId))];
    const centroFestivosMap: Record<number, Set<string>> = {};
    for (const convId of convenioIds) {
      const conv = db.prepare('SELECT centroId FROM convenios WHERE id = ?').get(convId) as any;
      if (conv?.centroId && !centroFestivosMap[conv.centroId]) {
        const centro = db.prepare('SELECT festivos FROM centros_educativos WHERE id = ?').get(conv.centroId) as any;
        centroFestivosMap[conv.centroId] = new Set<string>(safeParse(centro?.festivos, []));
      }
    }
    // Map relacionId → centroId
    const relCentroMap: Record<number, number> = {};
    for (const r of relaciones) {
      const conv = db.prepare('SELECT centroId FROM convenios WHERE id = ?').get(r.convenioId) as any;
      if (conv) relCentroMap[r.id] = conv.centroId;
    }

    // Build empresa festivos map (por ciudad)
    const empresaFestivosByCiudad: Record<string, Set<string>> = {};
    if (usarFestivosEmpresa && profesor?.id) {
      const empresaFestivosRaw = EmpresaFestivosDAO.getAll(profesor.id);
      for (const [ciudad, fechas] of Object.entries(empresaFestivosRaw)) {
        empresaFestivosByCiudad[ciudad] = new Set(fechas);
      }
    }
    // Map relacionId → empresa ciudad
    const relEmpresaCiudadMap: Record<number, string> = {};
    for (const r of relaciones) {
      const conv = db.prepare('SELECT empresaId FROM convenios WHERE id = ?').get(r.convenioId) as any;
      if (conv) {
        const empresa = db.prepare('SELECT ciudad FROM empresas WHERE id = ?').get(conv.empresaId) as any;
        if (empresa?.ciudad) relEmpresaCiudadMap[r.id] = empresa.ciudad;
      }
    }

    // El calculo de dias cotizados vive en src/lib/seguridadSocial.ts para
    // poder testearlo sin levantar la base de datos.
    const { meses, datos } = contarDiasCotizacion({
      relaciones,
      relCentroMap,
      relEmpresaCiudadMap,
      centroFestivosMap,
      empresaFestivosByCiudad,
      usarFestivos,
      usarFestivosEmpresa,
      // El desvio se lee desde `relaciones`, que ya trae el alumnoId de cada
      // relacion, en vez de cruzar con la lista de alumnos: aqui una relacion
      // puede traer varios alumnos y la lista de arriba puede traer alumnos sin
      // relacion, asi que no son el mismo conjunto.
      personalizadosPorAlumno: AlumnoFestivosDAO.getMapByAlumnos(relaciones.map(r => r.alumnoId)),
    });

    return { meses, alumnos, datos };
  }
};

export const PlantillaCorreoDAO = {
  getAll: (place?: string): PlantillaCorreoDB[] => {
    let sql = 'SELECT * FROM plantillas_correo';
    const params: any[] = [];
    if (place) {
      sql += ' WHERE (place = ? OR place = ?)';
      params.push(place, '');
    }
    sql += ' ORDER BY tipo DESC, id ASC';
    return db.prepare(sql).all(...params) as PlantillaCorreoDB[];
  },
  getById: (id: number): PlantillaCorreoDB | undefined => {
    return db.prepare('SELECT * FROM plantillas_correo WHERE id = ?').get(id) as PlantillaCorreoDB | undefined;
  },
  getByPlantillaId: (plantillaId: string): PlantillaCorreoDB | undefined => {
    return db.prepare('SELECT * FROM plantillas_correo WHERE plantillaId = ?').get(plantillaId) as PlantillaCorreoDB | undefined;
  },
  create: (data: Omit<PlantillaCorreoDB, 'id'>) => {
    const stmt = db.prepare(`
      INSERT INTO plantillas_correo (plantillaId, name, description, subject, body, documents, recipientTarget, icon, color, place, tipo, grupo)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const info = stmt.run(data.plantillaId, data.name, data.description, data.subject, data.body, data.documents, data.recipientTarget, data.icon, data.color, data.place, data.tipo, data.grupo || '');
    return info.lastInsertRowid;
  },
  update: (id: number, data: Partial<PlantillaCorreoDB>) => {
    const fields: string[] = [];
    const params: any[] = [];
    for (const [key, value] of Object.entries(data)) {
      if (key === 'id') continue;
      fields.push(`${key} = ?`);
      params.push(value);
    }
    if (fields.length === 0) return;
    params.push(id);
    db.prepare(`UPDATE plantillas_correo SET ${fields.join(', ')} WHERE id = ?`).run(...params);
  },
  delete: (id: number) => {
    db.prepare('DELETE FROM plantillas_correo WHERE id = ? AND tipo = ?').run(id, 'personal');
  },
  count: (): number => {
    const row = db.prepare('SELECT COUNT(*) as count FROM plantillas_correo').get() as any;
    return row.count;
  },
};

export const EnlaceDAO = {
  getAll: (): Enlace[] =>
    db.prepare('SELECT id, nombre, url, orden FROM enlaces ORDER BY orden ASC, id ASC').all() as Enlace[],
  create: (nombre: string, url: string): number => {
    const siguiente = (db.prepare('SELECT COALESCE(MAX(orden), -1) + 1 AS n FROM enlaces').get() as { n: number }).n;
    return Number(db.prepare('INSERT INTO enlaces (nombre, url, orden) VALUES (?, ?, ?)').run(nombre, url, siguiente).lastInsertRowid);
  },
  update: (id: number, nombre: string, url: string): boolean =>
    db.prepare('UPDATE enlaces SET nombre = ?, url = ? WHERE id = ?').run(nombre, url, id).changes > 0,
  delete: (id: number): boolean => db.prepare('DELETE FROM enlaces WHERE id = ?').run(id).changes > 0,
  /** Guarda el orden en que llegan los ids. */
  reordenar: (ids: number[]): void => {
    const stmt = db.prepare('UPDATE enlaces SET orden = ? WHERE id = ?');
    db.transaction(() => ids.forEach((id, i) => stmt.run(i, id)))();
  },
};

export const MarcadorPersonalizadoDAO = {
  getAll: (): MarcadorPersonalizado[] => {
    return db.prepare('SELECT * FROM marcadores_personalizados ORDER BY nombre ASC').all() as MarcadorPersonalizado[];
  },
  getById: (id: number): MarcadorPersonalizado | undefined => {
    return db.prepare('SELECT * FROM marcadores_personalizados WHERE id = ?').get(id) as MarcadorPersonalizado | undefined;
  },
  create: (data: Omit<MarcadorPersonalizado, 'id'>) => {
    const stmt = db.prepare('INSERT INTO marcadores_personalizados (nombre, valor, descripcion) VALUES (?, ?, ?)');
    const info = stmt.run(data.nombre, data.valor, data.descripcion);
    return info.lastInsertRowid;
  },
  update: (id: number, data: Partial<MarcadorPersonalizado>) => {
    const fields: string[] = [];
    const params: any[] = [];
    for (const [key, value] of Object.entries(data)) {
      if (key === 'id') continue;
      fields.push(`${key} = ?`);
      params.push(value);
    }
    if (fields.length === 0) return;
    params.push(id);
    db.prepare(`UPDATE marcadores_personalizados SET ${fields.join(', ')} WHERE id = ?`).run(...params);
  },
  delete: (id: number) => {
    db.prepare('DELETE FROM marcadores_personalizados WHERE id = ?').run(id);
  },
};

export const AvisosDAO = {
  getActivos: (): Aviso[] => {
    return db.prepare("SELECT * FROM avisos WHERE estado IN ('pendiente', 'pospuesto') ORDER BY created_at DESC").all() as Aviso[];
  },

  getPendientes: (): Aviso[] => {
    return db.prepare("SELECT * FROM avisos WHERE estado = 'pendiente' ORDER BY created_at DESC").all() as Aviso[];
  },

  getPospuestos: (): Aviso[] => {
    return db.prepare("SELECT * FROM avisos WHERE estado = 'pospuesto' ORDER BY created_at DESC").all() as Aviso[];
  },

  crear: (data: { fecha_aviso: string; asunto: string; descripcion: string; origen?: string; alumno_id?: number | null; tipo_aviso?: string | null; tarea_id?: number | null }): number => {
    const stmt = db.prepare(`
      INSERT INTO avisos (fecha_aviso, asunto, descripcion, origen, estado, alumno_id, tipo_aviso, tarea_id)
      VALUES (?, ?, ?, ?, 'pendiente', ?, ?, ?)
    `);
    const info = stmt.run(data.fecha_aviso, data.asunto, data.descripcion, data.origen || 'automatico', data.alumno_id ?? null, data.tipo_aviso ?? null, data.tarea_id ?? null);
    return Number(info.lastInsertRowid);
  },

  /**
   * Un aviso de tarea no se puede descartar mientras la tarea siga
   * pendiente (GF-78): solo desaparece al marcarla como realizada.
   */
  esDeTareaPendiente: (id: number): boolean => {
    const row = db.prepare(`
      SELECT 1 FROM avisos a JOIN tareas t ON t.id = a.tarea_id
      WHERE a.id = ? AND t.estado = 'PENDIENTE'
    `).get(id);
    return !!row;
  },

  descartar: (id: number): void => {
    db.prepare("UPDATE avisos SET estado = 'descartado', pospuesto_en = NULL WHERE id = ?").run(id);
  },

  posponer: (id: number): void => {
    db.prepare("UPDATE avisos SET estado = 'pospuesto', pospuesto_en = datetime('now') WHERE id = ?").run(id);
  },

  /** GF-121: pospone de una vez todos los avisos que están en pantalla. */
  posponerTodos: (): number =>
    db.prepare("UPDATE avisos SET estado = 'pospuesto', pospuesto_en = datetime('now') WHERE estado = 'pendiente'").run().changes,

  /**
   * GF-121: pone al día los avisos de las tareas sin volver a sacar en
   * pantalla los pospuestos (eso solo pasa al arrancar). Los avisos de
   * tareas que acaban de vencer se crean ya pospuestos: solo cambia el
   * número de la campana.
   */
  recalcular: (): Aviso[] => {
    TareasDAO.recalcularPrioridades();
    TareasDAO.recalcularAvisos(localISO(), 'pospuesto');
    return AvisosDAO.getActivos();
  },

  reactivarVencidos: (): void => {
    db.prepare("UPDATE avisos SET estado = 'pendiente', pospuesto_en = NULL WHERE estado = 'pospuesto' AND pospuesto_en IS NOT NULL AND datetime(pospuesto_en) < datetime('now', '-24 hours')").run();
  },

  existeAutomatico: (alumnoId: number, tipoAviso: string): boolean => {
    const row = db.prepare("SELECT 1 FROM avisos WHERE origen = 'automatico' AND alumno_id = ? AND tipo_aviso = ? LIMIT 1").get(alumnoId, tipoAviso);
    return !!row;
  },

  generarAutomaticos: (profesorId: number): Aviso[] => {
    // 1. Reactivar pospuestos vencidos (>24h)
    AvisosDAO.reactivarVencidos();

    // 2. Penderizar pospuestos automáticos (reaparecen al arrancar)
    db.prepare("UPDATE avisos SET estado = 'pendiente', pospuesto_en = NULL WHERE origen = 'automatico' AND estado = 'pospuesto'").run();

    // 3. Obtener config
    const config = ConfiguracionDAO.getConfig(profesorId, 'avisos');
    const semanasInicio = parseInt(config.semanas_inicio || '1');
    const semanasInicioDocs = parseInt(config.semanas_inicio_documentos || '2');
    const semanasFin = parseInt(config.semanas_fin || '1');

    // 4. Obtener alumnos con fechaInicio y fechaFin
    const alumnos = db.prepare(`
      SELECT id, nombre, apellidos, fechaInicio, fechaFin,
             estadoPlanFormativo, estadoSeguimiento, estadoValoracion
      FROM alumnos
      WHERE fechaInicio IS NOT NULL AND fechaFin IS NOT NULL
    `).all() as any[];

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    for (const alu of alumnos) {
      const fechaInicio = new Date(alu.fechaInicio + 'T00:00:00');
      const fechaFin = new Date(alu.fechaFin + 'T00:00:00');
      const diffFinMs = fechaFin.getTime() - today.getTime();
      const diffInicioMs = today.getTime() - fechaInicio.getTime();
      const diasHastaFin = Math.floor(diffFinMs / (1000 * 60 * 60 * 24));
      const diasDesdeInicio = Math.floor(diffInicioMs / (1000 * 60 * 60 * 24));

      const nombreCompleto = `${alu.nombre} ${alu.apellidos}`;

      // Alumnos a X semanas de empezar (fecha de inicio a X semanas o menos)
      if (diasDesdeInicio >= -semanasInicio * 7 && diasDesdeInicio <= 0 && !AvisosDAO.existeAutomatico(alu.id, 'inicio')) {
        AvisosDAO.crear({
          fecha_aviso: today.toISOString().split('T')[0],
          asunto: `Alumno a ${semanasInicio} semana(s) de empezar`,
          descripcion: `${nombreCompleto} - Iniciará las prácticas el ${alu.fechaInicio}`,
          origen: 'automatico',
          alumno_id: alu.id,
          tipo_aviso: 'inicio',
        });
      }

      // Alumnos a X semanas de empezar con documentos no finalizados
      const tieneDocsPendientes = alu.estadoPlanFormativo !== 'COMPLETADO'
        || alu.estadoSeguimiento !== 'RECIBIDO'
        || alu.estadoValoracion !== 'RECIBIDO';

      if (diasDesdeInicio >= -semanasInicioDocs * 7 && diasDesdeInicio <= 0 && tieneDocsPendientes && !AvisosDAO.existeAutomatico(alu.id, 'inicio_documentos')) {
        AvisosDAO.crear({
          fecha_aviso: today.toISOString().split('T')[0],
          asunto: `Documentos pendientes a ${semanasInicioDocs} semana(s) de empezar`,
          descripcion: `${nombreCompleto} - Tiene documentos sin finalizar (Plan Formativo: ${alu.estadoPlanFormativo}, Seguimiento: ${alu.estadoSeguimiento}, Valoración: ${alu.estadoValoracion})`,
          origen: 'automatico',
          alumno_id: alu.id,
          tipo_aviso: 'inicio_documentos',
        });
      }

      // Alumnos a X semanas de terminar (fecha de fin a X semanas o menos)
      if (diasHastaFin > 0 && diasHastaFin <= semanasFin * 7 && !AvisosDAO.existeAutomatico(alu.id, 'fin')) {
        AvisosDAO.crear({
          fecha_aviso: today.toISOString().split('T')[0],
          asunto: `Alumno a ${semanasFin} semana(s) de terminar`,
          descripcion: `${nombreCompleto} - Finaliza las prácticas el ${alu.fechaFin}`,
          origen: 'automatico',
          alumno_id: alu.id,
          tipo_aviso: 'fin',
        });
      }
    }

    // 5. Tareas pendientes: prioridad dinamica al dia (GF-79) y avisos de
    // las que han llegado a su fecha (GF-78)
    TareasDAO.recalcularPrioridades();
    TareasDAO.generarTareasSeguimiento();
    TareasDAO.recalcularAvisos();

    return AvisosDAO.getActivos();
  },
};

// ─────────────────────────────────────────
//  TAREAS (GF-78)
// ─────────────────────────────────────────

const nombreAlumno = (a: { nombre: string; apellidos: string }) => `${a.nombre} ${a.apellidos}`.trim();

type FilaAlumnoTarea = Omit<AlumnoTarea, 'horasRealizadas' | 'horasPendientes' | 'conRelacion'>;

/**
 * Horas pendientes con el mismo calculo que el Panel: el horario de la
 * relacion desde la fecha de inicio hasta hoy, sin festivos. Sin relacion
 * todavia no ha hecho ninguna.
 */
function alumnosConHoras(filas: FilaAlumnoTarea[], hoy: Date = new Date()): AlumnoTarea[] {
  return filas.map(a => {
    const total = Number(a.totalHorasFFE) || 0;
    const horas = AnulacionFFEDAO.preview(a.id, hoy);
    return {
      ...a,
      totalHorasFFE: total,
      horasRealizadas: horas?.horasRealizadas ?? 0,
      horasPendientes: horas?.horasPendientes ?? total,
      conRelacion: !!horas,
    };
  });
}

/** SQLite guarda prioridadDinamica como 0/1. */
const filaTarea = (t: Tarea | undefined): Tarea | undefined =>
  t && { ...t, prioridadDinamica: !!t.prioridadDinamica };

// ─── GF-96: etiquetas y asignados de las tareas ─────────────────────────────

export const EtiquetasDAO = {
  /** Las fijas (asignada a mi / a otros) primero; despues, por nombre. */
  listar: (): Etiqueta[] =>
    db.prepare(`SELECT id, nombre, color, sistema FROM etiquetas
      ORDER BY CASE sistema WHEN 'asignada_mi' THEN 0 WHEN 'asignada_otros' THEN 1 ELSE 2 END, nombre COLLATE NOCASE`).all() as Etiqueta[],
  get: (id: number): Etiqueta | undefined =>
    db.prepare('SELECT id, nombre, color, sistema FROM etiquetas WHERE id = ?').get(id) as Etiqueta | undefined,
  existeNombre: (nombre: string, salvoId = 0): boolean =>
    !!db.prepare('SELECT 1 FROM etiquetas WHERE nombre = ? COLLATE NOCASE AND id <> ?').get(nombre.trim(), salvoId),
  crear: (nombre: string, color: string): number =>
    Number(db.prepare('INSERT INTO etiquetas (nombre, color) VALUES (?, ?)').run(nombre.trim(), color).lastInsertRowid),
  /** A las fijas solo se les cambia el color: el nombre se conserva. */
  actualizar: (id: number, nombre: string, color: string): boolean =>
    db.prepare('UPDATE etiquetas SET nombre = CASE WHEN sistema IS NULL THEN ? ELSE nombre END, color = ? WHERE id = ?')
      .run(nombre.trim(), color, id).changes > 0,
  /** Se quita tambien de las tareas que la tenian (ON DELETE CASCADE). Las fijas no se borran. */
  borrar: (id: number): boolean =>
    db.prepare('DELETE FROM etiquetas WHERE id = ? AND sistema IS NULL').run(id).changes > 0,
};

/**
 * GF-122: relaciones de las tareas que cumplen `filtro` (sobre t, la tabla
 * tareas), vistas desde cada una y agrupadas por tarea. Primero los
 * bloqueos; despues, por titulo.
 */
const relacionesPorTarea = (filtro: string, ...params: unknown[]): Map<number, RelacionTarea[]> => {
  const filas = db.prepare(`
    SELECT t.id AS tareaId, r.id, r.origenId, r.tipo, o.id AS otraId, o.titulo, o.estado
    FROM tarea_relaciones r
    JOIN tareas t ON t.id IN (r.origenId, r.destinoId)
    JOIN tareas o ON o.id = CASE WHEN r.origenId = t.id THEN r.destinoId ELSE r.origenId END
    WHERE ${filtro}
    ORDER BY CASE r.tipo WHEN 'bloquea' THEN 0 ELSE 1 END, o.titulo COLLATE NOCASE
  `).all(...params) as Array<{ tareaId: number; id: number; origenId: number; tipo: string; otraId: number; titulo: string; estado: RelacionTarea['tarea']['estado'] }>;
  const res = new Map<number, RelacionTarea[]>();
  for (const f of filas) {
    const rel: RelacionTarea = { id: f.id, tipo: tipoRelacionDesde(f.tareaId, f), tarea: { id: f.otraId, titulo: f.titulo, estado: f.estado } };
    res.set(f.tareaId, [...(res.get(f.tareaId) ?? []), rel]);
  }
  return res;
};

export const RelacionesTareaDAO = {
  /**
   * Relaciona dos tareas. Entre dos tareas hay como mucho una relacion: si ya
   * habia otra (de cualquier tipo o sentido), se sustituye.
   */
  relacionar: (tareaId: number, otraId: number, tipo: TipoRelacionTarea): number => db.transaction(() => {
    const f = filaRelacionTarea(tareaId, otraId, tipo);
    RelacionesTareaDAO.quitarEntre(tareaId, otraId);
    return Number(db.prepare('INSERT INTO tarea_relaciones (origenId, destinoId, tipo) VALUES (?, ?, ?)')
      .run(f.origenId, f.destinoId, f.tipo).lastInsertRowid);
  })(),
  quitarEntre: (a: number, b: number) =>
    db.prepare('DELETE FROM tarea_relaciones WHERE (origenId = ? AND destinoId = ?) OR (origenId = ? AND destinoId = ?)').run(a, b, b, a),
  /** Quita una relacion de la tarea (la de otra tarea no se toca). */
  quitar: (tareaId: number, relacionId: number): boolean =>
    db.prepare('DELETE FROM tarea_relaciones WHERE id = ? AND ? IN (origenId, destinoId)').run(relacionId, tareaId).changes > 0,
  quitarDeTarea: (tareaId: number) =>
    db.prepare('DELETE FROM tarea_relaciones WHERE origenId = ? OR destinoId = ?').run(tareaId, tareaId),
  deTarea: (tareaId: number): RelacionTarea[] => relacionesPorTarea('t.id = ?', tareaId).get(tareaId) ?? [],
};

/**
 * Etiquetas de las tareas que cumplen `filtro` (una condicion sobre t, la
 * tabla tareas), agrupadas por tarea.
 */
const etiquetasPorTarea = (filtro: string, ...params: unknown[]): Map<number, Etiqueta[]> => {
  const filas = db.prepare(`
    SELECT te.tareaId, e.id, e.nombre, e.color FROM tarea_etiquetas te
    JOIN etiquetas e ON e.id = te.etiquetaId AND e.sistema IS NULL
    JOIN tareas t ON t.id = te.tareaId
    WHERE ${filtro} ORDER BY e.nombre COLLATE NOCASE
  `).all(...params) as Array<Etiqueta & { tareaId: number }>;
  const res = new Map<number, Etiqueta[]>();
  for (const { tareaId, ...e } of filas) res.set(tareaId, [...(res.get(tareaId) ?? []), e]);
  return res;
};

/**
 * Asignados de las tareas que cumplen `filtro`, con su nombre. Los que ya no
 * existen (un contacto o un alumno borrado) no salen; sin ninguno, la tarea
 * esta sin asignar.
 */
const asignadosPorTarea = (filtro: string, ...params: unknown[]): Map<number, AsignadoResumen[]> => {
  const filas = db.prepare(`
    SELECT ta.tareaId, ta.tipo, ta.refId,
      CASE ta.tipo
        WHEN 'profesor' THEN (SELECT TRIM(nombre || ' ' || apellidos) FROM profesores ORDER BY id LIMIT 1)
        WHEN 'centro'   THEN (SELECT nombre FROM centros_educativos WHERE id = ta.refId)
        WHEN 'empresa'  THEN (SELECT nombre FROM empresas WHERE id = ta.refId)
        WHEN 'alumno'   THEN (SELECT TRIM(nombre || ' ' || apellidos) FROM alumnos WHERE id = ta.refId)
        WHEN 'contacto' THEN (SELECT nombre FROM contactos WHERE id = ta.refId)
      END AS nombre,
      CASE ta.tipo WHEN 'profesor' THEN 0 WHEN 'centro' THEN 1 WHEN 'empresa' THEN 2 WHEN 'alumno' THEN 3 ELSE 4 END AS orden
    FROM tarea_asignados ta JOIN tareas t ON t.id = ta.tareaId
    WHERE ${filtro}
  `).all(...params) as Array<AsignadoResumen & { tareaId: number; nombre: string | null; orden: number }>;
  const res = new Map<number, Array<AsignadoResumen & { orden: number }>>();
  for (const f of filas) {
    if (f.nombre === null && f.tipo !== 'profesor') continue;
    const a = { tipo: f.tipo, refId: f.refId, nombre: f.nombre || 'Profesor', orden: f.orden };
    res.set(f.tareaId, [...(res.get(f.tareaId) ?? []), a]);
  }
  const ordenado = new Map<number, AsignadoResumen[]>();
  for (const [id, lista] of res) {
    ordenado.set(id, lista
      .sort((x, y) => x.orden - y.orden || x.nombre.localeCompare(y.nombre, 'es'))
      .map(({ orden: _o, ...a }) => a));
  }
  return ordenado;
};

/** El profesor, como asignable. */
const asignadoProfesor = (): AsignadoResumen => {
  const p = db.prepare('SELECT TRIM(nombre || \' \' || apellidos) AS nombre FROM profesores ORDER BY id LIMIT 1').get() as { nombre: string } | undefined;
  return { tipo: 'profesor', refId: 0, nombre: p?.nombre || 'Profesor' };
};

const guardarEtiquetasTarea = (tareaId: number, etiquetaIds: number[]) => {
  db.prepare('DELETE FROM tarea_etiquetas WHERE tareaId = ?').run(tareaId);
  // Las fijas no se guardan: salen de a quien este asignada la tarea.
  const ins = db.prepare('INSERT OR IGNORE INTO tarea_etiquetas (tareaId, etiquetaId) SELECT ?, id FROM etiquetas WHERE id = ? AND sistema IS NULL');
  for (const e of etiquetaIds) ins.run(tareaId, e);
};

/** Las fijas, por su clave de sistema. */
const etiquetasSistema = (): Map<string, Etiqueta> =>
  new Map((db.prepare('SELECT id, nombre, color, sistema FROM etiquetas WHERE sistema IS NOT NULL').all() as Etiqueta[])
    .map(e => [e.sistema!, e]));

/** La etiqueta fija (si toca) delante de las que eligio el profesor. */
const conEtiquetaFija = (fijas: Map<string, Etiqueta>, asignados: AsignadoResumen[], etiquetas: Etiqueta[]): Etiqueta[] => {
  const clave = etiquetaDeAsignacion(asignados);
  const fija = clave ? fijas.get(clave) : undefined;
  return fija ? [fija, ...etiquetas] : etiquetas;
};

/** Las tareas de match y las manuales sin elegir son del profesor. */
const asignarAlProfesor = (tareaId: number) =>
  db.prepare("INSERT OR IGNORE INTO tarea_asignados (tareaId, tipo, refId) VALUES (?, 'profesor', 0)").run(tareaId);

const guardarAsignadosTarea = (tareaId: number, asignados: Asignado[]) => {
  db.prepare('DELETE FROM tarea_asignados WHERE tareaId = ?').run(tareaId);
  const ins = db.prepare('INSERT OR IGNORE INTO tarea_asignados (tareaId, tipo, refId) VALUES (?, ?, ?)');
  for (const a of asignados) ins.run(tareaId, a.tipo, a.refId);
};

export const TareasDAO = {
  /** Pendientes por vencimiento (las sin fecha al final); realizadas, la ultima primero. */
  listar: (estado: EstadoTarea): TareaListado[] => {
    const orden = estado === 'PENDIENTE'
      ? 'fechaVencimiento IS NULL, fechaVencimiento, id'
      : 'fechaRealizada DESC, id DESC';
    const tareas = (db.prepare(`SELECT * FROM tareas WHERE estado = ? ORDER BY ${orden}`).all(estado) as Tarea[])
      .map(t => filaTarea(t)!);
    if (tareas.length === 0) return [];

    const alumnos = db.prepare(`
      SELECT ta.tareaId, a.id, a.nombre, a.apellidos FROM tarea_alumnos ta
      JOIN alumnos a ON a.id = ta.alumnoId
      JOIN tareas t ON t.id = ta.tareaId
      WHERE t.estado = ? ORDER BY a.apellidos, a.nombre
    `).all(estado) as Array<{ tareaId: number; id: number; nombre: string; apellidos: string }>;
    const empresas = db.prepare(`
      SELECT te.tareaId, e.id, e.nombre FROM tarea_empresas te
      JOIN empresas e ON e.id = te.empresaId
      JOIN tareas t ON t.id = te.tareaId
      WHERE t.estado = ? ORDER BY e.nombre
    `).all(estado) as Array<{ tareaId: number; id: number; nombre: string }>;

    const progreso = new Map((db.prepare(`
      SELECT s.tareaId, COUNT(*) AS total, SUM(s.hecha) AS hechas FROM tarea_subtareas s
      JOIN tareas t ON t.id = s.tareaId WHERE t.estado = ? GROUP BY s.tareaId
    `).all(estado) as Array<{ tareaId: number; total: number; hechas: number }>).map(p => [p.tareaId, p]));

    const etiquetas = etiquetasPorTarea('t.estado = ?', estado);
    const asignados = asignadosPorTarea('t.estado = ?', estado);
    const relaciones = relacionesPorTarea('t.estado = ?', estado);
    const fijas = etiquetasSistema();

    return tareas.map(t => ({
      ...t,
      relaciones: relaciones.get(t.id!) ?? [],
      alumnos: alumnos.filter(a => a.tareaId === t.id).map(a => ({ id: a.id, nombre: nombreAlumno(a) })),
      empresas: empresas.filter(e => e.tareaId === t.id).map(e => ({ id: e.id, nombre: e.nombre })),
      etiquetas: conEtiquetaFija(fijas, asignados.get(t.id!) ?? [], etiquetas.get(t.id!) ?? []),
      asignados: asignados.get(t.id!) ?? [],
      subtareasTotal: progreso.get(t.id!)?.total ?? 0,
      subtareasHechas: progreso.get(t.id!)?.hechas ?? 0,
    }));
  },

  get: (id: number): Tarea | undefined =>
    filaTarea(db.prepare('SELECT * FROM tareas WHERE id = ?').get(id) as Tarea | undefined),

  contarPendientes: (): number =>
    (db.prepare("SELECT COUNT(*) AS n FROM tareas WHERE estado = 'PENDIENTE'").get() as { n: number }).n,

  /** La tarea con la informacion completa de los alumnos y empresas asociados. */
  detalle: (id: number): TareaDetalle | undefined => {
    const tarea = TareasDAO.get(id);
    if (!tarea) return undefined;

    const camposAlumno = 'a.id, a.nombre, a.apellidos, a.dni, a.emailEduca, a.emailPersonal, a.tlfn, a.totalHorasFFE';
    const alumnos = alumnosConHoras(db.prepare(`
      SELECT ${camposAlumno}
      FROM tarea_alumnos ta JOIN alumnos a ON a.id = ta.alumnoId
      WHERE ta.tareaId = ? ORDER BY a.apellidos, a.nombre
    `).all(id) as FilaAlumnoTarea[]);

    const empresasBase = db.prepare(`
      SELECT e.id, e.nombre, e.cif, e.direccion, e.ciudad, e.email, e.tlfn, e.personaContacto, e.comentarios
      FROM tarea_empresas te JOIN empresas e ON e.id = te.empresaId
      WHERE te.tareaId = ? ORDER BY e.nombre
    `).all(id) as Omit<EmpresaTarea, 'tutores' | 'alumnosAplicados' | 'alumnosElegidos'>[];

    const tutoresDe = db.prepare('SELECT id, nombre, apellidos, email, tlfn FROM empresa_tutores WHERE empresaId = ? ORDER BY apellidos, nombre');
    const interesadosDe = db.prepare(`
      SELECT ${camposAlumno} FROM alumnos a
      WHERE a.id IN (SELECT i.alumnoId FROM intereses i WHERE i.empresaId = ? AND i.interesado = ?)
      ORDER BY a.apellidos, a.nombre
    `);

    const empresas: EmpresaTarea[] = empresasBase.map(e => ({
      ...e,
      tutores: tutoresDe.all(e.id) as TutorTarea[],
      alumnosAplicados: alumnosConHoras(interesadosDe.all(e.id, 'alumno') as FilaAlumnoTarea[]),
      alumnosElegidos: alumnosConHoras(interesadosDe.all(e.id, 'empresa') as FilaAlumnoTarea[]),
    }));

    const asignados = asignadosPorTarea('t.id = ?', id).get(id) ?? [];
    return {
      ...tarea, alumnos, empresas, subtareas: SubtareasDAO.listar(id),
      relaciones: RelacionesTareaDAO.deTarea(id),
      etiquetas: conEtiquetaFija(etiquetasSistema(), asignados, etiquetasPorTarea('t.id = ?', id).get(id) ?? []),
      asignados,
      vinculo: TareasDAO.vinculo(tarea),
    };
  },

  /**
   * GF-117: el convenio o la relacion a cuyo detalle lleva una tarea
   * automatica. Las del plan formativo, el seguimiento y la valoracion son del
   * alumno: llevan a su relacion. Las de match aun no tienen ninguno.
   */
  vinculo: (tarea: Pick<Tarea, 'origenTipo' | 'origenId'>): VinculoTarea | null => {
    const { origenTipo, origenId } = tarea;
    if (!origenTipo || !origenId) return null;
    if (origenTipo === 'convenio' || origenTipo === 'relacion') {
      const tabla = origenTipo === 'convenio' ? 'convenios' : 'relaciones';
      return db.prepare(`SELECT 1 FROM ${tabla} WHERE id = ?`).get(origenId) ? { tipo: origenTipo, id: origenId } : null;
    }
    if ((DOCUMENTOS_ALUMNO as string[]).includes(origenTipo)) {
      const a = db.prepare('SELECT relacionId FROM alumnos WHERE id = ?').get(origenId) as { relacionId: number | null } | undefined;
      return a?.relacionId ? { tipo: 'relacion', id: a.relacionId } : null;
    }
    return null;
  },

  /**
   * GF-117: las tareas automaticas de un convenio, o de una relacion (la suya
   * y las de los documentos de sus alumnos). Primero las pendientes.
   */
  vinculadas: (tipo: 'convenio' | 'relacion', id: number): TareaVinculada[] => {
    const campos = 'id, titulo, estado, origenTipo, fechaVencimiento';
    const orden = "ORDER BY estado = 'REALIZADA', id";
    if (tipo === 'convenio') {
      return db.prepare(`SELECT ${campos} FROM tareas WHERE origenTipo = 'convenio' AND origenId = ? ${orden}`).all(id) as TareaVinculada[];
    }
    const docs = DOCUMENTOS_ALUMNO.map(() => '?').join(', ');
    return db.prepare(`
      SELECT ${campos} FROM tareas
      WHERE (origenTipo = 'relacion' AND origenId = ?)
         OR (origenTipo IN (${docs}) AND origenId IN (SELECT id FROM alumnos WHERE relacionId = ?))
      ${orden}
    `).all(id, ...DOCUMENTOS_ALUMNO, id) as TareaVinculada[];
  },

  /**
   * A quien se puede asignar una tarea con esos alumnos y empresas (GF-96):
   * el profesor, los centros educativos (GF-109), las empresas (no sus tutores, GF-115), los alumnos asociados, los
   * elegidos por esas empresas y los que han aplicado a ellas (una sola vez
   * cada uno), y los contactos del
 * «Grupo de tareas».
   */
  asignables: (alumnoIds: number[], empresaIds: number[]): Array<AsignadoResumen & { detalle?: string }> => {
    const marcas = (n: number) => Array(n).fill('?').join(',') || 'NULL';
    const empresas = db.prepare(`SELECT id, nombre FROM empresas WHERE id IN (${marcas(empresaIds.length)}) ORDER BY nombre COLLATE NOCASE`)
      .all(...empresaIds) as Array<{ id: number; nombre: string }>;
    const asociados = db.prepare(`SELECT id, nombre, apellidos FROM alumnos WHERE id IN (${marcas(alumnoIds.length)})`)
      .all(...alumnoIds) as Array<{ id: number; nombre: string; apellidos: string }>;
    const aplicados = db.prepare(`
      SELECT DISTINCT a.id, a.nombre, a.apellidos FROM alumnos a
      JOIN intereses i ON i.alumnoId = a.id AND i.interesado = 'alumno'
      WHERE i.empresaId IN (${marcas(empresaIds.length)})
    `).all(...empresaIds) as Array<{ id: number; nombre: string; apellidos: string }>;
    // GF-100: tambien los elegidos por la empresa (la asignacion rapida a
    // estudiantes empieza por ellos).
    const elegidos = db.prepare(`
      SELECT DISTINCT a.id, a.nombre, a.apellidos FROM alumnos a
      JOIN intereses i ON i.alumnoId = a.id AND i.interesado = 'empresa'
      WHERE i.empresaId IN (${marcas(empresaIds.length)})
    `).all(...empresaIds) as Array<{ id: number; nombre: string; apellidos: string }>;
    const alumnos = new Map<number, { nombre: string; apellidos: string; detalle: string }>();
    for (const a of asociados) alumnos.set(a.id, { ...a, detalle: 'Asociado a la tarea' });
    for (const a of elegidos) if (!alumnos.has(a.id)) alumnos.set(a.id, { ...a, detalle: 'Elegido por la empresa' });
    for (const a of aplicados) if (!alumnos.has(a.id)) alumnos.set(a.id, { ...a, detalle: 'Ha aplicado' });
    // Solo los contactos del «Grupo de tareas», para no ofrecer todos.
    const contactos = db.prepare(`
      SELECT DISTINCT c.id, c.nombre, c.email FROM contactos c
      JOIN grupo_miembros m ON m.tipoOrigen = 'contacto' AND m.origenId = c.id
      JOIN grupos_contactos g ON g.id = m.grupoId AND g.sistema = 'tareas'
      ORDER BY c.nombre COLLATE NOCASE
    `).all() as Array<{ id: number; nombre: string; email: string }>;

    const centros = db.prepare('SELECT id, nombre, ciudad FROM centros_educativos ORDER BY nombre COLLATE NOCASE')
      .all() as Array<{ id: number; nombre: string; ciudad: string }>;

    return [
      asignadoProfesor(),
      ...centros.map(c => ({ tipo: 'centro' as const, refId: c.id, nombre: c.nombre, detalle: c.ciudad })),
      ...empresas.map(e => ({ tipo: 'empresa' as const, refId: e.id, nombre: e.nombre })),
      ...[...alumnos.entries()]
        .sort(([, x], [, y]) => x.apellidos.localeCompare(y.apellidos, 'es') || x.nombre.localeCompare(y.nombre, 'es'))
        .map(([id, a]) => ({ tipo: 'alumno' as const, refId: id, nombre: `${a.nombre} ${a.apellidos}`.trim(), detalle: a.detalle })),
      ...contactos.map(c => ({ tipo: 'contacto' as const, refId: c.id, nombre: c.nombre, detalle: c.email })),
    ];
  },

  crear: (datos: DatosTarea): number => {
    const d = normalizarDatosTarea(datos);
    return db.transaction(() => {
      const info = db.prepare('INSERT INTO tareas (titulo, descripcion, fechaVencimiento, prioridad, prioridadDinamica) VALUES (?, ?, ?, ?, ?)')
        .run(d.titulo, d.descripcion, d.fechaVencimiento, prioridadEfectiva(d), d.prioridadDinamica ? 1 : 0);
      const id = Number(info.lastInsertRowid);
      TareasDAO.guardarAsociaciones(id, d.alumnoIds, d.empresaIds);
      if (d.etiquetaIds) guardarEtiquetasTarea(id, d.etiquetaIds);
      if (d.asignados) guardarAsignadosTarea(id, d.asignados);
      else asignarAlProfesor(id);
      return id;
    })();
  },

  /** Solo se editan las pendientes; devuelve false si no se pudo. */
  actualizar: (id: number, datos: DatosTarea): boolean => {
    const d = normalizarDatosTarea(datos);
    return db.transaction(() => {
      const info = db.prepare(`
        UPDATE tareas SET titulo = ?, descripcion = ?, fechaVencimiento = ?, prioridad = ?, prioridadDinamica = ?
        WHERE id = ? AND estado = 'PENDIENTE'
      `).run(d.titulo, d.descripcion, d.fechaVencimiento, prioridadEfectiva(d), d.prioridadDinamica ? 1 : 0, id);
      if (info.changes === 0) return false;
      TareasDAO.guardarAsociaciones(id, d.alumnoIds, d.empresaIds);
      if (d.etiquetaIds) guardarEtiquetasTarea(id, d.etiquetaIds);
      if (d.asignados) guardarAsignadosTarea(id, d.asignados);
      // GF-121: la fecha o el titulo pueden haber cambiado. El aviso no se
      // borra: el recalculo lo pone al dia, o lo quita si ya no vence, sin
      // volver a sacarlo en pantalla si estaba pospuesto.
      return true;
    })();
  },

  /**
   * GF-103: cambia desde el detalle el titulo, la descripcion, la fecha o las
   * etiquetas de una tarea pendiente, sin tocar el resto.
   */
  cambiarCampos: (id: number, cambios: CambiosTarea): boolean => db.transaction(() => {
    const tarea = TareasDAO.get(id);
    if (!tarea || tarea.estado !== 'PENDIENTE') return false;
    const d = normalizarDatosTarea(fusionarCambiosTarea(tarea, cambios));
    db.prepare('UPDATE tareas SET titulo = ?, descripcion = ?, fechaVencimiento = ?, prioridad = ?, prioridadDinamica = ? WHERE id = ?')
      .run(d.titulo, d.descripcion, d.fechaVencimiento, prioridadEfectiva(d), d.prioridadDinamica ? 1 : 0, id);
    if (d.etiquetaIds) guardarEtiquetasTarea(id, d.etiquetaIds);
    // GF-121: el aviso lo pone al dia el recalculo (ver `actualizar`).
    return true;
  })(),

  /**
   * Cambia solo a quien esta asignada una tarea pendiente (GF-96, desde el
   * detalle). Se quedan los que se pueden asignar con sus alumnos y empresas.
   */
  asignar: (id: number, asignados: Asignado[]): boolean => db.transaction(() => {
    const tarea = TareasDAO.get(id);
    if (!tarea || tarea.estado !== 'PENDIENTE') return false;
    const alumnoIds = (db.prepare('SELECT alumnoId FROM tarea_alumnos WHERE tareaId = ?').all(id) as Array<{ alumnoId: number }>).map(r => r.alumnoId);
    const empresaIds = (db.prepare('SELECT empresaId FROM tarea_empresas WHERE tareaId = ?').all(id) as Array<{ empresaId: number }>).map(r => r.empresaId);
    const validos = new Set(TareasDAO.asignables(alumnoIds, empresaIds).map(a => `${a.tipo}:${a.refId}`));
    guardarAsignadosTarea(id, asignados.filter(a => validos.has(`${a.tipo}:${a.refId}`)));
    return true;
  })(),

  guardarAsociaciones: (id: number, alumnoIds: number[], empresaIds: number[]) => {
    db.prepare('DELETE FROM tarea_alumnos WHERE tareaId = ?').run(id);
    db.prepare('DELETE FROM tarea_empresas WHERE tareaId = ?').run(id);
    const insA = db.prepare('INSERT OR IGNORE INTO tarea_alumnos (tareaId, alumnoId) SELECT ?, id FROM alumnos WHERE id = ?');
    const insE = db.prepare('INSERT OR IGNORE INTO tarea_empresas (tareaId, empresaId) SELECT ?, id FROM empresas WHERE id = ?');
    for (const a of alumnoIds) insA.run(id, a);
    for (const e of empresaIds) insE.run(id, e);
  },

  cambiarEstado: (id: number, estado: EstadoTarea): boolean => {
    return db.transaction(() => {
      const info = db.prepare(`
        UPDATE tareas SET estado = ?, fechaRealizada = CASE WHEN ? = 'REALIZADA' THEN datetime('now', 'localtime') ELSE NULL END
        WHERE id = ?
      `).run(estado, estado, id);
      if (info.changes === 0) return false;
      // GF-81: terminada la tarea de una relacion, llegan las del plan
      // formativo de sus alumnos.
      const t = TareasDAO.get(id);
      if (estado === 'REALIZADA' && t?.origenTipo === 'relacion' && t.origenId) {
        const alumnos = db.prepare('SELECT id FROM alumnos WHERE relacionId = ?').all(t.origenId) as Array<{ id: number }>;
        for (const a of alumnos) TareasDAO.sincronizarDocumentosAlumno(a.id, { plan_formativo: true });
      }
      // Realizada: su aviso desaparece. Vuelta a pendiente: si ya ha
      // vencido, el aviso se vuelve a crear en la siguiente generacion, y la
      // prioridad dinamica se pone al dia.
      TareasDAO.quitarAvisos(id);
      if (estado === 'PENDIENTE') TareasDAO.recalcularPrioridades();
      return true;
    })();
  },

  borrar: (id: number): boolean => {
    return db.transaction(() => {
      TareasDAO.quitarAvisos(id);
      RelacionesTareaDAO.quitarDeTarea(id);
      db.prepare('DELETE FROM tarea_subtareas WHERE tareaId = ?').run(id);
      return db.prepare('DELETE FROM tareas WHERE id = ?').run(id).changes > 0;
    })();
  },

  /**
   * Pone al dia la prioridad de las pendientes con prioridad dinamica. Se
   * llama al arrancar la aplicacion (con la generacion de avisos).
   */
  recalcularPrioridades: (hoy: string = localISO()) => {
    const tareas = db.prepare(`
      SELECT id, prioridad, fechaVencimiento FROM tareas
      WHERE estado = 'PENDIENTE' AND prioridadDinamica = 1 AND fechaVencimiento IS NOT NULL
    `).all() as Array<{ id: number; prioridad: string; fechaVencimiento: string }>;
    const upd = db.prepare('UPDATE tareas SET prioridad = ? WHERE id = ?');
    db.transaction(() => {
      for (const t of tareas) {
        const p = calcularPrioridadDinamica(t.fechaVencimiento, hoy);
        if (p !== t.prioridad) upd.run(p, t.id);
      }
    })();
  },

  // ── Tareas automaticas (GF-81) ──────────────────────────────

  /**
   * Pone al dia la tarea automatica de un convenio o una relacion:
   * - Si no tiene y `crearSiNoExiste` (al generarlo, o al cambiar de estado),
   *   se crea, salvo que ya este completado.
   * - Al cambiar de estado: titulo nuevo, vence en una semana desde hoy, vuelve
   *   a pendiente si estaba realizada y se quitan sus avisos.
   * - Al crearla y en cada cambio de estado se asigna a quien tiene que hacer
   *   avanzar el documento (GF-109), aunque el profesor la hubiera reasignado.
   * - Al completarse: se marca como realizada, con los asignados que tenga.
   * - Sin cambio de estado solo se rehacen el titulo y las asociaciones (el
   *   numero, la empresa o los alumnos pueden haber cambiado).
   * La descripcion solo se pone al crearla: el profesor puede ampliarla.
   */
  sincronizarAutomatica: (tipo: OrigenTarea, origenId: number, datos: DatosTareaAutomatica, crearSiNoExiste: boolean, hoy: string = localISO()) => {
    db.transaction(() => {
      const tarea = db.prepare('SELECT * FROM tareas WHERE origenTipo = ? AND origenId = ? ORDER BY id DESC LIMIT 1')
        .get(tipo, origenId) as Tarea | undefined;
      const vence = sumarDias(hoy, PLAZO_TAREA_AUTOMATICA_DIAS);

      if (!tarea) {
        if (!crearSiNoExiste || datos.completado) return;
        const info = db.prepare(`
          INSERT INTO tareas (titulo, descripcion, fechaVencimiento, prioridad, prioridadDinamica, origenTipo, origenId, origenEstado)
          VALUES (?, ?, ?, ?, 1, ?, ?, ?)
        `).run(datos.titulo, datos.descripcion, vence, calcularPrioridadDinamica(vence, hoy), tipo, origenId, datos.estado);
        TareasDAO.guardarAsociaciones(Number(info.lastInsertRowid), datos.alumnoIds, datos.empresaIds);
        guardarAsignadosTarea(Number(info.lastInsertRowid), asignadosAutomaticos(datos));
        return;
      }

      const id = tarea.id!;
      TareasDAO.guardarAsociaciones(id, datos.alumnoIds, datos.empresaIds);
      if (tarea.origenEstado === datos.estado) {
        db.prepare('UPDATE tareas SET titulo = ? WHERE id = ?').run(datos.titulo, id);
        // La relacion puede pasar a un convenio de otra empresa sin cambiar de
        // estado: la asignada dejaria de ser la suya.
        const empresas = db.prepare("SELECT refId FROM tarea_asignados WHERE tareaId = ? AND tipo = 'empresa'").all(id) as Array<{ refId: number }>;
        if (empresas.some(e => !datos.empresaIds.includes(e.refId))) guardarAsignadosTarea(id, asignadosAutomaticos(datos));
        return;
      }

      if (datos.completado) {
        db.prepare(`
          UPDATE tareas SET titulo = ?, origenEstado = ?, estado = 'REALIZADA',
            fechaRealizada = COALESCE(fechaRealizada, datetime('now', 'localtime'))
          WHERE id = ?
        `).run(datos.titulo, datos.estado, id);
      } else {
        db.prepare(`
          UPDATE tareas SET titulo = ?, origenEstado = ?, estado = 'PENDIENTE', fechaRealizada = NULL,
            fechaVencimiento = ?, prioridadDinamica = 1, prioridad = ?
          WHERE id = ?
        `).run(datos.titulo, datos.estado, vence, calcularPrioridadDinamica(vence, hoy), id);
        guardarAsignadosTarea(id, asignadosAutomaticos(datos));
      }
      TareasDAO.quitarAvisos(id);
    })();
  },

  /** Al borrar el convenio o la relacion: se van sus tareas pendientes; las realizadas quedan sueltas. */
  quitarAutomaticas: (tipo: OrigenTarea, origenId: number) => {
    db.transaction(() => {
      const pendientes = db.prepare("SELECT id FROM tareas WHERE origenTipo = ? AND origenId = ? AND estado = 'PENDIENTE'")
        .all(tipo, origenId) as Array<{ id: number }>;
      for (const { id } of pendientes) TareasDAO.borrar(id);
      db.prepare('UPDATE tareas SET origenTipo = NULL, origenId = NULL WHERE origenTipo = ? AND origenId = ?').run(tipo, origenId);
    })();
  },

  sincronizarConvenio: (convenioId: number, crearSiNoExiste: boolean) => {
    const c = ConvenioDAO.getById(convenioId);
    if (!c) return;
    const empresa = EmpresaDAO.getById(c.empresaId);
    TareasDAO.sincronizarAutomatica('convenio', convenioId, tareaDeConvenio(c, empresa?.nombre ?? ''), crearSiNoExiste);
  },

  sincronizarRelacion: (relacionId: number, crearSiNoExiste: boolean) => {
    const r = RelacionAlumnoDAO.getById(relacionId);
    if (!r) return;
    const alumnos = (r.alumnos ?? []).map(a => ({ id: a.id!, nombre: a.nombre, apellidos: a.apellidos }));
    TareasDAO.sincronizarAutomatica('relacion', relacionId,
      tareaDeRelacion(r, r.empresa ? { id: r.empresa.id!, nombre: r.empresa.nombre } : null, alumnos,
        ConvenioDAO.getById(r.convenioId)?.centroId ?? null), crearSiNoExiste);
    // Las de los documentos de cada alumno: el plan formativo cuando la
    // relacion se completa; seguimiento y valoracion si su fin esta a un mes.
    for (const a of alumnos) {
      TareasDAO.sincronizarDocumentosAlumno(a.id, { plan_formativo: true, seguimiento: true, valoracion: true });
    }
  },

  // ── Tareas de match (GF-84) ────────────────────────────────────────────

  /** El alumno se ha interesado por la empresa y la empresa por el alumno. */
  hayMatch: (alumnoId: number, empresaId: number): boolean => {
    const r = db.prepare(`
      SELECT COUNT(DISTINCT interesado) AS n FROM intereses
      WHERE alumnoId = ? AND empresaId = ? AND interesado IN ('alumno', 'empresa')
    `).get(alumnoId, empresaId) as { n: number };
    return r.n === 2;
  },

  /** Convenio de la empresa en el curso del alumno (el mas reciente). */
  convenioDeMatch: (empresaId: number, cursoId: number | null | undefined): Convenio | undefined => {
    return db.prepare(`
      SELECT * FROM convenios WHERE empresaId = ? AND (? IS NULL OR cursoId = ?)
      ORDER BY id DESC LIMIT 1
    `).get(empresaId, cursoId ?? null, cursoId ?? null) as Convenio | undefined;
  },

  tareaMatchPendiente: (tipo: OrigenMatch, origenId: number): Tarea | undefined => {
    return db.prepare(`
      SELECT * FROM tareas WHERE origenTipo = ? AND origenId = ? AND estado = 'PENDIENTE'
      ORDER BY id DESC LIMIT 1
    `).get(tipo, origenId) as Tarea | undefined;
  },

  /** Alumnos de una tarea de match, en el orden en que se anadieron. */
  alumnosDeTareaMatch: (tareaId: number) => {
    return db.prepare(`
      SELECT a.id, a.nombre, a.apellidos, a.relacionId FROM tarea_alumnos ta JOIN alumnos a ON a.id = ta.alumnoId
      WHERE ta.tareaId = ? ORDER BY ta.rowid
    `).all(tareaId) as Array<{ id: number; nombre: string; apellidos: string; relacionId: number | null }>;
  },

  /** Titulo, descripcion y asociaciones de una tarea de match con estos alumnos. */
  datosMatch: (tarea: Tarea, alumnos: Array<{ id: number; nombre: string; apellidos: string }>): DatosTareaAutomatica | null => {
    if (tarea.origenTipo === 'match_convenio') {
      const empresa = EmpresaDAO.getById(tarea.origenId!);
      return empresa ? tareaDeMatchConvenio({ id: empresa.id!, nombre: empresa.nombre }, alumnos) : null;
    }
    if (tarea.origenTipo === 'match_relacion') {
      const convenio = ConvenioDAO.getById(tarea.origenId!);
      const empresa = convenio ? EmpresaDAO.getById(convenio.empresaId) : undefined;
      return convenio && empresa ? tareaDeMatchRelacion(convenio, { id: empresa.id!, nombre: empresa.nombre }, alumnos) : null;
    }
    return null;
  },

  /**
   * Cambia los alumnos de una tarea de match y rehace su descripcion para que
   * los nombre a todos (GF-87). Solo si el profesor no la ha cambiado: si es la
   * que se genero para los alumnos de antes, o la de solo el primero (la que
   * ponia la GF-84 aunque hubiera mas).
   */
  cambiarAlumnosMatch: (tareaId: number, cambio: () => void) => {
    const tarea = db.prepare('SELECT * FROM tareas WHERE id = ?').get(tareaId) as Tarea | undefined;
    if (!tarea) return;
    const antes = TareasDAO.alumnosDeTareaMatch(tareaId);
    const generadas = [antes, antes.slice(0, 1)]
      .filter(lista => lista.length > 0)
      .map(lista => TareasDAO.datosMatch(tarea, lista)?.descripcion);
    cambio();
    const despues = TareasDAO.alumnosDeTareaMatch(tareaId);
    if (despues.length === 0 || !generadas.includes(tarea.descripcion ?? '')) return;
    const datos = TareasDAO.datosMatch(tarea, despues);
    if (datos && datos.descripcion !== tarea.descripcion) {
      db.prepare('UPDATE tareas SET descripcion = ? WHERE id = ?').run(datos.descripcion, tareaId);
    }
  },

  /**
   * Al hacer match: sin convenio, la tarea de convenio; con convenio, la de
   * relacion. No se duplican: si ya hay una pendiente para esa empresa (o ese
   * convenio) se le anade el alumno, y si el convenio ya tiene pendiente la
   * tarea de alguna de sus relaciones no se crea otra. El alumno que ya esta
   * en una relacion no genera nada.
   */
  sincronizarMatch: (alumnoId: number, empresaId: number, hoy: string = localISO()) => {
    db.transaction(() => {
      if (!TareasDAO.hayMatch(alumnoId, empresaId)) return;
      const alumno = db.prepare('SELECT id, nombre, apellidos, cursoId, relacionId FROM alumnos WHERE id = ?')
        .get(alumnoId) as { id: number; nombre: string; apellidos: string; cursoId: number | null; relacionId: number | null } | undefined;
      if (!alumno || alumno.relacionId) return;
      const empresa = EmpresaDAO.getById(empresaId);
      if (!empresa) return;
      const e = { id: empresaId, nombre: empresa.nombre };

      const convenio = TareasDAO.convenioDeMatch(empresaId, alumno.cursoId);
      let tipo: OrigenMatch;
      let origenId: number;
      let datos: DatosTareaAutomatica;
      if (!convenio) {
        tipo = 'match_convenio';
        origenId = empresaId;
        datos = tareaDeMatchConvenio(e, [alumno]);
      } else {
        tipo = 'match_relacion';
        origenId = convenio.id!;
        datos = tareaDeMatchRelacion(convenio, e, [alumno]);
      }

      const existente = TareasDAO.tareaMatchPendiente(tipo, origenId);
      if (existente) {
        TareasDAO.cambiarAlumnosMatch(existente.id!, () => {
          db.prepare('INSERT OR IGNORE INTO tarea_alumnos (tareaId, alumnoId) VALUES (?, ?)').run(existente.id, alumnoId);
        });
        return;
      }
      if (convenio) {
        const relacionPendiente = db.prepare(`
          SELECT 1 FROM tareas t JOIN relaciones r ON t.origenTipo = 'relacion' AND t.origenId = r.id
          WHERE r.convenioId = ? AND t.estado = 'PENDIENTE' LIMIT 1
        `).get(convenio.id);
        if (relacionPendiente) return;
      }

      const vence = sumarDias(hoy, PLAZO_TAREA_AUTOMATICA_DIAS);
      const info = db.prepare(`
        INSERT INTO tareas (titulo, descripcion, fechaVencimiento, prioridad, prioridadDinamica, origenTipo, origenId, origenEstado)
        VALUES (?, ?, ?, ?, 1, ?, ?, ?)
      `).run(datos.titulo, datos.descripcion, vence, calcularPrioridadDinamica(vence, hoy), tipo, origenId, ESTADO_MATCH);
      TareasDAO.guardarAsociaciones(Number(info.lastInsertRowid), datos.alumnoIds, datos.empresaIds);
      asignarAlProfesor(Number(info.lastInsertRowid));
    })();
  },

  /**
   * Quita de las tareas de match pendientes a los alumnos que ya no hacen
   * match con su empresa o que ya estan en una relacion. La que se queda sin
   * alumnos se borra.
   */
  depurarMatch: (empresaId: number) => {
    db.transaction(() => {
      const tareas = db.prepare(`
        SELECT t.id FROM tareas t
        WHERE t.estado = 'PENDIENTE' AND (
          (t.origenTipo = 'match_convenio' AND t.origenId = ?)
          OR (t.origenTipo = 'match_relacion' AND t.origenId IN (SELECT id FROM convenios WHERE empresaId = ?))
        )
      `).all(empresaId, empresaId) as Array<{ id: number }>;
      for (const { id } of tareas) {
        const salen = TareasDAO.alumnosDeTareaMatch(id).filter(a => a.relacionId || !TareasDAO.hayMatch(a.id, empresaId));
        if (salen.length === 0) continue;
        TareasDAO.cambiarAlumnosMatch(id, () => {
          for (const a of salen) db.prepare('DELETE FROM tarea_alumnos WHERE tareaId = ? AND alumnoId = ?').run(id, a.id);
        });
        const quedan = db.prepare('SELECT COUNT(*) AS n FROM tarea_alumnos WHERE tareaId = ?').get(id) as { n: number };
        if (quedan.n === 0) TareasDAO.borrar(id);
      }
    })();
  },

  /**
   * GF-98: al completarse (validarse) un convenio, los alumnos que ya habian
   * hecho match con la empresa y no tienen relacion reciben la tarea de
   * «Gestionar relacion», igual que si el match se hiciera ahora. Solo los del
   * curso de ese convenio (el que les toca por convenioDeMatch).
   */
  matchesAlCompletarConvenio: (convenioId: number, hoy: string = localISO()) => {
    const c = ConvenioDAO.getById(convenioId);
    if (!c || c.estado !== 'COMPLETADO') return;
    const alumnos = db.prepare(`
      SELECT a.id, a.cursoId FROM alumnos a
      WHERE a.relacionId IS NULL AND a.id IN (
        SELECT alumnoId FROM intereses WHERE empresaId = ? AND interesado IN ('alumno', 'empresa')
        GROUP BY alumnoId HAVING COUNT(DISTINCT interesado) = 2
      )
      ORDER BY a.id
    `).all(c.empresaId) as Array<{ id: number; cursoId: number | null }>;
    for (const a of alumnos) {
      if (TareasDAO.convenioDeMatch(c.empresaId, a.cursoId)?.id !== convenioId) continue;
      TareasDAO.sincronizarMatch(a.id, c.empresaId, hoy);
    }
  },

  /**
   * Al crear el convenio, su tarea de match pasa a ser la del convenio en vez
   * de crear otra. Se llama antes de sincronizarConvenio.
   */
  adoptarMatchConvenio: (convenioId: number) => {
    const c = ConvenioDAO.getById(convenioId);
    if (!c) return;
    const yaTiene = db.prepare("SELECT 1 FROM tareas WHERE origenTipo = 'convenio' AND origenId = ?").get(convenioId);
    if (yaTiene) return;
    const match = TareasDAO.tareaMatchPendiente('match_convenio', c.empresaId);
    if (!match) return;
    db.prepare("UPDATE tareas SET origenTipo = 'convenio', origenId = ?, origenEstado = NULL WHERE id = ?").run(convenioId, match.id);
  },

  /**
   * Al crear o cambiar una relacion: los alumnos que ya estan en ella salen de
   * la tarea de match de su convenio. Si no queda ninguno y la relacion es
   * nueva, la tarea de match pasa a ser la de la relacion en vez de crear otra.
   * Se llama antes de sincronizarRelacion.
   */
  adoptarMatchRelacion: (relacionId: number, esNueva: boolean) => {
    const r = db.prepare('SELECT convenioId FROM relaciones WHERE id = ?').get(relacionId) as { convenioId: number } | undefined;
    if (!r) return;
    const match = TareasDAO.tareaMatchPendiente('match_relacion', r.convenioId);
    if (!match) return;
    const alumnos = db.prepare(`
      SELECT a.id, a.relacionId FROM tarea_alumnos ta JOIN alumnos a ON a.id = ta.alumnoId WHERE ta.tareaId = ?
    `).all(match.id) as Array<{ id: number; relacionId: number | null }>;
    const enEsta = alumnos.some(a => a.relacionId === relacionId);
    const sinRelacion = alumnos.filter(a => !a.relacionId);
    const yaTiene = db.prepare("SELECT 1 FROM tareas WHERE origenTipo = 'relacion' AND origenId = ?").get(relacionId);
    if (esNueva && enEsta && sinRelacion.length === 0 && !yaTiene) {
      db.prepare("UPDATE tareas SET origenTipo = 'relacion', origenId = ?, origenEstado = NULL WHERE id = ?").run(relacionId, match.id);
      return;
    }
    const c = ConvenioDAO.getById(r.convenioId);
    if (c) TareasDAO.depurarMatch(c.empresaId);
  },

  /** La relacion esta completada, o su tarea se ha marcado como realizada. */
  relacionFinalizada: (relacionId: number): boolean => {
    const r = db.prepare('SELECT estado FROM relaciones WHERE id = ?').get(relacionId) as { estado: string } | undefined;
    if (!r) return false;
    if (r.estado === 'COMPLETADO') return true;
    return !!db.prepare("SELECT 1 FROM tareas WHERE origenTipo = 'relacion' AND origenId = ? AND estado = 'REALIZADA'").get(relacionId);
  },

  /**
   * Tareas del plan formativo, el seguimiento y la valoracion de un alumno.
   * `crear` dice cuales se pueden crear si no existen; aun asi, el plan
   * formativo solo se crea con la relacion finalizada, y el seguimiento y la
   * valoracion a un mes o menos del fin. Las que ya existen siguen el estado
   * del documento. Sin relacion (ha salido de ella, anulacion o borrado), se
   * quitan las pendientes.
   *
   * GF-116: con `manual` (el estado lo ha cambiado el usuario, p. ej. al
   * iniciar el proceso desde Relaciones) se crean sin esperar a esos plazos.
   * Y si lo devuelve a su estado inicial fuera de plazo, se quita la tarea: se
   * habia iniciado antes de tiempo. Dentro de plazo se queda, como si la
   * hubiera creado la aplicacion.
   */
  sincronizarDocumentosAlumno: (alumnoId: number, crear: Partial<Record<DocumentoAlumno, boolean>>, hoy: string = localISO(), manual = false) => {
    const a = db.prepare(`
      SELECT a.id AS alumnoId, a.nombre, a.apellidos, a.fechaFin, a.relacionId,
        a.estadoPlanFormativo, a.estadoSeguimiento, a.estadoValoracion,
        r.numRelacion, e.id AS empresaId, e.nombre AS empresaNombre
      FROM alumnos a
      JOIN relaciones r ON r.id = a.relacionId
      JOIN convenios c ON c.id = r.convenioId
      JOIN empresas e ON e.id = c.empresaId
      WHERE a.id = ?
    `).get(alumnoId) as (AlumnoDocumentos & { relacionId: number }) | undefined;

    if (!a) {
      for (const doc of DOCUMENTOS_ALUMNO) TareasDAO.quitarAutomaticas(doc, alumnoId);
      return;
    }
    const enPlazo: Record<DocumentoAlumno, boolean> = {
      plan_formativo: TareasDAO.relacionFinalizada(a.relacionId),
      seguimiento: enPlazoSeguimiento(a.fechaFin, hoy),
      valoracion: enPlazoSeguimiento(a.fechaFin, hoy),
    };
    for (const doc of DOCUMENTOS_ALUMNO) {
      const datos = tareaDeDocumento(doc, a);
      if (manual && crear[doc] && !enPlazo[doc] && datos.estado === ESTADO_INICIAL_DOCUMENTO[doc]) {
        TareasDAO.quitarAutomaticas(doc, alumnoId);
        continue;
      }
      TareasDAO.sincronizarAutomatica(doc, alumnoId, datos, !!crear[doc] && (manual || enPlazo[doc]), hoy);
    }
  },

  /**
   * Al arrancar: seguimiento y valoracion de los alumnos a los que les queda
   * un mes o menos. Solo los que aun no han terminado, para no llenar de
   * tareas los cursos pasados.
   */
  generarTareasSeguimiento: (hoy: string = localISO()) => {
    const alumnos = db.prepare(`
      SELECT id FROM alumnos
      WHERE relacionId IS NOT NULL AND fechaFin IS NOT NULL AND fechaFin >= ? AND fechaFin <= ?
        AND (estadoSeguimiento <> 'RECIBIDO' OR estadoValoracion <> 'RECIBIDO')
    `).all(hoy, sumarMeses(hoy, 1)) as Array<{ id: number }>;
    for (const { id } of alumnos) {
      TareasDAO.sincronizarDocumentosAlumno(id, { seguimiento: true, valoracion: true }, hoy);
    }
  },

  quitarAvisos: (id: number) => {
    db.prepare('DELETE FROM avisos WHERE tarea_id = ?').run(id);
  },

  /**
   * GF-121: pone al dia los avisos de tareas. Los de tareas que ya no estan
   * pendientes o ya no vencen (se cambio la fecha) se quitan; los demas
   * conservan su estado (pospuesto o no) con el texto al dia, y se crean los
   * que falten con `estadoNuevos`.
   */
  recalcularAvisos: (hoy: string = localISO(), estadoNuevos: 'pendiente' | 'pospuesto' = 'pendiente') => {
    db.transaction(() => {
      const filas = db.prepare(`
        SELECT a.id, a.asunto, a.descripcion, t.estado, t.titulo, t.descripcion AS tDescripcion, t.fechaVencimiento
        FROM avisos a LEFT JOIN tareas t ON t.id = a.tarea_id
        WHERE a.tarea_id IS NOT NULL AND a.estado IN ('pendiente', 'pospuesto')
      `).all() as Array<{ id: number; asunto: string; descripcion: string; estado: Tarea['estado'] | null; titulo: string; tDescripcion: string | null; fechaVencimiento: string | null }>;
      const borrar = db.prepare('DELETE FROM avisos WHERE id = ?');
      const reescribir = db.prepare('UPDATE avisos SET asunto = ?, descripcion = ? WHERE id = ?');
      for (const f of filas) {
        if (!f.estado || !tareaVencida({ estado: f.estado, fechaVencimiento: f.fechaVencimiento }, hoy)) { borrar.run(f.id); continue; }
        const { asunto, descripcion } = textoAvisoTarea({ titulo: f.titulo, descripcion: f.tDescripcion ?? '', fechaVencimiento: f.fechaVencimiento }, hoy);
        if (asunto !== f.asunto || descripcion !== f.descripcion) reescribir.run(asunto, descripcion, f.id);
      }
      TareasDAO.generarAvisosVencidas(hoy, estadoNuevos);
    })();
  },

  /**
   * Crea el aviso de cada tarea pendiente que ha llegado a su fecha y aun no
   * lo tiene. Si el aviso esta pospuesto no se duplica.
   */
  generarAvisosVencidas: (hoy: string = localISO(), estado: 'pendiente' | 'pospuesto' = 'pendiente') => {
    const tareas = db.prepare(`
      SELECT t.* FROM tareas t
      WHERE t.estado = 'PENDIENTE' AND t.fechaVencimiento IS NOT NULL AND t.fechaVencimiento <= ?
        AND NOT EXISTS (SELECT 1 FROM avisos a WHERE a.tarea_id = t.id AND a.estado IN ('pendiente', 'pospuesto'))
    `).all(hoy) as Tarea[];
    for (const t of tareas) {
      if (!tareaVencida(t, hoy)) continue;
      const { asunto, descripcion } = textoAvisoTarea(t, hoy);
      const id = AvisosDAO.crear({ fecha_aviso: hoy, asunto, descripcion, origen: 'automatico', tipo_aviso: 'tarea', tarea_id: t.id! });
      if (estado === 'pospuesto') AvisosDAO.posponer(id);
    }
  },
};


// ─────────────────────────────────────────
//  SUBTAREAS (GF-82)
// ─────────────────────────────────────────

const filaSubtarea = (s: Subtarea): Subtarea => ({ ...s, hecha: !!s.hecha });

export const SubtareasDAO = {
  /** Las pendientes en su orden y las hechas al final. */
  listar: (tareaId: number): Subtarea[] => ordenarSubtareas(
    (db.prepare('SELECT id, tareaId, titulo, descripcion, hecha, orden FROM tarea_subtareas WHERE tareaId = ?')
      .all(tareaId) as Subtarea[]).map(filaSubtarea),
  ),

  get: (id: number): Subtarea | undefined => {
    const s = db.prepare('SELECT id, tareaId, titulo, descripcion, hecha, orden FROM tarea_subtareas WHERE id = ?').get(id) as Subtarea | undefined;
    return s && filaSubtarea(s);
  },

  /** Siguiente orden: al final de todas. */
  siguienteOrden: (tareaId: number): number =>
    (db.prepare('SELECT COALESCE(MAX(orden), -1) + 1 AS n FROM tarea_subtareas WHERE tareaId = ?').get(tareaId) as { n: number }).n,

  crear: (tareaId: number, titulo: string, descripcion: string): number => {
    const info = db.prepare('INSERT INTO tarea_subtareas (tareaId, titulo, descripcion, orden) VALUES (?, ?, ?, ?)')
      .run(tareaId, titulo.trim(), descripcion.trim(), SubtareasDAO.siguienteOrden(tareaId));
    return Number(info.lastInsertRowid);
  },

  actualizar: (id: number, titulo: string, descripcion: string) => {
    db.prepare('UPDATE tarea_subtareas SET titulo = ?, descripcion = ? WHERE id = ?').run(titulo.trim(), descripcion.trim(), id);
  },

  /**
   * Hecha o no. En los dos casos pasa al final de su grupo: la que se
   * completa va detras de todas, y la que se reabre, detras de las pendientes.
   */
  marcar: (id: number, hecha: boolean) => {
    const s = SubtareasDAO.get(id);
    if (!s || s.hecha === hecha) return;
    db.prepare('UPDATE tarea_subtareas SET hecha = ?, orden = ? WHERE id = ?')
      .run(hecha ? 1 : 0, SubtareasDAO.siguienteOrden(s.tareaId), id);
  },

  /** Nuevo orden (arrastrar y soltar): los ids en orden; los que falten quedan detras. */
  reordenar: (tareaId: number, ids: number[]) => {
    db.transaction(() => {
      const upd = db.prepare('UPDATE tarea_subtareas SET orden = ? WHERE id = ? AND tareaId = ?');
      ids.forEach((id, i) => upd.run(i, id, tareaId));
      const resto = db.prepare('SELECT id FROM tarea_subtareas WHERE tareaId = ? ORDER BY orden, id').all(tareaId) as Array<{ id: number }>;
      let n = ids.length;
      for (const { id } of resto) if (!ids.includes(id)) upd.run(n++, id, tareaId);
    })();
  },

  borrar: (id: number) => {
    db.prepare('DELETE FROM tarea_subtareas WHERE id = ?').run(id);
  },
};

// ─────────────────────────────────────────
//  FFE - VALORACIONES FINALES
// ─────────────────────────────────────────

export const FFEValoracionFinalDAO = {
  getAll: (): FFEValoracionFinal[] => {
    return db.prepare('SELECT * FROM ffe_valoraciones_final ORDER BY orden ASC').all() as FFEValoracionFinal[];
  },
  create: (data: { codigo: string; valor: string; orden: number }): number => {
    const info = db.prepare('INSERT INTO ffe_valoraciones_final (codigo, valor, orden) VALUES (?, ?, ?)').run(data.codigo, data.valor, data.orden);
    return Number(info.lastInsertRowid);
  },
  update: (id: number, data: { codigo: string; valor: string; orden: number }): void => {
    db.prepare('UPDATE ffe_valoraciones_final SET codigo = ?, valor = ?, orden = ? WHERE id = ?').run(data.codigo, data.valor, data.orden, id);
  },
  delete: (id: number): void => {
    db.prepare('DELETE FROM ffe_valoraciones_final WHERE id = ?').run(id);
  },
};

// ─────────────────────────────────────────
//  FFE - MOTIVOS NO REALIZACIÓN
// ─────────────────────────────────────────

export const FFEMotivoNoRealizacionDAO = {
  getAll: (): FFEMotivoNoRealizacion[] => {
    return db.prepare('SELECT * FROM ffe_motivos_no_realizacion ORDER BY orden ASC').all() as FFEMotivoNoRealizacion[];
  },
  create: (data: { codigo: string; valor: string; orden: number }): number => {
    const info = db.prepare('INSERT INTO ffe_motivos_no_realizacion (codigo, valor, orden) VALUES (?, ?, ?)').run(data.codigo, data.valor, data.orden);
    return Number(info.lastInsertRowid);
  },
  update: (id: number, data: { codigo: string; valor: string; orden: number }): void => {
    db.prepare('UPDATE ffe_motivos_no_realizacion SET codigo = ?, valor = ?, orden = ? WHERE id = ?').run(data.codigo, data.valor, data.orden, id);
  },
  delete: (id: number): void => {
    db.prepare('DELETE FROM ffe_motivos_no_realizacion WHERE id = ?').run(id);
  },
};

// ─────────────────────────────────────────
//  FFE - EVALUACIONES
// ─────────────────────────────────────────

export const FFEEvaluacionDAO = {
  getByAlumno: (alumnoId: number): FFEEvaluacion | undefined => {
    return db.prepare('SELECT * FROM ffe_evaluaciones WHERE alumnoId = ?').get(alumnoId) as FFEEvaluacion | undefined;
  },
  getByAlumnoAndRelacion: (alumnoId: number, relacionId: number): FFEEvaluacion | undefined => {
    return db.prepare('SELECT * FROM ffe_evaluaciones WHERE alumnoId = ? AND relacionId = ?').get(alumnoId, relacionId) as FFEEvaluacion | undefined;
  },
  upsert: (alumnoId: number, relacionId: number | null, fechaEvaluacion: string | null, valoracionFinalId: number | null, motivoNoRealizacionId: number | null): void => {
    const existing = db.prepare('SELECT id FROM ffe_evaluaciones WHERE alumnoId = ? AND relacionId IS ?').get(alumnoId, relacionId ?? null) as { id: number } | undefined;
    if (existing) {
      db.prepare('UPDATE ffe_evaluaciones SET fechaEvaluacion = ?, valoracionFinalId = ?, motivoNoRealizacionId = ? WHERE id = ?').run(fechaEvaluacion, valoracionFinalId, motivoNoRealizacionId, existing.id);
    } else {
      db.prepare('INSERT INTO ffe_evaluaciones (alumnoId, relacionId, fechaEvaluacion, valoracionFinalId, motivoNoRealizacionId) VALUES (?, ?, ?, ?, ?)').run(alumnoId, relacionId, fechaEvaluacion, valoracionFinalId, motivoNoRealizacionId);
    }
  },
};

// ─────────────────────────────────────────
//  FFE - ANULACIONES
// ─────────────────────────────────────────

const mapAnulacionRow = (r: any): AnulacionFFE => ({
  id: r.id,
  alumnoId: r.alumno_id,
  nombreAlumno: r.nombre_alumno,
  apellidosAlumno: r.apellidos_alumno,
  dniAlumno: r.dni_alumno,
  totalHorasOriginal: r.total_horas_original,
  horasRealizadas: r.horas_realizadas,
  totalHorasNuevo: r.total_horas_nuevo,
  empresa: r.empresa,
  cif: r.cif,
  tutor: r.tutor,
  refRelacion: r.ref_relacion,
  fechaInicio: r.fecha_inicio,
  fechaAnulacion: r.fecha_anulacion,
  motivo: r.motivo,
  fechaHora: r.fecha_hora,
});

const ANULACION_SNAPSHOT_SQL = `
  SELECT a.id as alumnoId, a.nombre, a.apellidos, a.dni, a.fechaInicio, a.fechaFin,
         a.totalHorasFFE, a.relacionId, a.cursoId,
         r.numRelacion, r.horario, r.convenioId, r.tutorEmpresaId,
         e.nombre as empresaNombre, e.cif,
         t.nombre as tutorNombre, t.apellidos as tutorApellidos
  FROM alumnos a
  JOIN relaciones r ON a.relacionId = r.id
  LEFT JOIN convenios c ON r.convenioId = c.id
  LEFT JOIN empresas e ON c.empresaId = e.id
  LEFT JOIN empresa_tutores t ON r.tutorEmpresaId = t.id
  WHERE a.id = ?
`;

const horasRealizadasHasta = (row: any, hasta: Date): number => {
  const total = Number(row.totalHorasFFE) || 0;
  if (!row.horario || total <= 0) return 0;
  const profesor = ProfesorDAO.get();
  const pid = profesor?.id || 0;
  const config = ConfiguracionDAO.getConfig(pid, 'festivos');
  const usarFestivos = config.usar_festivos !== '0';
  const usarFestivosEmpresa = config.usar_festivos_empresa === '1';
  const empresaFestivosByCiudad = usarFestivosEmpresa ? EmpresaFestivosDAO.getAll(pid) : {};
  const personalizados = row.alumnoId != null ? AlumnoFestivosDAO.getByAlumno(row.alumnoId) : undefined;
  const festivosSkip = conjuntoSaltar(
    getFestivosSkipConvenio(
      createFestivosCache(),
      row.convenioId,
      usarFestivos,
      usarFestivosEmpresa,
      empresaFestivosByCiudad
    ),
    personalizados
  );
  return calcularHorasRealizadasFFE({
    fechaInicio: row.fechaInicio,
    totalHorasFFE: total,
    horario: safeParse(row.horario, {}),
    festivosSkip,
  }, hasta);
};

export const AnulacionFFEDAO = {
  preview: (alumnoId: number, hasta: Date): AnulacionPreview | null => {
    const row = db.prepare(ANULACION_SNAPSHOT_SQL).get(alumnoId) as any;
    if (!row) return null;
    const totalHoras = Number(row.totalHorasFFE) || 0;
    const realizadas = horasRealizadasHasta(row, hasta);
    return {
      totalHoras,
      horasRealizadas: realizadas,
      horasPendientes: Math.max(0, totalHoras - realizadas),
      fechaInicio: row.fechaInicio ?? null,
    };
  },

  anular: (alumnoId: number, fechaAnulacion: string, motivo: string): { ok: boolean; error?: string; horasRealizadas?: number; totalHorasNuevo?: number; relacionId?: number; referencia?: string | null } => {
    const motivoTrim = (motivo || '').trim();
    if (!motivoTrim) return { ok: false, error: 'El motivo es obligatorio' };

    const alumno = db.prepare('SELECT id, relacionId, fechaInicio FROM alumnos WHERE id = ?').get(alumnoId) as any;
    if (!alumno) return { ok: false, error: 'Alumno no encontrado' };
    if (!alumno.relacionId) return { ok: false, error: 'El alumno no tiene una relación activa' };

    if (alumno.fechaInicio && fechaAnulacion < alumno.fechaInicio) {
      return { ok: false, error: 'La fecha de anulación no puede ser anterior al inicio de la relación' };
    }
    const hoyLocal = formatDateLocalStr(new Date());
    if (fechaAnulacion > hoyLocal) {
      return { ok: false, error: 'La fecha de anulación no puede ser posterior a hoy' };
    }

    const row = db.prepare(ANULACION_SNAPSHOT_SQL).get(alumnoId) as any;
    if (!row) return { ok: false, error: 'Alumno no encontrado' };

    const totalHoras = Number(row.totalHorasFFE) || 0;
    const hastaDate = parseFechaLocal(fechaAnulacion);
    const realizadas = hastaDate ? horasRealizadasHasta(row, hastaDate) : 0;
    const horasPendientes = Math.max(0, totalHoras - realizadas);

    db.transaction(() => {
      db.prepare(`
        INSERT INTO historico_anulaciones_ffe
          (alumno_id, nombre_alumno, apellidos_alumno, dni_alumno, total_horas_original,
           horas_realizadas, total_horas_nuevo, empresa, cif, tutor, ref_relacion,
           fecha_inicio, fecha_anulacion, motivo)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        alumnoId, row.nombre, row.apellidos, row.dni, totalHoras, realizadas, horasPendientes,
        row.empresaNombre || null, row.cif || null,
        row.tutorNombre ? `${row.tutorNombre} ${row.tutorApellidos || ''}`.trim() : null,
        row.numRelacion || null,
        row.fechaInicio || null,
        fechaAnulacion,
        motivoTrim
      );

      db.prepare(`
        UPDATE alumnos SET
          totalHorasFFE = ?,
          relacionId = NULL,
          fechaInicio = NULL,
          fechaFin = NULL,
          estadoPlanFormativo = 'PENDIENTE_ENVIAR_ESTUDIANTE',
          estadoSeguimiento = 'PENDIENTE',
          estadoValoracion = 'PENDIENTE'
        WHERE id = ?
      `).run(horasPendientes, alumnoId);

      if (row.convenioId) syncEmpresaEstadistica(row.convenioId);
    })();

    return { ok: true, horasRealizadas: realizadas, totalHorasNuevo: horasPendientes, relacionId: row.relacionId ?? undefined, referencia: row.numRelacion ?? null };
  },
};

// ─────────────────────────────────────────
//  FFE - RA RESULTADOS
// ─────────────────────────────────────────

export const FFEResultadoRADAO = {
  getByAlumnoAndRelacion: (alumnoId: number, relacionId: number): FFEResultadoRA[] => {
    return db.prepare('SELECT * FROM ffe_ra_resultados WHERE alumnoId = ? AND relacionId = ?').all(alumnoId, relacionId) as FFEResultadoRA[];
  },
  batchSave: (alumnoId: number, relacionId: number, entries: Array<{ modulo: string; codigoRa: string; nombreRa: string; aprobado: boolean }>): void => {
    const del = db.prepare('DELETE FROM ffe_ra_resultados WHERE alumnoId = ? AND relacionId = ?');
    const ins = db.prepare('INSERT INTO ffe_ra_resultados (alumnoId, relacionId, modulo, codigoRa, nombreRa, aprobado) VALUES (?, ?, ?, ?, ?, ?)');
    const tx = db.transaction(() => {
      del.run(alumnoId, relacionId);
      for (const e of entries) {
        ins.run(alumnoId, relacionId, e.modulo, e.codigoRa, e.nombreRa, e.aprobado ? 1 : 0);
      }
    });
    tx();
  },
};

// ─────────────────────────────────────────
//  FFE - INFORME DE VALORACIÓN
// ─────────────────────────────────────────

export const FFEInformeDAO = {
  getInforme: (cursoId: number, fechaEvaluacion: string, detalleAcademicoId?: number): FFEInformeRow[] => {
    const evalDate = fechaEvaluacion ? new Date(fechaEvaluacion) : new Date();
    const rows = db.prepare(`
      SELECT
        a.id as alumnoId,
        a.nombre,
        a.apellidos,
        COALESCE(da.nivel, '') as nivel,
        a.totalHorasFFE,
        a.fechaInicio,
        a.fechaFin,
        a.relacionId
      FROM alumnos a
      LEFT JOIN detalles_academicos da ON da.id = a.detalleAcademicoId
      WHERE a.cursoId = ?
      ${detalleAcademicoId ? 'AND a.detalleAcademicoId = ?' : ''}
      ORDER BY a.apellidos ASC, a.nombre ASC
    `).all(cursoId, ...(detalleAcademicoId ? [detalleAcademicoId] : [])) as any[];

    return rows.map(r => {
      let resultadoFFE: string;
      let notaFinal: string;

      // Calculate horasRealizadas up to evalDate
      let horasRealizadas = 0;
      // Las horas de *este* nivel que se llevan cumplidas. Para 2º, las horas
      // del curso anterior van aparte y cuentan como realizadas, pero no son de
      // las que hay que hacer en este nivel: por eso se lleva la cuenta
      // separadas, que es lo que hace falta para saber cuántas faltan.
      let horasDeEsteNivel = 0;
      const total = Number(r.totalHorasFFE) || 0;
      const startDate = r.fechaInicio ? new Date(r.fechaInicio) : null;
      const endDate = r.fechaFin ? new Date(r.fechaFin) : null;

      if (startDate && endDate && endDate > startDate && total > 0) {
        const totalDays = (endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24);
        let daysElapsed = 0;
        if (evalDate > startDate) {
          daysElapsed = Math.min(
            (evalDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24),
            totalDays
          );
        }
        const progress = daysElapsed / totalDays;
        const hoursInLevel = Math.round(total * progress);
        horasDeEsteNivel = hoursInLevel;
        const isSecondYear = r.nivel === '2º';
        if (isSecondYear) {
          // 2nd year: total must sum to 500h; (500 - total) were done in 1st year
          const firstYearHours = Math.max(0, 500 - total);
          horasRealizadas = firstYearHours + hoursInLevel;
        } else {
          horasRealizadas = hoursInLevel;
        }
      } else {
        horasRealizadas = 0;
      }

      const evaluacion = db.prepare('SELECT * FROM ffe_evaluaciones WHERE alumnoId = ?').get(r.alumnoId) as FFEEvaluacion | undefined;

      if (evaluacion?.motivoNoRealizacionId) {
        const motivo = db.prepare('SELECT codigo FROM ffe_motivos_no_realizacion WHERE id = ?').get(evaluacion.motivoNoRealizacionId) as { codigo: string } | undefined;
        resultadoFFE = 'FFE No cursada';
        notaFinal = motivo?.codigo || '';
      } else if (r.relacionId) {
        const raResults = db.prepare('SELECT * FROM ffe_ra_resultados WHERE alumnoId = ? AND relacionId = ?').all(r.alumnoId, r.relacionId) as FFEResultadoRA[];
        const pendingRAs = raResults.filter(ra => !ra.aprobado);
        if (pendingRAs.length > 0) {
          const byModule = new Map<string, string[]>();
          for (const ra of pendingRAs) {
            const list = byModule.get(ra.modulo) || [];
            list.push(ra.codigoRa);
            byModule.set(ra.modulo, list);
          }
          resultadoFFE = Array.from(byModule.entries())
            .map(([modulo, ras]) => `${modulo} - ${ras.join(', ')}`)
            .join('\n');
        } else if (raResults.length > 0) {
          resultadoFFE = 'Todos los RA superados';
        } else {
          resultadoFFE = 'Sin evaluar';
        }
        if (evaluacion?.valoracionFinalId) {
          const vf = db.prepare('SELECT codigo FROM ffe_valoraciones_final WHERE id = ?').get(evaluacion.valoracionFinalId) as { codigo: string } | undefined;
          notaFinal = vf?.codigo || '';
        } else {
          notaFinal = '';
        }
      } else {
        resultadoFFE = 'FFE No cursada';
        notaFinal = evaluacion?.motivoNoRealizacionId
          ? (db.prepare('SELECT codigo FROM ffe_motivos_no_realizacion WHERE id = ?').get(evaluacion.motivoNoRealizacionId) as { codigo: string } | undefined)?.codigo || ''
          : '';
      }

      return {
        alumnoId: r.alumnoId,
        nombre: r.nombre,
        apellidos: r.apellidos,
        nivel: r.nivel,
        totalHorasFFE: r.totalHorasFFE,
        horasRealizadas,
        // Las pendientes se miden contra las horas de este nivel, no contra
        // `horasRealizadas`: en 2º esas llevan las del curso anterior, y
        // restarlas salía siempre en cero, que es justo lo contrario de lo que
        // le dice al profesor que le queda.
        horasPendientes: Math.max(0, total - horasDeEsteNivel),
        relacionId: r.relacionId,
        resultadoFFE,
        notaFinal,
      };
    });
  },
};

// ─────────────────────────────────────────
//  RECÁLCULO DE FECHAS
// ─────────────────────────────────────────

export function recalcularFechasAlumnos(profesorId: number): number {
  const config = ConfiguracionDAO.getConfig(profesorId, 'festivos');
  const usarFestivos = config.usar_festivos !== '0';
  const usarFestivosEmpresa = config.usar_festivos_empresa === '1';

  const alumnos = db.prepare(`
    SELECT a.id as alumnoId, a.fechaInicio, a.totalHorasFFE, a.relacionId,
           r.horario, r.convenioId
    FROM alumnos a
    JOIN relaciones r ON a.relacionId = r.id
    WHERE a.relacionId IS NOT NULL AND a.fechaInicio IS NOT NULL AND a.totalHorasFFE > 0
  `).all() as any[];

  // Build centro → festivos map
  const centroFestivosMap: Record<number, string[]> = {};
  for (const alumno of alumnos) {
    const conv = db.prepare('SELECT centroId FROM convenios WHERE id = ?').get(alumno.convenioId) as any;
    if (conv?.centroId && !centroFestivosMap[conv.centroId]) {
      const centro = db.prepare('SELECT festivos FROM centros_educativos WHERE id = ?').get(conv.centroId) as any;
      // safeParse y no JSON.parse: un `festivos` corrupto en la base hacia
      // lanzar el recalculo entero y dejar las fechas a medias.
      centroFestivosMap[conv.centroId] = centro?.festivos ? safeParse(centro.festivos, []) : [];
    }
  }

  // El desvio de cada alumno se lee de una vez para todo el recalculo.
  const personalizadosPorAlumno = AlumnoFestivosDAO.getMapByAlumnos(alumnos.map(a => a.alumnoId));

  const empresaFestivosByCiudad: Record<string, string[]> = {};
  if (usarFestivosEmpresa) {
    const raw = EmpresaFestivosDAO.getAll(profesorId);
    for (const [ciudad, fechas] of Object.entries(raw)) {
      empresaFestivosByCiudad[ciudad] = fechas;
    }
  }

  // Map convenioId → empresa ciudad
  const empresaCiudadByConvenio: Record<number, string> = {};
  for (const alumno of alumnos) {
    if (empresaCiudadByConvenio[alumno.convenioId] !== undefined) continue;
    const conv = db.prepare('SELECT empresaId FROM convenios WHERE id = ?').get(alumno.convenioId) as any;
    if (conv) {
      const empresa = db.prepare('SELECT ciudad FROM empresas WHERE id = ?').get(conv.empresaId) as any;
      if (empresa?.ciudad) empresaCiudadByConvenio[alumno.convenioId] = empresa.ciudad;
    }
  }

  const formatDateLocal = (date: Date): string => {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  };

  let contador = 0;
  const updateStmt = db.prepare('UPDATE alumnos SET fechaFin = ? WHERE id = ?');

  const transaction = db.transaction(() => {
    for (const alumno of alumnos) {
      const horario = safeParse(alumno.horario, {});
      if (!horario || Object.keys(horario).length === 0) continue;

      const conv = db.prepare('SELECT centroId FROM convenios WHERE id = ?').get(alumno.convenioId) as any;
      const centroFestivos: string[] = conv?.centroId ? (centroFestivosMap[conv.centroId] || []) : [];
      const empCiudad = empresaCiudadByConvenio[alumno.convenioId];
      const empFestivos: string[] = empCiudad ? (empresaFestivosByCiudad[empCiudad] || []) : [];

      // El conjunto heredado del convenio mas el desvio del alumno. Es el mismo
      // calculo que hacen el panel, Seguridad Social y la interfaz, asi que un
      // recalculo global no puede mover la fecha fin de un alumno mas que lo
      // que ya le showed su relacion.
      const saltar = conjuntoSaltar(
        new Set<string>([
          ...(usarFestivos ? centroFestivos : []),
          ...(usarFestivosEmpresa ? empFestivos : []),
        ]),
        personalizadosPorAlumno.get(alumno.alumnoId)
      );

      const startParts = alumno.fechaInicio.split('-').map(Number);
      let current = new Date(startParts[0], startParts[1] - 1, startParts[2]);
      let remainingHoras = alumno.totalHorasFFE;
      let iterations = 0;

      while (remainingHoras > 0 && iterations < 365) {
        const dateStr = formatDateLocal(current);
        const dayOfWeek = current.getDay();

        if (!saltar.has(dateStr)) {
          let dailyHoras = 0;
          switch (dayOfWeek) {
            case 1: dailyHoras = horario.lunes?.horas || 0; break;
            case 2: dailyHoras = horario.martes?.horas || 0; break;
            case 3: dailyHoras = horario.miercoles?.horas || 0; break;
            case 4: dailyHoras = horario.jueves?.horas || 0; break;
            case 5: dailyHoras = horario.viernes?.horas || 0; break;
            case 6: dailyHoras = horario.sabado?.horas || 0; break;
            case 0: dailyHoras = horario.domingo?.horas || 0; break;
          }
          remainingHoras -= dailyHoras;
        }

        if (remainingHoras > 0) current.setDate(current.getDate() + 1);
        iterations++;
      }

      // Sin dia con horas el bucle no consume nada y se agota: no hay fecha fin
      // que deducir. Se deja la que hubiera, en vez de escribir la fecha en la que
      // se acabaron las 365 vueltas, que no significa nada. Es el mismo criterio
      // que devuelve null en calculateEndDateForHours del cliente.
      if (remainingHoras > 0) continue;

      const nuevaFechaFin = formatDateLocal(current);
      updateStmt.run(nuevaFechaFin, alumno.alumnoId);
      contador++;
    }
  });

  transaction();
  return contador;
}

