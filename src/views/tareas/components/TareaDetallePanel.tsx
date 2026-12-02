import { Building2, CalendarClock, CheckCircle2, Clock, Edit2, Mail, MapPin, Phone, RotateCcw, Trash2, User, UserCheck, Users } from 'lucide-react';
import { fechaCorta, localISO, tareaVencida, type AsociadoResumen, type EmpresaTarea, type TareaDetalle } from '../../../lib/tareas.ts';

interface Props {
  tarea: TareaDetalle;
  onEditar: () => void;
  onCambiarEstado: () => void;
  onBorrar: () => void;
}

const seccionCls = 'text-[10px] font-bold uppercase tracking-wider text-text-muted mb-2 flex items-center gap-1.5';

function Dato({ icono: Icono, children }: { icono: typeof Mail; children: React.ReactNode }) {
  return (
    <p className="flex items-center gap-1.5 text-[11px] text-text-muted min-w-0">
      <Icono className="h-3 w-3 shrink-0" />
      <span className="truncate">{children}</span>
    </p>
  );
}

function ListaAlumnos({ titulo, alumnos, icono: Icono }: { titulo: string; alumnos: AsociadoResumen[]; icono: typeof Users }) {
  return (
    <div>
      <p className="text-[10px] font-bold text-text-muted uppercase mb-1 flex items-center gap-1">
        <Icono className="h-3 w-3" /> {titulo} ({alumnos.length})
      </p>
      {alumnos.length === 0
        ? <p className="text-[11px] text-text-muted italic">Ninguno</p>
        : (
          <div className="flex flex-wrap gap-1">
            {alumnos.map(a => (
              <span key={a.id} className="px-2 py-0.5 rounded-full bg-surface-hover text-[10px] font-semibold text-text-main">{a.nombre}</span>
            ))}
          </div>
        )}
    </div>
  );
}

function TarjetaEmpresa({ empresa }: { empresa: EmpresaTarea }) {
  return (
    <div className="rounded-lg border border-border-base p-3 space-y-3">
      <div className="min-w-0">
        <p className="text-sm font-bold text-text-main truncate">{empresa.nombre}</p>
        {empresa.cif && <p className="text-[10px] text-text-muted">CIF: {empresa.cif}</p>}
        <div className="mt-1.5 grid grid-cols-1 sm:grid-cols-2 gap-x-3 gap-y-0.5">
          {empresa.personaContacto && <Dato icono={User}>{empresa.personaContacto}</Dato>}
          {empresa.email && <Dato icono={Mail}>{empresa.email}</Dato>}
          {empresa.tlfn && <Dato icono={Phone}>{empresa.tlfn}</Dato>}
          {(empresa.direccion || empresa.ciudad) && <Dato icono={MapPin}>{[empresa.direccion, empresa.ciudad].filter(Boolean).join(', ')}</Dato>}
        </div>
        {empresa.comentarios && <p className="text-[11px] text-text-muted mt-1.5 whitespace-pre-line">{empresa.comentarios}</p>}
      </div>

      <div>
        <p className="text-[10px] font-bold text-text-muted uppercase mb-1">Tutores ({empresa.tutores.length})</p>
        {empresa.tutores.length === 0
          ? <p className="text-[11px] text-text-muted italic">Sin tutores</p>
          : (
            <ul className="space-y-1">
              {empresa.tutores.map(t => (
                <li key={t.id} className="text-[11px]">
                  <span className="font-semibold text-text-main">{t.nombre} {t.apellidos}</span>
                  <span className="text-text-muted">{[t.email, t.tlfn].filter(Boolean).map(v => ` · ${v}`).join('')}</span>
                </li>
              ))}
            </ul>
          )}
      </div>

      <ListaAlumnos titulo="Alumnos que han aplicado" alumnos={empresa.alumnosAplicados} icono={Users} />
      <ListaAlumnos titulo="Alumnos elegidos por la empresa" alumnos={empresa.alumnosElegidos} icono={UserCheck} />
    </div>
  );
}

