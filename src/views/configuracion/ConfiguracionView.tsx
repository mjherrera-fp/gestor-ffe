import React, {useEffect, useState} from 'react';
import {ChevronDown, Cloud, FileText, Link2, Mail, Settings, ShieldCheck, Users} from 'lucide-react';
import {useConfiguracion} from './hooks/useConfiguracion.ts';
import {TabGeneral} from './components/TabGeneral.tsx';
import {TabDocumentos} from './components/TabDocumentos.tsx';
import {TabCorreo} from './components/TabCorreo.tsx';
import {TabSeguridad} from './components/TabSeguridad.tsx';
import {TabCloud} from './components/TabCloud.tsx';
import {TabEnlaces} from './components/TabEnlaces.tsx';
import {TabContactos} from './components/TabContactos.tsx';
import type {RangoCurso} from '../../lib/calendarioFestivos.ts';

type TabId = 'general' | 'documentos' | 'correo' | 'contactos' | 'seguridad' | 'cloud' | 'enlaces';

const tabs: { id: TabId; label: string; icon: React.ElementType }[] = [
  { id: 'general', label: 'General', icon: Settings },
  { id: 'documentos', label: 'Documentos', icon: FileText },
  { id: 'correo', label: 'Correo', icon: Mail },
  { id: 'contactos', label: 'Contactos', icon: Users },
  {id: 'cloud', label: 'Cloud', icon: Cloud},
  { id: 'enlaces', label: 'Enlaces', icon: Link2 },
  { id: 'seguridad', label: 'Seguridad', icon: ShieldCheck },
];

interface Props {
  initialTab?: TabId;
  /** Rango del curso actual, o `null` si no hay ninguno. */
  rangoCurso?: RangoCurso | null;
  onIrACursos?: () => void;
}

export default function ConfiguracionView({ initialTab, rangoCurso, onIrACursos }: Props = {}) {
  const [activeTab, setActiveTab] = useState<TabId>(initialTab || 'general');
  // GF-96: en pantallas estrechas las pestanas se pliegan en un desplegable.
  const [menuAbierto, setMenuAbierto] = useState(false);
  const actual = tabs.find(t => t.id === activeTab) ?? tabs[0];
  const elegir = (id: TabId) => { setActiveTab(id); setMenuAbierto(false); };

  const opciones = (
    <>
      {tabs.map(tab => {
        const Icon = tab.icon;
        const activa = activeTab === tab.id;
        return (
          <button
            key={tab.id}
            onClick={() => elegir(tab.id)}
            aria-current={activa ? 'page' : undefined}
            className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-semibold text-left transition-all ${
              activa
                ? 'bg-primary-light text-primary'
                : 'text-text-muted hover:text-text-main hover:bg-surface-hover'
            }`}
          >
            <Icon className="h-4 w-4 shrink-0" />
            {tab.label}
          </button>
        );
      })}
    </>
  );

  useEffect(() => {
    if (initialTab) setActiveTab(initialTab);
  }, [initialTab]);
  const ctx = useConfiguracion();

  return (
    <div className="space-y-6">
      {/* Pestanas en pantallas anchas */}
      <div className="hidden lg:flex gap-1 bg-surface-hover p-1 rounded-xl w-fit">
        {tabs.map(tab => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              onClick={() => elegir(tab.id)}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition-all ${
                activeTab === tab.id
                  ? 'bg-surface-card text-text-main shadow-sm'
                  : 'text-text-muted hover:text-text-main'
              }`}
            >
              <Icon className="h-4 w-4" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Desplegable en pantallas estrechas */}
      <div className="lg:hidden w-full relative">
        <button
          onClick={() => setMenuAbierto(v => !v)}
          aria-expanded={menuAbierto}
          aria-haspopup="menu"
          className="w-full flex items-center gap-3 px-4 py-3 rounded-xl bg-surface-card border border-border-base shadow-sm text-sm font-semibold text-text-main"
        >
          <actual.icon className="h-4 w-4 text-primary shrink-0" />
          <span className="flex-1 text-left">{actual.label}</span>
          <ChevronDown className={`h-4 w-4 text-text-muted transition-transform ${menuAbierto ? 'rotate-180' : ''}`} />
        </button>
        {menuAbierto && (
          <>
            <div className="fixed inset-0 z-30" onClick={() => setMenuAbierto(false)} aria-hidden />
            <nav aria-label="Configuración" className="absolute z-40 left-0 right-0 mt-2 p-2 space-y-1 bg-surface-card border border-border-base rounded-xl shadow-xl">
              {opciones}
            </nav>
          </>
        )}
      </div>

      <div className="space-y-6">
      {/* Contenido */}
      {activeTab === 'general' && <TabGeneral rangoCurso={rangoCurso} onIrACursos={onIrACursos} />}
      {activeTab === 'documentos' && <TabDocumentos />}
      {activeTab === 'correo' && (
        <TabCorreo
          emailConfig={ctx.emailConfig}
          onChange={ctx.setEmailConfig}
          saving={ctx.savingEmail}
          success={ctx.successEmail}
          error={ctx.errorEmail}
          onSubmit={ctx.handleSaveEmailConfig}
          testing={ctx.testingEmail}
          testResult={ctx.testEmailResult}
          onTest={ctx.handleTestEmail}
          profesorEmail={ctx.profesorEmail}
          profesorNombre={ctx.profesorNombre}
          profesorApellidos={ctx.profesorApellidos}
        />
      )}
      {activeTab === 'contactos' && <TabContactos />}
      {activeTab === 'cloud' && <TabCloud/>}
      {activeTab === 'enlaces' && <TabEnlaces />}
      {activeTab === 'seguridad' && (
        <TabSeguridad
          isEncrypted={ctx.isEncrypted}
          isEncrypting={ctx.isEncrypting}
          isDecrypting={ctx.isDecrypting}
          newPassword={ctx.newPassword}
          confirmPassword={ctx.confirmPassword}
          message={ctx.message}
          showConfirmModal={ctx.showConfirmModal}
          showDecryptModal={ctx.showDecryptModal}
          onNewPasswordChange={ctx.setNewPassword}
          onConfirmPasswordChange={ctx.setConfirmPassword}
          onEncrypt={ctx.handleEncryptDatabase}
          onExecuteEncryption={ctx.executeEncryption}
          onCloseConfirmModal={() => ctx.setShowConfirmModal(false)}
          onDecrypt={() => ctx.setShowDecryptModal(true)}
          onExecuteDecryption={ctx.executeDecryption}
          onCloseDecryptModal={() => ctx.setShowDecryptModal(false)}
          biometricEnabled={ctx.biometricEnabled}
          biometricAvailable={ctx.biometricAvailable}
          biometricBusy={ctx.biometricBusy}
          biometricPassword={ctx.biometricPassword}
          biometricMessage={ctx.biometricMessage}
          showBiometricEnableModal={ctx.showBiometricEnableModal}
          showBiometricDisableModal={ctx.showBiometricDisableModal}
          onBiometricPasswordChange={ctx.setBiometricPassword}
          onRequestEnableBiometric={ctx.requestEnableBiometric}
          onCancelEnableBiometric={ctx.cancelEnableBiometric}
          onExecuteEnableBiometric={ctx.executeEnableBiometric}
          onRequestDisableBiometric={ctx.requestDisableBiometric}
          onCancelDisableBiometric={ctx.cancelDisableBiometric}
          onExecuteDisableBiometric={ctx.executeDisableBiometric}
        />
      )}
      </div>
    </div>
  );
}
