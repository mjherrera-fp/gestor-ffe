import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Building2, CalendarClock, CheckCircle2, Circle, ClipboardList, ListChecks, Loader2, Plus, Search, UserCheck, Users } from 'lucide-react';
import { CustomSelect } from '../../components/CustomSelect.tsx';
import { LimpiarBusqueda } from '../../components/LimpiarBusqueda.tsx';
import { Title } from '../../components/Title.tsx';
import { ConfirmarEliminarModal } from '../../components/ConfirmarEliminarModal.tsx';
import { ASIGNADO_PROFESOR, claveAsignado, cumpleFiltroAsignado, cumpleFiltroFecha, FILTROS_ASIGNADO_TIPO, MODOS_FILTRO_FECHA, type ModoFiltroFecha, fechaCorta, localISO, tareaVencida, TIPOS_ASIGNADO, type AsignadoResumen, type Etiqueta, type EstadoTarea, type TareaDetalle, type TareaListado, type VinculoTarea } from '../../lib/tareas.ts';
import { EtiquetaChip } from './components/EtiquetaChip.tsx';
import { IconosRelaciones, type DestinoTarea } from './components/RelacionesTarea.tsx';
import { TareaDetallePanel } from './components/TareaDetallePanel.tsx';
import { TareaFormModal } from './components/TareaFormModal.tsx';
import { OrigenBadge, PrioridadBadge } from './components/PrioridadBadge.tsx';
import type { OpcionSelector } from './components/SelectorMultiple.tsx';

interface Props {
  cursoId: number;
  /** Tras cada cambio: los avisos de vencimiento se vuelven a generar. */
  onAvisosCambiados: () => void;
  /** Tarea a abrir al entrar (desde el aviso de vencimiento). */
  tareaInicialId?: number | null;
  /** GF-117: abrir el convenio o la relacion de una tarea automatica. */
  onIrAVinculo?: (vinculo: VinculoTarea) => void;
}

const CLAVE_PROFESOR = claveAsignado(ASIGNADO_PROFESOR);

const normalizar = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

function Vencimiento({ tarea }: { tarea: TareaListado }) {
  if (!tarea.fechaVencimiento) return <span className="text-xs text-text-muted">Sin fecha</span>;
  const hoy = tarea.fechaVencimiento === localISO();
  const vencida = tareaVencida(tarea);
  const cls = tarea.estado === 'REALIZADA'
    ? 'text-text-muted'
    : vencida ? (hoy ? 'text-warning-strong font-bold' : 'text-danger font-bold') : 'text-text-muted';
  return (
    <span className={`flex items-center gap-1 text-xs ${cls}`}>
      <CalendarClock className="h-3.5 w-3.5" />
      {hoy && tarea.estado === 'PENDIENTE' ? 'Hoy' : fechaCorta(tarea.fechaVencimiento)}
      {vencida && !hoy && ' · vencida'}
    </span>
  );
}

/**
 * Gestor de tareas (GF-78): listado de pendientes (o de realizadas), el
 * detalle de la elegida con sus alumnos y empresas, y el alta y edicion.
 */