/** Detalle de una tarea: sus datos y la informacion de lo que tiene asociado. */
export function TareaDetallePanel({ tarea, onEditar, onCambiarEstado, onBorrar }: Props) {
  const realizada = tarea.estado === 'REALIZADA';
  const vencida = tareaVencida(tarea);
  const hoy = tarea.fechaVencimiento === localISO();
  const pasada = !!tarea.fechaVencimiento && tarea.fechaVencimiento < localISO();

  return (
    <div className="flex flex-col min-h-0">
      <div className="p-5 border-b border-border-base space-y-3">
        <div className="flex items-start justify-between gap-3">
          <h3 className={`text-base font-bold text-text-main break-words ${realizada ? 'line-through decoration-text-muted/60' : ''}`}>{tarea.titulo}</h3>
          <span className={`shrink-0 px-2 py-0.5 rounded-full text-[9px] font-bold uppercase ${realizada ? 'bg-success-soft text-success-strong' : 'bg-warning-soft text-warning-strong'}`}>
            {realizada ? 'Realizada' : 'Pendiente'}
          </span>
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px]">
          <span className={`flex items-center gap-1 ${vencida ? 'text-danger font-semibold' : 'text-text-muted'}`}>
            <CalendarClock className="h-3.5 w-3.5" />
            {tarea.fechaVencimiento
              ? `${hoy ? 'Vence hoy' : pasada ? 'Venció el' : 'Vence el'}${hoy ? '' : ` ${fechaCorta(tarea.fechaVencimiento)}`}`
              : 'Sin fecha de vencimiento'}
          </span>
          {realizada && tarea.fechaRealizada && (
            <span className="flex items-center gap-1 text-text-muted">
              <CheckCircle2 className="h-3.5 w-3.5" /> Realizada el {fechaCorta(tarea.fechaRealizada.slice(0, 10))}
            </span>
          )}
        </div>
        {tarea.descripcion
          ? <p className="text-xs text-text-main whitespace-pre-line">{tarea.descripcion}</p>
          : <p className="text-xs text-text-muted italic">Sin descripción</p>}

        <div className="flex flex-wrap gap-2 pt-1">
          <button
            onClick={onCambiarEstado}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wider transition-colors ${realizada ? 'bg-surface-hover text-text-main hover:bg-surface-strong' : 'bg-success text-white hover:bg-success/90'}`}
          >
            {realizada ? <><RotateCcw className="h-3.5 w-3.5" /> Volver a pendiente</> : <><CheckCircle2 className="h-3.5 w-3.5" /> Marcar realizada</>}
          </button>
          {!realizada && (
            <button onClick={onEditar} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wider bg-primary-light text-primary hover:bg-primary/15 transition-colors">
              <Edit2 className="h-3.5 w-3.5" /> Editar
            </button>
          )}
          <button onClick={onBorrar} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wider text-danger hover:bg-danger-soft transition-colors ml-auto">
            <Trash2 className="h-3.5 w-3.5" /> Eliminar
          </button>
        </div>
        {realizada && <p className="text-[10px] text-text-muted">Una tarea realizada no se puede editar. Vuelve a ponerla como pendiente para cambiarla.</p>}
      </div>

      <div className="p-5 space-y-5 overflow-y-auto">
        {tarea.alumnos.length === 0 && tarea.empresas.length === 0 && (
          <p className="text-xs text-text-muted italic">Esta tarea no está asociada a ningún alumno ni empresa.</p>
        )}

        {tarea.alumnos.length > 0 && (
          <section>
            <h4 className={seccionCls}><Users className="h-3.5 w-3.5" /> Alumnos ({tarea.alumnos.length})</h4>
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-2">
              {tarea.alumnos.map(a => (
                <div key={a.id} className="rounded-lg border border-border-base p-3 min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-bold text-text-main truncate">{a.nombre} {a.apellidos}</p>
                    <span
                      title={a.conRelacion
                        ? `${a.horasRealizadas} h realizadas de ${a.totalHorasFFE} h`
                        : `Sin relación: le quedan las ${a.totalHorasFFE} h`}
                      className={`shrink-0 flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${a.horasPendientes === 0 && a.totalHorasFFE > 0 ? 'bg-success-soft text-success-strong' : 'bg-info-soft text-info-strong'}`}
                    >
                      <Clock className="h-3 w-3" />
                      {a.horasPendientes} h pendientes
                    </span>
                  </div>
                  {a.dni && <p className="text-[10px] text-text-muted">DNI: {a.dni}</p>}
                  <div className="mt-1 space-y-0.5">
                    {a.emailEduca && <Dato icono={Mail}>{a.emailEduca}</Dato>}
                    {a.emailPersonal && <Dato icono={Mail}>{a.emailPersonal}</Dato>}
                    {a.tlfn && <Dato icono={Phone}>{a.tlfn}</Dato>}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {tarea.empresas.length > 0 && (
          <section>
            <h4 className={seccionCls}><Building2 className="h-3.5 w-3.5" /> Empresas ({tarea.empresas.length})</h4>
            <div className="space-y-2">
              {tarea.empresas.map(e => <TarjetaEmpresa key={e.id} empresa={e} />)}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
