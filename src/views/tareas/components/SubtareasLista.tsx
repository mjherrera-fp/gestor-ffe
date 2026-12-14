import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Edit2, GripVertical, ListChecks, Plus, Trash2, X } from 'lucide-react';
import { errorSubtarea, moverSubtarea, ordenarSubtareas, type Subtarea } from '../../../lib/tareas.ts';
import { ConfirmarEliminarModal } from '../../../components/ConfirmarEliminarModal.tsx';
import { Title } from '../../../components/Title.tsx';

interface Props {
  tareaId: number;
  subtareas: Subtarea[];
  /** Con la tarea realizada solo se consultan. */
  soloLectura: boolean;
  /** Tras cada cambio guardado: recargar el detalle y el listado. */
  onCambio: () => void;
}

const inputCls = 'w-full bg-surface-card border border-border-base rounded-lg px-3 py-1.5 text-sm text-text-main outline-none focus:border-primary';

async function enviar(url: string, method: string, body?: unknown): Promise<string | null> {
  try {
    const res = await fetch(url, {
      method,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (res.ok) return null;
    return (await res.json().catch(() => ({}))).error || 'No se pudo guardar.';
  } catch {
    return 'Error de conexión.';
  }
}

/** Titulo y descripcion de una subtarea, para crearla o editarla. */
function FormSubtarea({ inicial, onGuardar, onCancelar, textoBoton }: {
  inicial?: { titulo: string; descripcion: string };
  onGuardar: (titulo: string, descripcion: string) => Promise<boolean>;
  onCancelar?: () => void;
  textoBoton: string;
}) {
  const [titulo, setTitulo] = useState(inicial?.titulo ?? '');
  const [descripcion, setDescripcion] = useState(inicial?.descripcion ?? '');
  const [conDescripcion, setConDescripcion] = useState(!!inicial?.descripcion);
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);

  const guardar = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (guardando) return;
    const fallo = errorSubtarea({ titulo });
    if (fallo) { setError(fallo); return; }
    setGuardando(true);
    const ok = await onGuardar(titulo, descripcion);
    setGuardando(false);
    if (ok && !inicial) { setTitulo(''); setDescripcion(''); setConDescripcion(false); setError(''); }
  };

  return (
    <form onSubmit={guardar} className="space-y-1.5">
      <div className="flex items-center gap-2">
        <input
          value={titulo}
          onChange={e => { setTitulo(e.target.value); setError(''); }}
          onKeyDown={e => { if (e.key === 'Escape') onCancelar?.(); }}
          placeholder="Título de la subtarea"
          aria-label="Título de la subtarea"
          className={inputCls}
          autoFocus={!!inicial}
        />
        <button
          type="submit"
          disabled={guardando || !titulo.trim()}
          className="shrink-0 flex items-center gap-1 px-3 py-1.5 rounded-lg text-[11px] font-bold uppercase tracking-wider bg-primary text-white hover:bg-primary/90 disabled:opacity-40 transition-colors"
        >
          {inicial ? <Check className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />} {textoBoton}
        </button>
        {onCancelar && (
          <button type="button" onClick={onCancelar} aria-label="Cancelar" className="shrink-0 p-1.5 rounded-lg text-text-muted hover:bg-surface-hover">
            <X className="h-4 w-4" />
          </button>
        )}
      </div>
      {conDescripcion ? (
        <>
          <textarea
            value={descripcion}
            onChange={e => setDescripcion(e.target.value)}
            onKeyDown={e => {
              // GF-107: Ctrl+Intro (Cmd+Intro en Mac) guarda la subtarea; Intro solo sigue siendo salto de línea.
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); guardar(); }
              if (e.key === 'Escape') onCancelar?.();
            }}
            rows={2}
            placeholder="Descripción (opcional)"
            aria-label="Descripción de la subtarea"
            className={`${inputCls} resize-y text-xs`}
          />
          <p className="text-[10px] text-text-muted">Ctrl+Intro para {inicial ? 'guardar' : 'añadir'}</p>
        </>
      ) : (
        <button type="button" onClick={() => setConDescripcion(true)} className="text-[11px] font-semibold text-primary hover:underline">
          + Añadir descripción
        </button>
      )}
      {error && <p className="text-xs text-danger">{error}</p>}
    </form>
  );
}

/**
 * Subtareas de una tarea (GF-82): se marcan como hechas (pasan al final,
 * tachadas), se reordenan arrastrando y se editan en el sitio.
 */
