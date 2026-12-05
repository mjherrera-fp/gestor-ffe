import { X } from 'lucide-react';

interface Props {
  /** Texto del buscador: sin texto no se muestra. */
  valor: string;
  onLimpiar: () => void;
  className?: string;
}

/**
 * La "x" para vaciar un buscador y dejar de filtrar, como la de empresas,
 * convenios o relaciones. Va dentro de un contenedor `relative` junto al input,
 * que debe dejar sitio a la derecha (pr-8). Es type="button" para no enviar el
 * formulario cuando el buscador esta dentro de uno.
 */
export function LimpiarBusqueda({ valor, onLimpiar, className = 'absolute right-3 top-1/2 -translate-y-1/2' }: Props) {
  if (!valor) return null;
  return (
    <button
      type="button"
      onClick={onLimpiar}
      aria-label="Borrar búsqueda"
      className={`${className} text-text-muted hover:text-text-main transition-colors`}
    >
      <X className="h-3 w-3" />
    </button>
  );
}
