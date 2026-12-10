import { useEffect, useState } from 'react';
import { Building2, Check, Edit2, GraduationCap, Loader2, User, UserCheck, X } from 'lucide-react';
import { Title } from '../../../components/Title.tsx';
import { asignacionesRapidas, asignadoDeClave, claveAsignado, TIPOS_ASIGNADO, type Asignado, type AsignadoResumen, type DestinoRapido, type TareaDetalle } from '../../../lib/tareas.ts';
import { SelectorMultiple, type OpcionSelector } from './SelectorMultiple.tsx';

type Candidato = AsignadoResumen & { detalle?: string };

const ICONO_RAPIDO: Record<DestinoRapido, typeof User> = { profesor: User, empresa: Building2, alumnos: GraduationCap };

interface Props {
  tarea: TareaDetalle;
  /** Tras guardar: hay que recargar la tarea y el listado. */
  onCambiados: () => void;
}

/**
 * «Asignada a» en el detalle de la tarea (GF-96). En las pendientes se cambia
 * aqui mismo, sin abrir el formulario de edicion.
 */
export function AsignadosTarea({ tarea, onCambiados }: Props) {
  const asignados = tarea.asignados ?? [];
  const editable = tarea.estado === 'PENDIENTE';
  const [editando, setEditando] = useState(false);
  const [seleccion, setSeleccion] = useState<string[]>([]);
  const [candidatos, setCandidatos] = useState<Candidato[] | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');
  const [rapida, setRapida] = useState<DestinoRapido | null>(null);

  // Al cambiar de tarea se cierra la edicion.
  useEffect(() => { setEditando(false); setError(''); }, [tarea.id]);

  const abrir = () => {
    setSeleccion(asignados.map(claveAsignado));
    setCandidatos(null);
    setError('');
    setEditando(true);
    const alumnoIds = tarea.alumnos.map(a => a.id).join(',');
    const empresaIds = tarea.empresas.map(e => e.id).join(',');
    fetch(`/api/tareas/asignables?alumnoIds=${alumnoIds}&empresaIds=${empresaIds}`)
      .then(r => (r.ok ? r.json() : []))
      .then(setCandidatos)
      .catch(() => setCandidatos([]));
  };

  /** Guarda la asignacion; devuelve si ha ido bien. */
  const enviar = async (nuevos: Asignado[]): Promise<boolean> => {
    setError('');
    try {
      const res = await fetch(`/api/tareas/${tarea.id}/asignados`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ asignados: nuevos }),
      });
      if (!res.ok) {
        const { error: msg } = await res.json().catch(() => ({ error: 'No se pudo guardar.' }));
        setError(msg);
        return false;
      }
      onCambiados();
      return true;
    } catch {
      setError('Error de conexión.');
      return false;
    }
  };

  const guardar = async () => {
    setGuardando(true);
    if (await enviar(seleccion.map(asignadoDeClave))) setEditando(false);
    setGuardando(false);
  };

  // GF-100: asignacion rapida con un clic.
  const asignarRapido = async (destino: DestinoRapido, nuevos: Asignado[]) => {
    setRapida(destino);
    await enviar(nuevos);
    setRapida(null);
  };
  const rapidas = editable ? asignacionesRapidas(tarea) : [];

  const opciones: OpcionSelector<string>[] = (candidatos ?? []).map(c => ({
    id: claveAsignado(c),
    etiqueta: c.nombre,
    detalle: [TIPOS_ASIGNADO[c.tipo], c.detalle].filter(Boolean).join(' · '),
  }));

  if (editando) {
    return (
      <div className="rounded-lg border border-primary/30 bg-primary-light/10 p-3 space-y-2">
        <SelectorMultiple<string>
          titulo="Asignada a"
          opciones={opciones}
          seleccion={seleccion}
          onChange={setSeleccion}
          vacio={candidatos === null ? 'Cargando...' : 'No hay a quién asignarla'}
          ayuda="Si no eliges a nadie, queda sin asignar."
        />
        {error && <p className="text-xs font-medium text-danger">{error}</p>}
        <div className="flex gap-2">
          <button
            type="button"
            onClick={guardar}
            disabled={guardando || candidatos === null}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary text-white text-[11px] font-bold uppercase tracking-wider hover:bg-primary/90 disabled:opacity-50 transition-colors"
          >
            {guardando ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />} Guardar
          </button>
          <button
            type="button"
            onClick={() => setEditando(false)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-bold uppercase tracking-wider text-text-muted hover:bg-surface-hover transition-colors"
          >
            <X className="h-3.5 w-3.5" /> Cancelar
          </button>
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="flex items-center gap-1 mb-1">
        <p className="text-[11px] font-bold text-text-muted uppercase flex items-center gap-1">
          <UserCheck className="h-3.5 w-3.5" /> Asignada a
        </p>
        {editable && (
          <Title text="Cambiar a quién está asignada">
            <button type="button" onClick={abrir} className="p-1 rounded-md text-text-muted hover:text-primary hover:bg-surface-hover transition-colors" aria-label="Cambiar asignación">
              <Edit2 className="h-3.5 w-3.5" />
            </button>
          </Title>
        )}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {asignados.length === 0 && <span className="text-xs text-text-muted italic">Sin asignar</span>}
        {asignados.map(a => (
          <span key={claveAsignado(a)} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-surface-hover text-xs text-text-main max-w-full">
            <span className="truncate">{a.nombre}</span>
            <span className="text-[10px] text-text-muted shrink-0">· {TIPOS_ASIGNADO[a.tipo]}</span>
          </span>
        ))}
      </div>
      {rapidas.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1.5">
          {rapidas.map(r => {
            const Icono = ICONO_RAPIDO[r.destino];
            return (
              <button
                key={r.destino}
                type="button"
                onClick={() => asignarRapido(r.destino, r.asignados)}
                disabled={rapida !== null}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline disabled:opacity-50 disabled:no-underline"
              >
                {rapida === r.destino ? <Loader2 className="h-3 w-3 animate-spin" /> : <Icono className="h-3 w-3" />}
                {r.etiqueta}
              </button>
            );
          })}
        </div>
      )}
      {error && <p className="text-xs font-medium text-danger mt-1">{error}</p>}
    </div>
  );
}
