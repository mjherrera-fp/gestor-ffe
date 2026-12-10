import { useState } from 'react';
import { Menu, MenuButton, MenuItem, MenuItems } from '@headlessui/react';
import { CalendarDays, Files, FilePlus2, Loader2 } from 'lucide-react';
import { Title } from '../../../components/Title.tsx';
import type { Adenda, FormatoAdenda } from '../../../lib/adendas.ts';

const CLAVE_FORMATO = 'ffe.adendas.formato';
const formatoGuardado = (): FormatoAdenda => (localStorage.getItem(CLAVE_FORMATO) === 'pdf' ? 'pdf' : 'docx');

const claseIcono = 'h-8 w-8 flex items-center justify-center rounded-lg border shadow-sm transition-all active:scale-90 disabled:opacity-50';

/** GF-101: el calendario del alumno, solo con el icono; lo que hace va en el tooltip. */
export function BotonCalendario({ nombre, onDescargar }: { nombre: string; onDescargar: () => Promise<void> }) {
  const [cargando, setCargando] = useState(false);
  const pulsar = async () => {
    setCargando(true);
    try { await onDescargar(); } finally { setCargando(false); }
  };
  return (
    <Title text={`Calendario de prácticas de ${nombre} (PDF)\nDías de FFE con los festivos y las tutorías`}>
      <button
        type="button"
        onClick={pulsar}
        disabled={cargando}
        aria-label={`Descargar el calendario de ${nombre}`}
        className={`${claseIcono} bg-surface-card border-border-base text-danger hover:border-danger/20 hover:bg-danger-soft`}
      >
        {cargando ? <Loader2 className="h-4 w-4 animate-spin" /> : <CalendarDays className="h-4 w-4" />}
      </button>
    </Title>
  );
}

/**
 * GF-101: generar una adenda al Anexo I para el alumno. Al pulsar se elige el
 * tipo de adenda (se crean en Configuracion > Documentos).
 */
export function BotonAdenda({ nombre, onGenerar, onGenerarTodas }: {
  nombre: string;
  onGenerar: (a: Adenda, formato: FormatoAdenda) => Promise<void>;
  /** GF-102: una adenda por cada tipo, de una vez. */
  onGenerarTodas: (adendas: Adenda[], formato: FormatoAdenda) => Promise<void>;
}) {
  const [adendas, setAdendas] = useState<Adenda[] | null>(null);
  const [generando, setGenerando] = useState(false);
  // GF-102: Word o PDF; se recuerda el ultimo elegido.
  const [formato, setFormato] = useState<FormatoAdenda>(formatoGuardado);
  const elegirFormato = (f: FormatoAdenda) => {
    setFormato(f);
    localStorage.setItem(CLAVE_FORMATO, f);
  };

  // Se cargan al abrir el menu: asi salen las recien creadas.
  const cargar = () => {
    setAdendas(null);
    fetch('/api/adendas')
      .then(r => (r.ok ? r.json() : []))
      .then(setAdendas)
      .catch(() => setAdendas([]));
  };

  const generar = async (accion: () => Promise<void>) => {
    setGenerando(true);
    try { await accion(); } finally { setGenerando(false); }
  };

  return (
    <Menu>
      <Title text={`Generar adendas al Anexo I para ${nombre} (Word o PDF)\nElige el formato y un tipo, o genéralas todas; se configuran en Configuración > Documentos`}>
        <MenuButton
          onClick={cargar}
          disabled={generando}
          aria-label={`Generar adenda de ${nombre}`}
          className={`${claseIcono} bg-surface-card border-border-base text-primary hover:border-primary/20 hover:bg-primary-light`}
        >
          {generando ? <Loader2 className="h-4 w-4 animate-spin" /> : <FilePlus2 className="h-4 w-4" />}
        </MenuButton>
      </Title>
      <MenuItems
        anchor="bottom end"
        className="z-50 mt-1 w-64 max-h-72 overflow-y-auto rounded-xl border border-border-base bg-surface-card p-1 shadow-lg focus:outline-none [--anchor-gap:4px]"
      >
        <p className="px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-text-muted">Adendas para {nombre}</p>
        <div className="px-3 pb-2 flex items-center gap-2">
          <span className="text-[11px] text-text-muted">Formato</span>
          <div role="radiogroup" aria-label="Formato de la adenda" className="inline-flex rounded-lg border border-border-base p-0.5 bg-surface-subtle">
            {(['docx', 'pdf'] as const).map(f => (
              <button
                key={f}
                type="button"
                role="radio"
                aria-checked={formato === f}
                onClick={() => elegirFormato(f)}
                className={`px-2.5 py-0.5 rounded-md text-[10px] font-bold uppercase transition-colors ${
                  formato === f ? (f === 'pdf' ? 'bg-danger-soft text-danger' : 'bg-primary-light text-primary') : 'text-text-muted hover:text-text-main'
                }`}
              >
                {f === 'docx' ? 'Word' : 'PDF'}
              </button>
            ))}
          </div>
        </div>
        {adendas === null && (
          <p className="px-3 py-2 text-xs text-text-muted flex items-center gap-2"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Cargando...</p>
        )}
        {adendas?.length === 0 && (
          <p className="px-3 py-2 text-xs text-text-muted">No hay adendas. Créalas en Configuración &gt; Documentos.</p>
        )}
        {adendas && adendas.length > 1 && (
          <>
            <MenuItem>
              <button
                type="button"
                onClick={() => generar(() => onGenerarTodas(adendas, formato))}
                className="w-full flex items-center gap-2 text-left px-3 py-2 rounded-lg text-xs font-bold text-primary data-[focus]:bg-primary-light"
              >
                <Files className="h-3.5 w-3.5 shrink-0" /> Generar todas ({adendas.length})
              </button>
            </MenuItem>
            <div className="my-1 border-t border-border-base" role="separator" />
          </>
        )}
        {adendas?.map(a => (
          <MenuItem key={a.id}>
            <button
              type="button"
              onClick={() => generar(() => onGenerar(a, formato))}
              className="w-full text-left px-3 py-2 rounded-lg text-xs font-medium text-text-main data-[focus]:bg-primary-light data-[focus]:text-primary"
            >
              {a.titulo}
            </button>
          </MenuItem>
        ))}
      </MenuItems>
    </Menu>
  );
}
