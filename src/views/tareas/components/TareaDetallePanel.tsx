import { useEffect, useRef, useState } from 'react';
import { Building2, CalendarClock, CheckCircle2, Clock, Edit2, Mail, MapPin, Phone, RotateCcw, Send, Trash2, User, UserCheck, Users } from 'lucide-react';
import { Title } from '../../../components/Title.tsx';
import { fechaCorta, localISO, tareaVencida, TIPOS_ASIGNADO, type AlumnoTarea, type EmpresaTarea, type TareaDetalle } from '../../../lib/tareas.ts';
import { EtiquetaChip } from './EtiquetaChip.tsx';
import { OrigenBadge, PrioridadBadge } from './PrioridadBadge.tsx';
import { SubtareasLista } from './SubtareasLista.tsx';

interface Props {
  tarea: TareaDetalle;
  onEditar: () => void;
  onCambiarEstado: () => void;
  onBorrar: () => void;
  /** Tras crear, marcar, ordenar o borrar una subtarea. */
  onSubtareasCambiadas: () => void;
}

function Dato({ icono: Icono, children }: { icono: typeof Mail; children: React.ReactNode }) {
  return (
    <p className="flex items-center gap-1.5 text-xs text-text-muted min-w-0">
      <Icono className="h-3.5 w-3.5 shrink-0" />
      <span className="truncate">{children}</span>
    </p>
  );
}

interface Pestana<K extends string> { id: K; etiqueta: string; icono: typeof Users; total: number }

/** Pestanas para no alargar el detalle (GF-79). */
function Pestanas<K extends string>({ pestanas, activa, onCambiar, compacta }: {
  pestanas: Pestana<K>[]; activa: K; onCambiar: (k: K) => void; compacta?: boolean;
}) {
  return (
    <div role="tablist" className={`flex flex-wrap gap-1 ${compacta ? '' : 'border-b border-border-base'}`}>
      {pestanas.map(p => {
        const sel = p.id === activa;
        return (
          <button
            key={p.id}
            role="tab"
            aria-selected={sel}
            onClick={() => onCambiar(p.id)}
            className={compacta
              ? `flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors ${sel ? 'bg-primary-light text-primary' : 'text-text-muted hover:bg-surface-hover hover:text-text-main'}`
              : `flex items-center gap-1.5 px-3 py-2 -mb-px border-b-2 text-xs font-bold uppercase tracking-wider transition-colors ${sel ? 'border-primary text-primary' : 'border-transparent text-text-muted hover:text-text-main'}`}
          >
            <p.icono className="h-3.5 w-3.5" /> {p.etiqueta} ({p.total})
          </button>
        );
      })}
    </div>
  );
}

/** Tarjeta de un alumno con sus datos y las horas de FFE que le faltan. */
function TarjetaAlumno({ alumno: a }: { alumno: AlumnoTarea }) {
  return (
    <div className="rounded-lg border border-border-base p-3 min-w-0">
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm font-bold text-text-main min-w-0 break-words">{a.nombre} {a.apellidos}</p>
        <Title
          text={a.conRelacion
            ? `${a.horasRealizadas} h realizadas de ${a.totalHorasFFE} h`
            : `Sin relación: le quedan las ${a.totalHorasFFE} h`}
          className="shrink-0 flex"
        >
        <span
          className={`shrink-0 flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold ${a.horasPendientes === 0 && a.totalHorasFFE > 0 ? 'bg-success-soft text-success-strong' : 'bg-info-soft text-info-strong'}`}
        >
          <Clock className="h-3 w-3" />
          {a.horasPendientes} h pendientes
        </span>
        </Title>
      </div>
      {a.dni && <p className="text-[11px] text-text-muted">DNI: {a.dni}</p>}
      <div className="mt-1.5 space-y-0.5">
        {a.emailEduca && <Dato icono={Mail}>{a.emailEduca}</Dato>}
        {a.emailPersonal && <Dato icono={Mail}>{a.emailPersonal}</Dato>}
        {a.tlfn && <Dato icono={Phone}>{a.tlfn}</Dato>}
      </div>
    </div>
  );
}

function ListaAlumnos({ alumnos, vacio }: { alumnos: AlumnoTarea[]; vacio: string }) {
  if (alumnos.length === 0) return <p className="text-xs text-text-muted italic">{vacio}</p>;
  return (
    <div className="space-y-2">
      {alumnos.map(a => <TarjetaAlumno key={a.id} alumno={a} />)}
    </div>
  );
}

