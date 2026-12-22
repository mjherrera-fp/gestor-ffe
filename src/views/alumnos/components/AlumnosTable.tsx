import React, { useState, useRef, useEffect } from 'react';
import { User, Phone, GraduationCap, Edit2, Trash2, Send, CheckCircle, Clock, Search, Mail, BadgeX, Loader2, X, FileText, Upload, TriangleAlert, MessageSquare } from 'lucide-react';
import { Alumno, FFEMotivoNoRealizacion } from '../../../types/index.ts';
import { Title } from '../../../components/Title.tsx';
import { Copiable } from '../../../components/Copiable.tsx';
import { Modal } from '../../../components/ui/Modal.tsx';
import { Casilla } from '../../../components/BarraSeleccion.tsx';
import { IconoCarnet } from './IconoCarnet.tsx';
import type { Seleccion } from '../../../hooks/useSeleccion.ts';
import { useEmailHabilitado } from '../../../hooks/useEnvioEmail.ts';

interface AlumnosTableProps {
  alumnos: Alumno[];
  onEdit: (a: Alumno) => void;
  onDelete: (id: number) => void;
  onAcademicDetail: (a: Alumno) => void;
  onEmail: (a: Alumno) => void;
  onFileUpload: (id: number, file: File) => void;
  onFileDelete: (id: number) => void;
  onViewCV: (a: Alumno) => void;
  onGoToAnulaciones?: (alumnoId: number) => void;
  seleccion: Seleccion;
}

