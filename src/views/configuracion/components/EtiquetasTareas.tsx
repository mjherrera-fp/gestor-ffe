import React, { useCallback, useEffect, useState } from 'react';
import { Check, Edit2, Loader2, Lock, Plus, Tags, Trash2, X } from 'lucide-react';
import { Title } from '../../../components/Title.tsx';
import { ConfirmarEliminarModal } from '../../../components/ConfirmarEliminarModal.tsx';
import { COLORES_ETIQUETA, errorEtiqueta, type Etiqueta } from '../../../lib/tareas.ts';
import { EtiquetaChip } from '../../tareas/components/EtiquetaChip.tsx';

const inputCls = 'w-full bg-surface-card border border-border-base rounded-lg px-3 py-2 text-sm text-text-main outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all';
const labelCls = 'block text-[11px] font-bold text-text-muted uppercase tracking-wider mb-1';

/**
 * Configuracion -> General -> Etiquetas de tareas (GF-96). Las etiquetas son
 * comunes a todas las tareas; se asignan desde el formulario de la tarea.
 * Las fijas («Asignada a mí» y «Asignada a otros») se ponen solas segun a
 * quien este asignada la tarea: no se borran ni se renombran, solo cambian
 * de color.
 */
export function EtiquetasTareas() {
  const [etiquetas, setEtiquetas] = useState<Etiqueta[]>([]);
  const [nombre, setNombre] = useState('');
  const [color, setColor] = useState(COLORES_ETIQUETA[0]);
  const [editando, setEditando] = useState<number | null>(null);
  const [editandoFija, setEditandoFija] = useState(false);
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [aEliminar, setAEliminar] = useState<Etiqueta | null>(null);

  const cargar = useCallback(async () => {
    try {
      const res = await fetch('/api/etiquetas');
      setEtiquetas(res.ok ? await res.json() : []);
    } catch {
      setEtiquetas([]);
    }
  }, []);
  useEffect(() => { cargar(); }, [cargar]);

  const limpiar = () => { setNombre(''); setColor(COLORES_ETIQUETA[0]); setEditando(null); setEditandoFija(false); setError(''); };

  const guardar = async (e: React.FormEvent) => {
    e.preventDefault();
    const fallo = errorEtiqueta({ nombre, color });
    if (fallo) { setError(fallo); return; }
    setGuardando(true);
    try {
      const res = await fetch(editando ? `/api/etiquetas/${editando}` : '/api/etiquetas', {
        method: editando ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nombre, color }),
      });
      if (!res.ok) {
        const { error: msg } = await res.json().catch(() => ({ error: 'No se pudo guardar la etiqueta.' }));
        setError(msg);
        return;
      }
      limpiar();
      await cargar();
    } catch {
      setError('Error de conexión.');
    } finally {
      setGuardando(false);
    }
  };

  const editar = (e: Etiqueta) => { setEditando(e.id); setEditandoFija(!!e.sistema); setNombre(e.nombre); setColor(e.color); setError(''); };

  const borrar = async (e: Etiqueta) => {
    setAEliminar(null);
    await fetch(`/api/etiquetas/${e.id}`, { method: 'DELETE' });
    if (editando === e.id) limpiar();
    await cargar();
  };

  return (
    <div className="bg-surface-card rounded-xl shadow-sm border border-border-base overflow-hidden">
      <div className="p-6 border-b border-border-base bg-surface-subtle">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-lg bg-primary-light text-primary">
            <Tags className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-lg font-bold text-text-main">Etiquetas de tareas</h3>
            <p className="text-sm text-text-muted">
              Etiquetas para clasificar las tareas. Se asignan al crear o editar una tarea.
              «Asignada a mí» y «Asignada a otros» son fijas: se ponen solas según a quién esté asignada la tarea y solo se les puede cambiar el color.
            </p>
          </div>
        </div>
      </div>

      <div className="p-6 space-y-6">
        <form onSubmit={guardar} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-3 items-end">
            <div>
              <label className={labelCls} htmlFor="etiqueta-nombre">Nombre</label>
              <input id="etiqueta-nombre" className={`${inputCls} disabled:opacity-60 disabled:cursor-not-allowed`} value={nombre} onChange={e => setNombre(e.target.value)} placeholder="Ej: Llamadas" maxLength={40} disabled={editandoFija} />
              {editandoFija && <p className="mt-1 text-[11px] text-text-muted">Etiqueta fija: solo se puede cambiar el color.</p>}
            </div>
            <div>
              <span className={labelCls}>Vista previa</span>
              <div className="h-[38px] flex items-center">
                <EtiquetaChip etiqueta={{ nombre: nombre.trim() || 'Etiqueta', color }} />
              </div>
            </div>
          </div>
          <div>
            <span className={labelCls}>Color</span>
            <div className="flex flex-wrap items-center gap-2" role="radiogroup" aria-label="Color">
              {COLORES_ETIQUETA.map(c => (
                <button
                  key={c}
                  type="button"
                  role="radio"
                  aria-checked={color === c}
                  aria-label={c}
                  onClick={() => setColor(c)}
                  className={`h-7 w-7 rounded-full border-2 transition-transform ${color === c ? 'border-text-main scale-110' : 'border-transparent hover:scale-110'}`}
                  style={{ backgroundColor: c }}
                />
              ))}
              <Title text="Otro color">
                <label className={`relative h-7 w-7 rounded-full border-2 cursor-pointer overflow-hidden ${COLORES_ETIQUETA.includes(color) ? 'border-dashed border-border-base' : 'border-text-main scale-110'}`}
                       style={COLORES_ETIQUETA.includes(color) ? undefined : { backgroundColor: color }}>
                  {COLORES_ETIQUETA.includes(color) && <Plus className="h-3.5 w-3.5 text-text-muted absolute inset-0 m-auto" />}
                  <input type="color" value={color} onChange={e => setColor(e.target.value)} className="absolute inset-0 opacity-0 cursor-pointer" aria-label="Otro color" />
                </label>
              </Title>
            </div>
          </div>
          {error && <p className="text-xs font-medium text-danger">{error}</p>}
          <div className="flex gap-2">
            <button
              type="submit"
              disabled={guardando}
              className="flex items-center gap-2 px-4 py-2 bg-primary text-white text-xs font-bold rounded-lg uppercase tracking-wider hover:bg-primary/90 transition-all disabled:opacity-50"
            >
              {guardando ? <Loader2 className="h-4 w-4 animate-spin" /> : editando ? <Check className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
              {editando ? 'Guardar cambios' : 'Añadir etiqueta'}
            </button>
            {editando && (
              <button
                type="button"
                onClick={limpiar}
                className="flex items-center gap-2 px-4 py-2 text-xs font-bold text-text-muted rounded-lg uppercase tracking-wider hover:bg-surface-hover transition-all"
              >
                <X className="h-4 w-4" /> Cancelar
              </button>
            )}
          </div>
        </form>

        <div className="border-t border-border-base pt-4">
          {etiquetas.length === 0 ? (
            <p className="text-sm text-text-muted italic">Todavía no hay etiquetas.</p>
          ) : (
            <ul className="divide-y divide-border-base">
              {etiquetas.map(e => (
                <li key={e.id} className={`flex items-center gap-3 py-2.5 ${editando === e.id ? 'bg-primary-light/30 -mx-2 px-2 rounded-lg' : ''}`}>
                  <div className="min-w-0 flex-1 flex items-center gap-2">
                    <EtiquetaChip etiqueta={e} />
                    {e.sistema && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-text-muted">
                        <Lock className="h-3 w-3" /> Fija
                      </span>
                    )}
                  </div>
                  <Title text={e.sistema ? 'Cambiar color' : 'Editar'}>
                    <button type="button" onClick={() => editar(e)} className="p-1.5 text-text-muted hover:text-primary rounded-lg transition-colors" aria-label={`Editar ${e.nombre}`}>
                      <Edit2 className="h-4 w-4" />
                    </button>
                  </Title>
                  {e.sistema ? (
                    <span className="w-7" aria-hidden />
                  ) : (
                    <Title text="Eliminar">
                      <button type="button" onClick={() => setAEliminar(e)} className="p-1.5 text-text-muted hover:text-danger rounded-lg transition-colors" aria-label={`Eliminar ${e.nombre}`}>
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </Title>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <ConfirmarEliminarModal
        open={aEliminar !== null}
        mensaje={<>Esta acción eliminará la etiqueta «{aEliminar?.nombre}» y la quitará de todas las tareas que la tengan. No se puede deshacer.</>}
        onCancelar={() => setAEliminar(null)}
        onConfirmar={() => { if (aEliminar) borrar(aEliminar); }}
      />
    </div>
  );
}
