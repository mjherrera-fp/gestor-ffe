import React, {useEffect, useState} from 'react';
import {ArrowUpRight, CheckCircle2, ChevronDown, ListTodo} from 'lucide-react';
import type {TareaVinculada} from '../lib/tareas.ts';

/**
 * GF-117: las tareas automáticas de un convenio o de una relación (la suya y
 * las de los documentos de sus alumnos), con un clic para abrir cada una en
 * Tareas. `refresco` cambia cuando cambia un estado: la tarea le sigue.
 */
export function TareasVinculadas({tipo, id, refresco, onAbrirTarea}: {
  tipo: 'convenio' | 'relacion';
  id: number;
  refresco?: string;
  onAbrirTarea: (tareaId: number) => void;
}) {
  const [tareas, setTareas] = useState<TareaVinculada[] | null>(null);
  const [abierto, setAbierto] = useState(true);

  useEffect(() => {
    let vigente = true;
    fetch(`/api/tareas/vinculadas?tipo=${tipo}&id=${id}`)
      .then(res => res.ok ? res.json() : [])
      .then((lista: TareaVinculada[]) => { if (vigente) setTareas(lista); })
      .catch(() => { if (vigente) setTareas([]); });
    return () => { vigente = false; };
  }, [tipo, id, refresco]);

  const pendientes = tareas?.filter(t => t.estado === 'PENDIENTE').length ?? 0;

  return (
    <section className="rounded-xl px-3 py-2 space-y-2 bg-surface-subtle/50 border border-border-base">
      <button
        type="button"
        onClick={() => setAbierto(a => !a)}
        aria-expanded={abierto}
        className="w-full flex items-center justify-between text-left"
      >
        <span className="text-[10px] font-black uppercase tracking-widest flex items-center gap-1.5 text-text-muted">
          <ListTodo className="h-3.5 w-3.5" /> Tareas
          {tareas && tareas.length > 0 && (
            <span className="normal-case tracking-normal font-semibold">
              · {pendientes} pendiente{pendientes === 1 ? '' : 's'}
            </span>
          )}
        </span>
        <ChevronDown className={`h-3.5 w-3.5 text-text-muted transition-transform ${abierto ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>

      {abierto && (
        tareas === null ? null
          : tareas.length === 0
            ? <p className="text-xs text-text-muted italic">Sin tareas automáticas</p>
            : (
              <ul className="divide-y divide-border-base">
                {tareas.map(t => {
                  const realizada = t.estado === 'REALIZADA';
                  return (
                    <li key={t.id}>
                      <button
                        type="button"
                        onClick={() => onAbrirTarea(t.id)}
                        title="Ver la tarea"
                        className="group w-full flex items-start gap-1.5 py-1.5 text-left rounded hover:bg-surface-hover transition-colors"
                      >
                        {realizada
                          ? <CheckCircle2 className="h-3.5 w-3.5 mt-px shrink-0 text-success" aria-label="Realizada" />
                          : <ListTodo className="h-3.5 w-3.5 mt-px shrink-0 text-primary" aria-label="Pendiente" />}
                        <span className={`flex-1 min-w-0 text-[11px] leading-snug ${realizada ? 'text-text-muted line-through' : 'text-text-main'}`}>
                          {t.titulo}
                        </span>
                        <ArrowUpRight className="h-3.5 w-3.5 mt-px shrink-0 text-text-muted group-hover:text-primary" aria-hidden="true" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )
      )}
    </section>
  );
}
