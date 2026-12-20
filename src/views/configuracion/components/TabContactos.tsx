import React, {useCallback, useEffect, useState} from 'react';
import {CheckSquare, Loader2, Lock, Pencil, Phone, Plus, Save, Trash2, User, Users, X} from 'lucide-react';
import { LimpiarBusqueda } from '../../../components/LimpiarBusqueda.tsx';
import { Copiable } from '../../../components/Copiable.tsx';
import { ContadorRegistros } from '../../../components/ContadorRegistros.tsx';
import {Contacto, GrupoContacto} from '../../../types/email.ts';

// GF-96: los contactos y sus grupos salen de Correo a su propia opcion para
// que se puedan usar (por ejemplo, al asignar tareas) aunque el envio de
// correos este desactivado.

const labelClass = 'block text-[10px] font-bold text-text-muted uppercase tracking-wider mb-1.5';
const inputClass = 'w-full bg-surface-card border border-border-base rounded-lg px-4 py-2.5 text-text-main text-sm outline-none focus:ring-2 focus:ring-primary/10 focus:border-primary transition-all font-sans';

function Modal({ open, onClose, children, maxWidth = 'md' }: { open: boolean; onClose?: () => void; children: React.ReactNode; maxWidth?: string }) {
  useEffect(() => {
    if (open) {
      const prev = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      return () => { document.body.style.overflow = prev; };
    }
  }, [open]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-overlay backdrop-blur-sm p-4" onClick={onClose}>
      <div
        className={`bg-surface-card rounded-2xl shadow-2xl w-full max-h-[calc(100vh-2rem)] flex flex-col overflow-hidden ${maxWidth}`}
        onClick={e => e.stopPropagation()}
      >
        {children}
      </div>
    </div>
  );
}

