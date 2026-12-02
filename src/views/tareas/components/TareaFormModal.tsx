import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { Modal } from '../../../components/ui/Modal.tsx';
import { errorTarea, type DatosTarea } from '../../../lib/tareas.ts';
import { SelectorMultiple, type OpcionSelector } from './SelectorMultiple.tsx';

const inputCls = 'w-full bg-surface-card border border-border-base rounded-lg px-3 py-2 text-xs text-text-main outline-none focus:border-primary';
const labelCls = 'text-[9px] font-bold text-text-muted uppercase mb-1 block';

interface Props {
  open: boolean;
  /** Datos de la tarea a editar, o null para crear una nueva. */
  inicial: (DatosTarea & { id: number }) | null;
  alumnos: OpcionSelector[];
  empresas: OpcionSelector[];
  onClose: () => void;
  onGuardada: (id: number) => void;
}

export function TareaFormModal({ open, inicial, alumnos, empresas, onClose, onGuardada }: Props) {
  const [titulo, setTitulo] = useState('');
  const [descripcion, setDescripcion] = useState('');
  const [fecha, setFecha] = useState('');
  const [alumnoIds, setAlumnoIds] = useState<number[]>([]);
  const [empresaIds, setEmpresaIds] = useState<number[]>([]);
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTitulo(inicial?.titulo ?? '');
    setDescripcion(inicial?.descripcion ?? '');
    setFecha(inicial?.fechaVencimiento ?? '');
    setAlumnoIds(inicial?.alumnoIds ?? []);
    setEmpresaIds(inicial?.empresaIds ?? []);
    setError('');
  }, [open, inicial]);

  const guardar = async (e: React.FormEvent) => {
    e.preventDefault();
    const datos: DatosTarea = { titulo, descripcion, fechaVencimiento: fecha || null, alumnoIds, empresaIds };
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
        <h3 className="text-sm font-bold text-text-main">{inicial ? 'Editar tarea' : 'Nueva tarea'}</h3>
        <button onClick={onClose} className="p-1 rounded-lg text-text-muted hover:text-text-main hover:bg-surface-hover transition-colors" aria-label="Cerrar">
          <X className="h-4 w-4" />
        </button>
      </div>

      <form onSubmit={guardar} className="p-6 space-y-4 overflow-y-auto flex-1">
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
        <p className="text-[10px] text-text-muted">
          La tarea puede no estar asociada a nada. Al llegar la fecha de vencimiento se crea un aviso, que se puede posponer y desaparece al marcar la tarea como realizada.
        </p>

        {error && <p className="text-xs font-medium text-danger">{error}</p>}

        <div className="flex items-center gap-2 pt-2">
          <button type="button" onClick={onClose} className="flex-1 text-[10px] font-bold uppercase text-text-muted bg-surface-hover hover:bg-surface-strong rounded-lg py-2 transition-colors">
            Cancelar
          </button>
          <button type="submit" disabled={guardando} className="flex-1 text-[10px] font-bold uppercase text-white bg-primary hover:bg-primary/90 rounded-lg py-2 transition-colors disabled:opacity-50">
            {guardando ? 'Guardando...' : inicial ? 'Guardar cambios' : 'Crear tarea'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
