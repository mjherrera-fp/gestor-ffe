/**
 * Gestor de tareas (GF-78).
 *
 * Una tarea tiene titulo, descripcion, fecha de vencimiento y estado, y puede
 * ir asociada a uno o varios alumnos y/o empresas (o a nada). Al llegar la
 * fecha de vencimiento se crea un aviso que se puede posponer pero no
 * descartar: desaparece cuando la tarea se marca como realizada.
 */

import {
  ConvenioEstadoLabels, PlanFormativoEstadoLabels, RelacionEstadoLabels, SeguimientoEstadoLabels, ValoracionEstadoLabels,
  type ConvenioEstado, type PlanFormativoEstado, type RelacionEstado, type SeguimientoEstado, type ValoracionEstado,
} from '../types/index.ts';

export type EstadoTarea = 'PENDIENTE' | 'REALIZADA';

/**
 * De donde sale una tarea automatica (GF-81). Las de plan formativo,
 * seguimiento y valoracion son de cada alumno: su origenId es el del alumno.
 */
export type DocumentoAlumno = 'plan_formativo' | 'seguimiento' | 'valoracion';
/**
 * Las de match (GF-84) salen cuando alumno y empresa se interesan el uno por
 * el otro: sin convenio, la de convenio (origenId: la empresa); con convenio,
 * la de relacion (origenId: el convenio). Al crearse el convenio o la relacion
 * pasan a ser su tarea automatica.
 */
export type OrigenMatch = 'match_convenio' | 'match_relacion';

export type OrigenTarea = 'convenio' | 'relacion' | DocumentoAlumno | OrigenMatch;

export const DOCUMENTOS_ALUMNO: DocumentoAlumno[] = ['plan_formativo', 'seguimiento', 'valoracion'];

/** El estado con el que empieza cada documento del alumno (GF-116). */
export const ESTADO_INICIAL_DOCUMENTO: Record<DocumentoAlumno, string> = {
  plan_formativo: 'PENDIENTE_ENVIAR_ESTUDIANTE',
  seguimiento: 'PENDIENTE',
  valoracion: 'PENDIENTE',
};

export const NOMBRE_ORIGEN: Record<OrigenTarea, string> = {
  convenio: 'Convenio',
  relacion: 'Relación',
  plan_formativo: 'Plan formativo',
  seguimiento: 'Seguimiento',
  valoracion: 'Valoración',
  match_convenio: 'Match · convenio',
  match_relacion: 'Match · relación',
};

/** origenEstado de las tareas de match: no hay convenio o relacion que tenga estado. */
export const ESTADO_MATCH = 'MATCH';

/** P1 alta (rojo), P2 media (amarillo), P3 baja (verde). GF-79 */
export type PrioridadTarea = 'P1' | 'P2' | 'P3';

export const PRIORIDADES: Record<PrioridadTarea, { etiqueta: string; corta: string }> = {
  P1: { etiqueta: 'P1 - Alta', corta: 'P1' },
  P2: { etiqueta: 'P2 - Media', corta: 'P2' },
  P3: { etiqueta: 'P3 - Baja', corta: 'P3' },
};

export const PRIORIDAD_POR_DEFECTO: PrioridadTarea = 'P2';

export const esPrioridad = (v: unknown): v is PrioridadTarea => v === 'P1' || v === 'P2' || v === 'P3';

export interface Tarea {
  id?: number;
  titulo: string;
  descripcion: string;
  /** YYYY-MM-DD, o null si no vence. */
  fechaVencimiento: string | null;
  estado: EstadoTarea;
  prioridad: PrioridadTarea;
  /** La prioridad se calcula con los dias que faltan para el vencimiento. */
  prioridadDinamica: boolean;
  fechaRealizada?: string | null;
  created_at?: string;
  /** Tareas automaticas: el convenio o la relacion que la crea y su estado. */
  origenTipo?: OrigenTarea | null;
  origenId?: number | null;
  origenEstado?: string | null;
}

/** Lo que llega del formulario al crear o editar. */
export interface DatosTarea {
  titulo: string;
  descripcion?: string;
  fechaVencimiento?: string | null;
  prioridad?: PrioridadTarea;
  prioridadDinamica?: boolean;
  alumnoIds?: number[];
  empresaIds?: number[];
  /** GF-96. Sin mandar, se conservan las que tenga. */
  etiquetaIds?: number[];
  /** GF-96. Sin mandar: al crear, el profesor; al editar, se conservan. Vacio: sin asignar. */
  asignados?: Asignado[];
}

