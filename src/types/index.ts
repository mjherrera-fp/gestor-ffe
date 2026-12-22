export interface Profesor {
  id?: number;
  nombre: string;
  apellidos: string;
  nif: string;
  email: string;
  telefono: string;
  smtp_host?: string;
  smtp_port?: number;
  smtp_user?: string;
  smtp_pass?: string;
  smtp_email?: string;
  smtp_secure?: boolean;
  send_delay_ms?: number;
}

export interface CentroEducativo {
  id?: number;
  profesorId: number;
  nombre: string;
  ciudad: string;
  telefono: string;
  email: string;
  codigoCentro?: string;
  festivos?: string[];
}

export interface DetalleAcademico {
  id?: number;
  centroId: number;
  ciclo: string;
  codigo: string;
  nivel: string;
  grado: string;
  regimen: string;
  codigoGrupo: string;
  nombreCorto?: string;
  resultadosAprendizaje?: ResultadoAprendizaje[];
  tutorias?: string[];
}

export interface ResultadoAprendizaje {
  id: string;
  modulo: string;
  codigo: string;
  ra: string;
  nombre: string;
  impartidoEmpresa: boolean;
  actividadFormativa?: string;
}

export interface Curso {
  id?: number;
  descripcion: string;
  fechaInicio: string;
  fechaFin: string;
}

export interface HorarioDia {
  inicio: string;
  fin: string;
  horas: number;
}

export interface HorarioSemanal {
  lunes: HorarioDia;
  martes: HorarioDia;
  miercoles: HorarioDia;
  jueves: HorarioDia;
  viernes: HorarioDia;
  sabado: HorarioDia;
  domingo: HorarioDia;
}

/**
 * Desvío personal de un alumno respecto a los días no lectivos que le tocan.
 *
 * No se guarda la lista completa de días del alumno, sino solo en qué se
 * diferencia de la que hereda del centro y de la empresa. Así, si el profesor
 * añade un festivo al centro más adelante, todos los alumnos lo reciben sin
 * tocar sus filas, y una preferencia personal ya expresa sigue siendo válida.
 */
export type TipoFestivoPersonalizado = 'QUITAR' | 'ANADIR';

export interface FestivoPersonalizado {
  /** 'YYYY-MM-DD'. */
  fecha: string;
  /**
   * `QUITAR`: era un festivo heredado pero el alumno asiste ese día, así que deja
   * de descontarse y la fecha fin se acorta.
   * `ANADIR`: el alumno no asiste aunque no sea festivo, así que se descuenta y
   * la fecha fin se retrasa.
   */
  tipo: TipoFestivoPersonalizado;
}

export interface Alumno {
  id?: number;
  nombre: string;
  apellidos: string;
  dni: string;
  numSS: string;
  tlfn: string;
  emailEduca: string;
  emailPersonal: string;
  fechaNacimiento: string;
  cvPath?: string;
  cursoId: number;
  relacionId?: number;
  detalleAcademicoId: number;
  totalHorasFFE: number;
  fechaInicio: string;
  fechaFin: string;
  estadoPlanFormativo: PlanFormativoEstado;
  estadoSeguimiento: SeguimientoEstado;
  estadoValoracion: ValoracionEstado;
  /** Nota libre para casos particulares del alumno. */
  comentario?: string | null;
  /** GF-123: tiene carnet de conducir y, con carnet, coche. SQLite los guarda como 0/1. */
  carnetConducir?: boolean | number;
  coche?: boolean | number;
  /** Días en los que este alumno se desvía de los festivos del centro y la empresa. */
  festivosPersonalizados?: FestivoPersonalizado[];
  cvEnvioCount?: number;
  empresasInteresadasCount?: number;
  tieneMatch?: number;
  alumnoIncompleto?: number;
  comunicacionDAT?: number;
  anulacionesCount?: number;
}

export interface RelacionAlumno {
  id?: number;
  alumnos: Alumno[];
  convenioId: number;
  numRelacion: string;
  empresa: Empresa;
  tutorEmpresaId: number;
  horario: HorarioSemanal;
  estado: RelacionEstado;
  estadoPlanFormativo: PlanFormativoEstado;
  estadoSeguimiento: SeguimientoEstado;
  estadoValoracion: ValoracionEstado;
  firmaRelacion?: FirmaTipo;
  firmaPlanFormativo?: FirmaTipo;
  firmaSeguimiento?: FirmaTipo;
  firmaValoracion?: FirmaTipo;
}

export interface Empresa {
  id?: number;
  nombre: string;
  direccion: string;
  ciudad: string;
  cif: string;
  email: string;
  tlfn: string;
  comentarios?: string;
  personaContacto?: string;
  comunidad?: string;
  provincia?: string;
  tutoresIncompletos?: number;
  empresaIncompleta?: number;
}

