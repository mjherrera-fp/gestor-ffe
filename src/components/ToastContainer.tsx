import { motion, AnimatePresence } from 'motion/react';
import { X, Clock, CheckCircle2, ExternalLink } from 'lucide-react';
import { Aviso } from '../types/index.ts';

interface ToastContainerProps {
  avisos: Aviso[];
  onDescartar: (id: number) => void;
  onPosponer: (id: number) => void;
  /** GF-121: pospone todos los que están en pantalla. */
  onPosponerTodos: () => void;
  /** GF-78: los avisos de tarea se cierran marcando la tarea como realizada. */
  onCompletarTarea: (tareaId: number) => void;
  onVerTarea: (tareaId: number) => void;
}

export default function ToastContainer({ avisos, onDescartar, onPosponer, onPosponerTodos, onCompletarTarea, onVerTarea }: ToastContainerProps) {
  const pendientes = avisos.filter(a => a.estado === 'pendiente');

  return (
    // Los avisos van abajo a la derecha y el banner de actualizacion arriba a
    // la derecha. Comparten lado, pero nunca esquina: el banner es fijo
    // mientras dura la actualizacion y, con los avisos delante (z-100 frente a
    // z-[70]), taparia sus botones, incluido el de descargar. Separarlos en
    // vertical evita tener que coordinar alturas ni compartir estado.
    // GF-121: «Posponer todos» va abajo, fuera de la lista, para que siempre
    // se vea; si hay muchos avisos, la lista se desplaza por dentro.
    <div className="fixed bottom-4 right-4 z-100 flex flex-col items-end gap-2 w-full max-w-[min(24rem,calc(100vw-2rem))] max-h-[calc(100vh-6.5rem)] pointer-events-none">
      <div className="flex flex-col gap-2 w-full min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain p-1 -m-1 [scrollbar-width:thin] pointer-events-auto empty:hidden">
      <AnimatePresence mode="popLayout">
        {pendientes.map(aviso => (
          <motion.div
            key={aviso.id}
            layout
            initial={{ opacity: 0, x: 100, scale: 0.9 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, x: 100, scale: 0.9 }}
            transition={{ type: 'spring', stiffness: 300, damping: 25 }}
            className="bg-surface-card rounded-2xl border border-border-base shadow-xl p-4 pointer-events-auto"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold text-text-main uppercase">{aviso.asunto}</p>
                <p className="text-xs text-text-muted mt-1 whitespace-pre-line">{aviso.descripcion}</p>
                {aviso.tarea_id && (
                  <button
                    onClick={() => onVerTarea(aviso.tarea_id!)}
                    className="mt-1 inline-flex items-center gap-1 text-[10px] font-bold text-primary hover:underline underline-offset-2"
                  >
                    Ver tarea <ExternalLink className="h-3 w-3" />
                  </button>
                )}
              </div>
              <button
                onClick={() => onPosponer(aviso.id)}
                className="shrink-0 p-1 rounded-lg text-text-muted hover:text-text-main hover:bg-surface-hover transition-colors"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex items-center gap-2 mt-3 pt-2 border-t border-border-base">
              {aviso.tarea_id ? (
                <button
                  onClick={() => onCompletarTarea(aviso.tarea_id!)}
                  className="flex-1 text-[10px] font-bold uppercase text-white bg-success hover:bg-success/90 rounded-lg py-1.5 transition-colors flex items-center justify-center gap-1"
                >
                  <CheckCircle2 className="h-3 w-3" />
                  Realizada
                </button>
              ) : (
                <button
                  onClick={() => onDescartar(aviso.id)}
                  className="flex-1 text-[10px] font-bold uppercase text-white bg-danger hover:bg-danger/90 rounded-lg py-1.5 transition-colors"
                >
                  Descartar
                </button>
              )}
              <button
                onClick={() => onPosponer(aviso.id)}
                className="flex-1 text-[10px] font-bold uppercase text-text-main bg-surface-hover hover:bg-surface-strong rounded-lg py-1.5 transition-colors flex items-center justify-center gap-1"
              >
                <Clock className="h-3 w-3" />
                Posponer
              </button>
            </div>
          </motion.div>
        ))}
      </AnimatePresence>
      </div>
      {pendientes.length > 0 && (
        <button
          onClick={onPosponerTodos}
          className="shrink-0 pointer-events-auto inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-surface-card border border-border-base shadow-lg text-[10px] font-bold uppercase text-text-main hover:bg-surface-hover transition-colors"
        >
          <Clock className="h-3 w-3" />
          Posponer todos ({pendientes.length})
        </button>
      )}
    </div>
  );
}