export interface AsociadoResumen { id: number; nombre: string }

/**
 * Etiquetas fijas (GF-96): se ponen solas segun a quien este asignada la
 * tarea. No se borran ni se renombran; solo se cambia su color.
 */
export type EtiquetaSistema = 'asignada_mi' | 'asignada_otros';

/** Etiqueta de las tareas (GF-96): comun a todas, se gestiona en Configuracion. */
export interface Etiqueta { id: number; nombre: string; color: string; sistema?: EtiquetaSistema | null }

/** Asignada al profesor -> "a mi"; solo a otros -> "a otros"; a nadie -> ninguna. */
export function etiquetaDeAsignacion(asignados: Pick<Asignado, 'tipo'>[]): EtiquetaSistema | null {
  if (asignados.some(a => a.tipo === 'profesor')) return 'asignada_mi';
  return asignados.length > 0 ? 'asignada_otros' : null;
}

/** A quien se asigna una tarea (GF-96). El profesor va con refId 0. */
/** GF-115: el tutor de empresa ya no: se asigna a la empresa. */
export type TipoAsignado = 'profesor' | 'centro' | 'empresa' | 'alumno' | 'contacto';
export const TIPOS_ASIGNADO: Record<TipoAsignado, string> = {
  profesor: 'Profesor',
  centro: 'Centro educativo',
  empresa: 'Empresa',
  alumno: 'Alumno',
  contacto: 'Contacto',
};
export interface Asignado { tipo: TipoAsignado; refId: number }
export interface AsignadoResumen extends Asignado { nombre: string }
export const ASIGNADO_PROFESOR: Asignado = { tipo: 'profesor', refId: 0 };
export const claveAsignado = (a: Asignado) => `${a.tipo}:${a.refId}`;

/** "tipo:refId" -> Asignado (lo contrario de claveAsignado). */
export const asignadoDeClave = (k: string): Asignado => {
  const [tipo, refId] = k.split(':');
  return { tipo: tipo as TipoAsignado, refId: Number(refId) };
};

/** Colores que se ofrecen al crear una etiqueta. */
export const COLORES_ETIQUETA = ['#6366f1', '#0ea5e9', '#10b981', '#84cc16', '#f59e0b', '#f97316', '#ef4444', '#ec4899', '#a855f7', '#64748b'];
const COLOR_HEX = /^#[0-9a-fA-F]{6}$/;
export const esColorEtiqueta = (c: unknown): c is string => typeof c === 'string' && COLOR_HEX.test(c);

/** Error a mostrar al guardar una etiqueta, o null si es valida. */
export function errorEtiqueta(e: { nombre?: unknown; color?: unknown } | null | undefined): string | null {
  const nombre = String(e?.nombre ?? '').trim();
  if (!nombre) return 'El nombre es obligatorio.';
  if (nombre.length > 40) return 'El nombre no puede tener más de 40 caracteres.';
  if (!esColorEtiqueta(e?.color)) return 'El color no es válido.';
  return null;
}

/** Asignados validos y sin repetir; vacio se queda vacio (sin asignar). */
export function normalizarAsignados(v: unknown): Asignado[] {
  if (!Array.isArray(v)) return [];
  const vistos = new Set<string>();
  const res: Asignado[] = [];
  for (const x of v) {
    const tipo = (x as any)?.tipo;
    if (!(tipo in TIPOS_ASIGNADO)) continue;
    const refId = tipo === 'profesor' ? 0 : Number((x as any)?.refId);
    if (!Number.isInteger(refId) || refId < 0 || (tipo !== 'profesor' && refId === 0)) continue;
    const a = { tipo, refId } as Asignado;
    if (vistos.has(claveAsignado(a))) continue;
    vistos.add(claveAsignado(a));
    res.push(a);
  }
  return res;
}

/** Una fila del listado: la tarea con los nombres de lo que tiene asociado. */
// ─── GF-122: relaciones entre tareas ────────────────────────────────────────

/**
 * Como se ve la relacion desde una tarea. Se guarda una sola fila por pareja:
 * 'relacionada' (en las dos se lee «Relacionada con») o 'bloquea' (la de
 * origen esta «Bloqueando a» la de destino, que esta «Bloqueada por»).
 */