type PestanaAlumnos = 'asociados' | 'elegidos' | 'aplicados';

/**
 * Alumnos que la empresa ha elegido o que han aplicado a ella, sumando todas
 * las empresas de la tarea. Con más de una empresa se agrupan por empresa
 * para saber de cuál es cada uno.
 */
function AlumnosPorEmpresa({ empresas, campo, vacio }: {
  empresas: EmpresaTarea[]; campo: 'alumnosElegidos' | 'alumnosAplicados'; vacio: string;
}) {
  const conAlumnos = empresas.filter(e => e[campo].length > 0);
  if (conAlumnos.length === 0) return <p className="text-xs text-text-muted italic">{vacio}</p>;
  if (empresas.length === 1) return <ListaAlumnos alumnos={conAlumnos[0][campo]} vacio={vacio} />;
  return (
    <div className="space-y-4">
      {conAlumnos.map(e => (
        <div key={e.id} className="space-y-2">
          <p className="flex items-center gap-1.5 text-xs font-bold text-text-muted">
            <Building2 className="h-3.5 w-3.5" /> {e.nombre}
          </p>
          <ListaAlumnos alumnos={e[campo]} vacio={vacio} />
        </div>
      ))}
    </div>
  );
}

/** Alumnos que suma una lista por empresa, sin repetir los que están en varias. */
function totalUnicos(empresas: EmpresaTarea[], campo: 'alumnosElegidos' | 'alumnosAplicados'): number {
  return new Set(empresas.flatMap(e => e[campo].map(a => a.id))).size;
}

/**
 * GF-90: con empresas, la pestaña Alumnos se divide en los asociados a la
 * tarea, los elegidos por la empresa y los que han aplicado. Se abre la primera
 * que tenga alguien, en ese orden.
 */
function pestanaAlumnosInicial(tarea: TareaDetalle): PestanaAlumnos {
  if (tarea.alumnos.length > 0) return 'asociados';
  if (totalUnicos(tarea.empresas, 'alumnosElegidos') > 0) return 'elegidos';
  if (totalUnicos(tarea.empresas, 'alumnosAplicados') > 0) return 'aplicados';
  return 'asociados';
}

function PestanaAlumnosContenido({ tarea }: { tarea: TareaDetalle }) {
  const [pestana, setPestana] = useState<PestanaAlumnos>(() => pestanaAlumnosInicial(tarea));
  useEffect(() => { setPestana(pestanaAlumnosInicial(tarea)); }, [tarea.id]);

  const vacioAsociados = 'Esta tarea no está asociada a ningún alumno.';
  if (tarea.empresas.length === 0) return <ListaAlumnos alumnos={tarea.alumnos} vacio={vacioAsociados} />;

  return (
    <div className="space-y-3">
      <Pestanas<PestanaAlumnos>
        compacta
        activa={pestana}
        onCambiar={setPestana}
        pestanas={[
          { id: 'asociados', etiqueta: 'Asociados', icono: Users, total: tarea.alumnos.length },
          { id: 'elegidos', etiqueta: 'Elegidos por la empresa', icono: UserCheck, total: totalUnicos(tarea.empresas, 'alumnosElegidos') },
          { id: 'aplicados', etiqueta: 'Han aplicado', icono: Send, total: totalUnicos(tarea.empresas, 'alumnosAplicados') },
        ]}
      />
      <div role="tabpanel">
        {pestana === 'asociados' && <ListaAlumnos alumnos={tarea.alumnos} vacio={vacioAsociados} />}
        {pestana === 'elegidos' && <AlumnosPorEmpresa empresas={tarea.empresas} campo="alumnosElegidos" vacio="La empresa no ha elegido a ningún alumno." />}
        {pestana === 'aplicados' && <AlumnosPorEmpresa empresas={tarea.empresas} campo="alumnosAplicados" vacio="Ningún alumno ha aplicado a la empresa." />}
      </div>
    </div>
  );
}

