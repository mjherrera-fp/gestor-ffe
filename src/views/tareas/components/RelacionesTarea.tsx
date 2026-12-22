import { useEffect, useRef, useState } from 'react';
import { Popover, PopoverButton, PopoverPanel } from '@headlessui/react';
import { ArrowLeftRight, CheckCircle2, Link2, Loader2, Lock, Plus, X } from 'lucide-react';
import { Title } from '../../../components/Title.tsx';
import {
  TIPOS_RELACION_TAREA, textoRelaciones, type EstadoTarea, type RelacionTarea, type TareaDetalle, type TareaListado, type TipoRelacionTarea,
} from '../../../lib/tareas.ts';

// ─────────────────────────────────────────────────────────────────────
// GF-122: relaciones entre tareas. «Relacionada con» se lee igual en las
// dos; «Bloqueando a» en una es «Bloqueada por» en la otra.
// ─────────────────────────────────────────────────────────────────────

export type DestinoTarea = { id: number; estado: EstadoTarea };

const ORDEN_TIPOS: TipoRelacionTarea[] = ['relacionada', 'bloqueando', 'bloqueada_por'];
const esBloqueo = (t: TipoRelacionTarea) => t !== 'relacionada';

/** Icono del tipo: doble flecha azul (relacionada) o candado rojo (bloqueo). */
export function IconoRelacion({ tipo, className = 'h-3.5 w-3.5' }: { tipo: TipoRelacionTarea; className?: string }) {
  return esBloqueo(tipo)
    ? <Lock className={`${className} text-danger`} aria-hidden="true" />
    : <ArrowLeftRight className={`${className} text-info-strong`} aria-hidden="true" />;
}

/** Iconos del listado, con los títulos de las otras tareas en el tooltip. */
export function IconosRelaciones({ relaciones }: { relaciones: RelacionTarea[] }) {
  const relacionadas = relaciones.filter(r => !esBloqueo(r.tipo));
  const bloqueos = relaciones.filter(r => esBloqueo(r.tipo));
  return (
    <>
      {bloqueos.length > 0 && (
        <Title text={textoRelaciones(bloqueos, ['bloqueada_por', 'bloqueando'])}>
          <span className="flex items-center gap-0.5 text-xs font-semibold text-danger" aria-label="Bloqueos" data-relacion="bloqueo">
            <Lock className="h-3.5 w-3.5" />{bloqueos.length > 1 && bloqueos.length}
          </span>
        </Title>
      )}
      {relacionadas.length > 0 && (
        <Title text={textoRelaciones(relacionadas, ['relacionada'])}>
          <span className="flex items-center gap-0.5 text-xs font-semibold text-info-strong" aria-label="Relacionadas" data-relacion="relacionada">
            <ArrowLeftRight className="h-3.5 w-3.5" />{relacionadas.length > 1 && relacionadas.length}
          </span>
        </Title>
      )}
    </>
  );
}

interface Props {
  tarea: TareaDetalle;
  /** Tras relacionar o quitar: hay que recargar la tarea y el listado. */
  onCambiadas: () => void;
  /** Lleva al detalle de la otra tarea. */
  onIrATarea: (destino: DestinoTarea) => void;
}