export type TipoRelacionTarea = 'relacionada' | 'bloqueando' | 'bloqueada_por';
export const TIPOS_RELACION_TAREA: Record<TipoRelacionTarea, string> = {
  relacionada: 'Relacionada con',
  bloqueando: 'Bloqueando a',
  bloqueada_por: 'Bloqueada por',
};
export const esTipoRelacionTarea = (v: unknown): v is TipoRelacionTarea =>
  typeof v === 'string' && Object.prototype.hasOwnProperty.call(TIPOS_RELACION_TAREA, v);

/** Una relacion vista desde una tarea: la otra tarea y como se relaciona. */
export interface RelacionTarea {
  id: number;
  tipo: TipoRelacionTarea;
  tarea: { id: number; titulo: string; estado: EstadoTarea };
}

/** La fila que se guarda para relacionar `tareaId` con `otraId` como `tipo`. */
export function filaRelacionTarea(tareaId: number, otraId: number, tipo: TipoRelacionTarea): { origenId: number; destinoId: number; tipo: 'relacionada' | 'bloquea' } {
  if (tipo === 'bloqueando') return { origenId: tareaId, destinoId: otraId, tipo: 'bloquea' };
  if (tipo === 'bloqueada_por') return { origenId: otraId, destinoId: tareaId, tipo: 'bloquea' };
  // Sin sentido: siempre de la menor a la mayor, para no duplicarla.
  return { origenId: Math.min(tareaId, otraId), destinoId: Math.max(tareaId, otraId), tipo: 'relacionada' };
}

/** Como se ve desde `tareaId` una fila guardada. */
export function tipoRelacionDesde(tareaId: number, fila: { origenId: number; tipo: string }): TipoRelacionTarea {
  if (fila.tipo !== 'bloquea') return 'relacionada';
  return fila.origenId === tareaId ? 'bloqueando' : 'bloqueada_por';
}

/** Texto del tooltip del listado: por tipo, con los titulos de las otras tareas. */
export function textoRelaciones(relaciones: RelacionTarea[], tipos: TipoRelacionTarea[]): string {
  return tipos
    .map(tipo => {
      const titulos = relaciones.filter(r => r.tipo === tipo).map(r => r.tarea.titulo);
      return titulos.length ? `${TIPOS_RELACION_TAREA[tipo]}:\n${titulos.join('\n')}` : '';
    })
    .filter(Boolean)
    .join('\n\n');
}

export interface TareaListado extends Tarea {
  /** GF-122: tareas relacionadas, bloqueadas o que la bloquean. */
  relaciones: RelacionTarea[];
  alumnos: AsociadoResumen[];
  empresas: AsociadoResumen[];
  etiquetas: Etiqueta[];
  asignados: AsignadoResumen[];
  /** Progreso de sus subtareas (GF-82). */
  subtareasTotal: number;
  subtareasHechas: number;
}

/** Subtarea de una tarea (GF-82): se ordena a mano y se marca como hecha. */
export interface Subtarea {
  id: number;
  tareaId: number;
  titulo: string;
  descripcion: string;
  hecha: boolean;
  orden: number;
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
  alumnosAplicados: AlumnoTarea[];
  /** Alumnos elegidos por la empresa (interés de la empresa). */
  alumnosElegidos: AlumnoTarea[];
}

/** El detalle: la tarea y toda la informacion de sus asociaciones. */
export interface TareaDetalle extends Tarea {
  /** GF-122: tareas relacionadas, bloqueadas o que la bloquean. */
  relaciones: RelacionTarea[];
  alumnos: AlumnoTarea[];
  empresas: EmpresaTarea[];
  subtareas: Subtarea[];
  etiquetas: Etiqueta[];
  asignados: AsignadoResumen[];
  /** GF-117: el convenio o la relacion de la que sale, para saltar a su detalle. */
  vinculo?: VinculoTarea | null;
}

/** GF-117: la pantalla de detalle a la que lleva una tarea automatica. */
export interface VinculoTarea { tipo: 'convenio' | 'relacion'; id: number }

/** GF-117: una tarea en el detalle de su convenio o su relacion. */
export interface TareaVinculada {
  id: number;
  titulo: string;
  estado: EstadoTarea;
  origenTipo: OrigenTarea;
  fechaVencimiento: string | null;
}

