import React from 'react';
import {ArrowLeftRight, Building2, Calendar, CalendarOff, Clock, Info, Plus, User, UserPlus, X} from 'lucide-react';
import { LimpiarBusqueda } from '../../../components/LimpiarBusqueda.tsx';
import {
  Alumno,
  Convenio,
  FestivoPersonalizado,
  HorarioSemanal,
  RelacionAlumno,
  RelacionEstado,
  RelacionEstadoLabels,
  TutorEmpresa
} from '../../../types/index.ts';
import {CustomSelect} from '../../../components/CustomSelect.tsx';
import {CampoCopiable, Copiable} from '../../../components/Copiable.tsx';
import {Modal} from '../../../components/ui/Modal.tsx';
import {FestivosModal} from '../../../components/ui/FestivosModal.tsx';
import {TutorFormModal} from '../../empresas/components/TutorFormModal.tsx';
import {Title} from '../../../components/Title.tsx';
import {jornadasPrevistas, rangoEsValido} from '../../../lib/calendarioFestivos.ts';
import {DEFAULT_HORARIO, diasConHorasDelHorario, getDayName, horarioTieneHoras} from '../utils/relacionesUtils.ts';
import {BulkHorario} from '../hooks/useRelaciones.ts';
import {formatDate} from '../../../lib/dateUtils.ts';
import {useFormValidation} from '../../../hooks/useFormValidation.ts';
import {required} from '../../../utils/validation.ts';

const inputCls = 'w-full bg-surface-card border border-border-base rounded-xl px-4 py-2.5 text-sm font-medium focus:ring-4 focus:ring-primary/10 focus:border-primary transition-all outline-none';
const inputErrCls = 'border-red-400 ring-2 ring-red-200';
const errMsgCls = 'text-red-500 text-xs mt-1 italic font-medium';

const RULES = {
  numRelacion: [required('Relación Nº')],
  tutorEmpresaId: [required('Tutor Empresa')],
  estado: [required('Estado de Tramitación')],
};

/**
 * Por que las fechas estan deshabilitadas. La fecha fin se calcula saltando los
 * festivos del centro del convenio, asi que sin convenio no se puede saber.
 */
function AvisoConvenio() {
  return (
    <p className="flex items-start gap-2 text-[10px] font-medium text-info-strong bg-info-soft border border-info-strong/20 rounded-xl px-3 py-2">
      <Info className="h-3.5 w-3.5 shrink-0 mt-px" />
      Selecciona primero el convenio: no se pueden establecer fechas hasta tenerlo, porque la fecha fin
      depende de los festivos de su centro.
    </p>
  );
}

interface RelacionFormModalProps {
  open: boolean;
  editing: RelacionAlumno | null;
  formData: Partial<RelacionAlumno>;
  setFormData: React.Dispatch<React.SetStateAction<Partial<RelacionAlumno>>>;
  // Alumnos
  alumnos: Alumno[];
  searchTermAlumno: string;
  setSearchTermAlumno: (v: string) => void;
  filteredAlumnos: Alumno[];
  onAddAlumno: (a: Alumno) => void;
  onRemoveAlumno: (id: number) => void;
  onUpdateStudentHours: (id: number, h: number) => void;
  onUpdateStudentStartDate: (id: number, d: string) => void;
  /**
   * Si ya se pueden poner fechas: hace falta el convenio, porque la fecha fin
   * depende de los festivos de su centro y de la ciudad de la empresa.
   */
  fechasHabilitadas: boolean;
  calculateEndDateForHours: (start: string, hours: number, personalizados?: FestivoPersonalizado[]) => string | null;
  // Dias no lectivos propios de cada alumno
  /** Alumno al que se le esta editando el calendario de dias no lectivos. */
  festivosAlumnoId: number | null;
  onOpenFestivosAlumno: (id: number) => void;
  onCloseFestivosAlumno: () => void;
  /** Dias que ya le tocan a ese alumno, para sembrar el modal. */
  festivosEfectivosDe: (id: number) => string[];
  onSaveFestivosAlumno: (id: number, efectivos: string[]) => void;
  /**
   * Que pasaria con el alumno si se guardaran estos dias, sin guardarlos. Lo
   * usa el editor para mover la fecha fin mientras se edita.
   */
  onPreviewFestivosAlumno: (id: number, efectivos: string[]) => { fechaFin: string | null; diasPropios: number };
  /** Nombre del alumno en edicion, para el subtitulo del modal. */
  festivosAlumnoNombre?: string;
  // Fechas generales
  targetStartDate: string;
  setTargetStartDate: (v: string) => void;
  targetEndDate: string;
  setTargetEndDate: (v: string) => void;
  onApplyStartDateToAll: () => void;
  onApplyTargetEndDate: () => void;
  // Convenio
  convenios: (Convenio & { empresaNombre: string })[];
  filteredConvenios: (Convenio & { empresaNombre: string })[];
  searchTermConvenio: string;
  setSearchTermConvenio: (v: string) => void;
  isConvenioDropdownOpen: boolean;
  setIsConvenioDropdownOpen: (v: boolean) => void;
  // Tutor
  tutores: TutorEmpresa[];
  /** GF-114: crea un tutor en la empresa del convenio; devuelve su id o null. */
  onCrearTutor: (datos: Partial<TutorEmpresa>) => Promise<number | null>;
  // Horario
  bulkHorario: BulkHorario;
  setBulkHorario: React.Dispatch<React.SetStateAction<BulkHorario>>;
  onApplyBulkHorario: () => void;
  // Acciones
  onSubmit: (e: React.FormEvent) => void;
  onClose: () => void;
}

