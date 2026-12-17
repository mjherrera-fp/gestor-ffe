import React, {useEffect, useRef, useState} from 'react';
import {Trash2, X} from 'lucide-react';

import {useConvenios, ConvenioExtendido} from './hooks/useConvenios.ts';
import {ConveniosListado} from './components/ConveniosListado.tsx';
import {ConvenioDetalle} from './components/ConvenioDetalle.tsx';
import {ConvenioFormModal} from './components/ConvenioFormModal.tsx';
import {GestorDocumentalModal} from '../../components/GestorDocumentalModal.tsx';
import {CalendarioEventoModal} from '../../components/CalendarioEventoModal.tsx';
import {EmailModal} from '../../components/EmailModal.tsx';
import { useEmailHabilitado } from '../../hooks/useEnvioEmail.ts';

interface Props {
  cursoId: number;
  centroId?: number;
    detalleAcademicoId?: number;
  onGoToConfig?: () => void;
  /** GF-89: abre el alta de convenio con esta empresa ya elegida. */
  preloadEmpresaId?: number | null;
  /** GF-117: convenio a marcar al llegar desde su tarea. */
  convenioInicialId?: number | null;
  /** GF-117: abrir una tarea del convenio en Tareas. */
  onAbrirTarea?: (tareaId: number) => void;
}

