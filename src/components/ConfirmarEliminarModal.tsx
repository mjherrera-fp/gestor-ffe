import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useEscape, usePreventBodyScroll } from './ui/Modal.tsx';
import { Trash2, X } from 'lucide-react';

interface Props {
  open: boolean;
  titulo?: string;
  mensaje: ReactNode;
  onCancelar: () => void;
  onConfirmar: () => void;
}

/**
 * Confirmacion de borrado con el mismo aspecto que la de alumnos, convenios o
 * relaciones (GF-86), en lugar del window.confirm del navegador.
 */
export function ConfirmarEliminarModal({ open, titulo = '¿Estás seguro?', mensaje, onCancelar, onConfirmar }: Props) {
  // Comparte la pila de modales: Escape cierra solo este aunque se abra encima
  // de otro (el visor del CV, por ejemplo).
  useEscape(open, onCancelar);
  usePreventBodyScroll(open);

  // El foco empieza en Cancelar (Intro no borra por descuido). Se pone a mano
  // y no con autoFocus: si el modal se abre sobre el visor de un PDF, el iframe
  // se queda el foco y Escape no llegaria a la pagina.
  const cancelar = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const id = requestAnimationFrame(() => cancelar.current?.focus());
    return () => cancelAnimationFrame(id);
  }, [open]);

  if (!open) return null;
  // En un portal: dentro de un panel sticky o con scroll, el fondo no taparia
  // la cabecera de la aplicacion.
  return createPortal(
    <div className="fixed inset-0 bg-overlay backdrop-blur-sm flex items-center justify-center z-60 p-4" onClick={onCancelar}>
      <div
        role="alertdialog"
        aria-modal="true"
        aria-label={titulo}
        onClick={e => e.stopPropagation()}
        className="bg-surface-card rounded-4xl shadow-2xl w-full max-w-sm overflow-hidden animate-in zoom-in-95 duration-200 relative"
      >
        <button
          onClick={onCancelar}
          aria-label="Cerrar"
          className="absolute top-6 right-6 p-2 text-text-muted hover:text-text-main transition-colors"
        >
          <X className="h-5 w-5" />
        </button>
        <div className="p-8 text-center">
          <div className="w-16 h-16 bg-danger-soft text-danger rounded-full flex items-center justify-center mx-auto mb-6">
            <Trash2 className="h-8 w-8" />
          </div>
          <h3 className="text-xl font-black text-text-main mb-3">{titulo}</h3>
          <p className="text-sm text-text-muted font-medium mb-8 break-words">{mensaje}</p>
          <div className="flex gap-3">
            <button
              ref={cancelar}
              onClick={onCancelar}
              className="flex-1 py-3 text-sm font-bold text-text-muted hover:bg-surface-hover rounded-xl border border-border-base transition-all"
            >
              Cancelar
            </button>
            <button
              onClick={onConfirmar}
              className="flex-1 py-3 bg-danger text-white text-sm font-bold rounded-xl shadow-lg shadow-danger/20 hover:bg-danger/90 transition-all"
            >
              Sí, eliminar
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