export function RelacionFormModal({
  open, editing, formData, setFormData,
  alumnos, searchTermAlumno, setSearchTermAlumno, filteredAlumnos,
  onAddAlumno, onRemoveAlumno, onUpdateStudentHours, onUpdateStudentStartDate, fechasHabilitadas, calculateEndDateForHours,
  festivosAlumnoId,   onOpenFestivosAlumno, onCloseFestivosAlumno, festivosEfectivosDe, onSaveFestivosAlumno,
  onPreviewFestivosAlumno, festivosAlumnoNombre,
  targetStartDate, setTargetStartDate, targetEndDate, setTargetEndDate,
  onApplyStartDateToAll, onApplyTargetEndDate,
  convenios, filteredConvenios, searchTermConvenio, setSearchTermConvenio,
  isConvenioDropdownOpen, setIsConvenioDropdownOpen,
  tutores, onCrearTutor, bulkHorario, setBulkHorario, onApplyBulkHorario,
  onSubmit, onClose,
}: RelacionFormModalProps) {
  const { errors, onBlur, validateAll } = useFormValidation(RULES);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateAll(formData)) return;
    onSubmit(e);
  };

  const estadosOptions = Object.values(RelacionEstado).map(e => ({
    id: e,
    label: RelacionEstadoLabels[e as RelacionEstado],
  }));

  // Sin ningun dia con horas no se puede calcular la fecha fin por horas. No se
  // bloquea el guardado porque el horario puede estarse rellenando a medias;
  // solo se explica, porque antes la funcion devolvia una fecha sin sentido
  // (inicio + 365 dias) que ademas sobrescribia la fecha fin real.
  // El aviso se muestra una sola vez: el horario es comun a todos los alumnos.
  const avisarHorarioSinHoras =
    !horarioTieneHoras(formData.horario) &&
    !!formData.alumnos?.some(a => (a.totalHorasFFE ?? 0) > 0);

  // GF-114: alta de un tutor sin salir de la relacion. Va a la empresa del
  // convenio elegido, asi que sin convenio no se puede.
  const convenioElegido = convenios.find(c => c.id === formData.convenioId);
  const [nuevoTutor, setNuevoTutor] = React.useState<Partial<TutorEmpresa> | null>(null);
  const guardarNuevoTutor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nuevoTutor) return;
    const id = await onCrearTutor(nuevoTutor);
    if (id === null) return;
    setFormData(prev => ({ ...prev, tutorEmpresaId: id }));
    onBlur('tutorEmpresaId', id);
    setNuevoTutor(null);
  };

  const tutoresOptions = tutores.map(t => ({
    id: t.id,
    label: `${t.nombre} ${t.apellidos}`,
  }));

  const DAY_LABELS: Record<string, string> = {
    lunes: 'L', martes: 'M', miercoles: 'X', jueves: 'J',
    viernes: 'V', sabado: 'S', domingo: 'D',
  };

  // El calendario de dias se abre sobre el periodo del alumno, no sobre el
  // curso entero. Antes de empezar y despues de acabar no hay nada que
  // decidir: lo que importa es que se vea el periodo del que dependen las horas
  // que le quedan, porque es donde se ve el efecto de marcar un dia.
  //
  // Se usa la fecha fin guardada, que ya es la estimada: `updateStudentHours` y
  // `saveFestivosAlumno` la recalculan en cuanto cambia algo, asi que al abrir
  // el editor esta al dia. Sin las dos fechas no hay periodo que pintar, y el
  // boton ni se muestra.
  const alumnoEnDias = (formData.alumnos || []).find(a => a.id === festivosAlumnoId);
  const periodoAlumno = React.useMemo(() => {
    if (!alumnoEnDias?.fechaInicio || !alumnoEnDias?.fechaFin) return null;
    const rango = { inicio: alumnoEnDias.fechaInicio, fin: alumnoEnDias.fechaFin };
    return rangoEsValido(rango) ? rango : null;
  }, [alumnoEnDias?.fechaInicio, alumnoEnDias?.fechaFin]);

  // Solo los dias de la semana con horas. El numero de dias laborables no se
  // calcula aqui porque cambia con el periodo, y el periodo lo mueve el editor
  // segun los dias que se van marcando: se lo deja expandirlos a el.
  const diasConHoras = React.useMemo(
    () => diasConHorasDelHorario(formData.horario),
    [formData.horario]
  );

  return (
    <>
    <Modal open={open} onClose={onClose} maxWidth="6xl" backdropClass="bg-overlay backdrop-blur-md" cardClass="rounded-4xl">

        {/* Header */}
        <div className="px-8 py-6 border-b border-border-base bg-surface-subtle flex items-center justify-between shrink-0">
          <div>
            <h3 className="text-xl font-black text-text-main tracking-tight">
              {editing ? 'Editar Relación' : 'Nueva Relación'}
            </h3>
            <p className="text-xs text-text-muted font-medium mt-1">
              Sincroniza alumnos, empresas y sus horarios específicos.
            </p>
          </div>
          <button onClick={onClose} className="p-2 text-text-muted hover:text-text-main transition-colors">
            <X className="h-6 w-6" />
          </button>
        </div>

        {/* Formulario */}
        <form onSubmit={handleSubmit} className="flex flex-col flex-1 overflow-hidden">
          <div className="p-8 overflow-y-auto flex-1">
            <div className="grid grid-cols-1 lg:grid-cols-5 gap-10">

              {/* ── COLUMNA IZQUIERDA ── */}
              <div className="lg:col-span-2 space-y-8">

                {/* Selección de alumnos */}
                <div className="bg-surface-subtle rounded-3xl p-6 space-y-6">
                  <h4 className="text-[10px] font-black text-text-muted uppercase tracking-widest flex items-center gap-2">
                    <User className="h-3.5 w-3.5" /> Selección de Alumno(s)
                  </h4>

                  <div className="space-y-4">
                    <div className="relative">
                      <div className="relative">
                        <input
                          type="text"
                          className="w-full bg-surface-card border border-border-base rounded-xl pl-4 pr-9 py-3 text-sm font-medium focus:ring-4 focus:ring-primary/10 focus:border-primary transition-all outline-none"
                          placeholder="Buscar por nombre..."
                          value={searchTermAlumno}
                          onChange={e => setSearchTermAlumno(e.target.value)}
                        />
                        <LimpiarBusqueda valor={searchTermAlumno} onLimpiar={() => setSearchTermAlumno('')} className="absolute right-4 top-1/2 -translate-y-1/2" />
                      </div>
                      <p className="text-[10px] text-text-muted mt-1 ml-1 italic">
                        * No aparecen los que ya están en otra relación ni los que ya has añadido a esta.
                      </p>
                      {filteredAlumnos.length > 0 && (
                        <div className="absolute z-20 w-full mt-2 bg-surface-card border border-border-base rounded-2xl shadow-2xl max-h-48 overflow-y-auto py-2">
                          {filteredAlumnos.map(a => (
                            <button
                              key={a.id}
                              type="button"
                              className="w-full text-left px-5 py-3 text-sm hover:bg-surface-subtle transition-colors flex items-center justify-between"
                              onClick={() => onAddAlumno(a)}
                            >
                              <span className="font-bold text-text-main">{a.nombre} {a.apellidos}</span>
                              <Plus className="h-4 w-4 text-primary" />
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                      {/* Lista de alumnos seleccionados */}
                      {avisarHorarioSinHoras && (
                        <p className="text-[10px] font-medium text-warning-strong bg-warning-soft border border-warning/20 rounded-xl px-3 py-2">
                          El horario no tiene ningún día con horas, así que no se puede calcular la
                          fecha fin de los alumnos a partir de sus horas FFE. Asigna horas al menos
                          a un día del horario, o indica la fecha fin a mano.
                        </p>
                      )}
                      {!fechasHabilitadas && (formData.alumnos?.length ?? 0) > 0 && <AvisoConvenio />}
                      <div className="space-y-3 max-h-[35vh] overflow-y-auto pr-2">
                      {formData.alumnos?.map(ar => {
                        const alum            = alumnos.find(a => a.id === ar.id);
                        const studentStartDate = ar.fechaInicio || '';
                        // El fin estimado tiene en cuenta los dias propios del
                        // alumno: si ha quitado un festivo, acaba antes, y si ha
                        // añadido dias, despues.
                        const studentEndDate   = calculateEndDateForHours(studentStartDate, ar.totalHorasFFE, ar.festivosPersonalizados);
                        const diasPropios = (ar.festivosPersonalizados?.length ?? 0) > 0;
                        // Las mismas que el editor de dias pinta en verde: los dias
                        // con horas del periodo menos los que el alumno no asiste.
                        const jornadas = studentStartDate && studentEndDate
                          ? jornadasPrevistas({ inicio: studentStartDate, fin: studentEndDate }, diasConHoras, festivosEfectivosDe(ar.id!))
                          : null;
                        return (
                          <div key={ar.id} className="bg-surface-card p-4 rounded-2xl border border-border-base shadow-sm space-y-3">
                            <div className="flex items-center justify-between">
                              <span className="text-sm font-black text-text-main">
                                {alum?.nombre} {alum?.apellidos}
                              </span>
                              <button
                                type="button"
                                onClick={() => onRemoveAlumno(ar.id!)}
                                className="text-danger hover:text-danger transition-colors"
                              >
                                <X className="h-4 w-4" />
                              </button>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                              <div>
                                <label className="text-[9px] font-bold text-text-muted uppercase block mb-1">Horas FFE</label>
                                <CampoCopiable texto={ar.totalHorasFFE}>
                                  <input
                                    type="number"
                                    className="w-full bg-surface-subtle border border-border-base rounded-lg px-3 py-2 text-xs font-bold text-primary focus:ring-2 focus:ring-primary/10 outline-none"
                                    value={ar.totalHorasFFE}
                                    onChange={e => onUpdateStudentHours(ar.id!, Number(e.target.value))}
                                  />
                                </CampoCopiable>
                              </div>
                              <div>
                                <label className="text-[9px] font-bold text-text-muted uppercase block mb-1">Fecha Inicio</label>
                                <CampoCopiable texto={formatDate(ar.fechaInicio)}>
                                  <input
                                    type="date"
                                    disabled={!fechasHabilitadas}
                                    title={fechasHabilitadas ? undefined : 'Selecciona primero el convenio'}
                                    className="w-full bg-surface-subtle border border-border-base rounded-lg px-3 py-2 text-xs font-bold text-text-main focus:ring-2 focus:ring-primary/10 outline-none disabled:bg-surface-hover disabled:text-text-muted disabled:cursor-not-allowed"
                                    value={ar.fechaInicio || ''}
                                    onChange={e => onUpdateStudentStartDate(ar.id!, e.target.value)}
                                  />
                                </CampoCopiable>
                              </div>
                            </div>
                            <div className="flex items-center justify-between pt-1 border-t border-border-base">
                              {ar.fechaInicio && ar.fechaFin ? (
                                <button
                                  type="button"
                                  onClick={() => onOpenFestivosAlumno(ar.id!)}
                                  className="flex items-center gap-1.5 text-[9px] font-bold text-text-muted uppercase hover:text-primary transition-colors"
                                >
                                  <CalendarOff className="h-3 w-3" />
                                  Días no lectivos
                                  {diasPropios && (
                                    <span className="px-1.5 rounded-md bg-primary-soft text-primary">
                                      {ar.festivosPersonalizados!.length}
                                    </span>
                                  )}
                                </button>
                              ) : (
                                // Sin inicio y fin no hay periodo sobre el que
                                // decidir que dias se pierde, asi que no se
                                // ofrece el editor. Se dice cual de los dos
                                // falta, porque si no el hueco se lee como que
                                // el boton ha desaparecido sin motivo.
                                <span className="flex items-center gap-1.5 text-[9px] font-bold text-text-muted/50 uppercase">
                                  <CalendarOff className="h-3 w-3" />
                                  {!ar.fechaInicio ? 'Sin fecha inicio' : 'Sin fecha fin estimada'}
                                </span>
                              )}
                              <div className="flex flex-col items-end gap-1">
                                <div className="flex items-center gap-2">
                                  <span className="text-[9px] font-bold text-text-muted uppercase">Fin Estimado</span>
                                  <Copiable texto={studentEndDate ? formatDate(studentEndDate) : ''}>
                                    <span className="text-[10px] font-black text-success bg-success-soft px-2 py-0.5 rounded-md whitespace-nowrap">
                                      {studentEndDate ? formatDate(studentEndDate) : '—'}
                                    </span>
                                  </Copiable>
                                </div>
                                <div className="flex items-center gap-2">
                                  <span className="text-[9px] font-bold text-text-muted uppercase">Jornadas previstas</span>
                                  <Copiable texto={jornadas === null ? '' : String(jornadas)}>
                                    <span className="text-[10px] font-black text-text-main bg-surface-subtle px-2 py-0.5 rounded-md whitespace-nowrap">
                                      {jornadas ?? '—'}
                                    </span>
                                  </Copiable>
                                </div>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                      {(!formData.alumnos || formData.alumnos.length === 0) && (
                        <div className="py-8 text-center text-text-muted text-[10px] font-bold uppercase tracking-widest italic bg-surface-card rounded-2xl border border-dashed border-border-base">
                          No hay alumnos seleccionados
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Periodo general */}
                <div className="bg-surface-subtle rounded-3xl p-6 space-y-4">
                  <h4 className="text-[10px] font-black text-text-muted uppercase tracking-widest flex items-center gap-2">
                    <Calendar className="h-3.5 w-3.5" /> Periodo general
                  </h4>
                  {!fechasHabilitadas && <AvisoConvenio />}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-[10px] font-bold text-text-muted uppercase ml-1">Fecha Inicio General</label>
                        <button
                          type="button"
                          onClick={onApplyStartDateToAll}
                          disabled={!formData.alumnos?.length || !fechasHabilitadas}
                          className="text-[9px] font-bold text-primary hover:underline uppercase tracking-tight disabled:text-text-muted disabled:no-underline disabled:cursor-not-allowed"
                        >
                          Aplicar a todos
                        </button>
                      </div>
                      <CampoCopiable texto={formatDate(targetStartDate)}>
                        <input
                          type="date"
                          disabled={!formData.alumnos?.length || !fechasHabilitadas}
                          className="w-full bg-surface-card border border-border-base rounded-xl px-4 py-2.5 text-sm font-medium focus:ring-4 focus:ring-primary/10 focus:border-primary transition-all outline-none disabled:bg-surface-hover disabled:text-text-muted disabled:cursor-not-allowed"
                          value={targetStartDate}
                          onChange={e => setTargetStartDate(e.target.value)}
                        />
                      </CampoCopiable>
                    </div>
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-[10px] font-bold text-text-muted uppercase ml-1">Fecha Fin Objetivo</label>
                        <button
                          type="button"
                          onClick={onApplyTargetEndDate}
                          disabled={!formData.alumnos?.length || !fechasHabilitadas}
                          className="text-[9px] font-bold text-success hover:underline uppercase tracking-tight disabled:text-text-muted disabled:no-underline disabled:cursor-not-allowed"
                        >
                          Cálculo retroactivo
                        </button>
                      </div>
                      <CampoCopiable texto={formatDate(targetEndDate)}>
                        <input
                          type="date"
                          disabled={!formData.alumnos?.length || !fechasHabilitadas}
                          className="w-full bg-surface-card border border-border-base rounded-xl px-4 py-2.5 text-sm font-medium focus:ring-4 focus:ring-primary/10 focus:border-primary transition-all outline-none disabled:bg-surface-hover disabled:text-text-muted disabled:cursor-not-allowed"
                          value={targetEndDate}
                          onChange={e => setTargetEndDate(e.target.value)}
                        />
                      </CampoCopiable>
                    </div>
                  </div>
                </div>

                {/* Entidad colaboradora */}
                <div className="bg-surface-subtle rounded-3xl p-6 space-y-4">
                  <h4 className="text-[10px] font-black text-text-muted uppercase tracking-widest flex items-center gap-2">
                    <Building2 className="h-3.5 w-3.5" /> Entidad Colaboradora
                  </h4>

                  <div className="space-y-4">
                    <div>
                      <label className="text-[10px] font-bold text-text-muted uppercase ml-1">Relación Nº<span className="text-amber-500 ml-0.5">*</span></label>
                      <input
                        className={`${inputCls} ${errors.numRelacion ? inputErrCls : ''}`}
                        value={formData.numRelacion}
                        onChange={e => setFormData(prev => ({ ...prev, numRelacion: e.target.value }))}
                        onBlur={() => onBlur('numRelacion', formData.numRelacion)}
                      />
                      {errors.numRelacion && <p className={errMsgCls}>{errors.numRelacion}</p>}
                    </div>

                    {/* Buscador de convenio */}
                    <div className="relative">
                      <label className="text-[10px] font-bold text-text-muted uppercase ml-1">Convenio</label>
                      <div className="relative">
                        <input
                          type="text"
                          className="w-full bg-surface-card border border-border-base rounded-xl pl-4 pr-9 py-2.5 text-sm font-medium focus:ring-4 focus:ring-primary/10 focus:border-primary transition-all outline-none"
                          placeholder="Buscar convenio..."
                          value={searchTermConvenio}
                          onChange={e => {
                            setSearchTermConvenio(e.target.value);
                            setFormData(prev => ({ ...prev, convenioId: undefined }));
                            setIsConvenioDropdownOpen(true);
                          }}
                          onFocus={() => setIsConvenioDropdownOpen(true)}
                        />
                        <LimpiarBusqueda
                          valor={searchTermConvenio}
                          onLimpiar={() => {
                            setSearchTermConvenio('');
                            setFormData(prev => ({ ...prev, convenioId: undefined }));
                          }}
                          className="absolute right-4 top-1/2 -translate-y-1/2"
                        />
                      </div>
                      {isConvenioDropdownOpen && (searchTermConvenio || filteredConvenios.length > 0) && (
                        <div className="absolute z-20 w-full mt-1 bg-surface-card border border-border-base rounded-xl shadow-2xl max-h-48 overflow-y-auto">
                          {filteredConvenios.map(c => (
                            <button
                              key={c.id}
                              type="button"
                              className="w-full text-left px-4 py-3 text-sm hover:bg-surface-subtle transition-colors border-b border-border-base last:border-0"
                              onClick={() => {
                                setFormData(prev => ({ ...prev, convenioId: c.id }));
                                setSearchTermConvenio(`${c.empresaNombre} (Ref: ${c.numConvenio})`);
                                setIsConvenioDropdownOpen(false);
                              }}
                            >
                              <div className="font-bold">{c.empresaNombre}</div>
                              <div className="text-[10px] text-text-muted">Ref: {c.numConvenio}</div>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* GF-117: el nombre del tutor elegido se puede copiar. */}
                    <CampoCopiable texto={tutoresOptions.find(t => t.id === formData.tutorEmpresaId)?.label}>
                    <CustomSelect
                      label="Tutor Empresa"
                      options={tutoresOptions}
                      value={formData.tutorEmpresaId || ''}
                      onChange={val => setFormData(prev => ({ ...prev, tutorEmpresaId: Number(val) }))}
                      required
                      name="tutorEmpresaId"
                      error={errors.tutorEmpresaId}
                      suffix={
                        <Title text={convenioElegido ? 'Nuevo tutor de la empresa' : 'Selecciona primero el convenio'}>
                          <button
                            type="button"
                            aria-label="Nuevo tutor de la empresa"
                            disabled={!convenioElegido}
                            onClick={() => setNuevoTutor({nombre: '', apellidos: '', nif: '', email: '', tlfn: ''})}
                            className="ml-1.5 shrink-0 p-2.5 rounded-xl border border-border-base bg-surface-card text-primary hover:bg-primary-light transition-colors disabled:text-text-muted disabled:bg-surface-hover disabled:cursor-not-allowed"
                          >
                            <UserPlus className="h-4 w-4" />
                          </button>
                        </Title>
                      }
                    />
                    </CampoCopiable>
                    <CustomSelect
                      label="Estado de Tramitación"
                      options={estadosOptions}
                      value={formData.estado || ''}
                      onChange={val => setFormData(prev => ({ ...prev, estado: val as RelacionEstado }))}
                      required
                      name="estado"
                      error={errors.estado}
                    />
                  </div>
                </div>
              </div>

              {/* ── COLUMNA DERECHA: HORARIO ── */}
              <div className="lg:col-span-3 space-y-6">

                {/* Configuración rápida */}
                <div className="bg-surface-card border border-primary/20 rounded-3xl p-6 shadow-sm">
                  <h4 className="text-[10px] font-black text-primary uppercase tracking-widest flex items-center gap-2 mb-4">
                    <Clock className="h-3.5 w-3.5" /> Configuración rápida de horario
                  </h4>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
                    <div className="space-y-1">
<label className="text-[9px] font-bold text-text-muted uppercase ml-1">Hora Inicio</label>
                        <CampoCopiable texto={bulkHorario.inicio}>
                          <input
                            type="time"
                            className="w-full bg-surface-subtle border border-border-base rounded-xl px-3 py-2 text-sm outline-none focus:border-primary"
                          value={bulkHorario.inicio}
                          onChange={e => setBulkHorario(prev => ({ ...prev, inicio: e.target.value }))}
                        />
                        </CampoCopiable>
                    </div>
                    <div className="space-y-1">
<label className="text-[9px] font-bold text-text-muted uppercase ml-1">Hora Fin</label>
                        <CampoCopiable texto={bulkHorario.fin}>
                          <input
                            type="time"
                            className="w-full bg-surface-subtle border border-border-base rounded-xl px-3 py-2 text-sm outline-none focus:border-primary"
                          value={bulkHorario.fin}
                          onChange={e => setBulkHorario(prev => ({ ...prev, fin: e.target.value }))}
                        />
                        </CampoCopiable>
                    </div>
                    <div className="space-y-1">
<label className="text-[9px] font-bold text-text-muted uppercase ml-1">Total Horas</label>
                        <CampoCopiable texto={bulkHorario.horas}>
                          <input
                            type="number"
                            className="w-full bg-surface-subtle border border-border-base rounded-xl px-3 py-2 text-sm outline-none focus:border-primary font-bold text-primary"
                          value={bulkHorario.horas}
                          onChange={e => setBulkHorario(prev => ({ ...prev, horas: Number(e.target.value) }))}
                        />
                        </CampoCopiable>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-4 bg-surface-subtle p-4 rounded-2xl border border-border-base">
                    <div className="flex gap-2">
                      {Object.keys(bulkHorario.dias).map(day => {
                        const isChecked = (bulkHorario.dias as any)[day];
                        return (
                          <button
                            key={day}
                            type="button"
                            onClick={() => {
                              const newDias = { ...bulkHorario.dias, [day]: !isChecked };
                              setBulkHorario(prev => ({ ...prev, dias: newDias }));
                            }}
                            className={`w-8 h-8 rounded-lg text-[10px] font-black transition-all border ${
                              isChecked
                                ? 'bg-primary text-white border-primary shadow-md shadow-primary/20'
                                : 'bg-surface-hover text-text-muted border-border-base'
                            }`}
                          >
                            {DAY_LABELS[day]}
                          </button>
                        );
                      })}
                    </div>
                    <button
                      type="button"
                      onClick={onApplyBulkHorario}
                      className="px-4 py-2 bg-primary text-white text-[10px] font-bold uppercase rounded-xl hover:bg-primary/90 transition-all shadow-md shadow-primary/20 border border-primary"
                    >
                      Aplicar horario a la semana
                    </button>
                  </div>
                </div>

                {/* Detalle por día */}
                <div className="flex items-center justify-between px-2">
                  <h4 className="text-[10px] font-black text-text-muted uppercase tracking-widest flex items-center gap-2">
                    <ArrowLeftRight className="h-3.5 w-3.5" /> Detalle por día
                  </h4>
                </div>

                <div className="grid grid-cols-1 gap-3">
                  {(Object.keys(DEFAULT_HORARIO) as Array<keyof HorarioSemanal>).map(d => (
                    <div key={d} className="bg-surface-subtle/50 border border-border-base rounded-2xl p-4 hover:border-border-base/80 transition-all">
                      <div className="flex items-center gap-4">
                        <h5 className="text-[11px] font-black text-text-main w-24">{getDayName(d)}</h5>
                        <div className="grid grid-cols-3 gap-2 flex-1">
                          <CampoCopiable texto={formData.horario?.[d].inicio}>
                            <input
                              type="time"
                              className="w-full bg-surface-card border border-border-base rounded-lg px-3 py-1.5 text-xs outline-none focus:border-primary font-medium"
                              value={formData.horario?.[d].inicio}
                              onChange={e => {
                                const h = { ...formData.horario! };
                                h[d] = { ...h[d], inicio: e.target.value };
                                setFormData(prev => ({ ...prev, horario: h }));
                              }}
                            />
                          </CampoCopiable>
                          <CampoCopiable texto={formData.horario?.[d].fin}>
                            <input
                              type="time"
                              className="w-full bg-surface-card border border-border-base rounded-lg px-3 py-1.5 text-xs outline-none focus:border-primary font-medium"
                              value={formData.horario?.[d].fin}
                              onChange={e => {
                                const h = { ...formData.horario! };
                                h[d] = { ...h[d], fin: e.target.value };
                                setFormData(prev => ({ ...prev, horario: h }));
                              }}
                            />
                          </CampoCopiable>
                          <CampoCopiable texto={formData.horario?.[d].horas}>
                            <div className="relative">
                              <input
                                type="number"
                                step="0.5"
                                className="w-full bg-surface-card border border-border-base rounded-lg px-3 py-1.5 text-xs font-bold text-primary outline-none focus:border-primary"
                                value={formData.horario?.[d].horas}
                                onChange={e => {
                                  const h = { ...formData.horario! };
                                  h[d] = { ...h[d], horas: Number(e.target.value) };
                                  setFormData(prev => ({ ...prev, horario: h }));
                                }}
                              />
                              <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[9px] font-bold text-text-muted">h</span>
                            </div>
                          </CampoCopiable>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

            </div>
          </div>

          {/* Footer fijo */}
<div className="px-8 py-5 border-t border-border-base bg-surface-subtle shrink-0 flex justify-end gap-4">
              <button
                type="button"
                onClick={onClose}
                className="px-8 py-3 text-sm font-bold text-text-muted hover:bg-surface-hover rounded-xl border border-border-base transition-all uppercase tracking-widest"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-8 py-3 bg-primary text-white text-sm font-bold rounded-xl shadow-lg shadow-primary/20 hover:bg-primary-dark transition-all uppercase tracking-widest"
            >
              {editing ? 'Guardar Cambios' : 'Crear Relación'}
            </button>
          </div>
        </form>
    </Modal>

    {/* GF-114: nuevo tutor de la empresa del convenio. Fuera del formulario
        de la relacion por lo mismo que el editor de dias. */}
    <TutorFormModal
      open={nuevoTutor !== null}
      editing={null}
      formData={nuevoTutor ?? {}}
      onChange={setNuevoTutor}
      onSubmit={guardarNuevoTutor}
      onClose={() => setNuevoTutor(null)}
      subtitulo={convenioElegido?.empresaNombre}
      zIndex={70}
    />

    {/* Editor de dias no lectivos del alumno. Va fuera del formulario de la
        relacion a proposito: el modal de dias trae su propio formulario, y
        anidarlos no es HTML valido ni dejaria llegar el submit al que toca. */}
    <FestivosModal
      open={festivosAlumnoId !== null}
      onClose={onCloseFestivosAlumno}
      onSave={efectivos => { if (festivosAlumnoId !== null) onSaveFestivosAlumno(festivosAlumnoId, efectivos); }}
      titulo="Días no lectivos"
      subtitulo={festivosAlumnoNombre || undefined}
      rango={periodoAlumno}
      festivos={festivosAlumnoId !== null ? festivosEfectivosDe(festivosAlumnoId) : []}
      textoGuardar="Guardar días"
      zIndex={70}
      // Los dias de la semana con horas, no los laborables ya expandidos: el
      // periodo se mueve con cada dia que marca, y quien lo tiene que recalcular
      // es el modal, no esta pantalla.
      diasConHoras={diasConHoras}
      // Lo que se veria si se guardara ahora mismo. El editor lo llama en cada
      // pulsacion para mover la fecha fin en vivo, y el guardado de verdad sigue
      // siendo el de abajo, con el mismo calculo.
      previewAlumno={efectivos => (festivosAlumnoId !== null
        ? onPreviewFestivosAlumno(festivosAlumnoId, efectivos)
        : { fechaFin: null, diasPropios: 0 })}
      // Su lista efectiva es la de todo el curso, no la de su periodo, y se
      // guarda tal cual. Recortarla al guardar convertiria en `QUITAR` cada
      // festivo que tuviera despues de terminar, y le acortaria la fecha fin
      // sola. Lo que cae fuera de su periodo no se toca porque no se ve y no se
      // puede pulsar: el editor solo pinta el periodo que tiene delante.
      descartarFueraDeRango={false}
      nombreRango="periodo"
    />
    </>
  );
}