export default function ConveniosView({cursoId, centroId, detalleAcademicoId, onGoToConfig, preloadEmpresaId, convenioInicialId, onAbrirTarea}: Props) {
  const emailHabilitado = useEmailHabilitado();
  const ctx = useConvenios(cursoId, centroId, preloadEmpresaId);

  // GF-117: al llegar desde una tarea, se marca su convenio en cuanto carga la
  // lista, una sola vez.
  const marcado = useRef<number | null>(null);
  useEffect(() => {
    if (!convenioInicialId || marcado.current === convenioInicialId) return;
    const convenio = ctx.convenios.find(c => c.id === convenioInicialId);
    if (!convenio) return;
    marcado.current = convenioInicialId;
    ctx.setSelectedConvenio(convenio);
    // La fila visible: la tabla o, en pantalla estrecha, la tarjeta.
    requestAnimationFrame(() => [...document.querySelectorAll<HTMLElement>(`[data-convenio-id="${convenioInicialId}"]`)]
      .find(el => el.offsetParent)?.scrollIntoView({block: 'nearest'}));
  }, [convenioInicialId, ctx.convenios]);
  const [calendarioConvenio, setCalendarioConvenio] = useState<ConvenioExtendido | null>(null);

  return (
    <div className="flex flex-col lg:flex-row gap-6 items-start">

      {/* ── COLUMNA IZQUIERDA: Listado ── */}
      <ConveniosListado
        convenios={ctx.filteredAndSortedConvenios}
        totalConvenios={ctx.convenios.length}
        selectedConvenio={ctx.selectedConvenio}
        onSelectConvenio={ctx.setSelectedConvenio}
        onEdit={ctx.handleEdit}
        onDeleteRequest={ctx.setShowDeleteConfirm}
        onNew={() => ctx.handleOpenNew()}
        onCalendar={setCalendarioConvenio}
        listSearchTerm={ctx.listSearchTerm}
        onListSearchChange={ctx.setListSearchTerm}
        statusFilter={ctx.statusFilter}
        onStatusFilterChange={ctx.setStatusFilter}
        sortBy={ctx.sortBy}
        sortOrder={ctx.sortOrder}
        onSortByEmpresa={() => {
          if (ctx.sortBy === 'empresa') ctx.setSortOrder(ctx.sortOrder === 'asc' ? 'desc' : 'asc');
          else { ctx.setBy('empresa'); ctx.setSortOrder('asc'); }
        }}
        onSortByEstado={() => {
          if (ctx.sortBy === 'estado') ctx.setSortOrder(ctx.sortOrder === 'asc' ? 'desc' : 'asc');
          else { ctx.setBy('estado'); ctx.setSortOrder('asc'); }
        }}
        onUploadDocument={ctx.handleOpenDocManager}
        onEmail={emailHabilitado ? ctx.handleEmailConvenio : undefined}
        conveniosUrl={ctx.conveniosUrl}
      />

      {/* ── COLUMNA DERECHA: Detalle ── */}
      <div className="w-full lg:w-85 lg:shrink-0 lg:sticky lg:top-0 lg:max-h-[calc(100vh-9rem)] bg-surface-card rounded-xl border border-border-base shadow-sm flex flex-col overflow-hidden">
        <ConvenioDetalle
          selectedConvenio={ctx.selectedConvenio}
          onAdvanceStatus={ctx.advanceStatus}
          onMoveBackStatus={ctx.moveBackStatus}
          onChangeFirma={ctx.updateFirma}
          onAbrirTarea={onAbrirTarea}
        />
      </div>

      {/* ── MODAL: Confirmar eliminación ── */}
      {ctx.showDeleteConfirm !== null && (
        <div className="fixed inset-0 bg-overlay backdrop-blur-sm flex items-center justify-center z-60 p-4">
          <div className="bg-surface-card rounded-4xl shadow-2xl w-full max-w-sm overflow-hidden animate-in zoom-in-95 duration-200 relative">
            <button
              onClick={() => ctx.setShowDeleteConfirm(null)}
              className="absolute top-6 right-6 p-2 text-text-muted hover:text-text-main transition-colors"
            >
              <X className="h-5 w-5" />
            </button>
            <div className="p-8 text-center">
              <div className="w-16 h-16 bg-danger-soft text-danger rounded-full flex items-center justify-center mx-auto mb-6">
                <Trash2 className="h-8 w-8" />
              </div>
              <h3 className="text-xl font-black text-text-main mb-3">¿Estás seguro?</h3>
              <p className="text-sm text-text-muted font-medium mb-8">
                Esta acción eliminará el convenio de forma permanente y no se puede deshacer.
              </p>
              <div className="flex gap-3">
                <button
                  onClick={() => ctx.setShowDeleteConfirm(null)}
                  className="flex-1 py-3 text-sm font-bold text-text-muted hover:bg-surface-hover rounded-xl border border-border-base transition-all"
                >
                  Cancelar
                </button>
                <button
                  onClick={() => ctx.handleDelete(ctx.showDeleteConfirm!)}
                  className="flex-1 py-3 bg-danger text-white text-sm font-bold rounded-xl shadow-lg shadow-danger/20 hover:bg-danger/90 transition-all"
                >
                  Sí, eliminar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── MODAL: Formulario ── */}
      <ConvenioFormModal
        open={ctx.showForm}
        isEditing={ctx.isEditing}
        formData={ctx.formData}
        setFormData={ctx.setFormData}
        empresas={ctx.empresas}
        filteredEmpresas={ctx.filteredEmpresas}
        selectedEmpresa={ctx.selectedEmpresa}
        searchTermEmpresa={ctx.searchTermEmpresa}
        onSearchEmpresaChange={term => {
          ctx.setSearchTermEmpresa(term);
          if (ctx.selectedEmpresa) {
            const emp = ctx.empresas.find(e => e.id === ctx.selectedEmpresa);
            if (emp && emp.nombre !== term) ctx.setSelectedEmpresa(null);
          }
        }}
        onSelectEmpresa={(id, nombre) => {
          ctx.setSelectedEmpresa(id);
          ctx.setSearchTermEmpresa(nombre);
        }}
        onClearEmpresa={() => {
          ctx.setSelectedEmpresa(null);
          ctx.setSearchTermEmpresa('');
        }}
        centros={ctx.centros}
        selectedCentro={ctx.selectedCentro}
        onCentroChange={ctx.handleCentroChange}
        onSubmit={ctx.handleSubmit}
        onClose={() => ctx.setShowForm(false)}
      />

        {/* ── MODAL: Gestor Documental ── */}
        {ctx.docManagerTarget && (
            <GestorDocumentalModal
                open={ctx.showDocManager}
                onClose={ctx.handleCloseDocManager}
                entidad="convenio"
                entidadId={ctx.docManagerTarget.id!}
                entityNombre={ctx.docManagerTarget.empresaNombre}
                entityRef={ctx.docManagerTarget.numConvenio}
                prefijo="CONV"
                detalleAcademicoId={detalleAcademicoId}
                estado={ctx.docManagerTarget.estado}
                onEntityUpdated={ctx.fetchData}
            />
        )}

        {/* ── MODAL: Añadir evento a calendario ── */}
        <CalendarioEventoModal
          open={!!calendarioConvenio}
          empresaId={calendarioConvenio?.empresaId ?? null}
          onClose={() => setCalendarioConvenio(null)}
        />

        {/* ── MODAL: Enviar correo a la empresa ── */}
        <EmailModal
          isOpen={!!ctx.emailTarget}
          onClose={ctx.handleCloseEmail}
          initialTo={ctx.emailTarget ? ctx.emailTo : []}
          initialAttachments={ctx.emailAttachments}
          initialSubject={ctx.emailSubject}
          initialBody={ctx.emailBody}
          perRecipientData={ctx.emailPerRecipient}
          marcadoresVacios={ctx.emailMarcadoresVacios}
          onGoToConfig={onGoToConfig}
        />
    </div>
  );
}