function TarjetaEmpresa({ empresa }: { empresa: EmpresaTarea }) {
  return (
    <div className="rounded-lg border border-border-base p-3 space-y-3">
      <div className="min-w-0">
        <p className="text-[15px] font-bold text-text-main break-words">{empresa.nombre}</p>
        {empresa.cif && <p className="text-[11px] text-text-muted">CIF: {empresa.cif}</p>}
        <div className="mt-1.5 grid grid-cols-1 sm:grid-cols-2 gap-x-3 gap-y-0.5">
          {empresa.personaContacto && <Dato icono={User}>{empresa.personaContacto}</Dato>}
          {empresa.email && <Dato icono={Mail}>{empresa.email}</Dato>}
          {empresa.tlfn && <Dato icono={Phone}>{empresa.tlfn}</Dato>}
          {(empresa.direccion || empresa.ciudad) && <Dato icono={MapPin}>{[empresa.direccion, empresa.ciudad].filter(Boolean).join(', ')}</Dato>}
        </div>
        {empresa.comentarios && <p className="text-xs text-text-muted mt-1.5 whitespace-pre-line">{empresa.comentarios}</p>}
      </div>

      {/* GF-90: los alumnos elegidos y los que han aplicado están en la pestaña Alumnos. */}
      <div>
        <p className="flex items-center gap-1.5 text-[11px] font-bold text-text-muted mb-1.5">
          <User className="h-3.5 w-3.5" /> Tutores ({empresa.tutores.length})
        </p>
        {empresa.tutores.length === 0
          ? <p className="text-xs text-text-muted italic">Sin tutores</p>
          : (
            <ul className="space-y-1">
              {empresa.tutores.map(t => (
                <li key={t.id} className="text-xs">
                  <span className="font-semibold text-text-main">{t.nombre} {t.apellidos}</span>
                  <span className="text-text-muted">{[t.email, t.tlfn].filter(Boolean).map(v => ` · ${v}`).join('')}</span>
                </li>
              ))}
            </ul>
          )}
      </div>
    </div>
  );
}

type PestanaDetalle = 'alumnos' | 'empresas';