export type DestinoRapido = 'profesor' | 'empresa' | 'alumnos';
export interface AsignacionRapida { destino: DestinoRapido; etiqueta: string; asignados: Asignado[] }

const sinRepetir = (ids: number[]) => [...new Set(ids)];
const mismaAsignacion = (a: Asignado[], b: Asignado[]) => {
  const ka = new Set(a.map(claveAsignado));
  return ka.size === new Set(b.map(claveAsignado)).size && b.every(x => ka.has(claveAsignado(x)));
};

/**
 * Enlaces de asignacion rapida del detalle (GF-100): a mi (el profesor), a la
 * empresa (todas las de la tarea) y a los estudiantes, que son los elegidos
 * por la empresa; si no hay, los asociados a la tarea; si no, los que han
 * aplicado. No sale el enlace de lo que ya esta asignado, ni el de empresa o
 * estudiantes si la tarea no tiene a quien.
 */
export function asignacionesRapidas(tarea: Pick<TareaDetalle, 'alumnos' | 'empresas' | 'asignados'>): AsignacionRapida[] {
  const elegidos = sinRepetir(tarea.empresas.flatMap(e => e.alumnosElegidos.map(a => a.id)));
  const asociados = sinRepetir(tarea.alumnos.map(a => a.id));
  const aplicados = sinRepetir(tarea.empresas.flatMap(e => e.alumnosAplicados.map(a => a.id)));
  const alumnos = [elegidos, asociados, aplicados].find(l => l.length > 0) ?? [];

  const opciones: AsignacionRapida[] = [
    { destino: 'profesor', etiqueta: 'Asignar a mí', asignados: [ASIGNADO_PROFESOR] },
    { destino: 'empresa', etiqueta: tarea.empresas.length > 1 ? 'Asignar a las empresas' : 'Asignar a la empresa',
      asignados: tarea.empresas.map(e => ({ tipo: 'empresa' as const, refId: e.id })) },
    { destino: 'alumnos', etiqueta: alumnos.length > 1 ? 'Asignar a los estudiantes' : 'Asignar al estudiante',
      asignados: alumnos.map(id => ({ tipo: 'alumno' as const, refId: id })) },
  ];
  return opciones.filter(o => o.asignados.length > 0 && !mismaAsignacion(o.asignados, tarea.asignados));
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
export function normalizarDatosTarea(datos: Partial<DatosTarea> | null | undefined): Required<Omit<DatosTarea, 'etiquetaIds' | 'asignados'>> & Pick<DatosTarea, 'etiquetaIds' | 'asignados'> {
  const ids = (v: unknown) => Array.isArray(v)
    ? [...new Set(v.map(Number).filter(n => Number.isInteger(n) && n > 0))]
    : [];
  const fecha = typeof datos?.fechaVencimiento === 'string' ? datos.fechaVencimiento.trim() : '';
  return {
    titulo: String(datos?.titulo ?? '').trim(),
    descripcion: String(datos?.descripcion ?? '').trim(),
    fechaVencimiento: fecha || null,
    prioridad: esPrioridad(datos?.prioridad) ? datos.prioridad : PRIORIDAD_POR_DEFECTO,
    prioridadDinamica: datos?.prioridadDinamica === true,
    alumnoIds: ids(datos?.alumnoIds),
    empresaIds: ids(datos?.empresaIds),
    etiquetaIds: datos?.etiquetaIds === undefined ? undefined : ids(datos.etiquetaIds),
    asignados: datos?.asignados === undefined ? undefined : normalizarAsignados(datos.asignados),
  };
}

/** GF-103: campos que se cambian directamente desde el detalle. */
export interface CambiosTarea {
  titulo?: string;
  descripcion?: string;
  fechaVencimiento?: string | null;
  etiquetaIds?: number[];
}

/**
 * GF-103: los datos de la tarea con los cambios del detalle encima; lo que no
 * llega se queda como estaba. Sin fecha no hay prioridad dinamica: se queda la
 * prioridad que tuviera en ese momento.
 */
export function fusionarCambiosTarea(
  tarea: Pick<Tarea, 'titulo' | 'descripcion' | 'fechaVencimiento' | 'prioridad' | 'prioridadDinamica'>,
  cambios: CambiosTarea | null | undefined,
): Pick<DatosTarea, 'titulo' | 'descripcion' | 'fechaVencimiento' | 'prioridad' | 'prioridadDinamica' | 'etiquetaIds'> {
  const c = cambios ?? {};
  const fecha = c.fechaVencimiento === undefined ? tarea.fechaVencimiento : c.fechaVencimiento;
  return {
    titulo: c.titulo === undefined ? tarea.titulo : c.titulo,
    descripcion: c.descripcion === undefined ? tarea.descripcion : c.descripcion,
    fechaVencimiento: fecha,
    prioridad: tarea.prioridad,
    prioridadDinamica: tarea.prioridadDinamica && !!(typeof fecha === 'string' && fecha.trim()),
    etiquetaIds: c.etiquetaIds,
  };
}

/** Devuelve el error a mostrar, o null si los datos son validos. */
export function errorTarea(datos: Partial<DatosTarea> | null | undefined): string | null {
  const d = normalizarDatosTarea(datos);
  if (!d.titulo) return 'El título es obligatorio.';
  if (d.titulo.length > 200) return 'El título no puede tener más de 200 caracteres.';
  if (d.fechaVencimiento && !esFechaValida(d.fechaVencimiento)) return 'La fecha de vencimiento no es válida.';
  if (datos?.prioridad !== undefined && !esPrioridad(datos.prioridad)) return 'La prioridad no es válida.';
  if (d.prioridadDinamica && !d.fechaVencimiento) return 'La prioridad dinámica necesita una fecha de vencimiento.';
  return null;
}

/** Dias de hoy a la fecha (negativo si ya ha pasado). */
export function diasHasta(fecha: string, hoy: string = localISO()): number {
  const aDia = (f: string) => {
    const [a, m, d] = f.split('-').map(Number);
    return Date.UTC(a, m - 1, d) / 86_400_000;
  };
  return Math.round(aDia(fecha) - aDia(hoy));
}

/**
 * Prioridad dinamica segun lo que falta para el vencimiento: 3 dias o menos
 * (o ya vencida), P1; de 4 a 7 dias, P2; mas de 7 dias, P3.
 */
export function calcularPrioridadDinamica(fechaVencimiento: string, hoy: string = localISO()): PrioridadTarea {
  const dias = diasHasta(fechaVencimiento, hoy);
  if (dias <= 3) return 'P1';
  if (dias <= 7) return 'P2';
  return 'P3';
}

/** La prioridad que se guarda: la elegida, o la calculada si es dinamica. */
export function prioridadEfectiva(
  d: Pick<Required<DatosTarea>, 'prioridad' | 'prioridadDinamica' | 'fechaVencimiento'>,
  hoy: string = localISO(),
): PrioridadTarea {
  return d.prioridadDinamica && d.fechaVencimiento ? calcularPrioridadDinamica(d.fechaVencimiento, hoy) : d.prioridad;
}

/** Ha llegado su fecha: pendiente y con vencimiento hoy o antes. */
export function tareaVencida(t: Pick<Tarea, 'estado' | 'fechaVencimiento'>, hoy: string = localISO()): boolean {
  return t.estado === 'PENDIENTE' && !!t.fechaVencimiento && t.fechaVencimiento <= hoy;
}

/**
 * GF-115: filtros genericos de asignado. Ademas de un asignado concreto
 * (su clave), el filtro puede pedir cualquier tarea de un tipo.
 */
export const FILTROS_ASIGNADO_TIPO = [
  { id: 'tipo:alumno', etiqueta: 'Asignadas a estudiantes', tipo: 'alumno' },
  { id: 'tipo:empresa', etiqueta: 'Asignadas a empresas', tipo: 'empresa' },
] as const;

/** GF-115: si la tarea pasa el filtro de asignado ('' = cualquiera). */
export function cumpleFiltroAsignado(asignados: Array<Pick<Asignado, 'tipo' | 'refId'>>, filtro: string): boolean {
  if (!filtro) return true;
  const generico = FILTROS_ASIGNADO_TIPO.find(f => f.id === filtro);
  if (generico) return asignados.some(a => a.tipo === generico.tipo);
  return asignados.some(a => claveAsignado(a) === filtro);
}

/** GF-115: filtro por fecha de vencimiento: un dia concreto, o hasta un dia (incluido). */
export type ModoFiltroFecha = '' | 'el' | 'hasta';
export const MODOS_FILTRO_FECHA: Array<{ id: ModoFiltroFecha; etiqueta: string }> = [
  { id: '', etiqueta: 'Cualquier fecha' },
  { id: 'el', etiqueta: 'Vence el día' },
  { id: 'hasta', etiqueta: 'Vence hasta el día' },
];

/**
 * GF-115: si la tarea pasa el filtro de fecha. Sin modo o sin fecha elegida
 * no filtra; con filtro, las tareas sin vencimiento no pasan.
 */
export function cumpleFiltroFecha(vencimiento: string | null | undefined, modo: ModoFiltroFecha, fecha: string): boolean {
  if (!modo || !FECHA.test(fecha)) return true;
  if (!vencimiento) return false;
  return modo === 'el' ? vencimiento === fecha : vencimiento <= fecha;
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

/** YYYY-MM-DD dentro de `dias` dias. */
export function sumarDias(fecha: string, dias: number): string {
  const [a, m, d] = fecha.split('-').map(Number);
  return localISO(new Date(a, m - 1, d + dias));
}

/** Plazo de una tarea automatica, contado desde que cambia el estado. */
export const PLAZO_TAREA_AUTOMATICA_DIAS = 7;

/** Lo que la tarea automatica copia de su convenio o relacion. */
export interface DatosTareaAutomatica {
  titulo: string;
  descripcion: string;
  estado: string;
  completado: boolean;
  alumnoIds: number[];
  empresaIds: number[];
  /** GF-109: centro del convenio, para asignarle la firma de direccion y la validacion. */
  centroId?: number | null;
}

/** GF-109: de quien depende que el documento avance. */
export type ResponsableEstado = 'profesor' | 'centro' | 'empresa' | 'alumno';

/**
 * Estados en los que se espera a otro. El resto son del profesor: preparar y
 * enviar la documentacion, gestionar un match y firmar el
 * plan formativo como tutor del centro (PENDIENTE_FIRMA_TUTOR).
 */
const RESPONSABLE_ESTADO: Record<string, ResponsableEstado> = {
  PENDIENTE_FIRMA_DIRECTOR: 'centro',
  PENDIENTE_VALIDACION: 'centro',
  PENDIENTE_FIRMA_EMPRESA: 'empresa',
  ENVIADO_A_EMPRESA: 'empresa',
  PENDIENTE_FIRMAR_ESTUDIANTE: 'alumno',
};

export const responsableDeEstado = (estado: string): ResponsableEstado => RESPONSABLE_ESTADO[estado] ?? 'profesor';

/**
 * GF-109: a quien se asigna una tarea automatica segun su estado. Si no hay a
 * quien (un convenio sin centro), al profesor.
 */
export function asignadosAutomaticos(d: Pick<DatosTareaAutomatica, 'estado' | 'alumnoIds' | 'empresaIds' | 'centroId'>): Asignado[] {
  const refs: Record<ResponsableEstado, number[]> = {
    profesor: [],
    centro: d.centroId ? [d.centroId] : [],
    empresa: d.empresaIds,
    alumno: d.alumnoIds,
  };
  const tipo = responsableDeEstado(d.estado);
  return refs[tipo].length > 0 ? refs[tipo].map(refId => ({ tipo, refId })) : [ASIGNADO_PROFESOR];
}

const sinNumero = (n: string | null | undefined) => (n ?? '').trim() || '(sin número)';

/** Tarea automatica de un convenio (GF-81). */
export function tareaDeConvenio(c: { numConvenio: string; estado: string; empresaId: number; centroId?: number | null }, empresa: string): DatosTareaAutomatica {
  const num = sinNumero(c.numConvenio);
  const estado = ConvenioEstadoLabels[c.estado as ConvenioEstado] ?? c.estado;
  return {
    titulo: `Gestionar convenio ${num} en estado ${estado} de la empresa ${empresa}`,
    descripcion: `Gestionar para la empresa ${empresa} el convenio ${num}`,
    estado: c.estado,
    completado: c.estado === 'COMPLETADO',
    alumnoIds: [],
    empresaIds: [c.empresaId],
    centroId: c.centroId ?? null,
  };
}

const nombreAlumno = (a: { nombre: string; apellidos: string }) => `${a.nombre} ${a.apellidos}`.trim();

/** "Ana", "Ana y Luis", "Ana, Luis y Eva". */
export function listaNombres(nombres: string[]): string {
  if (nombres.length <= 1) return nombres[0] ?? '';
  return `${nombres.slice(0, -1).join(', ')} y ${nombres[nombres.length - 1]}`;
}

type AlumnoMatch = { id: number; nombre: string; apellidos: string };

/**
 * Tarea de match sin convenio (GF-84): hay que hacer el convenio con la
 * empresa. La descripcion nombra a todos los alumnos del match (GF-87).
 */
export function tareaDeMatchConvenio(empresa: { id: number; nombre: string }, alumnos: AlumnoMatch[]): DatosTareaAutomatica {
  return {
    titulo: `Gestionar convenio de la empresa ${empresa.nombre}`,
    descripcion: `Gestionar el convenio con la empresa ${empresa.nombre}, que ha hecho match con ${listaNombres(alumnos.map(nombreAlumno))}`,
    estado: ESTADO_MATCH,
    completado: false,
    alumnoIds: alumnos.map(a => a.id),
    empresaIds: [empresa.id],
  };
}

/** Tarea de match con convenio (GF-84): hay que hacer la relacion de los alumnos. */
export function tareaDeMatchRelacion(
  convenio: { numConvenio: string },
  empresa: { id: number; nombre: string },
  alumnos: AlumnoMatch[],
): DatosTareaAutomatica {
  const verbo = alumnos.length > 1 ? 'han' : 'ha';
  return {
    titulo: `Gestionar relación del convenio ${sinNumero(convenio.numConvenio)} de la empresa ${empresa.nombre}`,
    descripcion: `Gestionar para la empresa ${empresa.nombre} la relación de ${listaNombres(alumnos.map(nombreAlumno))}, que ${verbo} hecho match con ella`,
    estado: ESTADO_MATCH,
    completado: false,
    alumnoIds: alumnos.map(a => a.id),
    empresaIds: [empresa.id],
  };
}

/** Tarea automatica de una relacion (GF-81), con sus alumnos. */
export function tareaDeRelacion(
  r: { numRelacion: string; estado: string },
  empresa: { id: number; nombre: string } | null,
  alumnos: Array<{ id: number; nombre: string; apellidos: string }>,
  centroId: number | null = null,
): DatosTareaAutomatica {
  const num = sinNumero(r.numRelacion);
  const estado = RelacionEstadoLabels[r.estado as RelacionEstado] ?? r.estado;
  const nombres = alumnos.map(a => `${a.nombre} ${a.apellidos}`.trim()).join(', ');
  const nombreEmpresa = empresa?.nombre ?? '';
  return {
    titulo: `Gestionar relación ${num} en estado ${estado} de la empresa ${nombreEmpresa}`,
    descripcion: `Gestionar para la empresa ${nombreEmpresa} la relación ${num}${nombres ? ` de ${nombres}` : ''}`,
    estado: r.estado,
    completado: r.estado === 'COMPLETADO',
    alumnoIds: alumnos.map(a => a.id),
    empresaIds: empresa ? [empresa.id] : [],
    centroId,
  };
}

/** YYYY-MM-DD `meses` meses despues (el 31 de enero + 1 mes es el 28 de febrero). */
export function sumarMeses(fecha: string, meses: number): string {
  const [a, m, d] = fecha.split('-').map(Number);
  const ultimo = new Date(a, m - 1 + meses + 1, 0).getDate();
  return localISO(new Date(a, m - 1 + meses, Math.min(d, ultimo)));
}

/** GF-106: opciones para posponer el vencimiento de una tarea. */
export type Posponer = '1d' | '3d' | '1s' | '15d' | '1m';
export const OPCIONES_POSPONER: Array<{ id: Posponer; etiqueta: string }> = [
  { id: '1d', etiqueta: 'Posponer 1 día' },
  { id: '3d', etiqueta: 'Posponer 3 días' },
  { id: '1s', etiqueta: 'Posponer 1 semana' },
  { id: '15d', etiqueta: 'Posponer 15 días' },
  { id: '1m', etiqueta: 'Posponer 1 mes' },
];

/**
 * GF-106, GF-112: la nueva fecha de vencimiento al posponer. Se cuenta desde
 * el vencimiento actual, para no adelantar nunca la tarea; si no tiene, o ya
 * ha pasado, desde hoy, para que quede de verdad por delante.
 */
export function fechaPospuesta(opcion: Posponer, fecha: string | null | undefined, hoy: string = localISO()): string {
  const base = fecha && FECHA.test(fecha) && fecha > hoy ? fecha : hoy;
  switch (opcion) {
    case '1d': return sumarDias(base, 1);
    case '3d': return sumarDias(base, 3);
    case '1s': return sumarDias(base, 7);
    case '15d': return sumarDias(base, 15);
    case '1m': return sumarMeses(base, 1);
  }
}

/** Seguimiento y valoracion: a un mes o menos del fin de la relacion del alumno. */
export function enPlazoSeguimiento(fechaFin: string | null | undefined, hoy: string = localISO()): boolean {
  return !!fechaFin && fechaFin <= sumarMeses(hoy, 1);
}

/** Lo que hace falta del alumno y su relacion para sus tareas de documentos. */
export interface AlumnoDocumentos {
  alumnoId: number;
  nombre: string;
  apellidos: string;
  fechaFin: string | null;
  estadoPlanFormativo: string;
  estadoSeguimiento: string;
  estadoValoracion: string;
  numRelacion: string;
  empresaId: number;
  empresaNombre: string;
}

/** Tarea automatica del plan formativo, el seguimiento o la valoracion de un alumno. */
export function tareaDeDocumento(doc: DocumentoAlumno, a: AlumnoDocumentos): DatosTareaAutomatica {
  const alumno = `${a.nombre} ${a.apellidos}`.trim();
  const relacion = sinNumero(a.numRelacion);
  const [nombre, estado, etiqueta, completado] =
    doc === 'plan_formativo'
      ? ['el plan formativo', a.estadoPlanFormativo, PlanFormativoEstadoLabels[a.estadoPlanFormativo as PlanFormativoEstado], a.estadoPlanFormativo === 'COMPLETADO']
      : doc === 'seguimiento'
        ? ['el seguimiento', a.estadoSeguimiento, SeguimientoEstadoLabels[a.estadoSeguimiento as SeguimientoEstado], a.estadoSeguimiento === 'RECIBIDO']
        : ['la valoración', a.estadoValoracion, ValoracionEstadoLabels[a.estadoValoracion as ValoracionEstado], a.estadoValoracion === 'RECIBIDO'];
  const titulo = { plan_formativo: 'plan formativo', seguimiento: 'seguimiento', valoracion: 'valoración' }[doc];
  const fin = doc !== 'plan_formativo' && a.fechaFin ? `, que termina el ${fechaCorta(a.fechaFin)}` : '';
  return {
    titulo: `Gestionar ${titulo} de ${alumno} en estado ${etiqueta ?? estado} de la empresa ${a.empresaNombre}`,
    descripcion: `Gestionar para la empresa ${a.empresaNombre} ${nombre} de ${alumno} (relación ${relacion}${fin})`,
    estado,
    completado,
    alumnoIds: [a.alumnoId],
    empresaIds: [a.empresaId],
  };
}

// ── Subtareas (GF-82) ─────────────────────────────────────────

/** Las pendientes primero en su orden; las hechas al final. */
export function ordenarSubtareas<T extends Pick<Subtarea, 'hecha' | 'orden' | 'id'>>(subtareas: T[]): T[] {
  return [...subtareas].sort((a, b) => Number(a.hecha) - Number(b.hecha) || a.orden - b.orden || a.id - b.id);
}

/** Devuelve el error a mostrar, o null si los datos son validos. */
export function errorSubtarea(datos: { titulo?: unknown } | null | undefined): string | null {
  const titulo = String(datos?.titulo ?? '').trim();
  if (!titulo) return 'El título de la subtarea es obligatorio.';
  if (titulo.length > 200) return 'El título no puede tener más de 200 caracteres.';
  return null;
}

/**
 * Mueve la subtarea `id` a la posicion de `destinoId` (arrastrar y soltar).
 * Devuelve los ids en el nuevo orden, o el mismo orden si no aplica.
 */
export function moverSubtarea(ids: number[], id: number, destinoId: number): number[] {
  const desde = ids.indexOf(id);
  const hasta = ids.indexOf(destinoId);
  if (desde < 0 || hasta < 0 || desde === hasta) return ids;
  const nuevo = [...ids];
  nuevo.splice(desde, 1);
  nuevo.splice(hasta, 0, id);
  return nuevo;
}
