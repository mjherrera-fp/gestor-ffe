import React, {useCallback, useEffect, useRef, useState} from 'react';
import {
  Building2,
  CheckCircle,
  CheckSquare,
  ClipboardCheck,
  Eye,
  EyeOff,
  FileText,
  Handshake,
  Loader2,
  Mail,
  MoreHorizontal,
  Pencil,
  PencilRuler,
  Play,
  Plus,
  Save,
  Send,
  Settings,
  Square,
  Trash2,
  User,
  X
} from 'lucide-react';
import {CustomSelect} from '../../../components/CustomSelect.tsx';
import {cambiarEnvioEmail, useEnvioEmail} from '../../../hooks/useEnvioEmail.ts';
import { marcadoresAjenos, marcadoresDeAmbito, textoMarcador } from '../../../../templates/emails/emailTemplates.ts';
import {EditorContent, EditorContext, useEditor} from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Underline from '@tiptap/extension-underline';
import Placeholder from '@tiptap/extension-placeholder';
import TextAlign from '@tiptap/extension-text-align';
import {TaskItem, TaskList} from '@tiptap/extension-list';
import Highlight from '@tiptap/extension-highlight';
import {Image} from '@tiptap/extension-image';
import Typography from '@tiptap/extension-typography';
import Subscript from '@tiptap/extension-subscript';
import Superscript from '@tiptap/extension-superscript';
import {Selection} from '@tiptap/extensions';
import {TextStyle, Color, FontSize} from '@tiptap/extension-text-style';
import {Table, TableCell, TableHeader, TableRow} from '@tiptap/extension-table';
import {HorizontalRule} from '@/components/tiptap-node/horizontal-rule-node/horizontal-rule-node-extension';
import {Toolbar, ToolbarGroup, ToolbarSeparator} from '@/components/tiptap-ui-primitive/toolbar';
import {UndoRedoButton} from '@/components/tiptap-ui/undo-redo-button';
import {HeadingDropdownMenu} from '@/components/tiptap-ui/heading-dropdown-menu';
import {ListDropdownMenu} from '@/components/tiptap-ui/list-dropdown-menu';
import {BlockquoteButton} from '@/components/tiptap-ui/blockquote-button';
import {CodeBlockButton} from '@/components/tiptap-ui/code-block-button';
import {MarkButton} from '@/components/tiptap-ui/mark-button';
import {TextAlignButton} from '@/components/tiptap-ui/text-align-button';
import {ColorHighlightPopover} from '@/components/tiptap-ui/color-highlight-popover';
import {TextColorPopover} from '@/components/tiptap-ui/text-color-popover';
import {LinkPopover} from '@/components/tiptap-ui/link-popover';
import {TableDropdownMenu} from '@/components/tiptap-ui/table-dropdown-menu';
import '@/components/tiptap-node/list-node/list-node.scss';
import '@/components/tiptap-node/heading-node/heading-node.scss';
import '@/components/tiptap-node/blockquote-node/blockquote-node.scss';
import '@/components/tiptap-node/table-node/table-node.scss';
import '@/components/tiptap-node/horizontal-rule-node/horizontal-rule-node.scss';
import {FontSizeDropdown} from '@/components/tiptap-ui/font-size-dropdown';
import {ClearFormattingButton} from '@/components/tiptap-ui/clear-formatting-button';
import {HorizontalRuleButton} from '@/components/tiptap-ui/horizontal-rule-button';
import {EmojiPicker} from '@/components/tiptap-ui/emoji-picker';
import {ImageInsertButton} from '@/components/tiptap-ui/image-insert-button';
import {WordCharacterCount} from '@/components/tiptap-ui/word-character-count';
import { ContadorRegistros } from '../../../components/ContadorRegistros.tsx';

const labelClass = 'block text-[10px] font-bold text-text-muted uppercase tracking-wider mb-1.5';
const inputClass = 'w-full bg-surface-card border border-border-base rounded-lg px-4 py-2.5 text-text-main text-sm outline-none focus:ring-2 focus:ring-primary/10 focus:border-primary transition-all font-sans';

interface EmailConfig {
  smtp_host: string;
  smtp_port: number;
  smtp_user: string;
  smtp_pass: string;
  smtp_email: string;
  smtp_secure: boolean;
  send_delay_ms: number;
  guardar_enviados: boolean;
  imap_host: string;
  imap_port: number;
  imap_secure: boolean;
  imap_folder: string;
}

interface PlantillaEdit {
  id?: number;
  plantillaId: string;
  name: string;
  description: string;
  subject: string;
  body: string;
  icon: string;
  color: string;
  recipientTarget: string;
  place: string;
  tipo: string;
  documents: string;
  grupo?: string;
}

interface MarcadorEdit {
  id?: number;
  nombre: string;
  valor: string;
  descripcion: string;
}

/** Nombre de cada ámbito de plantilla. Los chips del filtro y la etiqueta de
 *  cada tarjeta salen de aquí, para que añadir un ámbito sea tocar un sitio. */
const PLACE_LABELS: Record<string, string> = {
  empresa: 'Empresas',
  relaciones: 'Relaciones',
  alumno: 'Alumnos',
  convenio: 'Convenios',
};

interface Props {
  emailConfig: EmailConfig;
  onChange: (config: EmailConfig) => void;
  saving: boolean;
  success: boolean;
  error: string;
  onSubmit: (e: React.FormEvent) => void;
  testing: boolean;
  testResult: { type: 'success' | 'error'; message: string } | null;
  onTest: () => void;
  profesorEmail: string;
  profesorNombre: string;
  profesorApellidos: string;
}

const ICON_MAP: Record<string, React.ElementType> = {
  'file-text': FileText,
  'clipboard-check': ClipboardCheck,
  play: Play,
  'check-circle': CheckCircle,
  user: User,
  building: Building2,
  handshake: Handshake,
  'more-horizontal': MoreHorizontal,
  // Aliases for system template icons
  documento: FileText,
  plan: ClipboardCheck,
  inicio: Play,
  fin: CheckCircle,
  contacto: User,
  colaboracion: Handshake,
  seguimiento: FileText,
  valoracion: ClipboardCheck,
  carta: FileText,
  calendario: FileText,
  otros: MoreHorizontal,
};

const COLOR_MAP: Record<string, { border: string; bg: string; iconBg: string; iconText: string; btn: string }> = {
  blue: { border: 'border-primary/20', bg: 'bg-primary-light/40', iconBg: 'bg-primary-light', iconText: 'text-primary', btn: 'bg-primary hover:bg-primary/90' },
  emerald: { border: 'border-success/20', bg: 'bg-success-soft/40', iconBg: 'bg-success-soft', iconText: 'text-success', btn: 'bg-success hover:bg-success/90' },
  amber: { border: 'border-warning/20', bg: 'bg-warning-soft/40', iconBg: 'bg-warning-soft', iconText: 'text-warning-strong', btn: 'bg-warning hover:bg-warning/90' },
  purple: { border: 'border-primary/30', bg: 'bg-primary-light/30', iconBg: 'bg-primary-light', iconText: 'text-primary', btn: 'bg-primary hover:bg-primary/90' },
  slate: { border: 'border-border-base', bg: 'bg-surface-subtle', iconBg: 'bg-surface-hover', iconText: 'text-text-muted', btn: 'bg-surface-hover text-text-main hover:bg-surface-subtle' },
};