/** Detalle de una tarea: sus datos y la informacion de lo que tiene asociado. */
export function TareaDetallePanel({ tarea, onEditar, onCambiarEstado, onBorrar, onSubtareasCambiadas }: Props) {
  const realizada = tarea.estado === 'REALIZADA';
  const vencida = tareaVencida(tarea);
  const hoy = tarea.fechaVencimiento === localISO();
  const pasada = !!tarea.fechaVencimiento && tarea.fechaVencimiento < localISO();

  // Se abre la pestana que tenga algo; al cambiar de tarea se vuelve a elegir.
  // GF-90: la pestaña Alumnos cuenta también a los elegidos y a los que han
  // aplicado a las empresas de la tarea, cada alumno una sola vez.
  const totalAlumnos = new Set([
    ...tarea.alumnos.map(a => a.id),
    ...tarea.empresas.flatMap(e => [...e.alumnosElegidos, ...e.alumnosAplicados].map(a => a.id)),
  ]).size;
  const inicial: PestanaDetalle = totalAlumnos === 0 && tarea.empresas.length > 0 ? 'empresas' : 'alumnos';
  const [pestana, setPestana] = useState<PestanaDetalle>(inicial);
  const contenedor = useRef<HTMLDivElement>(null);
  useEffect(() => {
    setPestana(inicial);
    contenedor.current?.scrollTo({ top: 0 });
  }, [tarea.id]);

  const sinAsociaciones = tarea.alumnos.length === 0 && tarea.empresas.length === 0;

  // GF-85: todo el detalle desplaza dentro de la altura maxima del panel. Antes
  // solo lo hacia la lista de alumnos y empresas, que con una descripcion larga
  // y varias subtareas se quedaba sin sitio y el resto se cortaba.
  return (
    <div ref={contenedor} className="flex flex-col flex-1 min-h-0 overflow-y-auto overscroll-contain">
      <div className="p-5 border-b border-border-base space-y-3">
        <div className="flex items-start justify-between gap-3">
          <h3 className={`text-lg font-bold text-text-main break-words ${realizada ? 'line-through decoration-text-muted/60' : ''}`}>{tarea.titulo}</h3>
          <div className="shrink-0 flex items-center gap-1.5">
            <PrioridadBadge prioridad={tarea.prioridad} dinamica={tarea.prioridadDinamica} larga />
            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${realizada ? 'bg-success-soft text-success-strong' : 'bg-warning-soft text-warning-strong'}`}>
              {realizada ? 'Realizada' : 'Pendiente'}
            </span>
          </div>
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
          <span className={`flex items-center gap-1 ${vencida ? 'text-danger font-semibold' : 'text-text-muted'}`}>
            <CalendarClock className="h-3.5 w-3.5" />
            {tarea.fechaVencimiento
              ? `${hoy ? 'Vence hoy' : pasada ? 'Venció el' : 'Vence el'}${hoy ? '' : ` ${fechaCorta(tarea.fechaVencimiento)}`}`
              : 'Sin fecha de vencimiento'}
          </span>
          <OrigenBadge origen={tarea.origenTipo} />
          {realizada && tarea.fechaRealizada && (
            <span className="flex items-center gap-1 text-text-muted">
              <CheckCircle2 className="h-3.5 w-3.5" /> Realizada el {fechaCorta(tarea.fechaRealizada.slice(0, 10))}
            </span>
          )}
        </div>
        {tarea.descripcion
          ? <p className="text-sm text-text-main whitespace-pre-line">{tarea.descripcion}</p>
          : <p className="text-sm text-text-muted italic">Sin descripción</p>}

        {(tarea.etiquetas ?? []).length > 0 && (
          <div className="flex flex-wrap gap-1">
            {tarea.etiquetas.map(e => <EtiquetaChip key={e.id} etiqueta={e} />)}
          </div>
        )}
        <div>
          <p className="text-[11px] font-bold text-text-muted uppercase mb-1 flex items-center gap-1">
            <UserCheck className="h-3.5 w-3.5" /> Asignada a
          </p>
          <div className="flex flex-wrap gap-1.5">
            {(tarea.asignados ?? []).length === 0 && <span className="text-xs text-text-muted italic">Sin asignar</span>}
            {(tarea.asignados ?? []).map(a => (
              <span key={`${a.tipo}:${a.refId}`} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-surface-hover text-xs text-text-main max-w-full">
                <span className="truncate">{a.nombre}</span>
                <span className="text-[10px] text-text-muted shrink-0">· {TIPOS_ASIGNADO[a.tipo]}</span>
              </span>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap gap-2 pt-1">
          <button
            onClick={onCambiarEstado}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-bold uppercase tracking-wider transition-colors ${realizada ? 'bg-surface-hover text-text-main hover:bg-surface-strong' : 'bg-success text-white hover:bg-success/90'}`}
          >
            {realizada ? <><RotateCcw className="h-3.5 w-3.5" /> Volver a pendiente</> : <><CheckCircle2 className="h-3.5 w-3.5" /> Marcar realizada</>}
          </button>
          {!realizada && (
            <button onClick={onEditar} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-bold uppercase tracking-wider bg-primary-light text-primary hover:bg-primary/15 transition-colors">
              <Edit2 className="h-3.5 w-3.5" /> Editar
            </button>
          )}
          <button onClick={onBorrar} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-bold uppercase tracking-wider text-danger hover:bg-danger-soft transition-colors ml-auto">
            <Trash2 className="h-3.5 w-3.5" /> Eliminar
          </button>
        </div>
        {realizada && <p className="text-[11px] text-text-muted">Una tarea realizada no se puede editar. Vuelve a ponerla como pendiente para cambiarla.</p>}
      </div>

      <div className="p-5 border-b border-border-base">
        <SubtareasLista tareaId={tarea.id!} subtareas={tarea.subtareas ?? []} soloLectura={realizada} onCambio={onSubtareasCambiadas} />
      </div>

      {sinAsociaciones ? (
        <p className="p-5 text-sm text-text-muted italic">Esta tarea no está asociada a ningún alumno ni empresa.</p>
      ) : (
        <>
          <div className="px-5 pt-3 sticky top-0 z-10 bg-surface-card">
            <Pestanas<PestanaDetalle>
              activa={pestana}
              onCambiar={setPestana}
              pestanas={[
                { id: 'alumnos', etiqueta: 'Alumnos', icono: Users, total: totalAlumnos },
                { id: 'empresas', etiqueta: 'Empresas', icono: Building2, total: tarea.empresas.length },
              ]}
            />
          </div>
          <div role="tabpanel" className="p-5">
            {pestana === 'alumnos'
              ? <PestanaAlumnosContenido tarea={tarea} />
              : tarea.empresas.length === 0
                ? <p className="text-xs text-text-muted italic">Esta tarea no está asociada a ninguna empresa.</p>
                : (
                  <div className="space-y-3">
                    {tarea.empresas.map(e => <TarjetaEmpresa key={e.id} empresa={e} />)}
                  </div>
                )}
          </div>
        </>
      )}
    </div>
  );
}