export interface TutorEmpresa {
  id?: number;
  empresaId: number;
  nombre: string;
  apellidos: string;
  nif: string;
  email: string;
  tlfn: string;
}

export interface EmpresaEstadistica {
  id?: number;
  empresaId: number;
  curso: string;
  numAlumnos: number;
  contratados: number;
  valoracion?: number;
}

export interface Convenio {
  id?: number;
  numConvenio: string;
  fechaConvenio: string;
  estado: ConvenioEstado;
  empresaId: number;
  cursoId: number;
  centroId?: number;
  tipoFirma?: FirmaTipo;
  convenioIncompleto?: number;
}

export interface DocConvenio {
  id?: number;
  convenioId: number;
  nombreFichero: string;
  contenido: string;
  comentario?: string;
  version: number;
  fechaSubida: string;
}

export interface DocRelacion {
  id?: number;
  relacionId: number;
  nombreFichero: string;
  contenido: string;
  comentario?: string;
  version: number;
  fechaSubida: string;
}

export interface DocComunicacionDAT {
  id?: number;
  comunicacionDatId: number;
  nombreFichero: string;
  contenido: string;
  comentario?: string;
  version: number;
  fechaSubida?: string;
}

export interface DocPlanFormativo {
  id?: number;
  relacionId: number;
  alumnoId: number;
  nombreFichero: string;
  contenido: string;
  comentario?: string;
  version: number;
  fechaSubida: string;
}

export interface DocSeguimiento {
  id?: number;
  relacionId: number;
  alumnoId: number;
  nombreFichero: string;
  contenido: string;
  comentario?: string;
  version: number;
  fechaSubida: string;
}

export interface DocValoracion {
  id?: number;
  relacionId: number;
  alumnoId: number;
  nombreFichero: string;
  contenido: string;
  comentario?: string;
  version: number;
  fechaSubida: string;
}

export interface InteresAlumnoEmpresa {
  alumnoId: number;
  empresaId: number;
  interesado: 'alumno' | 'empresa';
}

// 1. ENUMS (Lo que se guarda en Base de Datos y se usa en la lógica)
export enum FirmaTipo {
  SIN_ASIGNAR = 'SIN_ASIGNAR',
  DIGITAL = 'DIGITAL',
  MANUAL = 'MANUAL',
}

export enum RelacionEstado {
  PENDIENTE_ENVIAR_EMPRESA = 'PENDIENTE_ENVIAR_EMPRESA',
  PENDIENTE_FIRMA_EMPRESA = 'PENDIENTE_FIRMA_EMPRESA',
  PENDIENTE_ENVIAR_DIRECTOR = 'PENDIENTE_ENVIAR_DIRECTOR',
  PENDIENTE_FIRMA_DIRECTOR = 'PENDIENTE_FIRMA_DIRECTOR',
  // GF-111: como en el convenio, el profesor la envia a validar y el centro la valida.
  RECIBIDO_DIRECCION = 'RECIBIDO_DIRECCION',
  PENDIENTE_VALIDACION = 'PENDIENTE_VALIDACION',
  COMPLETADO = 'COMPLETADO'
}

export enum PlanFormativoEstado {
  PENDIENTE_ENVIAR_ESTUDIANTE = 'PENDIENTE_ENVIAR_ESTUDIANTE',
  PENDIENTE_FIRMAR_ESTUDIANTE = 'PENDIENTE_FIRMAR_ESTUDIANTE',
  PENDIENTE_ENVIAR_EMPRESA = 'PENDIENTE_ENVIAR_EMPRESA',
  PENDIENTE_FIRMA_EMPRESA = 'PENDIENTE_FIRMA_EMPRESA',
  PENDIENTE_FIRMA_TUTOR = 'PENDIENTE_FIRMA_TUTOR',
  COMPLETADO = 'COMPLETADO'
}

export enum ConvenioEstado {
  PENDIENTE_ENVIAR = 'PENDIENTE_ENVIAR',
  PENDIENTE_FIRMA_EMPRESA = 'PENDIENTE_FIRMA_EMPRESA',
  PENDIENTE_ENVIAR_DIRECTOR = 'PENDIENTE_ENVIAR_DIRECTOR',
  PENDIENTE_FIRMA_DIRECTOR = 'PENDIENTE_FIRMA_DIRECTOR',
  // GF-109: direccion lo ha devuelto firmado; el profesor lo envia a validar.
  RECIBIDO_DIRECCION = 'RECIBIDO_DIRECCION',
  // GF-94: falta que el centro lo valide.
  PENDIENTE_VALIDACION = 'PENDIENTE_VALIDACION',
  COMPLETADO = 'COMPLETADO'
}