const ICON_OPTIONS = [
  { value: 'documento', label: 'Documento' },
  { value: 'plan', label: 'Plan' },
  { value: 'inicio', label: 'Inicio' },
  { value: 'fin', label: 'Fin' },
  { value: 'contacto', label: 'Contacto' },
  { value: 'colaboracion', label: 'Colaboración' },
  { value: 'seguimiento', label: 'Seguimiento' },
  { value: 'valoracion', label: 'Valoración' },
  { value: 'carta', label: 'Carta' },
  { value: 'calendario', label: 'Calendario' },
  { value: 'otros', label: 'Otros' },
];

const COLOR_OPTIONS = [
  { value: 'blue', label: 'Azul' },
  { value: 'emerald', label: 'Verde' },
  { value: 'amber', label: 'Ámbar' },
  { value: 'purple', label: 'Púrpura' },
  { value: 'slate', label: 'Gris' },
];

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

export function TabCorreo({ emailConfig, onChange, saving, success, error, onSubmit, testing, testResult, onTest, profesorEmail, profesorNombre, profesorApellidos }: Props) {
  const [showPassword, setShowPassword] = useState(false);
  // GF-76: interruptor del envio de correos. Se guarda al pulsarlo y no
  // toca la configuracion SMTP, que se conserva aunque se desactive.
  const envio = useEnvioEmail();
  const [cambiandoEnvio, setCambiandoEnvio] = useState(false);
  const [errorEnvio, setErrorEnvio] = useState('');
  const alternarEnvio = async () => {
    setCambiandoEnvio(true);
    setErrorEnvio('');
    try {
      await cambiarEnvioEmail(!envio.activo);
    } catch {
      setErrorEnvio('No se pudo guardar el cambio. Inténtalo de nuevo.');
    } finally {
      setCambiandoEnvio(false);
    }
  };

  // Template state
  const [plantillas, setPlantillas] = useState<PlantillaEdit[]>([]);
  const [filterPlace, setFilterPlace] = useState('');
  const [filterGroup, setFilterGroup] = useState('');
  const [filterTipo, setFilterTipo] = useState('');
  const [editTemplate, setEditTemplate] = useState<PlantillaEdit | null>(null);
  const [savingTemplate, setSavingTemplate] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState<{ type: 'template' | 'marker'; id: number } | null>(null);

  // Marker state
  const [marcadores, setMarcadores] = useState<MarcadorEdit[]>([]);
  const [editMarker, setEditMarker] = useState<MarcadorEdit | null>(null);
  const [savingMarker, setSavingMarker] = useState(false);

  // Firma de correo
  const [firmaCorreo, setFirmaCorreo] = useState('');
  const [savingFirma, setSavingFirma] = useState(false);
  const [successFirma, setSuccessFirma] = useState(false);

  const firmaEditor = useEditor({
    extensions: [
      StarterKit.configure({
        horizontalRule: false,
        underline: false,
        link: {openOnClick: false},
      }),
      Underline,
      Placeholder.configure({placeholder: 'Escribe tu firma de correo aquí...'}),
      TextAlign.configure({types: ['heading', 'paragraph']}),
      TextStyle,
      Color,
      FontSize,
      TaskList,
      TaskItem.configure({nested: true}),
      Highlight.configure({multicolor: true}),
      Image,
      Typography,
      Superscript,
      Subscript,
      Selection,
      HorizontalRule,
      Table.configure({resizable: true}),
      TableRow,
      TableCell,
      TableHeader,
    ],
    editorProps: {
      attributes: {
        class: 'tiptap prose prose-sm max-w-none focus:outline-none min-h-48 p-4',
      },
    },
  });

  const firmaEditorInitialized = useRef(false);

  useEffect(() => {
    if (!firmaEditor || !firmaCorreo || firmaEditorInitialized.current) return;
    firmaEditor.commands.setContent(firmaCorreo);
    firmaEditorInitialized.current = true;
  }, [firmaEditor, firmaCorreo]);

  useEffect(() => {
    if (!firmaEditor) return;
    const handler = () => {
      setFirmaCorreo(firmaEditor.getHTML());
    };
    firmaEditor.on('update', handler);
    return () => {
      firmaEditor.off('update', handler);
    };
  }, [firmaEditor]);

  useEffect(() => {
    fetch('/api/profesor/config/correo')
        .then(res => res.json())
        .then(cfg => {
          if (cfg.firma_correo) {
            setFirmaCorreo(cfg.firma_correo);
          }
        })
        .catch(() => {
        });
  }, []);

  const handleSaveFirma = async () => {
    setSavingFirma(true);
    setSuccessFirma(false);
    const html = firmaEditor?.getHTML() || firmaCorreo;
    const clean = html.replace(/<p>\s*(<br\s*\/?>)?\s*<\/p>/gi, '').replace(/<br\s*class="ProseMirror-trailingBreak">/g, '');
    try {
      const res = await fetch('/api/profesor/config/correo/firma', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({firma_correo: clean}),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setSuccessFirma(true);
        setTimeout(() => setSuccessFirma(false), 3000);
      }
    } catch {
      console.error('Error al guardar la firma');
    } finally {
      setSavingFirma(false);
    }
  };
  // Alert / Message modal
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const templateEditor = useEditor({
    extensions: [
      StarterKit.configure({
        horizontalRule: false,
        underline: false,
        link: { openOnClick: false },
      }),
      Underline,
      Placeholder.configure({ placeholder: 'Escribe el contenido de la plantilla aquí...' }),
      TextAlign.configure({ types: ['heading', 'paragraph'] }),
      TextStyle,
      Color,
      FontSize,
      TaskList,
      TaskItem.configure({ nested: true }),
      Highlight.configure({ multicolor: true }),
      Image,
      Typography,
      Superscript,
      Subscript,
      Selection,
      HorizontalRule,
      Table.configure({ resizable: true }),
      TableRow,
      TableCell,
      TableHeader,
    ],
    editorProps: {
      attributes: {
        class: 'tiptap prose prose-sm max-w-none focus:outline-none min-h-64 p-4',
      },
    },
  });

  const isSettingEditorContent = useRef(false);

  useEffect(() => {
    if (templateEditor && editTemplate) {
      isSettingEditorContent.current = true;
      templateEditor.commands.setContent(editTemplate.body || '<p></p>');
      queueMicrotask(() => { isSettingEditorContent.current = false; });
    }
  }, [templateEditor, editTemplate?.id, editTemplate?.plantillaId]);

  useEffect(() => {
    if (!templateEditor || !editTemplate || isSettingEditorContent.current) return;
    const handler = () => {
      setEditTemplate(prev => prev ? { ...prev, body: templateEditor.getHTML() } : prev);
    };
    templateEditor.on('update', handler);
    return () => { templateEditor.off('update', handler); };
  }, [templateEditor, editTemplate]);

  const markerEditor = useEditor({
    extensions: [
      StarterKit.configure({
        horizontalRule: false,
        underline: false,
        link: { openOnClick: false },
      }),
      Underline,
      Placeholder.configure({ placeholder: 'Escribe el contenido del marcador aquí...' }),
      TextAlign.configure({ types: ['heading', 'paragraph'] }),
      TextStyle,
      Color,
      FontSize,
      TaskList,
      TaskItem.configure({ nested: true }),
      Highlight.configure({ multicolor: true }),
      Image,
      Typography,
      Superscript,
      Subscript,
      Selection,
      HorizontalRule,
      Table.configure({ resizable: true }),
      TableRow,
      TableCell,
      TableHeader,
    ],
    editorProps: {
      attributes: {
        class: 'tiptap prose prose-sm max-w-none focus:outline-none min-h-64 p-4',
      },
    },
  });

  const isSettingMarkerContent = useRef(false);
  const [markerKey, setMarkerKey] = useState(0);

  useEffect(() => {
    if (markerEditor && editMarker) {
      isSettingMarkerContent.current = true;
      markerEditor.commands.setContent(editMarker.valor || '<p></p>');
      queueMicrotask(() => { isSettingMarkerContent.current = false; });
    }
  }, [markerEditor, markerKey]);

  useEffect(() => {
    if (!markerEditor || !editMarker || isSettingMarkerContent.current) return;
    const handler = () => {
      setEditMarker(prev => prev ? { ...prev, valor: markerEditor.getHTML() } : prev);
    };
    markerEditor.on('update', handler);
    return () => { markerEditor.off('update', handler); };
  }, [markerEditor, editMarker]);

  const fetchPlantillas = useCallback(async () => {
    try {
      const r = await fetch('/api/plantillas');
      if (r.ok) setPlantillas(await r.json());
    } catch {}
  }, []);

  const fetchMarcadores = useCallback(async () => {
    try {
      const r = await fetch('/api/marcadores-personalizados');
      if (r.ok) setMarcadores(await r.json());
    } catch {}
  }, []);

  useEffect(() => { fetchPlantillas(); fetchMarcadores(); }, [fetchPlantillas, fetchMarcadores]);

  const handleDelete = () => {
    onChange({
      ...emailConfig,
      smtp_user: '',
      smtp_pass: '',
      smtp_email: '',
    });
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value, type, checked } = e.target;
    const newValue = type === 'checkbox' ? checked : (type === 'number' ? Number(value) : value);
    const updated = {
      ...emailConfig,
      [name]: newValue,
    };
    if (name === 'smtp_user' && typeof newValue === 'string') {
      updated.smtp_email = newValue ? `${newValue}@educa.madrid.org` : '';
    }
    onChange(updated);
  };

  const handleNewTemplate = () => {
    setEditTemplate({
      plantillaId: crypto.randomUUID(),
      name: '',
      description: '',
      subject: '',
      body: '',
      icon: 'pencil-ruler',
      color: '#3B82F6',
      recipientTarget: 'to',
      place: 'empresa',
      tipo: 'personal',
      documents: '[]',
      grupo: 'varios-registros',
    });
  };

  const handleEditTemplate = (t: PlantillaEdit) => {
    setEditTemplate({ ...t });
  };

  const handleSaveTemplate = async () => {
    if (!editTemplate) return;
    setSavingTemplate(true);
    try {
      const isNew = !editTemplate.id;
      const url = isNew ? '/api/plantillas' : `/api/plantillas/${editTemplate.id}`;
      const method = isNew ? 'POST' : 'PUT';
      const payload = { ...editTemplate, body: templateEditor?.getHTML() || editTemplate.body };
      const r = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!r.ok) throw new Error((await r.json()).error || 'Error al guardar');
      await fetchPlantillas();
      setEditTemplate(null);
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message });
    } finally {
      setSavingTemplate(false);
    }
  };

  const handleDeleteTemplate = async (id: number) => {
    try {
      const r = await fetch(`/api/plantillas/${id}`, { method: 'DELETE' });
      if (!r.ok) throw new Error((await r.json()).error || 'Error al eliminar');
      await fetchPlantillas();
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message });
    }
  };

  const handleNewMarker = () => {
    setEditMarker({ nombre: '', valor: '', descripcion: '' });
    setMarkerKey(k => k + 1);
  };

  const handleEditMarker = (m: MarcadorEdit) => {
    setEditMarker({ ...m });
    setMarkerKey(k => k + 1);
  };

  const handleSaveMarker = async () => {
    if (!editMarker) return;
    setSavingMarker(true);
    try {
      const isNew = !editMarker.id;
      const url = isNew ? '/api/marcadores-personalizados' : `/api/marcadores-personalizados/${editMarker.id}`;
      const method = isNew ? 'POST' : 'PUT';
      let valor = markerEditor?.getHTML() || editMarker.valor;
      valor = valor.replace(/\s*class="[^"]*"/g, '').replace(/\s*style="[^"]*"/g, '');
      valor = valor.replace(/<br\s*\/?>\s*<\/p>/g, '</p>').replace(/<\/p>\s*<p>/g, '<br>').replace(/^<p>|<\/p>$/g, '');
      const payload = { ...editMarker, valor };
      const r = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!r.ok) throw new Error((await r.json()).error || 'Error al guardar');
      await fetchMarcadores();
      setEditMarker(null);
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message });
    } finally {
      setSavingMarker(false);
    }
  };

  const handleDeleteMarker = async (id: number) => {
    try {
      const r = await fetch(`/api/marcadores-personalizados/${id}`, { method: 'DELETE' });
      if (!r.ok) throw new Error((await r.json()).error || 'Error al eliminar');
      await fetchMarcadores();
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message });
    }
  };

  return (
    <div className="space-y-6">
      {/* Email Config Section */}
      <div className="bg-surface-card rounded-xl shadow-sm border border-border-base overflow-hidden">
        <div className="p-6 border-b border-border-base bg-surface-subtle">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-primary-light text-primary">
              <Mail className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-text-main">Configuración de Correo</h3>
              <p className="text-sm text-text-muted">
                Credenciales necesarias para enviar notificaciones automáticas a alumnos y empresas.
              </p>
            </div>
          </div>
        </div>
        <div className="p-6 border-b border-border-base space-y-3">
          <button
            type="button"
            role="switch"
            aria-checked={envio.activo}
            onClick={alternarEnvio}
            disabled={cambiandoEnvio}
            className="flex items-center gap-3 w-full p-3 rounded-xl bg-surface-subtle border border-border-base hover:bg-surface-hover transition-colors text-left disabled:opacity-60"
          >
            <span className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors ${envio.activo ? 'bg-success' : 'bg-border-base'}`}>
              <span className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${envio.activo ? 'translate-x-6' : 'translate-x-1'}`} />
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-semibold text-text-main">Permitir el envío de correos</span>
              <span className="block text-xs text-text-muted">
                {envio.activo
                  ? 'Las opciones de envío aparecen en la aplicación cuando el correo está configurado.'
                  : 'Desactivado: no aparece ninguna opción de envío de correo en la aplicación.'}
              </span>
            </span>
            {cambiandoEnvio && <Loader2 className="h-4 w-4 animate-spin text-text-muted ml-auto shrink-0" />}
          </button>
          {errorEnvio && <p className="text-xs font-medium text-danger">{errorEnvio}</p>}
          {envio.activo && !envio.configurado && (
            <div className="bg-warning-soft rounded-lg p-3 border border-warning/20">
              <p className="text-xs text-warning-strong font-medium">
                El envío está activado pero falta guardar el usuario y la contraseña. Hasta entonces no aparecerán las opciones de envío.
              </p>
            </div>
          )}
          {!envio.activo && (
            <p className="text-xs text-text-muted">
              Si ya tenías el correo configurado, la configuración se conserva y vuelve a usarse al activarlo.
            </p>
          )}
        </div>
        <div className={envio.activo ? 'p-6' : 'hidden'}>
          {error && (
            <div className="mb-4 p-3 bg-danger-soft text-danger rounded-lg text-sm border border-danger/20">{error}</div>
          )}
          {success && (
            <div className="mb-4 p-3 bg-success-soft text-success-strong rounded-lg text-sm border border-success/20">
              Configuración de correo guardada correctamente.
            </div>
          )}
          <form onSubmit={onSubmit} className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <label className={labelClass}>Servidor SMTP</label>
                <input type="text" name="smtp_host" value={emailConfig.smtp_host} onChange={handleChange} className={inputClass} required />
              </div>
              <div>
                <label className={labelClass}>Puerto</label>
                <input type="number" name="smtp_port" value={emailConfig.smtp_port} onChange={handleChange} className={inputClass} required />
              </div>
              <div>
                <label className={labelClass}>Usuario EducaMadrid</label>
                <input type="text" name="smtp_user" value={emailConfig.smtp_user} onChange={handleChange} placeholder="usuario de educamadrid sin el @educa.madrid.org" className={inputClass} />
              </div>
              <div>
                <label className={labelClass}>Contraseña</label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    name="smtp_pass"
                    value={emailConfig.smtp_pass}
                    onChange={handleChange}
                    placeholder="••••••••"
                    className={`${inputClass} pr-10`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-main transition-colors"
                    tabIndex={-1}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
            </div>

            <input type="hidden" name="smtp_email" value={emailConfig.smtp_email} />
            {emailConfig.smtp_user ? (
              <div className="bg-surface-subtle rounded-lg p-4 border border-border-base">
                <p className="text-xs text-text-muted mb-1">El FROM de los correos será:</p>
                <p className="text-sm font-semibold text-text-main">
                  {profesorNombre && profesorApellidos ? `${profesorNombre} ${profesorApellidos}` : 'Nombre Apellidos'} &lt;{emailConfig.smtp_email}&gt;
                </p>
              </div>
            ) : (
              <div className="bg-warning-soft rounded-lg p-4 border border-warning/20">
                <p className="text-xs text-warning-strong font-medium">Es necesario configurar el usuario de EducaMadrid</p>
              </div>
            )}

            <button
              type="button"
              onClick={() => onChange({ ...emailConfig, smtp_secure: !emailConfig.smtp_secure })}
              className="flex items-center gap-3 w-full p-3 rounded-xl bg-surface-subtle border border-border-base hover:bg-surface-hover transition-colors text-left"
            >
              {emailConfig.smtp_secure ? (
                <CheckSquare className="h-5 w-5 text-primary shrink-0" />
              ) : (
                <Square className="h-5 w-5 text-text-muted shrink-0" />
              )}
              <span className="text-sm text-text-main">
                Usar conexión segura SSL/TLS (Puerto 465). Dejar desmarcado para STARTTLS (Puerto 587).
              </span>
            </button>

            <div className="pt-4 border-t border-border-base">
              <h4 className="text-sm font-bold text-text-main mb-3">Envío masivo</h4>
              <div className="max-w-xs">
                <label className={labelClass}>Delay entre envíos (ms)</label>
                <input
                  type="number"
                  name="send_delay_ms"
                  value={emailConfig.send_delay_ms}
                  onChange={handleChange}
                  className={inputClass}
                  min={0}
                  step={100}
                />
                <p className="text-[10px] text-text-muted mt-1">
                  Tiempo de espera entre cada correo en envíos masivos. Valor recomendado: 1500ms (1.5 segundos).
                </p>
              </div>
            </div>

            <div className="pt-4 border-t border-border-base">
              <h4 className="text-sm font-bold text-text-main mb-3">Guardar copia en el servidor (Enviados)</h4>
              <p className="text-xs text-text-muted mb-3">
                Al enviar un correo se guardará automáticamente una copia en la carpeta Enviados de tu webmail.
                Es necesario que el servidor permita conexiones IMAP con las mismas credenciales.
              </p>
              <button
                type="button"
                onClick={() => onChange({ ...emailConfig, guardar_enviados: !emailConfig.guardar_enviados })}
                className="flex items-center gap-3 w-full p-3 rounded-xl bg-surface-subtle border border-border-base hover:bg-surface-hover transition-colors text-left"
              >
                {emailConfig.guardar_enviados ? (
                  <CheckSquare className="h-5 w-5 text-primary shrink-0" />
                ) : (
                  <Square className="h-5 w-5 text-text-muted shrink-0" />
                )}
                <span className="text-sm text-text-main">
                  Guardar copia de los correos enviados en el servidor (carpeta Enviados)
                </span>
              </button>

              {emailConfig.guardar_enviados && (
                <div className="mt-4 space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div>
                      <label className={labelClass}>Servidor IMAP</label>
                      <input type="text" name="imap_host" value={emailConfig.imap_host} onChange={handleChange} placeholder="imap.educa.madrid.org" className={inputClass} />
                    </div>
                    <div>
                      <label className={labelClass}>Puerto IMAP</label>
                      <input type="number" name="imap_port" value={emailConfig.imap_port} onChange={handleChange} className={inputClass} />
                    </div>
                    <div>
                      <label className={labelClass}>Carpeta</label>
                      <input type="text" name="imap_folder" value={emailConfig.imap_folder} onChange={handleChange} placeholder="Sent" className={inputClass} />
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onChange({ ...emailConfig, imap_secure: !emailConfig.imap_secure })}
                    className="flex items-center gap-3 w-full p-3 rounded-xl bg-surface-subtle border border-border-base hover:bg-surface-hover transition-colors text-left"
                  >
                    {emailConfig.imap_secure ? (
                      <CheckSquare className="h-5 w-5 text-primary shrink-0" />
                    ) : (
                      <Square className="h-5 w-5 text-text-muted shrink-0" />
                    )}
                    <span className="text-sm text-text-main">
                      Usar conexión IMAP segura SSL/TLS (Puerto 993). Dejar desmarcado para conexión sin cifrado.
                    </span>
                  </button>
                  <p className="text-[10px] text-text-muted">
                    Si el servidor no guarda la copia, el correo se enviará igualmente; solo se omitirá el guardado en Enviados.
                  </p>
                </div>
              )}
            </div>

            <div className="flex items-center gap-3 pt-4 border-t border-border-base">
              <button type="submit" disabled={saving} className="px-6 py-2.5 bg-primary text-white text-sm font-semibold rounded-xl hover:bg-primary/90 disabled:opacity-50 transition-colors">
                <span className="flex items-center justify-center gap-2">
                  <Settings className="h-5 w-5" />
                  {saving ? 'Guardando...' : 'Guardar Configuración de Correo'}
                </span>
              </button>

              <button type="button" onClick={onTest} disabled={testing || !profesorEmail} className="px-6 py-2.5 bg-surface-card text-primary border border-primary/25 text-sm font-semibold rounded-xl hover:bg-primary-light/50 disabled:opacity-50 transition-colors">
                <span className="flex items-center justify-center gap-2">
                  {testing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                  {testing ? 'Enviando...' : 'Probar Configuración'}
                </span>
              </button>

              <button type="button" onClick={handleDelete} className="px-4 py-2.5 text-sm font-semibold text-danger hover:bg-danger-soft rounded-xl transition-colors ml-auto">
                <span className="flex items-center justify-center gap-2">
                  <Trash2 className="h-4 w-4" />
                  Eliminar
                </span>
              </button>
            </div>
          </form>

          {testResult && (
            <div className={`mt-4 p-3 rounded-lg text-sm border flex items-center gap-2 ${
              testResult.type === 'success'
                ? 'bg-success-soft text-success-strong border-success/20'
                : 'bg-danger-soft text-danger border-danger/20'
            }`}>
              {testResult.message}
            </div>
          )}
        </div>
      </div>

      {/* Con el envio desactivado se ocultan las secciones de correo. Se
          ocultan con CSS, sin desmontarlas, para no perder el estado de los
          editores. */}
      <div className={envio.activo ? 'space-y-6' : 'hidden'}>
      {/* Firma Section */}
      <div className="bg-surface-card rounded-xl shadow-sm border border-border-base overflow-hidden">
        <div className="p-6 border-b border-border-base bg-surface-subtle">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-primary-light text-primary">
              <Pencil className="h-5 w-5"/>
            </div>
            <div>
              <h3 className="text-lg font-bold text-text-main">Firma de Correo</h3>
              <p className="text-sm text-text-muted">
                Esta firma se añadirá al final de todos los correos electrónicos.
              </p>
            </div>
          </div>
        </div>
        <div className="p-6">
          {successFirma && (
              <div
                  className="mb-4 p-3 bg-success-soft text-success-strong rounded-lg text-sm border border-success/20">
                Firma de correo guardada correctamente.
              </div>
          )}
          <div className="border border-border-base rounded-lg overflow-hidden editor-body">
            <style>{`.editor-body .ProseMirror p { margin-bottom: 0.75em; }`}</style>
            <EditorContext.Provider value={{editor: firmaEditor}}>
              <Toolbar variant="fixed">
                <ToolbarGroup>
                  <UndoRedoButton action="undo"/>
                  <UndoRedoButton action="redo"/>
                </ToolbarGroup>
                <ToolbarSeparator/>
                <ToolbarGroup>
                  <HeadingDropdownMenu modal={false} levels={[1, 2, 3]}/>
                  <ListDropdownMenu modal={false} types={['bulletList', 'orderedList', 'taskList']}/>
                  <BlockquoteButton/>
                  <HorizontalRuleButton editor={firmaEditor}/>
                  <CodeBlockButton/>
                </ToolbarGroup>
                <ToolbarSeparator/>
                <ToolbarGroup>
                  <MarkButton type="bold"/>
                  <MarkButton type="italic"/>
                  <MarkButton type="underline"/>
                  <MarkButton type="strike"/>
                  <TextColorPopover/>
                  <FontSizeDropdown modal={false}/>
                  <ClearFormattingButton editor={firmaEditor}/>
                  <ColorHighlightPopover/>
                  <LinkPopover/>
                </ToolbarGroup>
                <ToolbarSeparator/>
                <ToolbarGroup>
                  <TextAlignButton align="left"/>
                  <TextAlignButton align="center"/>
                  <TextAlignButton align="right"/>
                  <TextAlignButton align="justify"/>
                </ToolbarGroup>
                <ToolbarSeparator/>
                <ToolbarGroup>
                  <ImageInsertButton editor={firmaEditor}/>
                  <EmojiPicker editor={firmaEditor}/>
                </ToolbarGroup>
              </Toolbar>
              <EditorContent editor={firmaEditor}/>
              <div className="flex justify-end px-3 py-1.5 text-[11px] text-text-muted border-t border-border-base">
                <WordCharacterCount editor={firmaEditor}/>
              </div>
            </EditorContext.Provider>
          </div>
          <div className="mt-4">
            <button
                type="button"
                onClick={handleSaveFirma}
                disabled={savingFirma}
                className="px-6 py-2.5 bg-primary text-white text-sm font-semibold rounded-xl hover:bg-primary/90 disabled:opacity-50 transition-colors"
            >
              <span className="flex items-center justify-center gap-2">
                <Save className="h-5 w-5"/>
                {savingFirma ? 'Guardando...' : 'Guardar Firma'}
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Plantillas Section */}
      <div className="bg-surface-card rounded-xl shadow-sm border border-border-base overflow-hidden">
        <div className="p-6 border-b border-border-base bg-surface-subtle">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-primary-light text-primary">
                <FileText className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-text-main">Plantillas de correo</h3>
                <p className="text-sm text-text-muted">
                  Gestiona las plantillas de correo electrónico.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleNewTemplate}
              className="flex items-center gap-2 px-4 py-2 bg-primary text-white text-sm font-semibold rounded-xl hover:bg-primary/90 transition-colors"
            >
              <Plus className="h-4 w-4" />
              Nueva plantilla
            </button>
          </div>
        </div>
        <div className="p-6">
          {/* Filters */}
          <div className="flex items-center gap-2 mb-3 flex-wrap">
            <button
              type="button"
              onClick={() => { setFilterPlace(''); setFilterGroup(''); setFilterTipo(''); }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                !filterPlace && !filterGroup ? 'bg-primary text-white shadow-sm' : 'bg-surface-hover text-text-muted hover:bg-surface-subtle'
              }`}
            >
              Todas
            </button>
            {(['empresa', 'relaciones', 'alumno', 'convenio'] as const).map(place => (
              <button
                key={place}
                type="button"
                onClick={() => { setFilterPlace(filterPlace === place ? '' : place); setFilterGroup(''); }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  filterPlace === place ? 'bg-primary text-white shadow-sm' : 'bg-surface-hover text-text-muted hover:bg-surface-subtle'
                }`}
              >
                {PLACE_LABELS[place]}
              </button>
            ))}
            {(filterPlace === 'relaciones' || filterPlace === 'convenio') && <span className="mx-1 text-text-muted">|</span>}
            {(filterPlace === 'relaciones' || filterPlace === 'convenio') && ['varios-registros', 'registro-individual'].map(g => (
              <button
                key={g}
                type="button"
                onClick={() => setFilterGroup(filterGroup === g ? '' : g)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  filterGroup === g ? 'bg-primary text-white shadow-sm' : 'bg-surface-hover text-text-muted hover:bg-surface-subtle'
                }`}
              >
                {g === 'varios-registros' ? 'Varios registros' : 'Registro individual'}
              </button>
            ))}
            <span className="mx-1 text-text-muted">|</span>
            {['sistema', 'personal'].map(t => (
              <button
                key={t}
                type="button"
                onClick={() => setFilterTipo(filterTipo === t ? '' : t)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  filterTipo === t ? 'bg-primary text-white shadow-sm' : 'bg-surface-hover text-text-muted hover:bg-surface-subtle'
                }`}
              >
                {t === 'sistema' ? 'Sistema' : 'Personales'}
              </button>
            ))}
          </div>

          {(() => {
            const filtered = plantillas.filter(p => {
              if (filterPlace && p.place !== filterPlace) return false;
              if (filterGroup && p.grupo !== filterGroup) return false;
              if (filterTipo && p.tipo !== filterTipo) return false;
              return true;
            });
            // GF-119: cuantas cumplen los filtros, de todas.
            const contador = <ContadorRegistros visibles={filtered.length} total={plantillas.length} singular="plantilla" className="text-primary mb-3" />;
            if (filtered.length === 0) return <>{contador}<p className="text-sm text-text-muted text-center py-8">No hay plantillas para este ámbito.</p></>;
            return (
            <>
            {contador}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filtered.map((p) => {
                const IconComponent = p.tipo === 'sistema' ? (ICON_MAP[p.icon] || FileText) : PencilRuler;
                const isHex = p.color?.startsWith('#');
                const c = isHex ? null : (COLOR_MAP[p.color] || COLOR_MAP.slate);
                const groupLabels: Record<string, string> = { 'varios-registros': 'Varios registros', 'registro-individual': 'Registro individual' };
                const hexColor = isHex ? p.color : '#64748b';
                const cardStyle = isHex ? {
                  borderColor: hexColor + '40',
                  backgroundColor: hexColor + '08',
                } : {};
                const iconStyle = isHex ? {
                  backgroundColor: hexColor + '20',
                  color: hexColor,
                } : {};
                return (
                  <div
                    key={p.id ?? p.plantillaId}
                    className={`flex items-start gap-4 p-4 rounded-xl border cursor-pointer hover:bg-surface-subtle hover:border-border-base transition-all text-left relative group ${p.plantillaId === 'otros' ? 'cursor-default hover:border-border-base hover:bg-transparent' : ''} ${c?.border || 'border-border-base'} ${c?.bg || ''}`}
                    style={Object.keys(cardStyle).length ? cardStyle : undefined}
                    onClick={() => p.plantillaId !== 'otros' && handleEditTemplate(p)}
                  >
                    <div className={`h-10 w-10 rounded-lg flex items-center justify-center shrink-0 ${c?.iconBg || ''} ${c?.iconText || ''}`} style={Object.keys(iconStyle).length ? iconStyle : undefined}>
                      <IconComponent className="h-5 w-5" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-bold text-text-main">{p.name}</p>
                        {p.tipo === 'sistema' ? (
                          <span className="text-[10px] font-semibold text-text-muted bg-surface-hover/60 px-1.5 py-0.5 rounded">Sistema</span>
                        ) : (
                          <span className="text-[10px] font-semibold text-primary bg-primary-light px-1.5 py-0.5 rounded">Personal</span>
                        )}
                      </div>
                      <p className="text-[11px] text-text-muted mt-0.5 line-clamp-2">{p.description}</p>
                      <div className="flex items-center gap-1.5 mt-1.5">
                        <span className="text-[10px] font-medium text-text-muted bg-surface-hover/50 px-1.5 py-0.5 rounded">
                          {p.plantillaId === 'otros' ? 'Todos' : (PLACE_LABELS[p.place] || p.place)}
                        </span>
                        {p.grupo && groupLabels[p.grupo] && (
                          <span className={`text-[10px] font-medium px-1.5 py-0.5 rounded ${
                            p.grupo === 'varios-registros'
                              ? 'text-success-strong bg-success-soft'
                              : 'text-primary bg-primary-light'
                          }`}>
                            {groupLabels[p.grupo]}
                          </span>
                        )}
                      </div>
                    </div>
                    {p.plantillaId !== 'otros' && (
                      <button
                        type="button"
                        className="shrink-0 opacity-0 group-hover:opacity-100 transition-opacity"
                        onClick={(e) => { e.stopPropagation(); handleEditTemplate(p); }}
                      >
                        <Pencil className="h-4 w-4 text-text-muted hover:text-text-main" />
                      </button>
                    )}
                    {p.tipo !== 'sistema' && (
                      <button
                        type="button"
                        className="shrink-0 opacity-0 group-hover:opacity-100 transition-opacity"
                        onClick={(e) => { e.stopPropagation(); setDeleteConfirm({ type: 'template', id: p.id! }); }}
                      >
                        <Trash2 className="h-4 w-4 text-danger/70 hover:text-danger" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
            </>
            );
          })()}
        </div>
      </div>

      {/* Marcadores Personalizados Section */}
      <div className="bg-surface-card rounded-xl shadow-sm border border-border-base overflow-hidden">
        <div className="p-6 border-b border-border-base bg-surface-subtle">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-primary-light text-primary">
                <CheckSquare className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-text-main">Marcadores personalizados</h3>
                <p className="text-sm text-text-muted">
                  Gestiona los marcadores globales <code className="text-xs bg-surface-hover px-1 py-0.5 rounded">{'{{per_nombre}}'}</code> para reutilizar en todas las plantillas.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleNewMarker}
              className="flex items-center gap-2 px-4 py-2 bg-primary text-white text-sm font-semibold rounded-xl hover:bg-primary/90 transition-colors"
            >
              <Plus className="h-4 w-4" />
              Añadir marcador
            </button>
          </div>
        </div>
        <div className="p-6">
          {marcadores.length === 0 ? (
            <p className="text-sm text-text-muted text-center py-8">No hay marcadores personalizados.</p>
          ) : (
            <div className="space-y-3">
              {marcadores.map((m) => (
                <div
                  key={m.id}
                  className="flex items-start gap-4 p-4 rounded-xl border border-border-base bg-surface-subtle/30 group cursor-pointer hover:bg-surface-subtle transition-all"
                  onClick={() => handleEditMarker(m)}
                >
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <code className="text-xs font-mono font-bold text-primary bg-primary-light px-1.5 py-0.5 rounded">{'{{per_' + m.nombre + '}}'}</code>
                      <p className="text-xs text-text-muted truncate">{m.descripcion}</p>
                    </div>
                    <div className="mt-2 text-xs text-text-muted line-clamp-2 font-mono bg-surface-card rounded p-2 border border-border-base" dangerouslySetInnerHTML={{ __html: m.valor }} />
                  </div>
                  <button
                    type="button"
                    className="shrink-0 opacity-0 group-hover:opacity-100 transition-opacity"
                    onClick={(e) => { e.stopPropagation(); handleEditMarker(m); }}
                  >
                    <Pencil className="h-4 w-4 text-text-muted hover:text-text-main" />
                  </button>
                  {m.id && (
                    <button
                      type="button"
                      className="shrink-0 opacity-0 group-hover:opacity-100 transition-opacity"
                      onClick={(e) => { e.stopPropagation(); setDeleteConfirm({ type: 'marker', id: m.id! }); }}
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

      </div>

      {/* Template Edit Modal */}
      <Modal open={!!editTemplate} onClose={() => setEditTemplate(null)} maxWidth="max-w-5xl">
        {editTemplate && (
          <>
            <div className="flex items-center justify-between px-6 py-4 border-b border-border-base bg-surface-subtle shrink-0">
              <h3 className="text-lg font-bold text-text-main">
                {editTemplate.id ? 'Editar plantilla' : 'Nueva plantilla personal'}
              </h3>
              <button type="button" onClick={() => setEditTemplate(null)} className="p-1 rounded-lg hover:bg-surface-hover transition-colors">
                <X className="h-5 w-5 text-text-muted" />
              </button>
            </div>
            <div className="p-6 overflow-y-auto flex-1 min-h-0 space-y-5">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div>
                  <label className={labelClass}>Nombre</label>
                  <input type="text" value={editTemplate.name} onChange={e => setEditTemplate({ ...editTemplate, name: e.target.value })} className={inputClass} required />
                </div>
                <div>
                  <label className={labelClass}>Descripción</label>
                  <input type="text" value={editTemplate.description} onChange={e => setEditTemplate({ ...editTemplate, description: e.target.value })} className={inputClass} />
                </div>
                <div className="md:col-span-2">
                  <label className={labelClass}>Asunto</label>
                  <input type="text" value={editTemplate.subject} onChange={e => setEditTemplate({ ...editTemplate, subject: e.target.value })} className={inputClass} />
                </div>
              </div>

              {editTemplate.tipo !== 'sistema' && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div>
                  <label className={labelClass}>Icono</label>
                  <div className="flex items-center gap-2 px-4 py-3 rounded-xl border border-border-base bg-surface-subtle/50">
                    <div className="h-9 w-9 rounded-lg flex items-center justify-center" style={{ backgroundColor: editTemplate.color + '20', color: editTemplate.color }}>
                      <PencilRuler className="h-5 w-5" />
                    </div>
                    <span className="text-xs text-text-muted">Personalizada</span>
                  </div>
                </div>
                <div>
                  <label className={labelClass}>Color</label>
                  <div className="flex items-center gap-3">
                    <input
                      type="color"
                      value={editTemplate.color?.startsWith('#') ? editTemplate.color : '#3B82F6'}
                      onChange={e => setEditTemplate({ ...editTemplate, color: e.target.value })}
                      className="h-10 w-14 rounded-lg border border-border-base cursor-pointer bg-surface-card p-0.5"
                    />
                    <span className="text-xs text-text-muted">{editTemplate.color?.startsWith('#') ? editTemplate.color : 'Personalizado'}</span>
                  </div>
                </div>
              </div>
              )}

              {editTemplate.tipo !== 'sistema' && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div>
                  <CustomSelect
                    label="Destinatario por defecto"
                    options={[
                      { id: 'to', label: 'Para' },
                      { id: 'cc', label: 'CC' },
                      { id: 'bcc', label: 'CCO' },
                    ]}
                    value={editTemplate.recipientTarget}
                    onChange={v => setEditTemplate({ ...editTemplate, recipientTarget: v as string })}
                  />
                </div>
                <div>
                  <CustomSelect
                    label="Ámbito"
                    options={[
                      { id: 'empresa', label: 'Empresa' },
                      { id: 'relaciones', label: 'Relaciones' },
                      { id: 'alumno', label: 'Alumno' },
                      { id: 'convenio', label: 'Convenio' },
                    ]}
                    value={editTemplate.place}
                    onChange={v => setEditTemplate({ ...editTemplate, place: v as string })}
                  />
                </div>
              </div>
              )}

              <div>
                <label className={labelClass}>Cuerpo</label>
                <div className="border border-border-base rounded-lg overflow-hidden editor-body">
                  <style>{`.editor-body .ProseMirror p { margin-bottom: 1.25em; } .editor-body .ProseMirror ul { margin-bottom: 1.25em; }`}</style>
                  <EditorContext.Provider value={{ editor: templateEditor }}>
                    <Toolbar variant="fixed">
                      <ToolbarGroup>
                        <UndoRedoButton action="undo" />
                        <UndoRedoButton action="redo" />
                      </ToolbarGroup>
                      <ToolbarSeparator />
                      <ToolbarGroup>
                        <HeadingDropdownMenu modal={false} levels={[1, 2, 3]} />
                        <ListDropdownMenu modal={false} types={['bulletList', 'orderedList', 'taskList']} />
                        <BlockquoteButton />
                        <HorizontalRuleButton editor={templateEditor} />
                        <CodeBlockButton />
                        <TableDropdownMenu editor={templateEditor} />
                      </ToolbarGroup>
                      <ToolbarSeparator />
                      <ToolbarGroup>
                        <MarkButton type="bold" />
                        <MarkButton type="italic" />
                        <MarkButton type="underline" />
                        <MarkButton type="strike" />
                        <MarkButton type="code" />
                        <TextColorPopover />
                        <FontSizeDropdown modal={false} />
                        <ClearFormattingButton editor={templateEditor} />
                        <ColorHighlightPopover />
                        <LinkPopover />
                      </ToolbarGroup>
                      <ToolbarSeparator />
                      <ToolbarGroup>
                        <MarkButton type="superscript" />
                        <MarkButton type="subscript" />
                      </ToolbarGroup>
                      <ToolbarSeparator />
                      <ToolbarGroup>
                        <TextAlignButton align="left" />
                        <TextAlignButton align="center" />
                        <TextAlignButton align="right" />
                        <TextAlignButton align="justify" />
                      </ToolbarGroup>
                      <ToolbarSeparator />
                      <ToolbarGroup>
                        <ImageInsertButton editor={templateEditor} />
                        <EmojiPicker editor={templateEditor} />
                      </ToolbarGroup>
                    </Toolbar>
                      <EditorContent editor={templateEditor} />
                      <div className="flex justify-end px-3 py-1.5 text-[11px] text-text-muted border-t border-border-base">
                        <WordCharacterCount editor={templateEditor} />
                      </div>
                  </EditorContext.Provider>
                </div>
                {(() => {
                  const place = editTemplate?.place || 'empresa';
                  // La lista sale del catálogo del motor, no de una copia
                  // escrita aquí. La copia era el problema: ofrecía marcadores
                  // que ningún ámbito resolvía, y quien lo acababa de leer era
                  // el profesor, a quien se lo mandaban en crudo a la empresa.
                  const delSistema = marcadoresDeAmbito(place);
                  return (
                    <div className="mt-2">
                      <p className="text-[10px] text-text-muted font-semibold uppercase tracking-wider mb-1.5">
                        Marcadores disponibles
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {delSistema.map(m => (
                          <code
                            key={m.clave}
                            title={m.etiqueta}
                            className={`text-[10px] px-1.5 py-0.5 rounded cursor-pointer ${
                              m.porDestinatario
                                ? 'bg-primary-light text-primary hover:bg-primary-light/70'
                                : 'bg-surface-hover text-text-muted hover:bg-surface-subtle'
                            }`}
                            onClick={() => templateEditor?.chain().focus().insertContent(textoMarcador(m)).run()}
                          >
                            {textoMarcador(m)}
                          </code>
                        ))}
                        {/* Los personalizados van aparte porque no son del
                            catálogo: los crea el profesor y valen en cualquier
                            plantilla. Antes esta lista no estaba y había que
                            acordarse del nombre de memoria. */}
                        {marcadores.map(m => (
                          <code
                            key={`per_${m.id ?? m.nombre}`}
                            title={m.descripcion || 'Marcador personalizado'}
                            className="text-[10px] px-1.5 py-0.5 rounded cursor-pointer bg-success-soft text-success hover:bg-success-soft/70"
                            onClick={() => templateEditor?.chain().focus().insertContent(`{{per_${m.nombre}}}`).run()}
                          >
                            {`{{per_${m.nombre}}}`}
                          </code>
                        ))}
                      </div>
                      {/* Lo que se ha escrito y ese ámbito no puede resolver. Casi
                          siempre es una errata, y sin este aviso se descubre al
                          abrir el correo ya enviado. El asunto se revisa con el
                          mismo criterio: un `{{...}}` sin resolver en la línea
                          de arriba canta más que en el cuerpo. */}
                      {(() => {
                        const ajenos = [
                          ...marcadoresAjenos(editTemplate?.body || '', place),
                          ...marcadoresAjenos(editTemplate?.subject || '', place),
                        ];
                        if (ajenos.length === 0) return null;
                        return (
                          <p className="mt-1.5 text-[10px] text-warning-strong bg-warning-soft border border-warning/20 rounded px-2 py-1">
                            No se van a sustituir:{' '}
                            {ajenos.map(m => (
                              <code key={m} className="font-mono">{m}</code>
                            ))}
                          </p>
                        );
                      })()}
                    </div>
                  );
                })()}
              </div>
            </div>
            <div className="flex items-center justify-between px-6 py-4 border-t border-border-base bg-surface-subtle shrink-0">
              <div>
                {editTemplate.id && editTemplate.tipo !== 'sistema' && (
                  <button
                    type="button"
                    onClick={() => { setEditTemplate(null); setDeleteConfirm({ type: 'template', id: editTemplate.id! }); }}
                    className="flex items-center gap-2 px-4 py-2 text-sm font-semibold text-danger hover:bg-danger-soft rounded-xl transition-colors"
                  >
                    <Trash2 className="h-4 w-4" />
                    Eliminar
                  </button>
                )}
              </div>
              <div className="flex items-center gap-3">
                <button type="button" onClick={() => setEditTemplate(null)} className="px-4 py-2 text-sm font-semibold text-text-muted hover:bg-surface-hover rounded-xl transition-colors">
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleSaveTemplate}
                  disabled={savingTemplate || !editTemplate.name}
                  className="flex items-center gap-2 px-6 py-2.5 bg-primary text-white text-sm font-semibold rounded-xl hover:bg-primary/90 disabled:opacity-50 transition-colors"
                >
                  {savingTemplate ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                  {savingTemplate ? 'Guardando...' : 'Guardar'}
                </button>
              </div>
            </div>
          </>
        )}
      </Modal>

      {/* Marker Edit Modal */}
      <Modal open={!!editMarker} onClose={() => setEditMarker(null)} maxWidth="max-w-3xl">
        {editMarker && (
          <>
            <div className="flex items-center justify-between px-6 py-4 border-b border-border-base bg-surface-subtle shrink-0">
              <h3 className="text-lg font-bold text-text-main">
                {editMarker.id ? 'Editar marcador personalizado' : 'Nuevo marcador personalizado'}
              </h3>
              <button type="button" onClick={() => setEditMarker(null)} className="p-1 rounded-lg hover:bg-surface-hover transition-colors">
                <X className="h-5 w-5 text-text-muted" />
              </button>
            </div>
            <div className="p-6 overflow-y-auto flex-1 min-h-0 space-y-5">
              <div>
                <label className={labelClass}>Nombre del marcador</label>
                <div className="flex items-center gap-2">
                  <code className="text-xs text-primary bg-primary-light px-1.5 py-1 rounded">{'{{per_'}</code>
                  <input
                    type="text"
                    value={editMarker.nombre}
                    onChange={e => setEditMarker({ ...editMarker, nombre: e.target.value })}
                    className={inputClass}
                    placeholder="ej: nombre_centro"
                    required
                  />
                  <code className="text-xs text-primary bg-primary-light px-1.5 py-1 rounded">{'}}'}</code>
                </div>
              </div>
              <div>
                <label className={labelClass}>Valor (HTML)</label>
                <div className="border border-border-base rounded-lg overflow-hidden editor-body">
                  <style>{`.editor-body .ProseMirror p { margin-bottom: 1.25em; } .editor-body .ProseMirror ul { margin-bottom: 1.25em; }`}</style>
                  <EditorContext.Provider value={{ editor: markerEditor }}>
                    <Toolbar variant="fixed">
                      <ToolbarGroup>
                        <UndoRedoButton action="undo" />
                        <UndoRedoButton action="redo" />
                      </ToolbarGroup>
                      <ToolbarSeparator />
                      <ToolbarGroup>
                        <HeadingDropdownMenu modal={false} levels={[1, 2, 3]} />
                        <ListDropdownMenu modal={false} types={['bulletList', 'orderedList', 'taskList']} />
                        <BlockquoteButton />
                        <HorizontalRuleButton editor={markerEditor} />
                        <CodeBlockButton />
                        <TableDropdownMenu editor={markerEditor} />
                      </ToolbarGroup>
                      <ToolbarSeparator />
                      <ToolbarGroup>
                        <MarkButton type="bold" />
                        <MarkButton type="italic" />
                        <MarkButton type="underline" />
                        <MarkButton type="strike" />
                        <MarkButton type="code" />
                        <TextColorPopover />
                        <FontSizeDropdown modal={false} />
                        <ClearFormattingButton editor={markerEditor} />
                        <ColorHighlightPopover />
                        <LinkPopover />
                      </ToolbarGroup>
                      <ToolbarSeparator />
                      <ToolbarGroup>
                        <MarkButton type="superscript" />
                        <MarkButton type="subscript" />
                      </ToolbarGroup>
                      <ToolbarSeparator />
                      <ToolbarGroup>
                        <TextAlignButton align="left" />
                        <TextAlignButton align="center" />
                        <TextAlignButton align="right" />
                        <TextAlignButton align="justify" />
                      </ToolbarGroup>
                      <ToolbarSeparator />
                      <ToolbarGroup>
                        <ImageInsertButton editor={markerEditor} />
                        <EmojiPicker editor={markerEditor} />
                      </ToolbarGroup>
                    </Toolbar>
                    <EditorContent editor={markerEditor} />
                    <div className="flex justify-end px-3 py-1.5 text-[11px] text-text-muted border-t border-border-base">
                      <WordCharacterCount editor={markerEditor} />
                    </div>
                  </EditorContext.Provider>
                </div>
              </div>
              <div>
                <label className={labelClass}>Descripción</label>
                <input
                  type="text"
                  value={editMarker.descripcion}
                  onChange={e => setEditMarker({ ...editMarker, descripcion: e.target.value })}
                  className={inputClass}
                  placeholder="ej: Nombre completo del centro educativo"
                />
              </div>
            </div>
            <div className="flex items-center justify-between px-6 py-4 border-t border-border-base bg-surface-subtle shrink-0">
              <div>
                {editMarker.id && (
                  <button
                    type="button"
                    onClick={() => { setEditMarker(null); setDeleteConfirm({ type: 'marker', id: editMarker.id! }); }}
                    className="flex items-center gap-2 px-4 py-2 text-sm font-semibold text-danger hover:bg-danger-soft rounded-xl transition-colors"
                  >
                    <Trash2 className="h-4 w-4" />
                    Eliminar
                  </button>
                )}
              </div>
              <div className="flex items-center gap-3">
                <button type="button" onClick={() => setEditMarker(null)} className="px-4 py-2 text-sm font-semibold text-text-muted hover:bg-surface-hover rounded-xl transition-colors">
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleSaveMarker}
                  disabled={savingMarker || !editMarker.nombre}
                  className="flex items-center gap-2 px-6 py-2.5 bg-primary text-white text-sm font-semibold rounded-xl hover:bg-primary/90 disabled:opacity-50 transition-colors"
                >
                  {savingMarker ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                  {savingMarker ? 'Guardando...' : 'Guardar'}
                </button>
              </div>
            </div>
          </>
        )}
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
                {deleteConfirm?.type === 'template'
                  ? '¿Estás seguro de que deseas eliminar esta plantilla? Esta acción no se puede deshacer.'
                  : '¿Estás seguro de que deseas eliminar este marcador personalizado? Esta acción no se puede deshacer.'}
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
                if (deleteConfirm.type === 'template') await handleDeleteTemplate(deleteConfirm.id);
                else await handleDeleteMarker(deleteConfirm.id);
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
