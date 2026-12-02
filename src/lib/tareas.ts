/**
 * Gestor de tareas (GF-78).
 *
 * Una tarea tiene titulo, descripcion, fecha de vencimiento y estado, y puede
 * ir asociada a uno o varios alumnos y/o empresas (o a nada). Al llegar la
 * fecha de vencimiento se crea un aviso que se puede posponer pero no
 * descartar: desaparece cuando la tarea se marca como realizada.
 */

export type EstadoTarea = 'PENDIENTE' | 'REALIZADA';

export interface Tarea {
  id?: number;
  titulo: string;
  descripcion: string;
  /** YYYY-MM-DD, o null si no vence. */
  fechaVencimiento: string | null;
  estado: EstadoTarea;
  fechaRealizada?: string | null;
  created_at?: string;
}

/** Lo que llega del formulario al crear o editar. */
export interface DatosTarea {
  titulo: string;
  descripcion?: string;
  fechaVencimiento?: string | null;
  alumnoIds?: number[];
  empresaIds?: number[];
}

export interface AsociadoResumen { id: number; nombre: string }

/** Una fila del listado: la tarea con los nombres de lo que tiene asociado. */
export interface TareaListado extends Tarea {
  alumnos: AsociadoResumen[];
  empresas: AsociadoResumen[];
}

export interface AlumnoTarea {
  id: number;
  nombre: string;
  apellidos: string;
  dni: string;
  emailEduca: string;
  emailPersonal: string;
  tlfn: string;
  /** Horas de FFE del alumno, las hechas hasta hoy y las que le faltan. */
  totalHorasFFE: number;
  horasRealizadas: number;
  horasPendientes: number;
  /** Tiene relacion: sin ella no hay horario y aun no ha empezado. */
  conRelacion: boolean;
}

export interface TutorTarea {
  id: number;
  nombre: string;
  apellidos: string;
  email: string;
  tlfn: string;
}

export interface EmpresaTarea {
  id: number;
  nombre: string;
  cif: string;
  direccion: string;
  ciudad: string;
  email: string;
  tlfn: string;
  personaContacto: string | null;
  comentarios: string | null;
  tutores: TutorTarea[];
  /** Alumnos que han aplicado a la empresa (interés del alumno / CV enviado). */
  alumnosAplicados: AsociadoResumen[];
  /** Alumnos elegidos por la empresa (interés de la empresa). */
  alumnosElegidos: AsociadoResumen[];
}

/** El detalle: la tarea y toda la informacion de sus asociaciones. */
export interface TareaDetalle extends Tarea {
  alumnos: AlumnoTarea[];
  empresas: EmpresaTarea[];
}

const FECHA = /^\d{4}-\d{2}-\d{2}$/;

/** Formato YYYY-MM-DD y dia que existe (descarta 2026-02-30). */
const esFechaValida = (f: string) => {
  if (!FECHA.test(f)) return false;
  const [a, m, d] = f.split('-').map(Number);
  const fecha = new Date(a, m - 1, d);
  return fecha.getFullYear() === a && fecha.getMonth() === m - 1 && fecha.getDate() === d;
};

/** YYYY-MM-DD en hora local (no UTC: a las 00:30 en Madrid seguiria siendo ayer). */
export function localISO(d: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Normaliza lo que llega del formulario o de la API. */
export function normalizarDatosTarea(datos: Partial<DatosTarea> | null | undefined): Required<DatosTarea> {
  const ids = (v: unknown) => Array.isArray(v)
    ? [...new Set(v.map(Number).filter(n => Number.isInteger(n) && n > 0))]
    : [];
  const fecha = typeof datos?.fechaVencimiento === 'string' ? datos.fechaVencimiento.trim() : '';
  return {
    titulo: String(datos?.titulo ?? '').trim(),
    descripcion: String(datos?.descripcion ?? '').trim(),
    fechaVencimiento: fecha || null,
    alumnoIds: ids(datos?.alumnoIds),
    empresaIds: ids(datos?.empresaIds),
  };
}

/** Devuelve el error a mostrar, o null si los datos son validos. */
export function errorTarea(datos: Partial<DatosTarea> | null | undefined): string | null {
  const d = normalizarDatosTarea(datos);
  if (!d.titulo) return 'El título es obligatorio.';
  if (d.titulo.length > 200) return 'El título no puede tener más de 200 caracteres.';
  if (d.fechaVencimiento && !esFechaValida(d.fechaVencimiento)) return 'La fecha de vencimiento no es válida.';
  return null;
}

/** Ha llegado su fecha: pendiente y con vencimiento hoy o antes. */
export function tareaVencida(t: Pick<Tarea, 'estado' | 'fechaVencimiento'>, hoy: string = localISO()): boolean {
  return t.estado === 'PENDIENTE' && !!t.fechaVencimiento && t.fechaVencimiento <= hoy;
}

/** DD/MM/YYYY para mostrar. */
export function fechaCorta(f: string | null | undefined): string {
  if (!f || !FECHA.test(f)) return '';
  const [a, m, d] = f.split('-');
  return `${d}/${m}/${a}`;
}

/** Asunto y descripcion del aviso que se crea al vencer la tarea. */
export function textoAvisoTarea(t: Pick<Tarea, 'titulo' | 'descripcion' | 'fechaVencimiento'>, hoy: string = localISO()) {
  const vence = t.fechaVencimiento && t.fechaVencimiento < hoy
    ? `Venció el ${fechaCorta(t.fechaVencimiento)}`
    : 'Vence hoy';
  const resumen = (t.descripcion || '').trim();
  return {
    asunto: `Tarea: ${t.titulo}`,
    descripcion: resumen
      ? `${vence}. ${resumen.length > 160 ? `${resumen.slice(0, 157)}...` : resumen}`
      : `${vence}.`,
  };
}
