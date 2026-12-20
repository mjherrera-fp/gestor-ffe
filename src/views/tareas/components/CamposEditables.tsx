import React, { useEffect, useRef, useState, type ReactNode } from 'react';
import { Menu, MenuButton, MenuItem, MenuItems, Popover, PopoverButton, PopoverPanel } from '@headlessui/react';
import { CalendarClock, CalendarPlus, Loader2, Pencil, Plus, X } from 'lucide-react';
import { COLORES_ETIQUETA, fechaCorta, fechaPospuesta, localISO, OPCIONES_POSPONER, type Etiqueta } from '../../../lib/tareas.ts';
import { EtiquetaChip } from './EtiquetaChip.tsx';

// ─────────────────────────────────────────────────────────────────────
// GF-103: campos de la tarea que se cambian directamente en el detalle, sin
// abrir el formulario de edición. Cada uno guarda en cuanto se confirma; si
// falla, sigue editándose y el detalle muestra el error.
// ─────────────────────────────────────────────────────────────────────

const zonaEditable = 'group/editable relative -mx-1.5 px-1.5 rounded-md cursor-text transition-colors hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40';
const lapiz = <Pencil aria-hidden className="h-3 w-3 shrink-0 text-text-muted opacity-0 group-hover/editable:opacity-100 transition-opacity" />;

/** Texto que, al pulsarlo, pasa a ser un campo: título (una línea) o descripción. */
export function TextoEditable({ valor, multilinea, deshabilitado, etiqueta, onGuardar, onCancelar, children }: {
  valor: string;
  multilinea?: boolean;
  deshabilitado?: boolean;
  /** Para lectores de pantalla: "Editar título", "Editar descripción". */
  etiqueta: string;
  onGuardar: (nuevo: string) => Promise<boolean>;
  /** Al cancelar con Esc (por ejemplo, para quitar el error). */
  onCancelar?: () => void;
  children: ReactNode;
}) {
  const [editando, setEditando] = useState(false);
  const [texto, setTexto] = useState(valor);
  const [guardando, setGuardando] = useState(false);
  const campo = useRef<HTMLInputElement & HTMLTextAreaElement>(null);

  useEffect(() => { if (!editando) setTexto(valor); }, [valor, editando]);
  useEffect(() => {
    if (!editando || !campo.current) return;
    campo.current.focus();
    campo.current.setSelectionRange(campo.current.value.length, campo.current.value.length);
  }, [editando]);
  // La descripción crece con el texto.
  useEffect(() => {
    if (!multilinea || !campo.current) return;
    campo.current.style.height = 'auto';
    campo.current.style.height = `${campo.current.scrollHeight}px`;
  }, [texto, editando, multilinea]);

  if (deshabilitado) return <>{children}</>;

  const cancelar = () => { setTexto(valor); setEditando(false); onCancelar?.(); };
  const confirmar = async () => {
    if (guardando) return;
    if (texto.trim() === valor.trim()) return cancelar();
    setGuardando(true);
    const ok = await onGuardar(texto);
    setGuardando(false);
    // Si falla se sigue editando, con el error a la vista.
    if (ok) setEditando(false);
  };

  if (!editando) {
    return (
      <div
        role="button"
        tabIndex={0}
        aria-label={etiqueta}
        title="Pulsa para editar"
        onClick={e => { if (!window.getSelection()?.toString() && !(e.target as HTMLElement).closest('a,button,[data-copiar]')) setEditando(true); }}
        onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setEditando(true); } }}
        className={`${zonaEditable} flex items-start gap-1.5`}
      >
        <div className="min-w-0 flex-1">{children}</div>
        <span className="pt-1.5">{lapiz}</span>
      </div>
    );
  }

  const comun = {
    value: texto,
    // Solo lectura y no deshabilitado: asi no pierde el foco mientras guarda.
    readOnly: guardando,
    'aria-label': etiqueta,
    onChange: (e: { target: { value: string } }) => setTexto(e.target.value),
    onBlur: confirmar,
    className: `w-full rounded-lg border border-primary/50 bg-surface-card px-2 py-1 text-text-main focus:outline-none focus:ring-2 focus:ring-primary/30 read-only:opacity-60 ${multilinea ? 'text-sm resize-none min-h-[4.5rem]' : 'text-lg font-bold'}`,
  };
  return (
    <div className="relative">
      {multilinea ? (
        <textarea
          ref={campo}
          {...comun}
          placeholder="Añade una descripción"
          onKeyDown={e => {
            if (e.key === 'Escape') { e.preventDefault(); cancelar(); }
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); confirmar(); }
          }}
        />
      ) : (
        <input
          ref={campo}
          {...comun}
          maxLength={200}
          onKeyDown={e => {
            if (e.key === 'Escape') { e.preventDefault(); cancelar(); }
            if (e.key === 'Enter') { e.preventDefault(); confirmar(); }
          }}
        />
      )}
      <p className="mt-0.5 text-[10px] text-text-muted">
        {guardando
          ? <span className="inline-flex items-center gap-1"><Loader2 className="h-3 w-3 animate-spin" /> Guardando…</span>
          : multilinea ? 'Ctrl+Intro o salir del campo para guardar · Esc para cancelar' : 'Intro para guardar · Esc para cancelar'}
      </p>
    </div>
  );
}

