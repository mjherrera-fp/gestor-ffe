import React, { useState } from 'react';

import { useIntereses, CVAttachment } from './hooks/useIntereses.ts';
import { AlumnosSidebar }            from './components/AlumnosSidebar.tsx';
import { InteresesGrid }             from './components/InteresesGrid.tsx';
import { SinConvenioModal }          from './components/SinConvenioModal.tsx';
import { EmailModal }                from '../../components/EmailModal.tsx';
import { EmailAttachment }           from '../../types/email.ts';
import { interpolarCuerpo, applyCustomMarkers } from '../../../templates/emails/emailTemplates.ts';
import { useEmailHabilitado } from '../../hooks/useEnvioEmail.ts';

interface Props {
  cursoId: number;
  detalleAcademicoId?: number;
  onCreateRelacion?: (empresaId: number, alumnoIds: number[]) => void;
  /** GF-89: abre el alta de convenio con la empresa ya elegida. */
  onCreateConvenio?: (empresaId: number) => void;
}

export default function InteresesView({ cursoId, detalleAcademicoId, onCreateRelacion, onCreateConvenio }: Props) {
  const emailHabilitado = useEmailHabilitado();
  const ctx = useIntereses(cursoId, detalleAcademicoId);

  // Cuando hay exactamente 1 seleccionado, usamos su info para la cabecera del grid
  const gridAlumno = ctx.selectedAlumnoIds.length === 1
    ? ctx.filteredAlumnos.find(a => a.id === ctx.selectedAlumnoIds[0]) ?? null
    : ctx.selectedAlumno;

  const [profesor, setProfesor] = useState<{ nombre: string; apellidos: string } | null>(null);

  React.useEffect(() => {
    fetch('/api/profesor').then(r => r.ok && r.json()).then(p => {
      if (p) setProfesor({ nombre: p.nombre, apellidos: p.apellidos });
    }).catch(() => {});
  }, []);

  const [emailTo, setEmailTo] = useState<string[]>([]);
  const [emailPerRecipientData, setEmailPerRecipientData] = useState<Record<string, Record<string, string>> | undefined>(undefined);
  const [emailAttachments, setEmailAttachments] = useState<EmailAttachment[]>([]);
  const [emailSubject, setEmailSubject] = useState('Candidatura para prácticas en empresa');
  const [emailBody, setEmailBody] = useState('<p>Estimados señores:</p><p>Adjunto les remito mi currículum vitae para su consideración.</p><p>Quedo a su disposición para cualquier aclaración.</p><p>Atentamente,</p>');
  const [showEmailModal, setShowEmailModal] = useState(false);
  const [marcadoresVacios, setMarcadoresVacios] = useState<string[]>([]);

  // ── Toggle interés con soporte multi-selección y envío de CV ──

  const handleToggleInteres = async (empresaId: number, interesado: 'alumno' | 'empresa') => {
    const alumnoIds = ctx.selectedAlumnoIds.length > 0
      ? ctx.selectedAlumnoIds
      : (ctx.selectedAlumno?.id ? [ctx.selectedAlumno.id] : []);

    if (alumnoIds.length === 0) return;

    let anyActivated = false;
    const wasActivation: boolean[] = alumnoIds.map(id => !ctx.isMatched(id, empresaId).iA);

    for (let i = 0; i < alumnoIds.length; i++) {
      const id = alumnoIds[i];
      const activating = interesado === 'alumno' ? wasActivation[i] : !ctx.isMatched(id, empresaId).iE;
      if (activating) anyActivated = true;
      await ctx.toggleInteres(id, empresaId, interesado);
    }

    ctx.fetchData();

    // Si se activó 'alumno' (Envío de CV), preparar email con CVs adjuntos
    // (solo si el envío de correos está habilitado, GF-76)
    if (interesado === 'alumno' && anyActivated && emailHabilitado) {
      const empresa = ctx.empresas.find(e => e.id === empresaId);
      if (!empresa) return;

      try {
        const res = await fetch('/api/alumnos/cv/preparar-attachments', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ alumnoIds }),
        });
        if (res.ok) {
          const attachments: CVAttachment[] = await res.json();
          const emailAtts: EmailAttachment[] = attachments.map((a, i) => ({
            id: `cv-${i}`,
            filename: a.filename,
            path: a.path,
            size: a.size,
            source: 'generated' as const,
          }));
          setEmailAttachments(emailAtts);
          setEmailTo(empresa.email ? [empresa.email] : []);

          // Cargar la plantilla de Envío de CV y reemplazar marcadores
          try {
            const [tmplRes, marcadoresRes] = await Promise.all([
              fetch('/api/plantillas/by-plantilla-id/envio-cv'),
              fetch('/api/marcadores-personalizados'),
            ]);
            if (tmplRes.ok) {
              const cfg = await tmplRes.json();
              const marcadores = marcadoresRes.ok ? await marcadoresRes.json() : [];
              const pNombre = profesor?.nombre ?? '';
              const pApellidos = profesor?.apellidos ?? '';
              const contacto = empresa?.personaContacto || '';
              const eNombre = empresa?.nombre || '';

              const context: Record<string, any> = {
                profesor: pNombre ? { nombre: pNombre, apellidos: pApellidos } : null,
                empresa: eNombre ? { nombre: eNombre, personaContacto: contacto } : null,
              };

              const conPersonalizados = applyCustomMarkers(cfg.body || '', marcadores);
              const asuntoConPersonalizados = applyCustomMarkers(cfg.subject || '', marcadores);

              // El asunto también lleva marcadores, así que se resuelve igual.
              // Antes solo se interpolaba el cuerpo y el asunto se enviaba con
              // las llaves puestas si alguien lo usaba.
              const cuerpo = interpolarCuerpo(conPersonalizados, context);
              const asunto = interpolarCuerpo(asuntoConPersonalizados, context);

              // Los `{{@contacto}}` y `{{@nombreEmpresa}}` no se tocan aquí: los
              // sustituye el modal uno a uno según a quién va el correo. Antes
              // se limpiaba cualquier `{{...}}` al final, y eso los borraba antes
              // de que llegaran al modal, con los datos ya calculados y sin
              // usarse nunca.
              if (asunto.texto) setEmailSubject(asunto.texto);
              if (cuerpo.texto) setEmailBody(cuerpo.texto);
              setMarcadoresVacios([...new Set([...cuerpo.sinResolver, ...asunto.sinResolver])]);

              // Datos por destinatario para los `{{@...}}`.
              if (empresa?.email || empresa?.nombre) {
                const perData: Record<string, Record<string, string>> = {};
                for (const email of empresa.email ? [empresa.email] : ['']) {
                  perData[email] = {
                    contacto: contacto || `persona de contacto de ${eNombre || 'la empresa'}`,
                    nombreEmpresa: eNombre,
                  };
                }
                setEmailPerRecipientData(perData);
              }
            }
          } catch { /* fallback a valores iniciales */ }

          setShowEmailModal(true);
        }
      } catch { /* error silencioso */ }
    }

  };

  // ── Navegar a crear relación desde un match ──

  // GF-89: sin convenio con la empresa la relación no se puede guardar, así que
  // se avisa y se ofrece crear el convenio en lugar de abrir el formulario.
  const [sinConvenio, setSinConvenio] = useState<{ empresaId: number; nombre: string } | null>(null);

  const handleCreateRelacion = async (empresaId: number) => {
    const alumnoIds = ctx.selectedAlumnoIds.length > 0
      ? ctx.selectedAlumnoIds
      : (ctx.selectedAlumno?.id ? [ctx.selectedAlumno.id] : []);
    if (alumnoIds.length === 0) return;

    // Se pregunta al servidor en el momento: el convenio puede haberse creado
    // en otra pantalla después de cargar esta.
    let tieneConvenio = true;
    try {
      const res = await fetch(`/api/convenios?cursoId=${cursoId}`);
      if (res.ok) {
        const convenios: { empresaId: number }[] = await res.json();
        tieneConvenio = convenios.some(c => c.empresaId === empresaId);
      }
    } catch { /* si falla la consulta, se sigue como antes */ }

    if (!tieneConvenio) {
      const empresa = ctx.empresas.find(e => e.id === empresaId);
      setSinConvenio({ empresaId, nombre: empresa?.nombre || 'La empresa' });
      return;
    }
    onCreateRelacion?.(empresaId, alumnoIds);
  };

  return (
    <div className="flex flex-col lg:flex-row gap-6 h-full items-start">

      {/* ── COLUMNA IZQUIERDA: Alumnos ── */}
      <AlumnosSidebar
        alumnos={ctx.filteredAlumnos}
        totalAlumnos={ctx.totalAlumnos}
        selectedAlumnoIds={ctx.selectedAlumnoIds}
        searchAlumno={ctx.searchAlumno}
        onSearchChange={ctx.setSearchAlumno}
        coincidenciasPorAlumno={ctx.coincidenciasPorAlumno}
        onDescargarCVs={ctx.handleDescargarCVs}
        descargandoCVs={ctx.descargandoCVs}
        onToggleSelection={ctx.toggleSelection}
        onClearSelection={ctx.clearSelection}
        getAlumnoStats={ctx.getAlumnoStats}
        sortBy={ctx.sortBy}
        sortOrder={ctx.sortOrder}
        onToggleSort={ctx.toggleSort}
        filterMinCVEnvios={ctx.filterMinCVEnvios}
        onFilterMinCVEnviosChange={ctx.setFilterMinCVEnvios}
        filterEmpresasInteresadas={ctx.filterEmpresasInteresadas}
        onFilterEmpresasInteresadasChange={ctx.setFilterEmpresasInteresadas}
        filterMatchStatus={ctx.filterMatchStatus}
        onFilterMatchStatusChange={ctx.setFilterMatchStatus}
        filterCarnet={ctx.filterCarnet}
        onFilterCarnetChange={ctx.setFilterCarnet}
      />

      {/* ── COLUMNA DERECHA: Grid de intereses ── */}
      <div className="w-full flex-1 bg-surface-card rounded-xl border border-border-base shadow-sm flex flex-col h-full overflow-hidden">
        <InteresesGrid
          selectedAlumno={gridAlumno}
          selectedAlumnoIds={ctx.selectedAlumnoIds}
          empresas={ctx.filteredEmpresas}
          totalEmpresas={ctx.empresas.length}
          searchEmpresa={ctx.searchEmpresa}
          onSearchEmpresaChange={ctx.setSearchEmpresa}
          isMatched={ctx.isMatched}
          onToggle={handleToggleInteres}
          onCreateRelacion={handleCreateRelacion}
        />
      </div>

      <SinConvenioModal
        empresaNombre={sinConvenio?.nombre ?? null}
        onCancelar={() => setSinConvenio(null)}
        onCrearConvenio={() => {
          const empresaId = sinConvenio!.empresaId;
          setSinConvenio(null);
          onCreateConvenio?.(empresaId);
        }}
      />

      {/* ── Modal de email para Envío de CV ── */}
      <EmailModal
        isOpen={showEmailModal}
        onClose={() => { setShowEmailModal(false); setEmailAttachments([]); setEmailPerRecipientData(undefined); setMarcadoresVacios([]); }}
        initialTo={emailTo}
        initialAttachments={emailAttachments}
        initialSubject={emailSubject}
        initialBody={emailBody}
        perRecipientData={emailPerRecipientData}
        marcadoresVacios={marcadoresVacios}
      />
    </div>
  );
}
