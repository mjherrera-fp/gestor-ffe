import { useMemo, useState } from 'react';
import { Check, Search, X } from 'lucide-react';
import { LimpiarBusqueda } from '../../../components/LimpiarBusqueda.tsx';

export interface OpcionSelector<K extends number | string = number> {
  id: K;
  etiqueta: string;
  detalle?: string;
}

interface Props<K extends number | string> {
  titulo: string;
  opciones: OpcionSelector<K>[];
  seleccion: K[];
  onChange: (ids: K[]) => void;
  vacio: string;
  /** Texto bajo la lista (por ejemplo, de donde salen las opciones). */
  ayuda?: string;
}

const normalizar = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/**
 * Lista con buscador para elegir varios elementos (alumnos o empresas) de
 * una tarea. Lo elegido sale arriba como etiquetas que se pueden quitar.
 */
export function SelectorMultiple<K extends number | string = number>({ titulo, opciones, seleccion, onChange, vacio, ayuda }: Props<K>) {
  const [busqueda, setBusqueda] = useState('');
  const elegidos = useMemo(() => new Set(seleccion), [seleccion]);

  const filtradas = useMemo(() => {
    const q = normalizar(busqueda.trim());
    if (!q) return opciones;
    return opciones.filter(o => normalizar(`${o.etiqueta} ${o.detalle ?? ''}`).includes(q));
  }, [opciones, busqueda]);

  const alternar = (id: K) =>
    onChange(elegidos.has(id) ? seleccion.filter(s => s !== id) : [...seleccion, id]);

  const seleccionadas = opciones.filter(o => elegidos.has(o.id));

  return (
    <div>
      <label className="text-[11px] font-bold text-text-muted uppercase mb-1 block">
        {titulo} {seleccion.length > 0 && <span className="text-primary">({seleccion.length})</span>}
      </label>
      {seleccionadas.length > 0 && (
        <div className="flex flex-wrap gap-1 mb-2">
          {seleccionadas.map(o => (
            <span key={o.id} className="inline-flex items-center gap-1 pl-2 pr-1 py-0.5 rounded-full bg-primary-light text-primary text-xs font-semibold">
              {o.etiqueta}
              <button type="button" onClick={() => alternar(o.id)} className="p-0.5 rounded-full hover:bg-primary/15" aria-label={`Quitar ${o.etiqueta}`}>
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>
      )}
      <div className="border border-border-base rounded-lg overflow-hidden">
        <div className="relative flex items-center gap-2 pl-3 pr-8 py-1.5 border-b border-border-base bg-surface-subtle">
          <Search className="h-3.5 w-3.5 text-text-muted shrink-0" />
          <input
            value={busqueda}
            onChange={e => setBusqueda(e.target.value)}
            placeholder="Buscar..."
            className="w-full bg-transparent text-sm outline-none py-1"
          />
          <LimpiarBusqueda valor={busqueda} onLimpiar={() => setBusqueda('')} />
        </div>
        <ul className="max-h-40 overflow-y-auto">
          {filtradas.length === 0 ? (
            <li className="px-3 py-3 text-xs text-text-muted italic">{opciones.length === 0 ? vacio : 'Sin resultados'}</li>
          ) : filtradas.map(o => {
            const activa = elegidos.has(o.id);
            return (
              <li key={o.id}>
                <button
                  type="button"
                  onClick={() => alternar(o.id)}
                  className={`w-full flex items-center gap-2 px-3 py-1.5 text-left text-sm transition-colors ${activa ? 'bg-primary-light/40' : 'hover:bg-surface-hover'}`}
                >
                  <span className={`h-4 w-4 shrink-0 rounded border flex items-center justify-center ${activa ? 'bg-primary border-primary text-white' : 'border-text-muted/50'}`}>
                    {activa && <Check className="h-3 w-3" />}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-text-main">{o.etiqueta}</span>
                  {o.detalle && <span className="text-xs text-text-muted truncate max-w-[40%]">{o.detalle}</span>}
                </button>
              </li>
            );
          })}
        </ul>
      </div>
      {ayuda && <p className="mt-1 text-xs text-text-muted">{ayuda}</p>}
    </div>
  );
}