/** Fecha de vencimiento: al pulsarla se elige otra o se quita. */
export function FechaEditable({ fecha, deshabilitado, className, onGuardar, onCancelar, children }: {
  fecha: string | null;
  deshabilitado?: boolean;
  className: string;
  onGuardar: (nueva: string | null) => Promise<boolean>;
  onCancelar?: () => void;
  children: ReactNode;
}) {
  const [editando, setEditando] = useState(false);
  const [valor, setValor] = useState(fecha ?? '');
  const [guardando, setGuardando] = useState(false);
  const campo = useRef<HTMLInputElement>(null);

  useEffect(() => { if (!editando) setValor(fecha ?? ''); }, [fecha, editando]);
  useEffect(() => { if (editando) campo.current?.focus(); }, [editando]);

  if (deshabilitado) {
    return <span className={`flex items-center gap-1 ${className}`}><CalendarClock className="h-3.5 w-3.5" />{children}</span>;
  }

  const cancelar = () => { setEditando(false); onCancelar?.(); };
  const guardar = async (nueva: string | null) => {
    if (guardando) return;
    if ((nueva || null) === fecha) return setEditando(false);
    setGuardando(true);
    const ok = await onGuardar(nueva || null);
    setGuardando(false);
    if (ok) setEditando(false);
  };

  if (!editando) {
    return (
      <button
        type="button"
        onClick={() => setEditando(true)}
        aria-label="Cambiar la fecha de vencimiento"
        title="Pulsa para cambiar la fecha"
        className={`${zonaEditable} flex items-center gap-1 ${className}`}
      >
        <CalendarClock className="h-3.5 w-3.5" />{children}{lapiz}
      </button>
    );
  }

  return (
    <span className="flex items-center gap-1.5">
      <CalendarClock className="h-3.5 w-3.5 text-text-muted" />
      <input
        ref={campo}
        type="date"
        value={valor}
        readOnly={guardando}
        aria-label="Fecha de vencimiento"
        onChange={e => setValor(e.target.value)}
        onKeyDown={e => {
          if (e.key === 'Escape') { e.preventDefault(); cancelar(); }
          if (e.key === 'Enter') { e.preventDefault(); guardar(valor); }
        }}
        onBlur={e => {
          // Los botones de al lado no cierran el campo antes de pulsarlos.
          if (e.relatedTarget instanceof HTMLElement && e.relatedTarget.dataset.fecha) return;
          if (!guardando) guardar(valor);
        }}
        className="rounded-md border border-primary/50 bg-surface-card px-1.5 py-0.5 text-xs text-text-main focus:outline-none focus:ring-2 focus:ring-primary/30 read-only:opacity-60"
      />
      {fecha && (
        <button
          type="button"
          data-fecha="quitar"
          onClick={() => guardar(null)}
          disabled={guardando}
          className="px-1.5 py-0.5 rounded-md text-[11px] font-semibold text-text-muted hover:bg-surface-hover hover:text-danger"
        >
          Quitar
        </button>
      )}
      <button
        type="button"
        data-fecha="cancelar"
        onClick={cancelar}
        disabled={guardando}
        aria-label="Cancelar"
        className="p-0.5 rounded-md text-text-muted hover:bg-surface-hover hover:text-text-main"
      >
        <X className="h-3.5 w-3.5" />
      </button>
      {guardando && <Loader2 className="h-3.5 w-3.5 animate-spin text-text-muted" />}
    </span>
  );
}