export function SubtareasLista({ tareaId, subtareas, soloLectura, onCambio }: Props) {
  // Copia local para que marcar y arrastrar se vean al instante; se
  // sincroniza con lo que llega del servidor.
  const [lista, setLista] = useState<Subtarea[]>(() => ordenarSubtareas(subtareas));
  useEffect(() => { setLista(ordenarSubtareas(subtareas)); }, [subtareas]);

  const [editandoId, setEditandoId] = useState<number | null>(null);
  const [arrastrandoId, setArrastrandoId] = useState<number | null>(null);
  const [aEliminar, setAEliminar] = useState<Subtarea | null>(null);
  const [error, setError] = useState('');
  const ordenAntes = useRef<Subtarea[] | null>(null);

  const hechas = lista.filter(s => s.hecha).length;
  const pendientes = useMemo(() => lista.filter(s => !s.hecha), [lista]);
  const porcentaje = lista.length ? Math.round((hechas / lista.length) * 100) : 0;

  const tras = async (fallo: string | null) => {
    setError(fallo ?? '');
    onCambio();
    return !fallo;
  };

  const crear = async (titulo: string, descripcion: string) =>
    tras(await enviar(`/api/tareas/${tareaId}/subtareas`, 'POST', { titulo, descripcion }));

  const editar = async (id: number, titulo: string, descripcion: string) => {
    const ok = await tras(await enviar(`/api/subtareas/${id}`, 'PUT', { titulo, descripcion }));
    if (ok) setEditandoId(null);
    return ok;
  };

  const marcar = async (s: Subtarea) => {
    // Al instante: la que se completa baja al final; la que se reabre, al final de las pendientes.
    const maximo = Math.max(0, ...lista.map(x => x.orden)) + 1;
    setLista(prev => ordenarSubtareas(prev.map(x => x.id === s.id ? { ...x, hecha: !s.hecha, orden: maximo } : x)));
    await tras(await enviar(`/api/subtareas/${s.id}/hecha`, 'PUT', { hecha: !s.hecha }));
  };

  // GF-86: se confirma con el mismo modal que el resto de la aplicacion.
  const borrar = async (s: Subtarea) => {
    setAEliminar(null);
    setLista(prev => prev.filter(x => x.id !== s.id));
    await tras(await enviar(`/api/subtareas/${s.id}`, 'DELETE'));
  };

  // ── Arrastrar y soltar (solo las pendientes, entre ellas) ──
  const alEmpezar = (e: React.DragEvent, s: Subtarea) => {
    ordenAntes.current = lista;
    setArrastrandoId(s.id);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', String(s.id));
  };
  const alPasar = (e: React.DragEvent, destino: Subtarea) => {
    if (arrastrandoId === null || destino.hecha) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (destino.id === arrastrandoId) return;
    setLista(prev => {
      const ids = moverSubtarea(prev.filter(x => !x.hecha).map(x => x.id), arrastrandoId, destino.id);
      const porId = new Map(prev.map(x => [x.id, x]));
      return [...ids.map((id, i) => ({ ...porId.get(id)!, orden: i })), ...prev.filter(x => x.hecha)];
    });
  };
  const alSoltar = async (e: React.DragEvent) => {
    e.preventDefault();
    const antes = ordenAntes.current?.filter(x => !x.hecha).map(x => x.id).join(',');
    const ahora = pendientes.map(x => x.id);
    setArrastrandoId(null);
    ordenAntes.current = null;
    if (antes === ahora.join(',')) return;
    await tras(await enviar(`/api/tareas/${tareaId}/subtareas/orden`, 'PUT', { ids: [...ahora, ...lista.filter(x => x.hecha).map(x => x.id)] }));
  };
  const alTerminar = () => {
    // Soltada fuera de la lista: se deja como estaba.
    if (ordenAntes.current) setLista(ordenAntes.current);
    ordenAntes.current = null;
    setArrastrandoId(null);
  };

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h4 className="text-xs font-bold uppercase tracking-wider text-text-muted flex items-center gap-1.5">
          <ListChecks className="h-4 w-4" /> Subtareas
          {lista.length > 0 && <span className="normal-case tracking-normal font-semibold">({hechas}/{lista.length})</span>}
        </h4>
        {lista.length > 0 && (
          <Title text={`${hechas} de ${lista.length} subtareas hechas`} className="flex min-w-[6rem] flex-1 max-w-[12rem]">
            <div className="flex items-center gap-2 w-full">
              <div className="h-1.5 flex-1 rounded-full bg-surface-hover overflow-hidden">
                <div className={`h-full rounded-full transition-all ${porcentaje === 100 ? 'bg-success' : 'bg-primary'}`} style={{ width: `${porcentaje}%` }} />
              </div>
              <span className="text-[11px] font-bold text-text-muted">{porcentaje} %</span>
            </div>
          </Title>
        )}
      </div>

      {lista.length === 0 && soloLectura && <p className="text-xs text-text-muted italic">Sin subtareas.</p>}

      {lista.length > 0 && (
        <ul className="space-y-1.5" onDragOver={e => { if (arrastrandoId !== null) e.preventDefault(); }} onDrop={alSoltar}>
          {lista.map(s => {
            const arrastrable = !soloLectura && !s.hecha && editandoId === null && pendientes.length > 1;
            if (editandoId === s.id) {
              return (
                <li key={s.id} className="rounded-lg border border-primary/40 bg-primary-light/30 p-2">
                  <FormSubtarea
                    inicial={{ titulo: s.titulo, descripcion: s.descripcion }}
                    textoBoton="Guardar"
                    onGuardar={(t, d) => editar(s.id, t, d)}
                    onCancelar={() => setEditandoId(null)}
                  />
                </li>
              );
            }
            return (
              <li
                key={s.id}
                draggable={arrastrable}
                onDragStart={e => alEmpezar(e, s)}
                onDragOver={e => alPasar(e, s)}
                onDragEnd={alTerminar}
                className={`group flex items-start gap-2 rounded-lg border px-2 py-2 transition-all ${
                  arrastrandoId === s.id ? 'opacity-50 border-primary border-dashed' : 'border-border-base'
                } ${s.hecha ? 'bg-surface-hover/50' : 'bg-surface-card'}`}
              >
                {arrastrable ? (
                  <Title text="Arrastra para cambiar el orden" className="mt-0.5 shrink-0">
                    <span className="block cursor-grab text-text-muted/60 group-hover:text-text-muted">
                      <GripVertical className="h-4 w-4" />
                    </span>
                  </Title>
                ) : (
                  <span className="mt-0.5 shrink-0 invisible" aria-hidden>
                    <GripVertical className="h-4 w-4" />
                  </span>
                )}
                <button
                  onClick={() => !soloLectura && marcar(s)}
                  disabled={soloLectura}
                  role="checkbox"
                  aria-checked={s.hecha}
                  aria-label={s.hecha ? `Marcar «${s.titulo}» como pendiente` : `Marcar «${s.titulo}» como hecha`}
                  className={`mt-0.5 shrink-0 h-4 w-4 rounded border-2 flex items-center justify-center transition-colors ${
                    s.hecha ? 'bg-success border-success text-white' : 'border-text-muted/50 hover:border-success'
                  } ${soloLectura ? 'cursor-default' : ''}`}
                >
                  {s.hecha && <Check className="h-3 w-3" strokeWidth={3} />}
                </button>
                <div className="min-w-0 flex-1">
                  <p className={`text-sm break-words ${s.hecha ? 'line-through decoration-text-muted/60 text-text-muted' : 'text-text-main font-medium'}`}>{s.titulo}</p>
                  {s.descripcion && (
                    <p className={`text-xs whitespace-pre-line break-words ${s.hecha ? 'line-through decoration-text-muted/40 text-text-muted/70' : 'text-text-muted'}`}>{s.descripcion}</p>
                  )}
                </div>
                {!soloLectura && (
                  <div className="shrink-0 flex items-center gap-0.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                    <Title text="Editar subtarea">
                      <button onClick={() => setEditandoId(s.id)} aria-label={`Editar «${s.titulo}»`} className="p-1 rounded text-text-muted hover:text-primary hover:bg-surface-hover">
                        <Edit2 className="h-3.5 w-3.5" />
                      </button>
                    </Title>
                    <Title text="Eliminar subtarea">
                      <button onClick={() => setAEliminar(s)} aria-label={`Eliminar «${s.titulo}»`} className="p-1 rounded text-text-muted hover:text-danger hover:bg-danger-soft">
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </Title>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {!soloLectura && editandoId === null && (
        <FormSubtarea key={`nueva-${tareaId}`} textoBoton="Añadir" onGuardar={crear} />
      )}
      {error && <p className="text-xs text-danger">{error}</p>}

      <ConfirmarEliminarModal
        open={aEliminar !== null}
        mensaje={<>Esta acción eliminará la subtarea «{aEliminar?.titulo}» de forma permanente y no se puede deshacer.</>}
        onCancelar={() => setAEliminar(null)}
        onConfirmar={() => { if (aEliminar) borrar(aEliminar); }}
      />
    </section>
  );
}