export default function TareasView({ cursoId, onAvisosCambiados, tareaInicialId, onIrAVinculo }: Props) {
  const [vista, setVista] = useState<EstadoTarea>('PENDIENTE');
  const [tareas, setTareas] = useState<TareaListado[]>([]);
  const [cargando, setCargando] = useState(true);
  // De que pestana es la lista cargada (el resumen no cambia hasta tenerla).
  const [vistaCargada, setVistaCargada] = useState<EstadoTarea>('PENDIENTE');
  const [busqueda, setBusqueda] = useState('');
  const [seleccionadaId, setSeleccionadaId] = useState<number | null>(tareaInicialId ?? null);
  const [detalle, setDetalle] = useState<TareaDetalle | null>(null);
  const [formAbierto, setFormAbierto] = useState(false);
  const [editando, setEditando] = useState<TareaDetalle | null>(null);
  const [aEliminar, setAEliminar] = useState<TareaDetalle | null>(null);
  const [alumnos, setAlumnos] = useState<OpcionSelector[]>([]);
  const [empresas, setEmpresas] = useState<OpcionSelector[]>([]);
  // GF-96: etiquetas y filtros por etiqueta y por asignado.
  const [etiquetas, setEtiquetas] = useState<Etiqueta[]>([]);
  const cargarEtiquetas = useCallback(() => fetch('/api/etiquetas')
    .then(r => (r.ok ? r.json() : []))
    .then((lista: Etiqueta[]) => { setEtiquetas(lista); return lista; })
    .catch(() => { setEtiquetas([]); return [] as Etiqueta[]; }), []);

  // GF-120: una etiqueta nueva desde el detalle de la tarea. Las mismas
  // reglas que en Configuración: el servidor valida el nombre y el color.
  const crearEtiqueta = async (nombre: string, color: string): Promise<Etiqueta | string> => {
    try {
      const res = await fetch('/api/etiquetas', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nombre, color }),
      });
      const datos = await res.json().catch(() => ({}));
      if (!res.ok) return datos.error || 'No se pudo crear la etiqueta.';
      const lista = await cargarEtiquetas();
      return lista.find(e => e.id === datos.id) ?? { id: datos.id, nombre, color, sistema: null };
    } catch {
      return 'No se pudo crear la etiqueta.';
    }
  };
  const [filtroEtiqueta, setFiltroEtiqueta] = useState<number | ''>('');
  const [filtroAsignado, setFiltroAsignado] = useState('');
  // GF-115: por fecha de vencimiento, un dia concreto o hasta un dia.
  const [modoFecha, setModoFecha] = useState<ModoFiltroFecha>('');
  const [filtroFecha, setFiltroFecha] = useState('');

  const cargarTareas = useCallback(async (estado: EstadoTarea) => {
    setCargando(true);
    try {
      const res = await fetch(`/api/tareas?estado=${estado}`);
      setTareas(res.ok ? await res.json() : []);
    } catch {
      setTareas([]);
    } finally {
      setVistaCargada(estado);
      setCargando(false);
    }
  }, []);

  const cargarDetalle = useCallback(async (id: number | null) => {
    if (!id) { setDetalle(null); return; }
    try {
      const res = await fetch(`/api/tareas/${id}`);
      setDetalle(res.ok ? await res.json() : null);
    } catch {
      setDetalle(null);
    }
  }, []);

  useEffect(() => { cargarTareas(vista); }, [vista, cargarTareas]);
  useEffect(() => { cargarDetalle(seleccionadaId); }, [seleccionadaId, cargarDetalle]);

  // Una tarea marcada como realizada desde su aviso (fuera de esta vista).
  useEffect(() => {
    const recargar = () => { cargarTareas(vista); cargarDetalle(seleccionadaId); };
    window.addEventListener('ffe:tareas-cambiadas', recargar);
    return () => window.removeEventListener('ffe:tareas-cambiadas', recargar);
  }, [vista, seleccionadaId, cargarTareas, cargarDetalle]);

  // Al llegar desde un aviso con la vista ya montada.
  // GF-117: o desde un convenio o una relacion, que puede ser ya realizada: al
  // cargarla se pasa a su pestana, una sola vez.
  const ajustarVista = useRef(false);
  useEffect(() => {
    if (tareaInicialId) { setVista('PENDIENTE'); setSeleccionadaId(tareaInicialId); ajustarVista.current = true; }
  }, [tareaInicialId]);
  useEffect(() => {
    if (!ajustarVista.current || !detalle || detalle.id !== tareaInicialId) return;
    ajustarVista.current = false;
    if (detalle.estado !== vista) setVista(detalle.estado);
  }, [detalle, tareaInicialId, vista]);

  useEffect(() => {
    fetch(`/api/alumnos?cursoId=${cursoId}`)
      .then(r => (r.ok ? r.json() : []))
      .then((lista: Array<{ id: number; nombre: string; apellidos: string; dni?: string }>) =>
        setAlumnos(lista
          .map(a => ({ id: a.id, etiqueta: `${a.nombre} ${a.apellidos}`.trim(), detalle: a.dni }))
          .sort((x, y) => x.etiqueta.localeCompare(y.etiqueta, 'es'))))
      .catch(() => setAlumnos([]));
    cargarEtiquetas();
    fetch('/api/empresas')
      .then(r => (r.ok ? r.json() : []))
      .then((lista: Array<{ id: number; nombre: string; ciudad?: string }>) =>
        setEmpresas(lista
          .map(e => ({ id: e.id, etiqueta: e.nombre, detalle: e.ciudad }))
          .sort((x, y) => x.etiqueta.localeCompare(y.etiqueta, 'es'))))
      .catch(() => setEmpresas([]));
  }, [cursoId]);

  // Quien sale en el filtro de asignado: los que tienen alguna tarea del listado.
  const asignadosListado = useMemo(() => {
    const vistos = new Map<string, AsignadoResumen>();
    for (const t of tareas) for (const a of t.asignados) vistos.set(claveAsignado(a), a);
    const orden = Object.keys(TIPOS_ASIGNADO);
    return [...vistos.values()].sort((x, y) =>
      orden.indexOf(x.tipo) - orden.indexOf(y.tipo) || x.nombre.localeCompare(y.nombre, 'es'));
  }, [tareas]);
  // Si en la lista nueva (otra pestana, o tras reasignar) ya no esta el
  // asignado filtrado, el filtro vuelve a "cualquiera".
  useEffect(() => {
    // Los genericos (a estudiantes, a empresas) siguen valiendo aunque no haya ninguno.
    if (cargando || !filtroAsignado || FILTROS_ASIGNADO_TIPO.some(f => f.id === filtroAsignado)) return;
    if (!asignadosListado.some(a => claveAsignado(a) === filtroAsignado)) setFiltroAsignado('');
  }, [asignadosListado, filtroAsignado, cargando]);

  const filtradas = useMemo(() => {
    const q = normalizar(busqueda.trim());
    return tareas.filter(t =>
      (filtroEtiqueta === '' || t.etiquetas.some(e => e.id === filtroEtiqueta))
      && cumpleFiltroAsignado(t.asignados, filtroAsignado)
      && cumpleFiltroFecha(t.fechaVencimiento, modoFecha, filtroFecha)
      && (!q || normalizar([
        t.titulo, t.descripcion, ...t.alumnos.map(a => a.nombre), ...t.empresas.map(e => e.nombre),
        ...t.etiquetas.map(e => e.nombre), ...t.asignados.map(a => a.nombre),
      ].join(' ')).includes(q)));
  }, [tareas, busqueda, filtroEtiqueta, filtroAsignado, modoFecha, filtroFecha]);
  // GF-96: cuantas de la pestana actual tiene el profesor.
  const misTareas = useMemo(() => tareas.filter(t => t.asignados.some(a => a.tipo === 'profesor')).length, [tareas]);
  const hayFiltros = !!busqueda.trim() || filtroEtiqueta !== '' || !!filtroAsignado || (!!modoFecha && !!filtroFecha);

  const trasCambio = async (id: number | null) => {
    await cargarTareas(vista);
    await cargarDetalle(id);
    onAvisosCambiados();
  };

  const cambiarEstado = async (t: { id?: number; estado: EstadoTarea }) => {
    const estado: EstadoTarea = t.estado === 'PENDIENTE' ? 'REALIZADA' : 'PENDIENTE';
    await fetch(`/api/tareas/${t.id}/estado`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ estado }),
    });
    await trasCambio(seleccionadaId);
  };

  // GF-86: se confirma con el mismo modal que el resto de la aplicacion.
  const borrar = async (t: TareaDetalle) => {
    setAEliminar(null);
    await fetch(`/api/tareas/${t.id}`, { method: 'DELETE' });
    setSeleccionadaId(null);
    await trasCambio(null);
  };

  // GF-122: desde una relacion, a la otra tarea (en su pestana).
  const irATarea = (destino: DestinoTarea) => {
    if (destino.estado !== vista) setVista(destino.estado);
    setSeleccionadaId(destino.id);
  };

  const abrirNueva = () => { setEditando(null); setFormAbierto(true); };
  const abrirEdicion = () => { if (detalle) { setEditando(detalle); setFormAbierto(true); } };

  // Al editar, los alumnos asociados de otro curso siguen saliendo en la
  // lista para que se vean (y se puedan quitar).
  const opcionesAlumnos = useMemo(() => {
    if (!editando) return alumnos;
    const ids = new Set(alumnos.map(a => a.id));
    const extra = editando.alumnos
      .filter(a => !ids.has(a.id))
      .map(a => ({ id: a.id, etiqueta: `${a.nombre} ${a.apellidos}`.trim(), detalle: a.dni }));
    return [...alumnos, ...extra];
  }, [alumnos, editando]);

  const inicialForm = useMemo(() => editando ? {
    id: editando.id!,
    titulo: editando.titulo,
    descripcion: editando.descripcion,
    fechaVencimiento: editando.fechaVencimiento,
    prioridad: editando.prioridad,
    prioridadDinamica: editando.prioridadDinamica,
    alumnoIds: editando.alumnos.map(a => a.id),
    empresaIds: editando.empresas.map(e => e.id),
    etiquetaIds: editando.etiquetas.filter(e => !e.sistema).map(e => e.id),
    asignados: editando.asignados.map(({ tipo, refId }) => ({ tipo, refId })),
  } : null, [editando]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-text-main">Tareas</h2>
          <p className="text-sm text-text-muted">Tareas pendientes y su vencimiento. Al llegar la fecha se crea un aviso.</p>
        </div>
        <button
          onClick={abrirNueva}
          className="bg-primary text-white px-4 py-2.5 rounded-xl font-bold text-[10px] uppercase tracking-wider hover:bg-primary/90 transition-all shadow-lg shadow-primary/20 flex items-center justify-center gap-2"
        >
          <Plus className="h-4 w-4" /> Nueva tarea
        </button>
      </div>

      {/* GF-96: resumen de la pestana actual (sin filtros). Al recargar se
          mantiene el anterior para que no salte. */}
      {!(cargando && tareas.length === 0) && (
        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 px-4 py-3 rounded-xl border border-border-base bg-surface-card shadow-sm text-sm text-text-main">
          <ClipboardList className="h-4 w-4 text-primary shrink-0 mr-1" />
          {tareas.length === 0 ? (
            <span>No hay tareas {vistaCargada === 'PENDIENTE' ? 'pendientes' : 'realizadas'}.</span>
          ) : (
            <>
              <span>
                Hay <strong>{tareas.length}</strong> {tareas.length === 1 ? 'tarea' : 'tareas'} {vistaCargada === 'PENDIENTE' ? (tareas.length === 1 ? 'pendiente' : 'pendientes') : (tareas.length === 1 ? 'realizada' : 'realizadas')},
                {' '}{tareas.length === 1 ? 'que' : 'de las cuales'}
              </span>
              {misTareas > 0 ? (
                <Title text="Ver solo las asignadas a ti">
                  <button
                    type="button"
                    onClick={() => setFiltroAsignado(CLAVE_PROFESOR)}
                    className="font-bold text-primary hover:underline"
                  >
                    {tareas.length === 1 ? 'está asignada a ti' : `${misTareas} ${misTareas === 1 ? 'está asignada' : 'están asignadas'} a ti`}
                  </button>
                </Title>
              ) : (
                <span>{tareas.length === 1 ? 'no está asignada a ti' : 'ninguna está asignada a ti'}</span>
              )}
              <span className="-ml-1">.</span>
            </>
          )}
        </div>
      )}

      <div className="flex flex-col lg:flex-row gap-6 items-start">
        {/* ── Listado ── */}
        <div className="w-full lg:flex-1 min-w-0 bg-surface-card rounded-xl border border-border-base shadow-sm overflow-hidden">
          <div className="p-4 border-b border-border-base flex flex-wrap gap-3 items-center">
            <div className="flex p-1 rounded-lg bg-surface-hover shrink-0">
              {(['PENDIENTE', 'REALIZADA'] as EstadoTarea[]).map(e => (
                <button
                  key={e}
                  onClick={() => setVista(e)}
                  className={`px-3 py-1.5 rounded-md text-[11px] font-bold uppercase tracking-wider transition-all ${vista === e ? 'bg-surface-card text-primary shadow-sm' : 'text-text-muted hover:text-text-main'}`}
                >
                  {e === 'PENDIENTE' ? 'Pendientes' : 'Realizadas'}
                  {/* GF-119: con filtro, cuantas lo cumplen de las de la pestana. */}
                  {vista === e && !cargando && (
                    <span data-contador>{filtradas.length === tareas.length ? ` (${tareas.length})` : ` (${filtradas.length} de ${tareas.length})`}</span>
                  )}
                </button>
              ))}
            </div>
            <div className="relative flex items-center gap-2 flex-1 min-w-[12rem] pl-3 pr-8 py-2 rounded-lg border border-border-base">
              <Search className="h-4 w-4 text-text-muted shrink-0" />
              <input value={busqueda} onChange={e => setBusqueda(e.target.value)} placeholder="Buscar por título, alumno o empresa..." className="w-full bg-transparent text-sm outline-none" />
              <LimpiarBusqueda valor={busqueda} onLimpiar={() => setBusqueda('')} />
            </div>
            <div className="flex flex-wrap gap-3 w-full">
              <CustomSelect
                flotante
                wrapperClassName="flex-1 min-w-[10rem]"
                value={filtroEtiqueta}
                onChange={v => setFiltroEtiqueta(v === '' ? '' : Number(v))}
                buscable="Buscar etiqueta…"
                options={[{ id: '', label: 'Todas las etiquetas' }, ...[...etiquetas].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')).map(e => ({ id: e.id, label: e.nombre }))]}
              />
              <CustomSelect
                flotante
                wrapperClassName="flex-1 min-w-[10rem]"
                value={filtroAsignado}
                onChange={v => setFiltroAsignado(String(v))}
                options={[
                  { id: '', label: 'Asignadas a cualquiera' },
                  ...FILTROS_ASIGNADO_TIPO.map(f => ({ id: f.id, label: f.etiqueta })),
                  ...asignadosListado.map(a => ({ id: claveAsignado(a), label: `${a.nombre} (${TIPOS_ASIGNADO[a.tipo]})` })),
                ]}
              />
              <div className="flex flex-wrap items-center gap-x-2 flex-1 min-w-[10rem]">
                <CustomSelect
                  flotante
                  wrapperClassName="flex-1 min-w-[10rem]"
                  value={modoFecha}
                  onChange={v => setModoFecha(v as ModoFiltroFecha)}
                  options={MODOS_FILTRO_FECHA.map(m => ({ id: m.id, label: m.etiqueta }))}
                />
                {modoFecha && (
                  <input
                    type="date"
                    aria-label="Fecha de vencimiento"
                    value={filtroFecha}
                    onChange={e => setFiltroFecha(e.target.value)}
                    className="mt-1 flex-1 min-w-[8rem] bg-surface-card border border-border-base rounded-xl px-3 py-2 text-xs font-bold text-text-main outline-none focus:ring-4 focus:ring-primary/10 focus:border-primary"
                  />
                )}
              </div>
            </div>
          </div>

          {cargando ? (
            <div className="p-10 flex justify-center"><Loader2 className="h-5 w-5 animate-spin text-text-muted" /></div>
          ) : filtradas.length === 0 ? (
            <div className="p-10 text-center">
              <ClipboardList className="h-8 w-8 text-text-muted/50 mx-auto mb-2" />
              <p className="text-sm text-text-muted">
                {tareas.length > 0 && hayFiltros ? 'Ninguna tarea coincide con la búsqueda o los filtros.'
                  : vista === 'PENDIENTE' ? 'No hay tareas pendientes.' : 'Todavía no hay tareas realizadas.'}
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-border-base">
              {filtradas.map(t => {
                const activa = t.id === seleccionadaId;
                return (
                  <li
                    key={t.id}
                    onClick={() => setSeleccionadaId(t.id!)}
                    className={`flex items-start gap-3 px-4 py-3 cursor-pointer transition-colors ${activa ? 'bg-primary-light/40' : 'hover:bg-surface-hover'}`}
                  >
                    <Title text={t.estado === 'PENDIENTE' ? 'Marcar como realizada' : 'Volver a pendiente'}>
                      <button
                        onClick={e => { e.stopPropagation(); cambiarEstado(t); }}
                        className={`mt-0.5 shrink-0 ${t.estado === 'REALIZADA' ? 'text-success' : 'text-text-muted hover:text-success'}`}
                        aria-label={t.estado === 'PENDIENTE' ? 'Marcar como realizada' : 'Volver a pendiente'}
                      >
                        {t.estado === 'REALIZADA' ? <CheckCircle2 className="h-5 w-5" /> : <Circle className="h-5 w-5" />}
                      </button>
                    </Title>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <p className={`text-[15px] font-semibold text-text-main truncate ${t.estado === 'REALIZADA' ? 'line-through decoration-text-muted/60 text-text-muted' : ''}`}>{t.titulo}</p>
                        <PrioridadBadge prioridad={t.prioridad} dinamica={t.prioridadDinamica} />
                      </div>
                      {t.descripcion && <p className="text-[13px] text-text-muted line-clamp-1">{t.descripcion}</p>}
                      {t.etiquetas.length > 0 && (
                        <div className="flex flex-wrap gap-1 mt-1">
                          {t.etiquetas.map(e => <EtiquetaChip key={e.id} etiqueta={e} />)}
                        </div>
                      )}
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1">
                        <Vencimiento tarea={t} />
                        <OrigenBadge origen={t.origenTipo} />
                        <IconosRelaciones relaciones={t.relaciones ?? []} />
                        {t.subtareasTotal > 0 && (
                          <Title text={`${t.subtareasHechas} de ${t.subtareasTotal} subtareas hechas`}>
                            <span className={`flex items-center gap-1 text-xs font-semibold ${t.subtareasHechas === t.subtareasTotal ? 'text-success-strong' : 'text-text-muted'}`}>
                              <ListChecks className="h-3.5 w-3.5" /> {t.subtareasHechas}/{t.subtareasTotal}
                            </span>
                          </Title>
                        )}
                        {t.alumnos.length > 0 && (
                          <Title text={t.alumnos.map(a => a.nombre).join('\n')}>
                            <span className="flex items-center gap-1 text-xs text-text-muted">
                              <Users className="h-3.5 w-3.5" />
                              {t.alumnos.length === 1 ? t.alumnos[0].nombre : `${t.alumnos.length} alumnos`}
                            </span>
                          </Title>
                        )}
                        {t.empresas.length > 0 && (
                          <Title text={t.empresas.map(e => e.nombre).join('\n')}>
                            <span className="flex items-center gap-1 text-xs text-text-muted">
                              <Building2 className="h-3.5 w-3.5" />
                              {t.empresas.length === 1 ? t.empresas[0].nombre : `${t.empresas.length} empresas`}
                            </span>
                          </Title>
                        )}
                        {t.asignados.length > 0 && (
                          <Title text={`Asignada a:\n${t.asignados.map(a => `${a.nombre} (${TIPOS_ASIGNADO[a.tipo]})`).join('\n')}`}>
                            <span className="flex items-center gap-1 text-xs text-text-muted">
                              <UserCheck className="h-3.5 w-3.5" />
                              {t.asignados.length === 1 ? t.asignados[0].nombre : `${t.asignados[0].nombre} y ${t.asignados.length - 1} más`}
                            </span>
                          </Title>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* ── Detalle ── */}
        <div className="w-full lg:w-[26rem] xl:w-[32rem] lg:shrink-0 lg:sticky lg:top-0 lg:max-h-[calc(100vh-14rem)] bg-surface-card rounded-xl border border-border-base shadow-sm flex flex-col overflow-hidden">
          {detalle ? (
            <TareaDetallePanel
              tarea={detalle}
              onEditar={abrirEdicion}
              onCambiarEstado={() => cambiarEstado(detalle)}
              onSubtareasCambiadas={() => { cargarTareas(vista); cargarDetalle(seleccionadaId); }}
              onAsignadosCambiados={() => { cargarTareas(vista); cargarDetalle(seleccionadaId); }}
              etiquetas={etiquetas}
              onCamposCambiados={() => { cargarTareas(vista); cargarDetalle(seleccionadaId); }}
              onBorrar={() => setAEliminar(detalle)}
              onIrAVinculo={onIrAVinculo}
              onCrearEtiqueta={crearEtiqueta}
              onIrATarea={irATarea}
              onRelacionesCambiadas={() => { cargarTareas(vista); cargarDetalle(seleccionadaId); }}
            />
          ) : (
            <div className="p-10 text-center">
              <ClipboardList className="h-8 w-8 text-text-muted/50 mx-auto mb-2" />
              <p className="text-sm font-semibold text-text-main">Selecciona una tarea</p>
              <p className="text-xs text-text-muted">Verás su descripción y la información de sus alumnos y empresas.</p>
            </div>
          )}
        </div>
      </div>

      <ConfirmarEliminarModal
        open={aEliminar !== null}
        mensaje={<>Esta acción eliminará la tarea «{aEliminar?.titulo}», con sus subtareas, de forma permanente y no se puede deshacer.</>}
        onCancelar={() => setAEliminar(null)}
        onConfirmar={() => { if (aEliminar) borrar(aEliminar); }}
      />

      <TareaFormModal
        open={formAbierto}
        inicial={inicialForm}
        alumnos={opcionesAlumnos}
        empresas={empresas}
        etiquetas={etiquetas}
        onCrearEtiqueta={crearEtiqueta}
        onClose={() => setFormAbierto(false)}
        onGuardada={async (id) => {
          setFormAbierto(false);
          setVista('PENDIENTE');
          setSeleccionadaId(id);
          await trasCambio(id);
        }}
      />
    </div>
  );
}
