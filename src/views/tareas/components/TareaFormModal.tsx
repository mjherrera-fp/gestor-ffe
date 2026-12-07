import React, { useEffect, useState } from 'react';
import { RefreshCw, X } from 'lucide-react';
import { Modal } from '../../../components/ui/Modal.tsx';
import {
  ASIGNADO_PROFESOR, calcularPrioridadDinamica, claveAsignado, errorTarea, normalizarAsignados, PRIORIDAD_POR_DEFECTO, PRIORIDADES, TIPOS_ASIGNADO,
  type Asignado, type AsignadoResumen, type DatosTarea, type Etiqueta, type PrioridadTarea,
} from '../../../lib/tareas.ts';
import { EtiquetaChip } from './EtiquetaChip.tsx';
import { COLOR_PRIORIDAD, PrioridadBadge } from './PrioridadBadge.tsx';
import { SelectorMultiple, type OpcionSelector } from './SelectorMultiple.tsx';

const inputCls = 'w-full bg-surface-card border border-border-base rounded-lg px-3 py-2 text-sm text-text-main outline-none focus:border-primary';
const labelCls = 'text-[11px] font-bold text-text-muted uppercase mb-1 block';

interface Props {
  open: boolean;
  /** Datos de la tarea a editar, o null para crear una nueva. */
  inicial: (DatosTarea & { id: number }) | null;
  alumnos: OpcionSelector[];
  empresas: OpcionSelector[];
  /** Etiquetas que se pueden asignar (GF-96). */
  etiquetas: Etiqueta[];
  onClose: () => void;
  onGuardada: (id: number) => void;
}

type Candidato = AsignadoResumen & { detalle?: string };

/** "tipo:refId" -> Asignado. */
const desdeClave = (k: string): Asignado => {
  const [tipo, refId] = k.split(':');
  return { tipo: tipo as Asignado['tipo'], refId: Number(refId) };
};