export enum SeguimientoEstado {
  PENDIENTE = 'PENDIENTE',
  ENVIADO_A_EMPRESA = 'ENVIADO_A_EMPRESA',
  RECIBIDO = 'RECIBIDO'
}

export enum ValoracionEstado {
  PENDIENTE = 'PENDIENTE',
  ENVIADO_A_EMPRESA = 'ENVIADO_A_EMPRESA',
  RECIBIDO = 'RECIBIDO'
}

export enum ComunicacionDATEstado {
  PENDIENTE_ENVIAR_DIRECTOR = 'PENDIENTE_ENVIAR_DIRECTOR',
  PENDIENTE_FIRMA_DIRECTOR = 'PENDIENTE_FIRMA_DIRECTOR',
  COMPLETADO = 'COMPLETADO',
}

export interface ComunicacionDAT {
  id?: number;
  fecha: string;
  estado: ComunicacionDATEstado;
  detalleAcademicoId?: number;
  alumnos?: Alumno[];
}

// 2. DICCIONARIOS DE TEXTO (Lo que ve el usuario en la Interfaz)
export const RelacionEstadoLabels: Record<RelacionEstado, string> = {
  [RelacionEstado.PENDIENTE_ENVIAR_EMPRESA]: 'Pendiente enviar a empresa',
  [RelacionEstado.PENDIENTE_FIRMA_EMPRESA]: 'Pendiente firma empresa',
  [RelacionEstado.PENDIENTE_ENVIAR_DIRECTOR]: 'Pendiente enviar a director',
  [RelacionEstado.PENDIENTE_FIRMA_DIRECTOR]: 'Pendiente firma director',
  [RelacionEstado.RECIBIDO_DIRECCION]: 'Recibido de dirección',
  [RelacionEstado.PENDIENTE_VALIDACION]: 'Pendiente validación',
  [RelacionEstado.COMPLETADO]: 'Completado'
};

export const PlanFormativoEstadoLabels: Record<PlanFormativoEstado, string> = {
  [PlanFormativoEstado.PENDIENTE_ENVIAR_ESTUDIANTE]: 'Pendiente enviar a estudiante',
  [PlanFormativoEstado.PENDIENTE_FIRMAR_ESTUDIANTE]: 'Pendiente firma estudiante',
  [PlanFormativoEstado.PENDIENTE_ENVIAR_EMPRESA]: 'Pendiente enviar a empresa',
  [PlanFormativoEstado.PENDIENTE_FIRMA_EMPRESA]: 'Pendiente firma empresa',
  [PlanFormativoEstado.PENDIENTE_FIRMA_TUTOR]: 'Pendiente firma tutor',
  [PlanFormativoEstado.COMPLETADO]: 'Completado'
};

// Las etiquetas de todos los tramites comparten forma: "pendiente <accion> a
// <destinatario>". Antes el convenio decia "Pendiente de enviar a empresa" y
// "Pendiente de firmar por direccion" mientras la relacion decia "Pendiente
// enviar a empresa" y "Pendiente firma director", de modo que el mismo paso se
// leia de dos maneras distintas en pantallas contiguas.
export const ConvenioEstadoLabels: Record<ConvenioEstado, string> = {
  [ConvenioEstado.PENDIENTE_ENVIAR]: 'Pendiente enviar a empresa',
  [ConvenioEstado.PENDIENTE_FIRMA_EMPRESA]: 'Pendiente firma empresa',
  [ConvenioEstado.PENDIENTE_ENVIAR_DIRECTOR]: 'Pendiente enviar a director',
  [ConvenioEstado.PENDIENTE_FIRMA_DIRECTOR]: 'Pendiente firma director',
  [ConvenioEstado.RECIBIDO_DIRECCION]: 'Recibido de dirección',
  [ConvenioEstado.PENDIENTE_VALIDACION]: 'Pendiente validación',
  [ConvenioEstado.COMPLETADO]: 'Completado'
};

export const SeguimientoEstadoLabels: Record<SeguimientoEstado, string> = {
  [SeguimientoEstado.PENDIENTE]: 'Pendiente',
  [SeguimientoEstado.ENVIADO_A_EMPRESA]: 'Enviado a empresa',
  [SeguimientoEstado.RECIBIDO]: 'Recibido de empresa'
};

export const ValoracionEstadoLabels: Record<ValoracionEstado, string> = {
  [ValoracionEstado.PENDIENTE]: 'Pendiente',
  [ValoracionEstado.ENVIADO_A_EMPRESA]: 'Enviado a empresa',
  [ValoracionEstado.RECIBIDO]: 'Recibido de empresa'
};

