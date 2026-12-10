import type { ReactNode } from 'react';
import type { Etiqueta } from '../../../lib/tareas.ts';

/**
 * Etiqueta de una tarea (GF-96) con su color: fondo suave y texto del mismo
 * color, para que se lea igual en el tema claro y en el oscuro.
 */
export function EtiquetaChip({ etiqueta, className = '', children }: { etiqueta: Pick<Etiqueta, 'nombre' | 'color'>; className?: string; children?: ReactNode }) {
  return (
    <span
      className={`inline-flex items-center gap-1 max-w-full px-2 py-0.5 rounded-full border text-[11px] font-semibold leading-4 ${className}`}
      style={{ color: etiqueta.color, backgroundColor: `${etiqueta.color}1f`, borderColor: `${etiqueta.color}55` }}
    >
      <span className="h-1.5 w-1.5 rounded-full shrink-0" style={{ backgroundColor: etiqueta.color }} />
      <span className="truncate">{etiqueta.nombre}</span>
      {children}
    </span>
  );
}
