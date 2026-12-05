import { ArrowLeftRight, ClipboardCheck, FileText, Flag, Handshake, RefreshCw } from 'lucide-react';
import { Title } from '../../../components/Title.tsx';
import { NOMBRE_ORIGEN, PRIORIDADES, type OrigenTarea, type PrioridadTarea } from '../../../lib/tareas.ts';

/** P1 en rojo, P2 en amarillo y P3 en verde (GF-79). */
export const COLOR_PRIORIDAD: Record<PrioridadTarea, string> = {
  P1: 'bg-danger-soft text-danger-strong',
  P2: 'bg-warning-soft text-warning-strong',
  P3: 'bg-success-soft text-success-strong',
};

interface Props {
  prioridad: PrioridadTarea;
  dinamica?: boolean;
  /** Con la etiqueta completa (P1 - Alta) en vez de solo P1. */
  larga?: boolean;
}

export function PrioridadBadge({ prioridad, dinamica, larga }: Props) {
  const p = PRIORIDADES[prioridad] ?? PRIORIDADES.P2;
  return (
    <Title text={`Prioridad ${p.etiqueta}${dinamica ? '\nDinámica: según los días que faltan para el vencimiento' : ''}`} className="shrink-0 inline-flex">
    <span
      className={`shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold ${COLOR_PRIORIDAD[prioridad] ?? COLOR_PRIORIDAD.P2}`}
    >
      {dinamica ? <RefreshCw className="h-3 w-3" /> : <Flag className="h-3 w-3" />}
      {larga ? p.etiqueta : p.corta}
    </span>
    </Title>
  );
}

/** Tarea automatica de un convenio, una relacion, un documento de un alumno (GF-81) o un match (GF-84). */
export function OrigenBadge({ origen }: { origen?: OrigenTarea | null }) {
  if (!origen) return null;
  const Icono = origen === 'convenio' ? FileText
    : origen === 'relacion' ? ArrowLeftRight
    : origen === 'match_convenio' || origen === 'match_relacion' ? Handshake
    : ClipboardCheck;
  const nombre = NOMBRE_ORIGEN[origen] ?? origen;
  const texto = origen === 'match_convenio' || origen === 'match_relacion'
    ? `Tarea automática: alumno y empresa han hecho match.\nAl crear ${origen === 'match_convenio' ? 'el convenio' : 'la relación'} pasa a ser su tarea.`
    : `Tarea automática: se actualiza al cambiar el estado de: ${nombre.toLowerCase()}`;
  return (
    <Title text={texto} className="inline-flex">
    <span
      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-surface-hover text-[11px] font-semibold text-text-muted"
    >
      <Icono className="h-3 w-3" /> Automática · {nombre}
    </span>
    </Title>
  );
}