export const ComunicacionDATEstadoLabels: Record<ComunicacionDATEstado, string> = {
  [ComunicacionDATEstado.PENDIENTE_ENVIAR_DIRECTOR]: 'Pendiente enviar a director',
  [ComunicacionDATEstado.PENDIENTE_FIRMA_DIRECTOR]: 'Pendiente firma director',
  [ComunicacionDATEstado.COMPLETADO]: 'Completado',
};

export const FirmaTipoLabels: Record<FirmaTipo, string> = {
  [FirmaTipo.SIN_ASIGNAR]: 'Tipo firma',
  [FirmaTipo.DIGITAL]: 'Digital',
  [FirmaTipo.MANUAL]: 'Manual',
};

export interface SelectedDocs {
  relacion: boolean,
  plan: boolean,
  seguimiento: boolean,
  valoracion: boolean,
  calendario: boolean,
  carta: boolean
}

export type EstadoSeleccion = 'PENDIENTE' | 'SELECCIONADO';

export const EstadoSeleccionLabels: Record<EstadoSeleccion, string> = {
  PENDIENTE: 'Pendiente',
  SELECCIONADO: 'Seleccionado',
};

export interface PanelResumenRow {
  alumnoId: number;
  nombre: string;
  apellidos: string;
  fechaInicio: string | null;
  fechaFin: string | null;
  totalHorasFFE: number;
  horasRealizadas: number;
  horasPendientes: number;
  relacionId: number | null;
  empresaNombre: string | null;
  numConvenio: string | null;
  numRelacion: string | null;
  fechaEnvioDAT: string | null;
  estadoConvenio: ConvenioEstado | null;
  estadoRelacion: RelacionEstado | null;
  estadoDAT: ComunicacionDATEstado | null;
  estadoPlanFormativo: PlanFormativoEstado;
  estadoSeguimiento: SeguimientoEstado;
  estadoValoracion: ValoracionEstado;
  /** Empresas distintas a las que se ha enviado el CV del alumno. */
  envios: number;
  /** SELECCIONADO si alguna empresa ha solicitado al alumno. */
  estadoSeleccion: EstadoSeleccion;
  /** 1 si tiene match en Intereses: envio y solicitud con la misma empresa. */
  tieneMatch: number;
  firmaRelacion?: string;
  firmaPlanFormativo?: string;
  firmaSeguimiento?: string;
  firmaValoracion?: string;
  tipoFirmaConvenio?: string;
}

export interface SeguridadSocialData {
  meses: string[];
  alumnos: { id: number; nombre: string; apellidos: string; fechaInicio: string | null; fechaFin: string | null }[];
  datos: Record<string, number>;
}

export interface Aviso {
  id: number;
  fecha_aviso: string;
  asunto: string;
  descripcion: string;
  origen: 'automatico' | 'manual';
  estado: 'pendiente' | 'pospuesto' | 'descartado';
  alumno_id: number | null;
  tipo_aviso: string | null;
  pospuesto_en: string | null;
  created_at: string;
  /** Aviso de vencimiento de una tarea (GF-78): no se puede descartar. */
  tarea_id?: number | null;
}

// FFE Evaluation types
export interface FFEValoracionFinal {
  id: number;
  codigo: string;
  valor: string;
  orden: number;
}

export interface FFEMotivoNoRealizacion {
  id: number;
  codigo: string;
  valor: string;
  orden: number;
}

export interface FFEEvaluacion {
  id?: number;
  alumnoId: number;
  relacionId?: number;
  fechaEvaluacion?: string;
  valoracionFinalId?: number;
  motivoNoRealizacionId?: number;
}

export interface FFEResultadoRA {
  id?: number;
  alumnoId: number;
  relacionId: number;
  modulo: string;
  codigoRa: string;
  nombreRa: string;
  aprobado: boolean;
}

export interface FFEInformeRow {
  alumnoId: number;
  nombre: string;
  apellidos: string;
  nivel: string;
  totalHorasFFE: number;
  horasRealizadas: number;
  /** Horas de este nivel que faltan a la fecha de evaluación. */
  horasPendientes: number;
  relacionId: number | null;
  resultadoFFE: string;
  notaFinal: string;
}

export interface AnulacionFFE {
  id: number;
  alumnoId: number | null;
  nombreAlumno: string;
  apellidosAlumno: string;
  dniAlumno: string;
  totalHorasOriginal: number;
  horasRealizadas: number;
  totalHorasNuevo: number;
  empresa: string | null;
  cif: string | null;
  tutor: string | null;
  refRelacion: string | null;
  fechaInicio: string | null;
  fechaAnulacion: string;
  motivo: string | null;
  fechaHora: string;
}

export interface AnulacionPreview {
  totalHoras: number;
  horasRealizadas: number;
  horasPendientes: number;
  fechaInicio: string | null;
}