/** Bloque «Relaciones» del detalle de la tarea. */
export function RelacionesTarea({ tarea, onCambiadas, onIrATarea }: Props) {
  const relaciones = tarea.relaciones ?? [];
  const editable = tarea.estado === 'PENDIENTE';
  const [quitando, setQuitando] = useState<number | null>(null);
  const [error, setError] = useState('');

  useEffect(() => setError(''), [tarea.id]);

  const quitar = async (r: RelacionTarea) => {
    setQuitando(r.id);
    setError('');
    try {
      const res = await fetch(`/api/tareas/${tarea.id}/relaciones/${r.id}`, { method: 'DELETE' });
      if (!res.ok) setError('No se pudo quitar la relación.');
      else onCambiadas();
    } catch {
      setError('Error de conexión.');
    } finally {
      setQuitando(null);
    }
  };

  if (!editable && relaciones.length === 0) return null;

  return (
    <div>
      <div className="flex items-center gap-1 mb-1">
        <p className="text-[11px] font-bold text-text-muted uppercase flex items-center gap-1">
          <Link2 className="h-3.5 w-3.5" /> Relaciones
        </p>
        {editable && <NuevaRelacion tarea={tarea} onCreada={onCambiadas} onError={setError} />}
      </div>
      {relaciones.length === 0 ? (
        <p className="text-xs text-text-muted italic">Sin relaciones</p>
      ) : (
        <ul className="space-y-1">
          {relaciones.map(r => (
            <li key={r.id} className="flex items-center gap-1.5 text-xs min-w-0" data-relacion-detalle={r.tipo}>
              <IconoRelacion tipo={r.tipo} />
              <span className={`shrink-0 font-semibold ${esBloqueo(r.tipo) ? 'text-danger' : 'text-info-strong'}`}>{TIPOS_RELACION_TAREA[r.tipo]}</span>
              <button
                type="button"
                onClick={() => onIrATarea({ id: r.tarea.id, estado: r.tarea.estado })}
                title="Ir a la tarea"
                className={`min-w-0 truncate text-left font-medium text-text-main hover:text-primary hover:underline underline-offset-2 ${r.tarea.estado === 'REALIZADA' ? 'line-through decoration-text-muted/60 text-text-muted' : ''}`}
              >
                {r.tarea.titulo}
              </button>
              {r.tarea.estado === 'REALIZADA' && (
                <Title text="Realizada"><CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-success" /></Title>
              )}
              {editable && (
                <button
                  type="button"
                  onClick={() => quitar(r)}
                  disabled={quitando === r.id}
                  aria-label={`Quitar la relación con ${r.tarea.titulo}`}
                  title="Quitar la relación"
                  className="shrink-0 p-0.5 rounded-full text-text-muted hover:text-danger hover:bg-danger-soft disabled:opacity-50"
                >
                  {quitando === r.id ? <Loader2 className="h-3 w-3 animate-spin" /> : <X className="h-3 w-3" />}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {error && <p role="alert" className="mt-1 text-xs font-medium text-danger">{error}</p>}
    </div>
  );
}

type Candidata = Pick<TareaListado, 'id' | 'titulo' | 'estado'>;
const normalizar = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** «+» del bloque: elige el tipo y la otra tarea (pendiente o realizada). */
function NuevaRelacion({ tarea, onCreada, onError }: { tarea: TareaDetalle; onCreada: () => void; onError: (e: string) => void }) {
  return (
    <Popover>
      <Title text="Relacionar con otra tarea">
        <PopoverButton
          aria-label="Relacionar con otra tarea"
          className="p-1 rounded-md text-text-muted hover:text-primary hover:bg-surface-hover transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
        >
          <Plus className="h-3.5 w-3.5" />
        </PopoverButton>
      </Title>
      <PopoverPanel
        anchor="bottom start"
        className="z-50 w-80 rounded-xl border border-border-base bg-surface-card p-2 shadow-lg focus:outline-none [--anchor-gap:4px]"
      >
        {({ close }) => <ElegirTarea tarea={tarea} onError={onError} onCreada={() => { close(); onCreada(); }} />}
      </PopoverPanel>
    </Popover>
  );
}

function ElegirTarea({ tarea, onCreada, onError }: { tarea: TareaDetalle; onCreada: () => void; onError: (e: string) => void }) {
  const [tipo, setTipo] = useState<TipoRelacionTarea>('relacionada');
  const [texto, setTexto] = useState('');
  const [candidatas, setCandidatas] = useState<Candidata[] | null>(null);
  const [guardando, setGuardando] = useState<number | null>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let vivo = true;
    Promise.all(['PENDIENTE', 'REALIZADA'].map(e => fetch(`/api/tareas?estado=${e}`).then(r => (r.ok ? r.json() : [])).catch(() => [])))
      .then(([p, r]) => { if (vivo) setCandidatas([...p, ...r].filter((t: Candidata) => t.id !== tarea.id)); });
    return () => { vivo = false; };
  }, [tarea.id]);

  const actual = new Map((tarea.relaciones ?? []).map(r => [r.tarea.id, r.tipo]));
  const q = normalizar(texto.trim());
  const visibles = (candidatas ?? []).filter(t => !q || normalizar(t.titulo).includes(q));

  const relacionar = async (otra: Candidata) => {
    setGuardando(otra.id);
    onError('');
    try {
      const res = await fetch(`/api/tareas/${tarea.id}/relaciones`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tipo, tareaId: otra.id }),
      });
      if (!res.ok) {
        const { error } = await res.json().catch(() => ({ error: '' }));
        onError(error || 'No se pudo relacionar la tarea.');
      }
      onCreada();
    } catch {
      onError('Error de conexión.');
      onCreada();
    } finally {
      setGuardando(null);
    }
  };

  return (
    <div className="space-y-2">
      <div role="radiogroup" aria-label="Tipo de relación" className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-surface-hover">
        {ORDEN_TIPOS.map(t => (
          <button
            key={t}
            type="button"
            role="radio"
            aria-checked={tipo === t}
            onClick={() => { setTipo(t); input.current?.focus(); }}
            className={`flex items-center justify-center gap-1 px-1.5 py-1 rounded-md text-[10px] font-bold uppercase transition-colors ${tipo === t ? 'bg-surface-card shadow-sm text-text-main' : 'text-text-muted hover:text-text-main'}`}
          >
            <IconoRelacion tipo={t} className="h-3 w-3" /> {TIPOS_RELACION_TAREA[t]}
          </button>
        ))}
      </div>
      <input
        ref={input}
        autoFocus
        value={texto}
        onChange={e => setTexto(e.target.value)}
        onKeyDown={e => {
          if (e.key === 'Enter' && visibles.length > 0) { e.preventDefault(); relacionar(visibles[0]); }
        }}
        placeholder="Buscar tarea…"
        aria-label="Buscar tarea"
        className="w-full px-2 py-1.5 rounded-lg border border-border-base bg-surface-card text-xs outline-none focus:border-primary"
      />
      <div className="max-h-56 overflow-y-auto -mx-1">
        {candidatas === null && <p className="px-3 py-2 text-xs text-text-muted"><Loader2 className="inline h-3.5 w-3.5 animate-spin" /> Cargando…</p>}
        {candidatas !== null && visibles.length === 0 && (
          <p className="px-3 py-2 text-xs text-text-muted italic">{candidatas.length ? 'Ninguna coincide.' : 'No hay otras tareas.'}</p>
        )}
        {visibles.map(t => {
          const ya = actual.get(t.id);
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => relacionar(t)}
              disabled={guardando !== null}
              className="w-full flex items-center gap-2 px-3 py-1.5 rounded-lg text-left text-xs hover:bg-surface-hover focus:bg-surface-hover focus:outline-none disabled:opacity-60"
            >
              {guardando === t.id ? <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" /> : ya ? <IconoRelacion tipo={ya} /> : <span className="w-3.5 shrink-0" />}
              <span className={`min-w-0 flex-1 truncate ${t.estado === 'REALIZADA' ? 'text-text-muted line-through decoration-text-muted/60' : 'text-text-main'}`}>{t.titulo}</span>
              {ya && ya !== tipo && <span className="shrink-0 text-[10px] text-text-muted">se cambia</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}