export function TabContactos() {
  const [deleteConfirm, setDeleteConfirm] = useState<{ type: 'contacto' | 'grupo'; id: number } | null>(null);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Contact state
  const [contactos, setContactos] = useState<Contacto[]>([]);
  const [editContacto, setEditContacto] = useState<Contacto | null>(null);
  const [savingContacto, setSavingContacto] = useState(false);
  const [batchContactos, setBatchContactos] = useState('');
  const [showBatchContacto, setShowBatchContacto] = useState(false);

  // Group state
  const [grupos, setGrupos] = useState<GrupoContacto[]>([]);
  const [editGrupo, setEditGrupo] = useState<{ nombre: string; miembros: Array<{ tipoOrigen: string; origenId: number; label: string }> } | null>(null);
  const [editGrupoId, setEditGrupoId] = useState<number | null>(null);
  const [savingGrupo, setSavingGrupo] = useState(false);
  // GF-96: el «Grupo de tareas» es fijo: no se borra ni se renombra, solo
  // lleva contactos y puede quedarse vacio.
  const grupoFijo = grupos.find(g => g.id === editGrupoId)?.sistema === 'tareas';

  const [grupoSearchTerm, setGrupoSearchTerm] = useState('');
  const [grupoSearchSource, setGrupoSearchSource] = useState<'contacto' | 'empresa' | 'estudiante' | 'tutor'>('contacto');
  const [grupoSearchResults, setGrupoSearchResults] = useState<Array<{ tipoOrigen: string; origenId: number; label: string; email: string }>>([]);


  const fetchContactos = useCallback(async () => {
    try {
      const r = await fetch('/api/contactos');
      if (r.ok) setContactos(await r.json());
    } catch {}
  }, []);

  const fetchGrupos = useCallback(async () => {
    try {
      const r = await fetch('/api/grupos-contactos');
      if (r.ok) setGrupos(await r.json());
    } catch {}
  }, []);

  useEffect(() => { fetchContactos(); fetchGrupos(); }, [fetchContactos, fetchGrupos]);

  const handleSaveContacto = async () => {
    if (!editContacto) return;
    setSavingContacto(true);
    try {
      const isNew = !editContacto.id;
      const url = isNew ? '/api/contactos' : `/api/contactos/${editContacto.id}`;
      const method = isNew ? 'POST' : 'PUT';
      const r = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(editContacto),
      });
      if (!r.ok) throw new Error((await r.json()).error || 'Error al guardar contacto');
      await fetchContactos();
      setEditContacto(null);
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message });
    } finally {
      setSavingContacto(false);
    }
  };

  const handleBatchContactos = async () => {
    if (!batchContactos.trim()) return;
    setSavingContacto(true);
    try {
      const r = await fetch('/api/contactos/batch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ raw: batchContactos }),
      });
      if (!r.ok) throw new Error((await r.json()).error || 'Error al importar contactos');
      const data = await r.json();
      await fetchContactos();
      setBatchContactos('');
      setShowBatchContacto(false);
      setMessage({ type: 'success', text: `${data.count} contactos importados correctamente.${data.skipped ? ` ${data.skipped} omitido(s) por duplicado.` : ''}` });
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message });
    } finally {
      setSavingContacto(false);
    }
  };

  const handleDeleteContacto = async (id: number) => {
    try {
      const r = await fetch(`/api/contactos/${id}`, { method: 'DELETE' });
      if (!r.ok) throw new Error((await r.json()).error || 'Error al eliminar contacto');
      await fetchContactos();
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message });
    }
  };

  const handleSaveGrupo = async () => {
    if (!editGrupo) return;
    setSavingGrupo(true);
    try {
      const isNew = !editGrupoId;
      const miembros = editGrupo.miembros.map(m => ({ tipoOrigen: m.tipoOrigen, origenId: m.origenId }));
      const url = isNew ? '/api/grupos-contactos' : `/api/grupos-contactos/${editGrupoId}`;
      const method = isNew ? 'POST' : 'PUT';
      const r = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nombre: editGrupo.nombre, miembros }),
      });
      if (!r.ok) throw new Error((await r.json()).error || 'Error al guardar grupo');
      await fetchGrupos();
      setEditGrupo(null);
      setEditGrupoId(null);
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message });
    } finally {
      setSavingGrupo(false);
    }
  };

  const handleDeleteGrupo = async (id: number) => {
    try {
      const r = await fetch(`/api/grupos-contactos/${id}`, { method: 'DELETE' });
      if (!r.ok) throw new Error((await r.json()).error || 'Error al eliminar grupo');
      await fetchGrupos();
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message });
    }
  };

  const searchGrupoContacts = useCallback(async (term: string, source: string) => {
    if (!term || term.length < 1) { setGrupoSearchResults([]); return; }
    try {
      const r = await fetch(`/api/email-contacts`);
      const data = await r.json();
      const q = term.toLowerCase();
      let results: Array<{ tipoOrigen: string; origenId: number; label: string; email: string }> = [];
      if (source === 'contacto') {
        results = (data.contactos || [])
          .filter((c: any) => c.nombre.toLowerCase().includes(q) || c.email.toLowerCase().includes(q))
          .map((c: any) => ({ tipoOrigen: 'contacto', origenId: c.id, label: `${c.nombre} <${c.email}>`, email: c.email }));
      } else if (source === 'empresa') {
        results = (data.empresas || [])
          .filter((e: any) => e.nombre.toLowerCase().includes(q) || e.email.toLowerCase().includes(q))
          .map((e: any) => ({ tipoOrigen: 'empresa', origenId: e.id, label: `${e.nombre} <${e.email}>`, email: e.email }));
      } else if (source === 'estudiante') {
        results = (data.alumnos || [])
          .filter((a: any) => a.nombre.toLowerCase().includes(q) || a.apellidos?.toLowerCase().includes(q) || a.emailEduca?.toLowerCase().includes(q) || a.emailPersonal?.toLowerCase().includes(q))
          .map((a: any) => {
            const email = a.emailEduca || a.emailPersonal || '';
            return { tipoOrigen: 'estudiante', origenId: a.id, label: `${a.nombre} ${a.apellidos || ''} <${email}>`, email };
          });
      } else if (source === 'tutor') {
        results = (data.tutores || [])
          .filter((t: any) => t.nombre.toLowerCase().includes(q) || t.apellidos?.toLowerCase().includes(q) || t.email.toLowerCase().includes(q))
          .map((t: any) => ({ tipoOrigen: 'tutor', origenId: t.id, label: `${t.nombre} ${t.apellidos || ''} - ${t.empresaNombre || ''} <${t.email}>`, email: t.email }));
      }
      // Filter out already added members
      const existingKeys = new Set((editGrupo?.miembros || []).map(m => `${m.tipoOrigen}-${m.origenId}`));
      results = results.filter(r => !existingKeys.has(`${r.tipoOrigen}-${r.origenId}`));
      setGrupoSearchResults(results);
    } catch {}
  }, [editGrupo?.miembros]);

  return (
    <div className="space-y-6">
      {/* Contactos Section */}
      <div className="bg-surface-card rounded-xl shadow-sm border border-border-base overflow-hidden">
        <div className="p-6 border-b border-border-base bg-surface-subtle">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-primary-light text-primary">
                <User className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-text-main">Contactos</h3>
                <ContadorRegistros visibles={contactos.length} total={contactos.length} singular="contacto" className="text-primary" />
                <p className="text-sm text-text-muted">
                  Gestiona tus contactos para los correos y para asignarles tareas.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => { setBatchContactos(''); setShowBatchContacto(true); }}
                className="flex items-center gap-2 px-4 py-2 bg-surface-card border border-primary/25 text-primary text-sm font-semibold rounded-xl hover:bg-primary-light/50 transition-colors"
              >
                <Plus className="h-4 w-4" />
                Importar múltiples
              </button>
              <button
                type="button"
                onClick={() => setEditContacto({ id: 0, nombre: '', email: '', telefono: '' })}
                className="flex items-center gap-2 px-4 py-2 bg-primary text-white text-sm font-semibold rounded-xl hover:bg-primary/90 transition-colors"
              >
                <Plus className="h-4 w-4" />
                Nuevo contacto
              </button>
            </div>
          </div>
        </div>
        <div className="p-6">
          {contactos.length === 0 ? (
            <p className="text-sm text-text-muted text-center py-8">No hay contactos.</p>
          ) : (
            <div className="space-y-3">
              {contactos.map((c) => (
                <div
                  key={c.id}
                  className="flex items-start gap-4 p-4 rounded-xl border border-border-base bg-surface-subtle/30 group cursor-pointer hover:bg-surface-subtle transition-all"
                  onClick={() => setEditContacto({ ...c })}
                >
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-semibold text-text-main min-w-0"><Copiable texto={c.nombre} /></p>
                    </div>
                    <div className="flex items-center gap-3 mt-1">
                      <span className="text-xs text-primary min-w-0"><Copiable texto={c.email} /></span>
                      {c.telefono && (
                        <span className="text-xs text-text-muted flex items-center gap-1">
                          <Phone className="h-3 w-3" /> <Copiable texto={c.telefono} />
                        </span>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="shrink-0 opacity-0 group-hover:opacity-100 transition-opacity"
                    onClick={(e) => { e.stopPropagation(); setEditContacto({ ...c }); }}
                  >
                    <Pencil className="h-4 w-4 text-text-muted hover:text-text-main" />
                  </button>
                  <button
                    type="button"
                    className="shrink-0 opacity-0 group-hover:opacity-100 transition-opacity"
                    onClick={(e) => { e.stopPropagation(); setDeleteConfirm({ type: 'contacto', id: c.id }); }}
                  >
                    <Trash2 className="h-4 w-4 text-danger/70 hover:text-danger" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Grupos Section */}
      <div className="bg-surface-card rounded-xl shadow-sm border border-border-base overflow-hidden">
        <div className="p-6 border-b border-border-base bg-surface-subtle">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-primary-light text-primary">
                <Users className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-text-main">Grupos de contactos</h3>
                <ContadorRegistros visibles={grupos.length} total={grupos.length} singular="grupo" className="text-primary" />
                <p className="text-sm text-text-muted">
                  Crea grupos de contactos para agilizar el envío de correos a múltiples destinatarios.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => { setEditGrupo({ nombre: '', miembros: [] }); setEditGrupoId(null); setGrupoSearchResults([]); }}
              className="flex items-center gap-2 px-4 py-2 bg-primary text-white text-sm font-semibold rounded-xl hover:bg-primary/90 transition-colors"
            >
              <Plus className="h-4 w-4" />
              Nuevo grupo
            </button>
          </div>
        </div>
        <div className="p-6">
          {grupos.length === 0 ? (
            <p className="text-sm text-text-muted text-center py-8">No hay grupos de contactos.</p>
          ) : (
            <div className="space-y-3">
              {grupos.map((g) => (
                <div
                  key={g.id}
                  className="flex items-start gap-4 p-4 rounded-xl border border-border-base bg-surface-subtle/30 group cursor-pointer hover:bg-surface-subtle transition-all"
                  onClick={() => {
                    setEditGrupo({
                      nombre: g.nombre,
                      miembros: (g.miembros || []).map(m => ({ tipoOrigen: m.tipoOrigen, origenId: m.origenId, label: `${m.nombre} <${m.email}>` }))
                    });
                    setEditGrupoId(g.id);
                    setGrupoSearchResults([]);
                    if (g.sistema) { setGrupoSearchSource('contacto'); setGrupoSearchTerm(''); }
                  }}
                >
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-semibold text-text-main">{g.nombre}</p>
                      <span className="text-[10px] font-semibold text-primary bg-primary-light px-1.5 py-0.5 rounded">
                        {(g.miembros || []).length} miembros
                      </span>
                      {g.sistema && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-text-muted">
                          <Lock className="h-3 w-3" /> Fijo
                        </span>
                      )}
                    </div>
                    {g.sistema === 'tareas' && (
                      <p className="text-xs text-text-muted mt-1">
                        Solo los contactos de este grupo se pueden asignar a las tareas.
                      </p>
                    )}
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      {(g.miembros || []).slice(0, 5).map((m, i) => (
                        <span key={i} className="text-[10px] text-text-muted bg-surface-hover px-1.5 py-0.5 rounded truncate max-w-40">
                          {m.nombre}
                        </span>
                      ))}
                      {(g.miembros || []).length > 5 && (
                        <span className="text-[10px] text-text-muted">+{g.miembros.length - 5} más</span>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="shrink-0 opacity-0 group-hover:opacity-100 transition-opacity"
                    onClick={(e) => {
                      e.stopPropagation();
                      setEditGrupo({
                        nombre: g.nombre,
                        miembros: (g.miembros || []).map(m => ({ tipoOrigen: m.tipoOrigen, origenId: m.origenId, label: `${m.nombre} <${m.email}>` }))
                      });
                      setEditGrupoId(g.id);
                      setGrupoSearchResults([]);
                      if (g.sistema) { setGrupoSearchSource('contacto'); setGrupoSearchTerm(''); }
                    }}
                  >
                    <Pencil className="h-4 w-4 text-text-muted hover:text-text-main" />
                  </button>
                  {g.sistema ? <span className="w-4 shrink-0" aria-hidden /> : (
                    <button
                      type="button"
                      className="shrink-0 opacity-0 group-hover:opacity-100 transition-opacity"
                      onClick={(e) => { e.stopPropagation(); setDeleteConfirm({ type: 'grupo', id: g.id }); }}
                    >
                      <Trash2 className="h-4 w-4 text-danger/70 hover:text-danger" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Contact Edit Modal */}
      <Modal open={!!editContacto} onClose={() => setEditContacto(null)} maxWidth="max-w-md">
        {editContacto && (
          <>
            <div className="flex items-center justify-between px-6 py-4 border-b border-border-base bg-surface-subtle shrink-0">
              <h3 className="text-lg font-bold text-text-main">
                {editContacto.id ? 'Editar contacto' : 'Nuevo contacto'}
              </h3>
              <button type="button" onClick={() => setEditContacto(null)} className="p-1 rounded-lg hover:bg-surface-hover transition-colors">
                <X className="h-5 w-5 text-text-muted" />
              </button>
            </div>
            <div className="p-6 space-y-5 overflow-y-auto flex-1 min-h-0">
              <div>
                <label className={labelClass}>Nombre *</label>
                <input
                  type="text"
                  value={editContacto.nombre}
                  onChange={e => setEditContacto({ ...editContacto, nombre: e.target.value })}
                  className={inputClass}
                  required
                />
              </div>
              <div>
                <label className={labelClass}>Email *</label>
                <input
                  type="email"
                  value={editContacto.email}
                  onChange={e => setEditContacto({ ...editContacto, email: e.target.value })}
                  className={inputClass}
                  required
                />
              </div>
              <div>
                <label className={labelClass}>Teléfono</label>
                <input
                  type="text"
                  value={editContacto.telefono}
                  onChange={e => setEditContacto({ ...editContacto, telefono: e.target.value })}
                  className={inputClass}
                  placeholder="Opcional"
                />
              </div>
            </div>
            <div className="flex items-center justify-between px-6 py-4 border-t border-border-base bg-surface-subtle shrink-0">
              <div>
                {!!editContacto.id && (
                  <button
                    type="button"
                    onClick={() => { const id = editContacto.id; setEditContacto(null); setDeleteConfirm({ type: 'contacto', id }); }}
                    className="flex items-center gap-2 px-4 py-2 text-sm font-semibold text-danger hover:bg-danger-soft rounded-xl transition-colors"
                  >
                    <Trash2 className="h-4 w-4" />
                    Eliminar
                  </button>
                )}
              </div>
              <div className="flex items-center gap-3">
                <button type="button" onClick={() => setEditContacto(null)} className="px-4 py-2 text-sm font-semibold text-text-muted hover:bg-surface-hover rounded-xl transition-colors">
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleSaveContacto}
                  disabled={savingContacto || !editContacto.nombre || !editContacto.email}
                  className="flex items-center gap-2 px-6 py-2.5 bg-primary text-white text-sm font-semibold rounded-xl hover:bg-primary/90 disabled:opacity-50 transition-colors"
                >
                  {savingContacto ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                  {savingContacto ? 'Guardando...' : 'Guardar'}
                </button>
              </div>
            </div>
          </>
        )}
      </Modal>

      {/* Group Edit Modal */}
      <Modal open={!!editGrupo} onClose={() => { setEditGrupo(null); setEditGrupoId(null); setGrupoSearchResults([]); }} maxWidth="max-w-2xl">
        {editGrupo && (
          <>
            <div className="flex items-center justify-between px-6 py-4 border-b border-border-base bg-surface-subtle shrink-0">
              <h3 className="text-lg font-bold text-text-main">
                {editGrupoId ? 'Editar grupo' : 'Nuevo grupo'}
              </h3>
              <button type="button" onClick={() => { setEditGrupo(null); setEditGrupoId(null); setGrupoSearchResults([]); }} className="p-1 rounded-lg hover:bg-surface-hover transition-colors">
                <X className="h-5 w-5 text-text-muted" />
              </button>
            </div>
            <div className="p-6 space-y-5 overflow-y-auto max-h-96">
              <div>
                <label className={labelClass}>Nombre del grupo</label>
                <input
                  type="text"
                  value={editGrupo.nombre}
                  onChange={e => setEditGrupo({ ...editGrupo, nombre: e.target.value })}
                  className={`${inputClass} disabled:opacity-60 disabled:cursor-not-allowed`}
                  disabled={grupoFijo}
                  required
                />
                {grupoFijo && (
                  <p className="mt-1 text-[11px] text-text-muted">
                    Grupo fijo: no se puede renombrar ni eliminar. Solo admite contactos, y son los únicos que se pueden asignar a las tareas.
                  </p>
                )}
              </div>

              {/* Member search */}
              <div>
                <label className={labelClass}>Añadir miembros</label>
                <div className="flex items-center gap-2 mb-3">
                  {(grupoFijo ? ['contacto'] as const : ['contacto', 'empresa', 'estudiante', 'tutor'] as const).map(src => (
                    <button
                      key={src}
                      type="button"
                      onClick={() => { setGrupoSearchSource(src); setGrupoSearchTerm(''); setGrupoSearchResults([]); }}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                        grupoSearchSource === src
                          ? 'bg-primary text-white'
                          : 'bg-surface-hover text-text-muted hover:bg-surface-subtle'
                      }`}
                    >
                      {src === 'contacto' ? 'Contactos' : src === 'empresa' ? 'Empresas' : src === 'estudiante' ? 'Estudiantes' : 'Tutores'}
                    </button>
                  ))}
                </div>
                <div className="relative">
                  <input
                    type="text"
                    value={grupoSearchTerm}
                    onChange={e => { setGrupoSearchTerm(e.target.value); searchGrupoContacts(e.target.value, grupoSearchSource); }}
                    placeholder="Buscar..."
                    className={`${inputClass} pr-8`}
                  />
                  <LimpiarBusqueda valor={grupoSearchTerm} onLimpiar={() => { setGrupoSearchTerm(''); searchGrupoContacts('', grupoSearchSource); }} />
                </div>
                {grupoSearchResults.length > 0 && (
                  <div className="mt-2 border border-border-base rounded-lg max-h-40 overflow-y-auto">
                    {grupoSearchResults.map((r, i) => (
                      <button
                        key={`${r.tipoOrigen}-${r.origenId}`}
                        type="button"
                        className="w-full text-left px-3 py-2 text-xs border-b border-border-base last:border-0 hover:bg-surface-subtle flex items-center justify-between"
                        onClick={() => {
                          setEditGrupo({
                            ...editGrupo,
                            miembros: [...editGrupo.miembros, { tipoOrigen: r.tipoOrigen, origenId: r.origenId, label: r.label }]
                          });
                          setGrupoSearchTerm('');
                          setGrupoSearchResults([]);
                        }}
                      >
                        <span>{r.label}</span>
                        <Plus className="h-3 w-3 text-primary shrink-0" />
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Current members */}
              <div>
                <label className={labelClass}>Miembros ({editGrupo.miembros.length})</label>
                {editGrupo.miembros.length === 0 ? (
                  <p className="text-xs text-text-muted">Aún no hay miembros. Busca y añade contactos arriba.</p>
                ) : (
                  <div className="space-y-2">
                    {editGrupo.miembros.map((m, i) => (
                      <div key={`${m.tipoOrigen}-${m.origenId}`} className="flex items-center justify-between px-3 py-2 rounded-lg bg-surface-subtle border border-border-base">
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] font-semibold text-text-muted uppercase bg-surface-hover px-1 py-0.5 rounded">
                            {m.tipoOrigen === 'contacto' ? 'Contacto' : m.tipoOrigen === 'empresa' ? 'Empresa' : m.tipoOrigen === 'estudiante' ? 'Estudiante' : 'Tutor'}
                          </span>
                          <span className="text-xs text-text-main">{m.label}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            const nuevos = editGrupo.miembros.filter((_, idx) => idx !== i);
                            setEditGrupo({ ...editGrupo, miembros: nuevos });
                          }}
                          className="p-1 rounded hover:bg-surface-hover transition-colors"
                        >
                          <X className="h-3 w-3 text-text-muted" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
            <div className="flex items-center justify-between px-6 py-4 border-t border-border-base bg-surface-subtle shrink-0">
              <div>
                {editGrupoId && !grupoFijo && (
                  <button
                    type="button"
                    onClick={() => { const id = editGrupoId; setEditGrupo(null); setEditGrupoId(null); setDeleteConfirm({ type: 'grupo', id }); }}
                    className="flex items-center gap-2 px-4 py-2 text-sm font-semibold text-danger hover:bg-danger-soft rounded-xl transition-colors"
                  >
                    <Trash2 className="h-4 w-4" />
                    Eliminar
                  </button>
                )}
              </div>
              <div className="flex items-center gap-3">
                <button type="button" onClick={() => { setEditGrupo(null); setEditGrupoId(null); setGrupoSearchResults([]); }} className="px-4 py-2 text-sm font-semibold text-text-muted hover:bg-surface-hover rounded-xl transition-colors">
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleSaveGrupo}
                  disabled={savingGrupo || (!grupoFijo && (!editGrupo.nombre || editGrupo.miembros.length < 2))}
                  className="flex items-center gap-2 px-6 py-2.5 bg-primary text-white text-sm font-semibold rounded-xl hover:bg-primary/90 disabled:opacity-50 transition-colors"
                >
                  {savingGrupo ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                  {savingGrupo ? 'Guardando...' : 'Guardar'}
                </button>
              </div>
            </div>
          </>
        )}
      </Modal>

      {/* Batch Import Contactos Modal */}
      <Modal open={showBatchContacto} onClose={() => { setShowBatchContacto(false); setBatchContactos(''); }} maxWidth="max-w-lg">
        <div className="flex items-center justify-between px-6 py-4 border-b border-border-base bg-surface-subtle shrink-0">
          <h3 className="text-lg font-bold text-text-main">Importar múltiples contactos</h3>
          <button type="button" onClick={() => { setShowBatchContacto(false); setBatchContactos(''); }} className="p-1 rounded-lg hover:bg-surface-hover transition-colors">
            <X className="h-5 w-5 text-text-muted" />
          </button>
        </div>
        <div className="p-6 space-y-5 overflow-y-auto flex-1 min-h-0">
          <div>
            <label className={labelClass}>Introduce los contactos</label>
            <p className="text-xs text-text-muted mb-2">
              Formato: <code className="text-[10px] bg-surface-hover px-1 py-0.5 rounded">Nombre Apellidos &lt;email&gt;</code>, separados por coma.
            </p>
            <textarea
              value={batchContactos}
              onChange={e => setBatchContactos(e.target.value)}
              className="w-full bg-surface-card border border-border-base rounded-lg px-4 py-2.5 text-text-main text-sm outline-none focus:ring-2 focus:ring-primary/10 focus:border-primary transition-all font-sans min-h-32 resize-y"
              placeholder="Juan Pérez <juan@ejemplo.com>, María López <maria@ejemplo.com>, ..."
              rows={6}
            />
          </div>
          <div className="bg-primary-light/40 rounded-lg p-3 text-xs text-primary">
            <strong>Ejemplo:</strong><br />
            <code className="text-[10px]">Juan Pérez &lt;juan.perez@email.com&gt;, Ana García &lt;ana.garcia@email.com&gt;, Carlos Rodríguez &lt;carlos@email.com&gt;</code>
          </div>
        </div>
        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-border-base bg-surface-subtle shrink-0">
          <button type="button" onClick={() => { setShowBatchContacto(false); setBatchContactos(''); }} className="px-4 py-2 text-sm font-semibold text-text-muted hover:bg-surface-hover rounded-xl transition-colors">
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleBatchContactos}
            disabled={savingContacto || !batchContactos.trim()}
            className="flex items-center gap-2 px-6 py-2.5 bg-primary text-white text-sm font-semibold rounded-xl hover:bg-primary/90 disabled:opacity-50 transition-colors"
          >
            {savingContacto ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            {savingContacto ? 'Importando...' : 'Importar'}
          </button>
        </div>
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal open={!!deleteConfirm} onClose={() => setDeleteConfirm(null)} maxWidth="max-w-sm">
        <div className="p-6">
          <div className="flex items-center gap-3 mb-4">
            <div className="p-2 rounded-lg bg-danger-soft text-danger">
              <Trash2 className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-text-main">Confirmar eliminación</h3>
              <p className="text-sm text-text-muted">
                {deleteConfirm?.type === 'grupo'
                  ? '¿Estás seguro de que deseas eliminar este grupo? Los contactos en el grupo no se eliminarán, solo el grupo.'
                  : '¿Estás seguro de que deseas eliminar este contacto? Esta acción no se puede deshacer.'}
              </p>
            </div>
          </div>
          <div className="flex items-center justify-end gap-3 mt-6">
            <button
              type="button"
              onClick={() => setDeleteConfirm(null)}
              className="px-4 py-2 text-sm font-semibold text-text-muted hover:bg-surface-hover rounded-xl transition-colors"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={async () => {
                if (!deleteConfirm) return;
                if (deleteConfirm.type === 'grupo') await handleDeleteGrupo(deleteConfirm.id);
                else await handleDeleteContacto(deleteConfirm.id);
                setDeleteConfirm(null);
              }}
              className="flex items-center gap-2 px-5 py-2.5 bg-danger text-white text-sm font-semibold rounded-xl hover:bg-danger/90 transition-colors"
            >
              <Trash2 className="h-4 w-4" />
              Eliminar
            </button>
          </div>
        </div>
      </Modal>

      {/* Alert / Message Modal */}
      <Modal open={!!message} onClose={() => setMessage(null)} maxWidth="max-w-sm">
        <div className="p-6">
          <div className="flex items-center gap-3 mb-4">
            <div className={`p-2 rounded-lg ${message?.type === 'error' ? 'bg-danger-soft text-danger' : 'bg-success-soft text-success-strong'}`}>
              {message?.type === 'error' ? <X className="h-5 w-5" /> : <CheckSquare className="h-5 w-5" />}
            </div>
            <div>
              <h3 className="text-lg font-bold text-text-main">
                {message?.type === 'error' ? 'Error' : 'Operación completada'}
              </h3>
              <p className="text-sm text-text-muted">{message?.text}</p>
            </div>
          </div>
          <div className="flex items-center justify-end mt-6">
            <button
              type="button"
              onClick={() => setMessage(null)}
              className="px-4 py-2 text-sm font-semibold bg-surface-hover text-text-main rounded-xl hover:bg-surface-subtle transition-colors"
            >
              Aceptar
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