/** Etiquetas de la tarea: se quitan con la X y se añaden desde el menú. */
export function EtiquetasEditables({ actuales, disponibles, deshabilitado, onGuardar, onCrear }: {
  actuales: Etiqueta[];
  /** Todas las etiquetas (las fijas no se pueden poner ni quitar a mano). */
  disponibles: Etiqueta[];
  deshabilitado?: boolean;
  onGuardar: (etiquetaIds: number[]) => Promise<boolean>;
  /** GF-120: crea una etiqueta nueva; devuelve la creada o el error. */
  onCrear?: (nombre: string, color: string) => Promise<Etiqueta | string>;
}) {
  const [guardando, setGuardando] = useState(false);
  const propias = actuales.filter(e => !e.sistema).map(e => e.id);
  const libres = disponibles.filter(e => !e.sistema && !propias.includes(e.id));

  const guardar = async (ids: number[]) => {
    setGuardando(true);
    await onGuardar(ids);
    setGuardando(false);
  };

  if (deshabilitado || (actuales.length === 0 && libres.length === 0 && !onCrear)) {
    return actuales.length > 0
      ? <div className="flex flex-wrap gap-1">{actuales.map(e => <EtiquetaChip key={e.id} etiqueta={e} />)}</div>
      : null;
  }

  return (
    <div className={`flex flex-wrap items-center gap-1 ${guardando ? 'opacity-60 pointer-events-none' : ''}`}>
      {actuales.map(e => e.sistema
        ? <EtiquetaChip key={e.id} etiqueta={e} />
        : (
          <EtiquetaChip key={e.id} etiqueta={e} className="pr-0.5">
            <button
              type="button"
              onClick={() => guardar(propias.filter(id => id !== e.id))}
              aria-label={`Quitar la etiqueta ${e.nombre}`}
              title="Quitar etiqueta"
              className="shrink-0 p-0.5 rounded-full opacity-60 hover:opacity-100 hover:bg-black/10"
            >
              <X className="h-3 w-3" />
            </button>
          </EtiquetaChip>
        ))}
      {(libres.length > 0 || onCrear) && (
        <Popover>
          <PopoverButton
            aria-label="Añadir etiqueta"
            className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full border border-dashed border-border-strong text-[11px] font-semibold text-text-muted hover:text-primary hover:border-primary transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
          >
            <Plus className="h-3 w-3" /> Etiqueta
          </PopoverButton>
          <PopoverPanel
            anchor="bottom start"
            className="z-50 w-64 rounded-xl border border-border-base bg-surface-card p-1.5 shadow-lg focus:outline-none [--anchor-gap:4px]"
          >
            {({ close }) => (
              <ElegirEtiqueta
                libres={libres}
                todas={disponibles}
                onElegir={async id => { close(); await guardar([...propias, id]); }}
                onCrear={onCrear && (async (nombre, color) => {
                  const r = await onCrear(nombre, color);
                  if (typeof r === 'string') return r;
                  close();
                  await guardar([...propias, r.id]);
                  return null;
                })}
              />
            )}
          </PopoverPanel>
        </Popover>
      )}
      {guardando && <Loader2 className="h-3.5 w-3.5 animate-spin text-text-muted" />}
    </div>
  );
}

const normalizarNombre = (t: string) => t.trim().toLocaleLowerCase('es');

/**
 * GF-120: buscar entre las etiquetas que se pueden poner o, si no está,
 * crearla con su color. Intro pone la que coincide (la exacta o, si no, la
 * primera); solo crea si no coincide ninguna. El botón crea siempre.
 */
