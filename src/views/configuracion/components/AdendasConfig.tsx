import { useEffect, useState } from 'react';
import { FilePlus2, Loader2, Pencil, Plus, Save, Trash2, X } from 'lucide-react';
import { ConfirmarEliminarModal } from '../../../components/ConfirmarEliminarModal.tsx';
import { Title } from '../../../components/Title.tsx';
import { mostrarToast } from '../../../utils/toast.ts';
import { MAX_TITULO_ADENDA, type Adenda } from '../../../lib/adendas.ts';

const labelClass = 'block text-[10px] font-bold text-text-muted uppercase tracking-wider mb-1.5';
const inputClass = 'w-full bg-surface-card border border-border-base rounded-lg px-4 py-2.5 text-text-main text-sm outline-none focus:ring-2 focus:ring-primary/10 focus:border-primary transition-all font-sans';

/**
 * GF-101: tipos de adenda al Anexo I. Todas usan la misma plantilla; cada una
 * pone su titulo (en el encabezado del documento) y el texto de la
 * modificacion. Se generan desde Relaciones > Otros documentos.
 */
export function AdendasConfig() {
  const [adendas, setAdendas] = useState<Adenda[] | null>(null);
  const [editando, setEditando] = useState<Adenda | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');
  const [aBorrar, setABorrar] = useState<Adenda | null>(null);

  const cargar = () =>
    fetch('/api/adendas')
      .then(r => (r.ok ? r.json() : []))
      .then(setAdendas)
      .catch(() => setAdendas([]));
  useEffect(() => { cargar(); }, []);

  const abrir = (a?: Adenda) => {
    setError('');
    setEditando(a ? { ...a } : { titulo: '', texto: '' });
  };

  const guardar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editando) return;
    setGuardando(true);
    setError('');
    try {
      const res = await fetch(editando.id ? `/api/adendas/${editando.id}` : '/api/adendas', {
        method: editando.id ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ titulo: editando.titulo, texto: editando.texto }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setError(data.error || 'No se pudo guardar la adenda.'); return; }
      mostrarToast(editando.id ? 'Adenda actualizada' : 'Adenda creada');
      setEditando(null);
      cargar();
    } catch {
      setError('Error de conexión.');
    } finally {
      setGuardando(false);
    }
  };

  const borrar = async () => {
    if (!aBorrar?.id) return;
    const res = await fetch(`/api/adendas/${aBorrar.id}`, { method: 'DELETE' }).catch(() => null);
    setABorrar(null);
    if (!res?.ok) { mostrarToast('No se pudo eliminar la adenda', 'error'); return; }
    if (editando?.id === aBorrar.id) setEditando(null);
    mostrarToast('Adenda eliminada');
    cargar();
  };

  return (
    <div className="bg-surface-card rounded-xl shadow-sm border border-border-base overflow-hidden">
      <div className="p-6 border-b border-border-base bg-surface-subtle flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-lg bg-primary-light text-primary">
            <FilePlus2 className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-lg font-bold text-text-main">Adendas</h3>
            <p className="text-sm text-text-muted">
              Tipos de adenda al Anexo I. Comparten la plantilla; cada uno lleva su título y el texto de la modificación.
            </p>
          </div>
        </div>
        {!editando && (
          <button
            type="button"
            onClick={() => abrir()}
            className="shrink-0 flex items-center gap-1.5 px-3 py-2 rounded-lg bg-primary text-white text-xs font-semibold hover:bg-primary/90 transition-colors"
          >
            <Plus className="h-4 w-4" /> Nueva adenda
          </button>
        )}
      </div>

      <div className="p-6 space-y-4">
        {editando && (
          <form onSubmit={guardar} className="rounded-xl border border-primary/30 bg-primary-light/10 p-4 space-y-4">
            <div>
              <label className={labelClass} htmlFor="adenda-titulo">Título</label>
              <input
                id="adenda-titulo"
                className={inputClass}
                value={editando.titulo}
                maxLength={MAX_TITULO_ADENDA}
                placeholder="Modalidad de teletrabajo"
                onChange={e => setEditando({ ...editando, titulo: e.target.value })}
                autoFocus
              />
              <p className="text-[11px] text-text-muted mt-1">Va en el encabezado, tras «Adenda al Anexo I – Relación de alumnos en prácticas».</p>
            </div>
            <div>
              <label className={labelClass} htmlFor="adenda-texto">Texto de la modificación</label>
              <textarea
                id="adenda-texto"
                className={`${inputClass} min-h-40 resize-y`}
                value={editando.texto}
                onChange={e => setEditando({ ...editando, texto: e.target.value })}
              />
            </div>
            {error && <p className="text-xs font-medium text-danger">{error}</p>}
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={guardando}
                className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-primary text-white text-xs font-semibold hover:bg-primary/90 disabled:opacity-50 transition-colors"
              >
                {guardando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Guardar
              </button>
              <button
                type="button"
                onClick={() => setEditando(null)}
                className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold text-text-muted hover:bg-surface-hover transition-colors"
              >
                <X className="h-4 w-4" /> Cancelar
              </button>
            </div>
          </form>
        )}

        {adendas === null && <p className="text-sm text-text-muted flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" /> Cargando...</p>}
        {adendas?.length === 0 && !editando && (
          <p className="text-sm text-text-muted italic">Todavía no hay adendas. Crea una para poder generarla desde Relaciones.</p>
        )}
        {adendas && adendas.length > 0 && (
          <ul className="space-y-2">
            {adendas.map(a => (
              <li key={a.id} className="flex items-start gap-3 p-4 rounded-xl border border-border-base bg-surface-subtle/30">
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-text-main break-words">{a.titulo}</p>
                  <p className="text-xs text-text-muted mt-1 whitespace-pre-line line-clamp-3 break-words">{a.texto}</p>
                </div>
                <div className="flex gap-1 shrink-0">
                  <Title text="Editar">
                    <button type="button" onClick={() => abrir(a)} aria-label={`Editar ${a.titulo}`} className="p-1.5 rounded-md text-text-muted hover:text-primary hover:bg-surface-hover transition-colors">
                      <Pencil className="h-4 w-4" />
                    </button>
                  </Title>
                  <Title text="Eliminar">
                    <button type="button" onClick={() => setABorrar(a)} aria-label={`Eliminar ${a.titulo}`} className="p-1.5 rounded-md text-text-muted hover:text-danger hover:bg-danger-soft transition-colors">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </Title>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <ConfirmarEliminarModal
        open={!!aBorrar}
        mensaje={<>Se eliminará la adenda «{aBorrar?.titulo}». Las que ya se generaron no se tocan.</>}
        onCancelar={() => setABorrar(null)}
        onConfirmar={borrar}
      />
    </div>
  );
}
