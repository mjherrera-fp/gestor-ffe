import React from 'react';
import { X, TrendingUp } from 'lucide-react';
import { StarRating } from '../../../components/StarRating.tsx';
import { Modal } from '../../../components/ui/Modal.tsx';
import { required, isNumber, compose } from '../../../utils/validation.ts';
import { useFormValidation } from '../../../hooks/useFormValidation.ts';

const inputCls = 'w-full bg-surface-subtle border border-border-base rounded-lg px-4 py-2 text-sm outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all';
const inputErrCls = 'border-red-400 ring-2 ring-red-200';
const labelCls = 'block text-xs font-semibold text-text-muted uppercase tracking-wider mb-1';
const errMsgCls = 'text-red-500 text-xs mt-1 italic font-medium';

const RULES = {
  contratados: [compose(required('Nº Contratados tras FFE'), isNumber('Nº Contratados tras FFE'))],
};

interface RelacionEstadisticaFormModalProps {
  open: boolean;
  empresaNombre: string;
  curso: string;
  numAlumnos: number;
  contratados: number;
  valoracion: number;
  onContratadosChange: (val: number) => void;
  onValoracionChange: (val: number) => void;
  onSubmit: (e: React.FormEvent) => void;
  onClose: () => void;
}

export function RelacionEstadisticaFormModal({
  open, empresaNombre, curso, numAlumnos,
  contratados, valoracion,
  onContratadosChange, onValoracionChange,
  onSubmit, onClose,
}: RelacionEstadisticaFormModalProps) {
  const { errors, onBlur, validateAll } = useFormValidation(RULES);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateAll({ contratados })) return;
    onSubmit(e);
  };

  return (
    <Modal open={open} onClose={onClose} maxWidth="md" cardClass="rounded-3xl">

        <div className="px-8 py-6 border-b border-border-base bg-surface-subtle flex items-center justify-between shrink-0">
          <h3 className="text-xl font-black text-text-main tracking-tight">
            Estadísticas de la Empresa
          </h3>
          <button onClick={onClose} className="text-text-muted hover:text-text-main transition-colors">
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0 overflow-hidden">
          <div className="p-8 space-y-5 overflow-y-auto flex-1 min-h-0">
          <div className="space-y-2">
            <p className="text-sm font-bold text-text-main">{empresaNombre}</p>
            <p className="text-[10px] font-bold text-primary uppercase tracking-widest">{curso}</p>
          </div>

          <div className="bg-surface-subtle border border-border-base rounded-xl p-4 space-y-1">
            <div className="text-[10px] font-bold text-text-muted uppercase tracking-wider">Alumnos en esta relación</div>
            <div className="text-lg font-black text-text-main">{numAlumnos}</div>
          </div>

          <div>
            <label className={labelCls}>Nº Contratados tras FFE<span className="text-red-500 ml-0.5">*</span></label>
            <input
              type="number"
              className={`${inputCls} ${errors.contratados ? inputErrCls : ''}`}
              value={contratados ?? ''}
              onChange={e => onContratadosChange(Number(e.target.value))}
              onBlur={() => onBlur('contratados', contratados)}
            />
            {errors.contratados && <p className={errMsgCls}>{errors.contratados}</p>}
            {numAlumnos > 0 && (
              <div className="flex items-center gap-1.5 mt-1.5 text-xs text-text-muted">
                <TrendingUp className="h-3.5 w-3.5 text-success" />
                <span>
                  Contratación:{' '}
                  <span className="font-bold text-primary">
                    {Math.round((contratados / numAlumnos) * 1000) / 10}%
                  </span>
                </span>
              </div>
            )}
          </div>

          <div>
            <label className={labelCls}>Valoración del curso</label>
            <StarRating
              value={valoracion}
              onChange={onValoracionChange}
              size="lg"
            />
          </div>
          </div>

          {/* Botones: siempre a la vista (GF-91) */}
          <div className="px-8 py-5 border-t border-border-base bg-surface-subtle shrink-0 flex gap-3">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-3 text-sm font-bold text-text-muted hover:bg-surface-hover rounded-2xl border border-border-base transition-all"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="flex-1 py-3 bg-primary text-white text-sm font-bold rounded-2xl shadow-lg shadow-primary/20 hover:bg-primary/90 transition-all"
            >
              Guardar
            </button>
          </div>
        </form>
    </Modal>
  );
}