function ElegirEtiqueta({ libres, todas, onElegir, onCrear }: {
  libres: Etiqueta[];
  todas: Etiqueta[];
  onElegir: (id: number) => void;
  /** Devuelve el error, o null si se ha creado. */
  onCrear?: (nombre: string, color: string) => Promise<string | null>;
}) {
  const [texto, setTexto] = useState('');
  const usados = new Set(todas.map(e => e.color));
  const [color, setColor] = useState(COLORES_ETIQUETA.find(c => !usados.has(c)) ?? COLORES_ETIQUETA[0]);
  const [creando, setCreando] = useState(false);
  const [error, setError] = useState('');

  const q = normalizarNombre(texto);
  const visibles = q ? libres.filter(e => normalizarNombre(e.nombre).includes(q)) : libres;
  const exacta = q ? todas.find(e => normalizarNombre(e.nombre) === q) : undefined;
  const sePuedeCrear = !!onCrear && !!q && !exacta;

  const crear = async () => {
    if (!onCrear || !sePuedeCrear || creando) return;
    setCreando(true);
    setError('');
    const e = await onCrear(texto.trim(), color);
    setCreando(false);
    if (e) setError(e);
  };

  const alPulsarTecla = (ev: React.KeyboardEvent) => {
    if (ev.key !== 'Enter') return;
    ev.preventDefault();
    const libre = exacta && libres.find(e => e.id === exacta.id);
    if (libre) onElegir(libre.id);
    else if (visibles.length > 0) onElegir(visibles[0].id);
    else if (sePuedeCrear) crear();
  };

  return (
    <div className="space-y-1">
      <input
        autoFocus
        value={texto}
        onChange={e => { setTexto(e.target.value); setError(''); }}
        onKeyDown={alPulsarTecla}
        maxLength={40}
        placeholder={onCrear ? 'Buscar o crear etiqueta…' : 'Buscar etiqueta…'}
        aria-label={onCrear ? 'Buscar o crear etiqueta' : 'Buscar etiqueta'}
        className="w-full px-2 py-1.5 rounded-lg border border-border-base bg-surface-card text-xs outline-none focus:border-primary"
      />
      <div className="max-h-52 overflow-y-auto">
        {visibles.map(e => (
          <button
            key={e.id}
            type="button"
            onClick={() => onElegir(e.id)}
            className="w-full text-left px-2 py-1.5 rounded-lg hover:bg-surface-hover focus:bg-surface-hover focus:outline-none"
          >
            <EtiquetaChip etiqueta={e} />
          </button>
        ))}
        {visibles.length === 0 && !sePuedeCrear && (
          <p className="px-2 py-1.5 text-xs text-text-muted italic">
            {exacta ? 'La tarea ya tiene esa etiqueta.' : libres.length ? 'Ninguna coincide.' : 'No quedan etiquetas por poner.'}
          </p>
        )}
      </div>
      {sePuedeCrear && (
        <div className="border-t border-border-base pt-1.5 space-y-1.5">
          <div className="flex flex-wrap gap-1 px-1" role="radiogroup" aria-label="Color de la etiqueta">
            {COLORES_ETIQUETA.map(c => (
              <button
                key={c}
                type="button"
                role="radio"
                aria-checked={color === c}
                aria-label={`Color ${c}`}
                onClick={() => setColor(c)}
                className={`h-4 w-4 rounded-full transition-transform ${color === c ? 'ring-2 ring-offset-1 ring-text-main scale-110' : 'hover:scale-110'}`}
                style={{ backgroundColor: c }}
              />
            ))}
          </div>
          <button
            type="button"
            onClick={crear}
            disabled={creando}
            className="w-full flex items-center gap-1.5 px-2 py-1.5 rounded-lg text-left text-xs font-semibold text-primary hover:bg-primary-light disabled:opacity-60"
          >
            {creando ? <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" /> : <Plus className="h-3.5 w-3.5 shrink-0" />}
            <span className="min-w-0 truncate">Crear «{texto.trim()}»</span>
          </button>
        </div>
      )}
      {error && <p role="alert" className="px-2 text-xs font-medium text-danger">{error}</p>}
    </div>
  );
}

const DIA_SEMANA = new Intl.DateTimeFormat('es-ES', { weekday: 'short' });
const diaSemana = (f: string) => {
  const [a, m, d] = f.split('-').map(Number);
  return DIA_SEMANA.format(new Date(a, m - 1, d)).replace('.', '');
};

/** GF-106: enlace «Posponer» con las opciones; cada una dice a qué fecha pasa. */
export function PosponerMenu({ fecha, onGuardar }: {
  fecha: string | null;
  onGuardar: (nueva: string) => Promise<boolean>;
}) {
  const [guardando, setGuardando] = useState(false);
  const hoy = localISO();
  const posponer = async (nueva: string) => {
    setGuardando(true);
    await onGuardar(nueva);
    setGuardando(false);
  };
  return (
    <Menu>
      <MenuButton
        disabled={guardando}
        className="inline-flex items-center gap-1 px-1.5 -mx-0.5 rounded-md text-xs font-semibold text-primary hover:bg-primary-light hover:underline underline-offset-2 transition-colors disabled:opacity-60"
      >
        {guardando ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CalendarPlus className="h-3.5 w-3.5" />} Posponer
      </MenuButton>
      <MenuItems
        anchor="bottom start"
        className="z-50 w-60 rounded-xl border border-border-base bg-surface-card p-1 shadow-lg focus:outline-none [--anchor-gap:4px]"
      >
        {OPCIONES_POSPONER.map(o => {
          const nueva = fechaPospuesta(o.id, fecha, hoy);
          return (
            <MenuItem key={o.id}>
              <button
                type="button"
                onClick={() => posponer(nueva)}
                className="w-full flex items-center justify-between gap-3 px-3 py-2 rounded-lg text-xs font-medium text-text-main data-[focus]:bg-primary-light data-[focus]:text-primary"
              >
                <span>{o.etiqueta}</span>
                <span className="text-[11px] text-text-muted tabular-nums">{diaSemana(nueva)} {fechaCorta(nueva)}</span>
              </button>
            </MenuItem>
          );
        })}
      </MenuItems>
    </Menu>
  );
}
