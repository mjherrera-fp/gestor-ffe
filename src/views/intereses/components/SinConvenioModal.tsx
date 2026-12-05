import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { FileText, X } from 'lucide-react';
import { useEscape, usePreventBodyScroll } from '../../../components/ui/Modal.tsx';

interface Props {
  /** Empresa del match sin convenio; null cierra el aviso. */
  empresaNombre: string | null;
  onCancelar: () => void;
  onCrearConvenio: () => void;
}

/**
 * GF-89: una relación necesita el convenio de la empresa. Si el match es con
 * una empresa sin convenio en el curso, en lugar de abrir un formulario de
 * relación que no se podría guardar, se avisa y se ofrece crear el convenio.
 */
export function SinConvenioModal({ empresaNombre, onCancelar, onCrearConvenio }: Props) {
  const open = empresaNombre !== null;
  useEscape(open, onCancelar);
  usePreventBodyScroll(open);

  const crear = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const id = requestAnimationFrame(() => crear.current?.focus());
    return () => cancelAnimationFrame(id);
  }, [open]);

  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 bg-overlay backdrop-blur-sm flex items-center justify-center z-60 p-4" onClick={onCancelar}>
      <div
        role="alertdialog"
        aria-modal="true"
        aria-label="No hay convenio"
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
          <div className="w-16 h-16 bg-warning-soft text-warning-strong rounded-full flex items-center justify-center mx-auto mb-6">
            <FileText className="h-8 w-8" />
          </div>
          <h3 className="text-xl font-black text-text-main mb-3">No hay convenio</h3>
          <p className="text-sm text-text-muted font-medium mb-8 break-words">
            <strong className="text-text-main">{empresaNombre}</strong> no tiene convenio en este curso, así que
            todavía no se puede crear la relación. Crea primero el convenio con la empresa.
          </p>
          <div className="flex gap-3">
            <button
              onClick={onCancelar}
              className="flex-1 py-3 text-sm font-bold text-text-muted hover:bg-surface-hover rounded-xl border border-border-base transition-all"
            >
              Cancelar
            </button>
            <button
              ref={crear}
              onClick={onCrearConvenio}
              className="flex-1 py-3 bg-primary text-white text-sm font-bold rounded-xl shadow-lg shadow-primary/20 hover:bg-primary/90 transition-all"
            >
              Crear convenio
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