export function AlumnosTable({ alumnos, onEdit, onDelete, onAcademicDetail, onEmail, onFileUpload, onFileDelete, onViewCV, onGoToAnulaciones, seleccion }: AlumnosTableProps) {
  const emailHabilitado = useEmailHabilitado();
  const [ffeModalAlumnoId, setFfeModalAlumnoId] = useState<number | null>(null);
  const [ffeMotivos, setFfeMotivos] = useState<FFEMotivoNoRealizacion[]>([]);
  const [ffeMotivoSelected, setFfeMotivoSelected] = useState<number | null>(null);
  const [savingFFEMotivo, setSavingFFEMotivo] = useState(false);
  const [loadingFFEMotivos, setLoadingFFEMotivos] = useState(false);

  // ── Scroll horizontal superior (minimapa de ancho completo) + columna Alumno fija ──
  const tableRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const thumbRef = useRef<HTMLDivElement>(null);
  const theadRef = useRef<HTMLTableSectionElement>(null);
  const dragState = useRef<{ startX: number; startScrollLeft: number } | null>(null);
  const [tableWidth, setTableWidth] = useState(0);
  const [viewportWidth, setViewportWidth] = useState(0);
  const [headerHeight, setHeaderHeight] = useState(0);

  const applyMaxScrollLeft = (next: number) => {
    const el = tableRef.current;
    if (!el) return;
    const max = Math.max(0, el.scrollWidth - el.clientWidth);
    el.scrollLeft = Math.max(0, Math.min(max, next));
  };

  const syncFromMain = () => {
    const el = tableRef.current;
    if (!el) return;
    if (trackRef.current) trackRef.current.style.transform = `translateX(${-el.scrollLeft}px)`;
    if (thumbRef.current) thumbRef.current.style.left = `${el.scrollLeft}px`;
  };

  const onDragMove = (e: PointerEvent) => {
    const s = dragState.current;
    if (!s) return;
    applyMaxScrollLeft(s.startScrollLeft + (e.clientX - s.startX));
  };

  const onDragUp = () => {
    dragState.current = null;
    window.removeEventListener('pointermove', onDragMove);
    window.removeEventListener('pointerup', onDragUp);
  };

  const onThumbPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const el = tableRef.current;
    if (!el) return;
    dragState.current = { startX: e.clientX, startScrollLeft: el.scrollLeft };
    window.addEventListener('pointermove', onDragMove);
    window.addEventListener('pointerup', onDragUp);
  };

  const onTrackPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return;
    const el = tableRef.current;
    const track = trackRef.current;
    if (!el || !track) return;
    const pos = e.clientX - track.getBoundingClientRect().left;
    applyMaxScrollLeft(pos - el.clientWidth / 2);
  };

  useEffect(() => {
    const measure = () => {
      const el = tableRef.current;
      if (el) {
        setTableWidth(el.scrollWidth);
        setViewportWidth(el.clientWidth);
      }
      if (theadRef.current) setHeaderHeight(theadRef.current.offsetHeight);
      syncFromMain();
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [alumnos]);

  const handleOpenFFEMotivo = async (alumnoId: number) => {
    setFfeModalAlumnoId(alumnoId);
    setLoadingFFEMotivos(true);
    try {
      const [motivosRes, evRes] = await Promise.all([
        fetch('/api/ffe/motivos-no-realizacion'),
        fetch(`/api/ffe/evaluaciones/${alumnoId}`),
      ]);
      setFfeMotivos(await motivosRes.json());
      if (evRes.ok) {
        const ev = await evRes.json();
        setFfeMotivoSelected(ev?.motivoNoRealizacionId ?? null);
      } else {
        setFfeMotivoSelected(null);
      }
    } catch { } finally { setLoadingFFEMotivos(false); }
  };

  const handleSaveFFEMotivo = async () => {
    setSavingFFEMotivo(true);
    try {
      await fetch(`/api/ffe/evaluaciones/${ffeModalAlumnoId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          relacionId: null,
          fechaEvaluacion: null,
          valoracionFinalId: null,
          motivoNoRealizacionId: ffeMotivoSelected,
        }),
      });
      setFfeModalAlumnoId(null);
    } finally { setSavingFFEMotivo(false); }
  };

  const modalAlumno = ffeModalAlumnoId ? alumnos.find(a => a.id === ffeModalAlumnoId) : null;
  return (<>
    <div className="bg-surface-card rounded-4xl border border-border-base shadow-sm overflow-hidden relative">
      <div ref={tableRef} onScroll={syncFromMain} className="overflow-x-auto">
      {alumnos.length > 0 && tableWidth > viewportWidth && (
        <div
          ref={trackRef}
          onPointerDown={onTrackPointerDown}
          className="absolute left-0 z-30 h-3.5 overflow-hidden cursor-grab active:cursor-grabbing touch-none select-none bg-surface-card border-b border-border-base"
          style={{ top: headerHeight, width: tableWidth, transform: 'translateX(0px)' }}
        >
          <div
            ref={thumbRef}
            onPointerDown={onThumbPointerDown}
            className="absolute top-0 bottom-0 rounded-r-md bg-surface-strong hover:text-main transition-colors"
            style={{ left: 0, width: Math.max(viewportWidth, 48) }}
          />
        </div>
      )}
      <table className="w-full text-left border-separate border-spacing-0 table-fixed">
        <colgroup>
          <col style={{ width: '270px' }} />
          <col style={{ width: '140px' }} />
          <col style={{ width: '180px' }} />
          <col style={{ width: '210px' }} />
          <col style={{ width: '150px' }} />
          <col style={{ width: '150px' }} />
          <col style={{ width: '120px' }} />
          <col style={{ width: '240px' }} />
        </colgroup>
        <thead ref={theadRef}>
          <tr className="bg-surface-subtle">
            <th className="px-8 py-5 sticky left-0 z-20 bg-surface-subtle text-[10px] font-black text-text-muted uppercase tracking-widest border-r border-border-base border-b border-border-base">
              <div className="flex items-center gap-3">
                <Casilla
                  estado={seleccion.estado}
                  onChange={seleccion.estado === 'todas' ? seleccion.seleccionarNinguna : seleccion.seleccionarTodas}
                  etiqueta={seleccion.estado === 'todas' ? 'Deseleccionar todos' : 'Seleccionar todos los alumnos visibles'}
                />
                Alumno
              </div>
            </th>
            <th className="px-6 py-5 text-[10px] font-black text-text-muted uppercase tracking-widest border-b border-border-base">DNI / Pasaporte</th>
            <th className="px-6 py-5 text-[10px] font-black text-text-muted uppercase tracking-widest border-b border-border-base">Contacto</th>
            <th className="px-6 py-5 text-[10px] font-black text-text-muted uppercase tracking-widest border-b border-border-base">Email EducaMadrid</th>
            <th className="px-6 py-5 text-[10px] font-black text-text-muted uppercase tracking-widest border-b border-border-base">Estado Asignación</th>
            <th className="px-6 py-5 text-[10px] font-black text-text-muted uppercase tracking-widest border-b border-border-base">FFE Pte.</th>
            <th className="px-6 py-5 text-[10px] font-black text-text-muted uppercase tracking-widest text-center border-b border-border-base">Coment.</th>
            <th className="px-6 py-5 text-[10px] font-black text-text-muted uppercase tracking-widest text-right border-b border-border-base">Acciones</th>
          </tr>
        </thead>
        <tbody>
          {alumnos.map(alumno => {
            const isAssigned = alumno.relacionId !== null;
            return (
              <tr key={alumno.id} className={`hover:bg-surface-hover/50 transition-colors group font-sans ${seleccion.estaSeleccionada(alumno.id) ? 'bg-primary-light/40' : ''}`}>

                {/* Nombre */}
                <td className="px-8 py-4 sticky left-0 z-10 bg-surface-card group-hover:bg-surface-hover border-r border-border-base border-b border-border-base">
                  <div className="flex items-center gap-3">
                    <Casilla
                      estado={seleccion.estaSeleccionada(alumno.id)}
                      onChange={() => seleccion.alternar(alumno.id!)}
                      etiqueta={`Seleccionar a ${alumno.nombre} ${alumno.apellidos}`}
                    />
                    <div className="h-10 w-10 shrink-0 bg-surface-hover rounded-xl flex items-center justify-center text-text-muted group-hover:bg-primary group-hover:text-white transition-colors">
                      <User className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="font-bold text-text-main text-sm flex items-center gap-1.5">{alumno.nombre} <IconoCarnet alumno={alumno} /></div>
                      <div className="text-[10px] text-text-muted font-bold uppercase tracking-tight">{alumno.apellidos}</div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        {!alumno.numSS?.trim() && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-danger-soft text-danger-strong border border-danger/20 rounded-full text-[9px] font-bold uppercase tracking-wide whitespace-nowrap">
                            <TriangleAlert className="h-3 w-3" /> Falta NSS
                          </span>
                        )}
                        {!!alumno.alumnoIncompleto && (
                          <Title text="Falta información del estudiante" className="flex">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-warning-soft text-warning-strong border border-warning/20 rounded-full text-[9px] font-bold uppercase tracking-wide whitespace-nowrap">
                              <TriangleAlert className="h-3 w-3" /> Falta info
                            </span>
                          </Title>
                        )}
                      </div>
                    </div>
                  </div>
                </td>

                {/* DNI */}
                <td className="px-6 py-4 border-b border-border-base">
                  <span className="text-sm font-medium text-text-main"><Copiable texto={alumno.dni} /></span>
                </td>

                {/* Teléfono */}
                <td className="px-6 py-4 border-b border-border-base">
                  <div className="text-sm text-text-main flex items-center gap-1.5 font-medium">
                    <Phone className="h-3.5 w-3.5 text-text-muted shrink-0" /> <Copiable texto={alumno.tlfn} />
                  </div>
                </td>

                {/* Email */}
                <td className="px-6 py-4 border-b border-border-base">
                  <div className="text-sm text-text-main font-medium flex min-w-0" title={alumno.emailEduca}><Copiable texto={alumno.emailEduca} truncar /></div>
                </td>

                {/* Estado asignación */}
                <td className="px-6 py-4 border-b border-border-base">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {isAssigned ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-success-soft text-success-strong text-[9px] font-bold uppercase tracking-tight border border-success/20">
                        Asignado
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-warning-soft text-warning-strong text-[9px] font-bold uppercase tracking-tight border border-warning/20">
                        Pdte. Asignar
                      </span>
                    )}
                    {!!alumno.anulacionesCount && onGoToAnulaciones && (
                      <Title text="Ver anulaciones de FFE en el histórico" className="flex">
                        <button
                          onClick={() => onGoToAnulaciones(alumno.id!)}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-danger-soft text-danger-strong text-[9px] font-black uppercase tracking-tight border border-danger/20 hover:bg-danger/15 transition-colors"
                        >
                          {alumno.anulacionesCount} A
                        </button>
                      </Title>
                    )}
                  </div>
                </td>

                {/* Horas FFE */}
                <td className="px-6 py-4 border-b border-border-base">
                  {(alumno.totalHorasFFE || 0) > 0 ? (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-warning-soft text-warning-strong text-[10px] font-black uppercase tracking-wider border border-warning/20">
                      <Clock className="h-3 w-3" /> {alumno.totalHorasFFE} Horas
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-success-soft text-success-strong text-[10px] font-black uppercase tracking-wider border border-success/20">
                      <CheckCircle className="h-3 w-3" /> Completado
                    </span>
                  )}
                </td>

                {/* Comentario */}
                <td className="px-6 py-4 text-center border-b border-border-base">
                  {alumno.comentario?.trim() ? (
                    <Title text={alumno.comentario}>
                      <span className="inline-flex p-1.5 rounded-lg text-primary bg-primary/10 cursor-help">
                        <MessageSquare className="h-4 w-4" />
                      </span>
                    </Title>
                  ) : (
                    <span className="text-xs text-text-muted">—</span>
                  )}
                </td>

                {/* Acciones */}
                <td className="px-6 py-4 text-right border-b border-border-base">
                  <div className="flex items-center justify-end gap-1">
                    {!isAssigned && (
                      <Title text="Seleciona motivo para la no realización de las FFE">
                        <button
                          onClick={() => handleOpenFFEMotivo(alumno.id!)}
                          className="p-2 text-text-muted hover:text-warning-strong hover:bg-warning-soft rounded-lg transition-all"
                        >
                          <BadgeX className="h-4 w-4" />
                        </button>
                      </Title>
                    )}
                    <Title text={alumno.cvPath ? 'Ver CV' : 'Subir CV'}>
                      <button
                        onClick={() => alumno.cvPath ? onViewCV(alumno) : document.getElementById(`cv-upload-${alumno.id}`)?.click()}
                        className={`p-2 rounded-lg transition-all ${alumno.cvPath
                            ? 'text-success hover:text-success-strong hover:bg-success-soft'
                            : 'text-text-muted hover:text-text-main hover:bg-surface-hover'
                          }`}
                      >
                        {alumno.cvPath ? <FileText className="h-4 w-4" /> : <Upload className="h-4 w-4" />}
                      </button>
                    </Title>
                    <input
                      id={`cv-upload-${alumno.id}`}
                      type="file"
                      accept=".pdf"
                      className="hidden"
                      onChange={e => e.target.files && onFileUpload(alumno.id!, e.target.files[0])}
                    />
                    {emailHabilitado && (
                      <Title text="Enviar correo">
                        <button
                          onClick={() => onEmail(alumno)}
                          className="p-2 text-text-muted hover:text-primary hover:bg-primary-light rounded-lg transition-all"
                        >
                          <Mail className="h-4 w-4" />
                        </button>
                      </Title>
                    )}
                    <Title text="Editar estudiante">
                      <button
                        onClick={() => onEdit(alumno)}
                        className="p-2 text-text-muted hover:text-primary hover:bg-primary-light rounded-lg transition-all"
                      >
                        <Edit2 className="h-4 w-4" />
                      </button>
                    </Title>
                    <Title text="Eliminar estudiante">
                      <button
                        onClick={() => onDelete(alumno.id!)}
                        className="p-2 text-text-muted hover:text-danger hover:bg-danger-soft rounded-lg transition-all"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </Title>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      </div>

      {alumnos.length === 0 && (
        <div className="p-20 text-center">
          <Search className="h-12 w-12 mx-auto text-border-base mb-4" />
          <p className="text-text-muted font-bold text-sm">
            No se encontraron alumnos con los criterios de búsqueda.
          </p>
        </div>
      )}
    </div>

    {/* ─── MODAL MOTIVO FFE ─── */}
    <Modal open={ffeModalAlumnoId !== null} onClose={() => setFfeModalAlumnoId(null)} maxWidth="sm">
      <div className="p-6 flex flex-col flex-1 min-h-0">
        <div className="flex items-center justify-between mb-6 shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-warning-soft text-warning-strong">
              <BadgeX className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-text-main">Sin relación</h3>
              <p className="text-sm text-text-muted">
                {modalAlumno?.nombre} {modalAlumno?.apellidos}
              </p>
            </div>
          </div>
          <button type="button" onClick={() => setFfeModalAlumnoId(null)} className="text-text-muted hover:text-text-main">
            <X className="h-5 w-5" />
          </button>
        </div>

        {loadingFFEMotivos ? (
          <div className="flex items-center justify-center py-8">
            <Loader2 className="h-6 w-6 animate-spin text-warning-strong" />
          </div>
        ) : (
          <div className="space-y-4 flex flex-col flex-1 min-h-0">
            <p className="text-xs text-text-muted shrink-0">Selecciona el motivo por el que el alumno no cursa FFE:</p>
            <div className="space-y-2 overflow-y-auto flex-1 min-h-0">
              {ffeMotivos.map(m => (
                <label
                  key={m.id}
                  className={`block p-3 rounded-xl border cursor-pointer transition-all ${ffeMotivoSelected === m.id
                      ? 'border-warning/40 bg-warning-soft'
                      : 'border-border-base bg-surface-card hover:bg-surface-hover'
                    }`}
                >
                  <input
                    type="radio"
                    name="ffeMotivo"
                    value={m.id}
                    checked={ffeMotivoSelected === m.id}
                    onChange={() => setFfeMotivoSelected(m.id)}
                    className="sr-only"
                  />
                  <span className="text-sm font-semibold text-text-main">{m.codigo}</span>
                  <span className="text-sm text-text-muted ml-2">— {m.valor}</span>
                </label>
              ))}
            </div>
            <div className="flex items-center justify-end gap-3 pt-4 border-t border-border-base shrink-0">
              <button
                type="button"
                onClick={() => setFfeModalAlumnoId(null)}
                className="px-5 py-2.5 text-sm font-semibold text-text-muted hover:bg-surface-hover rounded-xl transition-colors"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleSaveFFEMotivo}
                disabled={savingFFEMotivo || ffeMotivoSelected === null}
                className="flex items-center gap-2 px-5 py-2.5 bg-warning text-white text-sm font-semibold rounded-xl hover:bg-warning/90 disabled:opacity-50 transition-colors"
              >
                {savingFFEMotivo ? <Loader2 className="h-4 w-4 animate-spin" /> : <BadgeX className="h-4 w-4" />}
                {savingFFEMotivo ? 'Guardando...' : 'Guardar motivo'}
              </button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  </>
  );
}