export function TareaFormModal({ open, inicial, alumnos, empresas, etiquetas, onClose, onGuardada }: Props) {
  const [titulo, setTitulo] = useState('');
  const [descripcion, setDescripcion] = useState('');
  const [fecha, setFecha] = useState('');
  const [prioridad, setPrioridad] = useState<PrioridadTarea>(PRIORIDAD_POR_DEFECTO);
  const [dinamica, setDinamica] = useState(false);
  const [alumnoIds, setAlumnoIds] = useState<number[]>([]);
  const [empresaIds, setEmpresaIds] = useState<number[]>([]);
  // GF-96: etiquetas y a quien se asigna (una tarea nueva, al profesor).
  const [etiquetaIds, setEtiquetaIds] = useState<number[]>([]);
  const [asignados, setAsignados] = useState<string[]>([claveAsignado(ASIGNADO_PROFESOR)]);
  const [candidatos, setCandidatos] = useState<Candidato[] | null>(null);
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTitulo(inicial?.titulo ?? '');
    setDescripcion(inicial?.descripcion ?? '');
    setFecha(inicial?.fechaVencimiento ?? '');
    setPrioridad(inicial?.prioridad ?? PRIORIDAD_POR_DEFECTO);
    setDinamica(inicial?.prioridadDinamica ?? false);
    setAlumnoIds(inicial?.alumnoIds ?? []);
    setEmpresaIds(inicial?.empresaIds ?? []);
    setEtiquetaIds(inicial?.etiquetaIds ?? []);
    setAsignados((inicial?.asignados ?? [ASIGNADO_PROFESOR]).map(claveAsignado));
    setCandidatos(null);
    setError('');
  }, [open, inicial]);

  // A quien se puede asignar depende de los alumnos y empresas elegidos.
  useEffect(() => {
    if (!open) return;
    let vigente = true;
    const t = setTimeout(() => {
      fetch(`/api/tareas/asignables?alumnoIds=${alumnoIds.join(',')}&empresaIds=${empresaIds.join(',')}`)
        .then(r => (r.ok ? r.json() : []))
        .then((lista: Candidato[]) => { if (vigente) setCandidatos(lista); })
        .catch(() => { if (vigente) setCandidatos([]); });
    }, 200);
    return () => { vigente = false; clearTimeout(t); };
  }, [open, alumnoIds, empresaIds]);

  const opcionesAsignados: OpcionSelector<string>[] = (candidatos ?? []).map(c => ({
    id: claveAsignado(c),
    etiqueta: c.nombre,
    detalle: [TIPOS_ASIGNADO[c.tipo], c.detalle].filter(Boolean).join(' · '),
  }));

  // Las fijas (asignada a mi / a otros) se ponen solas: no se eligen.
  const elegibles = etiquetas.filter(e => !e.sistema);

  const alternarEtiqueta = (id: number) =>
    setEtiquetaIds(prev => (prev.includes(id) ? prev.filter(e => e !== id) : [...prev, id]));

  const guardar = async (e: React.FormEvent) => {
    e.preventDefault();
    // Solo cuenta quien sigue siendo asignable (al quitar una empresa se van
    // su tutor y sus alumnos); sin nadie, la tarea queda sin asignar.
    const validos = candidatos ? new Set(candidatos.map(claveAsignado)) : null;
    const elegidos = normalizarAsignados(asignados.filter(k => !validos || validos.has(k)).map(desdeClave));
    const datos: DatosTarea = {
      titulo, descripcion, fechaVencimiento: fecha || null, prioridad, prioridadDinamica: dinamica, alumnoIds, empresaIds,
      etiquetaIds: etiquetaIds.filter(id => elegibles.some(e => e.id === id)),
      asignados: elegidos,
    };
    const fallo = errorTarea(datos);
    if (fallo) { setError(fallo); return; }
    setGuardando(true);
    try {
      const res = await fetch(inicial ? `/api/tareas/${inicial.id}` : '/api/tareas', {
        method: inicial ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(datos),
      });
      const cuerpo = await res.json().catch(() => ({}));
      if (!res.ok) { setError(cuerpo.error || 'No se pudo guardar la tarea.'); return; }
      onGuardada(inicial ? inicial.id : cuerpo.id);
    } catch {
      setError('Error de conexión.');
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} maxWidth="2xl" backdropClass="bg-overlay backdrop-blur-sm">
      <div className="flex items-center justify-between px-6 py-4 border-b border-border-base shrink-0">
        <h3 className="text-lg font-bold text-text-main">{inicial ? 'Editar tarea' : 'Nueva tarea'}</h3>
        <button onClick={onClose} className="p-1 rounded-lg text-text-muted hover:text-text-main hover:bg-surface-hover transition-colors" aria-label="Cerrar">
          <X className="h-5 w-5" />
        </button>
      </div>

      <form onSubmit={guardar} className="flex flex-col flex-1 min-h-0 overflow-hidden">
        <div className="p-6 space-y-4 overflow-y-auto flex-1 min-h-0">
        <div className="grid grid-cols-1 sm:grid-cols-[1fr_11rem] gap-4">
          <div>
            <label className={labelCls}>Título<span className="text-danger ml-0.5">*</span></label>
            <input value={titulo} onChange={e => setTitulo(e.target.value)} placeholder="Ej: Llamar al tutor de la empresa" className={inputCls} autoFocus />
          </div>
          <div>
            <label className={labelCls}>Fecha de vencimiento</label>
            <input type="date" value={fecha} onChange={e => setFecha(e.target.value)} className={inputCls} />
          </div>
        </div>
        <div>
          <label className={labelCls}>Prioridad</label>
          <div className="flex flex-wrap items-center gap-2">
            {(Object.keys(PRIORIDADES) as PrioridadTarea[]).map(p => {
              const activa = !dinamica && prioridad === p;
              return (
                <button
                  key={p}
                  type="button"
                  aria-pressed={activa}
                  onClick={() => { setDinamica(false); setPrioridad(p); }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors ${activa ? `${COLOR_PRIORIDAD[p]} border-current` : 'border-border-base text-text-muted hover:bg-surface-hover'}`}
                >
                  {PRIORIDADES[p].etiqueta}
                </button>
              );
            })}
            <button
              type="button"
              aria-pressed={dinamica}
              onClick={() => setDinamica(true)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors ${dinamica ? 'bg-primary-light text-primary border-current' : 'border-border-base text-text-muted hover:bg-surface-hover'}`}
            >
              <RefreshCw className="h-3.5 w-3.5" /> Dinámica
            </button>
          </div>
          {dinamica && (
            <p className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-text-muted">
              Según los días que faltan para el vencimiento: 3 o menos, P1; de 4 a 7, P2; más de 7, P3. Se recalcula cada vez que se abre la aplicación.
              {fecha
                ? <>{' '}Ahora: <PrioridadBadge prioridad={calcularPrioridadDinamica(fecha)} dinamica /></>
                : <span className="ml-1 text-warning-strong font-semibold">Necesita una fecha de vencimiento.</span>}
            </p>
          )}
        </div>
        <div>
          <label className={labelCls}>Etiquetas {etiquetaIds.length > 0 && <span className="text-primary">({etiquetaIds.length})</span>}</label>
          {elegibles.length === 0 ? (
            <p className="text-xs text-text-muted">No hay etiquetas. Puedes crearlas en Configuración › General.</p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {elegibles.map(e => {
                const activa = etiquetaIds.includes(e.id);
                return (
                  <button
                    key={e.id}
                    type="button"
                    aria-pressed={activa}
                    onClick={() => alternarEtiqueta(e.id)}
                    className={`rounded-full transition-opacity ${activa ? '' : 'opacity-45 hover:opacity-100'}`}
                    style={activa ? { boxShadow: `0 0 0 2px ${e.color}` } : undefined}
                  >
                    <EtiquetaChip etiqueta={e} />
                  </button>
                );
              })}
            </div>
          )}
        </div>
        <div>
          <label className={labelCls}>Descripción</label>
          <textarea value={descripcion} onChange={e => setDescripcion(e.target.value)} rows={4} placeholder="Qué hay que hacer..." className={`${inputCls} resize-y`} />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <SelectorMultiple
            titulo="Alumnos asociados"
            opciones={alumnos}
            seleccion={alumnoIds}
            onChange={setAlumnoIds}
            vacio="No hay alumnos en el curso"
          />
          <SelectorMultiple
            titulo="Empresas asociadas"
            opciones={empresas}
            seleccion={empresaIds}
            onChange={setEmpresaIds}
            vacio="No hay empresas"
          />
        </div>
        <SelectorMultiple<string>
          titulo="Asignada a"
          opciones={opcionesAsignados}
          seleccion={asignados}
          onChange={setAsignados}
          vacio={candidatos === null ? 'Cargando...' : 'No hay a quién asignarla'}
          ayuda="Además del profesor, puedes asignarla a las empresas asociadas, sus tutores, los alumnos asociados o que han aplicado a esas empresas, y los contactos del «Grupo de tareas» (Configuración › Contactos). Si no eliges a nadie, queda sin asignar."
        />
        <p className="text-xs text-text-muted">
          La tarea puede no estar asociada a nada. Al llegar la fecha de vencimiento se crea un aviso, que se puede posponer y desaparece al marcar la tarea como realizada.
        </p>

        {error && <p className="text-sm font-medium text-danger">{error}</p>}
        </div>

        {/* GF-91: los botones quedan siempre a la vista, fuera de la zona que desplaza. */}
        <div className="px-6 py-4 border-t border-border-base bg-surface-subtle shrink-0 flex items-center gap-2">
          <button type="button" onClick={onClose} className="flex-1 text-xs font-bold uppercase text-text-muted bg-surface-hover hover:bg-surface-strong rounded-lg py-2.5 transition-colors">
            Cancelar
          </button>
          <button type="submit" disabled={guardando} className="flex-1 text-xs font-bold uppercase text-white bg-primary hover:bg-primary/90 rounded-lg py-2.5 transition-colors disabled:opacity-50">
            {guardando ? 'Guardando...' : inicial ? 'Guardar cambios' : 'Crear tarea'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
