import React, {useEffect, useState} from 'react';
import {Building2, ChevronDown, IdCard, Info, Mail, MapPin, Phone, User, UserRound, Users} from 'lucide-react';
import type {Alumno, Empresa, RelacionAlumno, TutorEmpresa} from '../../../types/index.ts';
import {Copiable} from '../../../components/Copiable.tsx';

/** Un dato con su icono; se puede copiar. Si falta, no se muestra. */
function Dato({icono: Icono, texto, titulo}: { icono: React.ElementType; texto?: string | null; titulo: string }) {
  const valor = texto?.trim();
  if (!valor) return null;
  return (
    <span className="inline-flex items-center gap-1 text-[11px] text-text-main min-w-0 max-w-full" title={titulo}>
      <Icono className="h-3 w-3 text-text-muted shrink-0" aria-label={titulo} />
      <Copiable texto={valor} truncar />
    </span>
  );
}

function Bloque({icono: Icono, titulo, children}: { icono: React.ElementType; titulo: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <p className="flex items-center gap-1 text-[9px] font-black text-text-muted uppercase tracking-widest">
        <Icono className="h-3 w-3" /> {titulo}
      </p>
      <div className="divide-y divide-border-base">{children}</div>
    </div>
  );
}

function FichaAlumno({alumno}: { alumno: Alumno }) {
  return (
    <div className="py-1 first:pt-0 last:pb-0 min-w-0">
      <p className="text-xs font-bold text-text-main flex min-w-0 leading-tight">
        <Copiable texto={`${alumno.nombre} ${alumno.apellidos}`.trim()} truncar />
      </p>
      <div className="flex flex-wrap gap-x-2.5 gap-y-0.5">
        <Dato icono={IdCard} titulo="DNI" texto={alumno.dni} />
        <Dato icono={Mail} titulo="Correo EducaMadrid" texto={alumno.emailEduca} />
        <Dato icono={Mail} titulo="Correo personal" texto={alumno.emailPersonal} />
        <Dato icono={Phone} titulo="Teléfono" texto={alumno.tlfn} />
      </div>
    </div>
  );
}

function FichaEmpresa({empresa}: { empresa: Empresa }) {
  const direccion = [empresa.direccion, empresa.ciudad, empresa.provincia]
    .map(v => v?.trim())
    .filter(Boolean)
    .filter((v, i, todos) => todos.indexOf(v) === i)
    .join(', ');
  return (
    <div className="py-1 first:pt-0 last:pb-0 min-w-0">
      <p className="text-xs font-bold text-text-main flex min-w-0 leading-tight">
        <Copiable texto={empresa.nombre} truncar />
      </p>
      <div className="flex flex-wrap gap-x-2.5 gap-y-0.5">
        <Dato icono={IdCard} titulo="CIF" texto={empresa.cif} />
        <Dato icono={MapPin} titulo="Dirección" texto={direccion} />
        <Dato icono={Mail} titulo="Correo" texto={empresa.email} />
        <Dato icono={Phone} titulo="Teléfono" texto={empresa.tlfn} />
        <Dato icono={User} titulo="Persona de contacto" texto={empresa.personaContacto} />
      </div>
    </div>
  );
}

function FichaTutor({tutor}: { tutor: TutorEmpresa }) {
  return (
    <div className="py-1 first:pt-0 last:pb-0 min-w-0">
      <p className="text-xs font-bold text-text-main flex min-w-0 leading-tight">
        <Copiable texto={`${tutor.nombre} ${tutor.apellidos ?? ''}`.trim()} truncar />
      </p>
      <div className="flex flex-wrap gap-x-2.5 gap-y-0.5">
        <Dato icono={IdCard} titulo="DNI/NIF" texto={tutor.nif} />
        <Dato icono={Mail} titulo="Correo" texto={tutor.email} />
        <Dato icono={Phone} titulo="Teléfono" texto={tutor.tlfn} />
      </div>
    </div>
  );
}

/**
 * GF-113: datos de contacto del alumnado, la empresa y el tutor de la
 * relación, para copiarlos sin salir de la pantalla. El tutor se pide aparte:
 * la relación solo trae su id.
 */
export function DatosRelacion({relacion, abierto, onToggle}: {
  relacion: RelacionAlumno;
  abierto: boolean;
  onToggle: () => void;
}) {
  const empresaId = relacion.empresa?.id;
  const [tutor, setTutor] = useState<TutorEmpresa | null>(null);

  useEffect(() => {
    setTutor(null);
    if (!empresaId) return;
    let vigente = true;
    fetch(`/api/empresas/${empresaId}/tutores`)
      .then(res => res.ok ? res.json() : [])
      .then((tutores: TutorEmpresa[]) => {
        if (vigente) setTutor(tutores.find(t => t.id === relacion.tutorEmpresaId) ?? null);
      })
      .catch(() => {});
    return () => { vigente = false; };
  }, [empresaId, relacion.tutorEmpresaId]);

  return (
    <section className="rounded-xl px-3 py-2 space-y-2.5 bg-surface-subtle/50 border border-border-base">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={abierto}
        className="w-full flex items-center justify-between text-left"
      >
        <span className="text-[10px] font-black uppercase tracking-widest flex items-center gap-1.5 text-text-muted">
          <Info className="h-3.5 w-3.5" /> Datos de la relación
        </span>
        <ChevronDown className={`h-3.5 w-3.5 text-text-muted transition-transform ${abierto ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>

      {abierto && (
        <>
          <Bloque icono={Users} titulo={`Alumnado (${relacion.alumnos?.length ?? 0})`}>
            {relacion.alumnos?.length
              ? relacion.alumnos.map(a => <FichaAlumno key={a.id} alumno={a} />)
              : <p className="text-xs text-text-muted italic">Sin alumnos</p>}
          </Bloque>
          <Bloque icono={Building2} titulo="Empresa">
            {relacion.empresa
              ? <FichaEmpresa empresa={relacion.empresa} />
              : <p className="text-xs text-text-muted italic">Sin empresa</p>}
          </Bloque>
          <Bloque icono={UserRound} titulo="Tutor de empresa">
            {tutor
              ? <FichaTutor tutor={tutor} />
              : <p className="text-xs text-text-muted italic">Sin tutor</p>}
          </Bloque>
        </>
      )}
    </section>
  );
}
