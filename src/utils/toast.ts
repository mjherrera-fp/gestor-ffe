type ToastType = 'success' | 'error' | 'info';

/** Enlace opcional bajo el mensaje del toast (GF-83). */
export interface AccionToast {
  texto: string;
  onClick: () => void;
}

export function mostrarToast(mensaje: string, tipo: ToastType = 'success', duracion = 4000, accion?: AccionToast) {
  const iconos: Record<ToastType, string> = {
    success: `
      <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
        <polyline points="20 6 9 17 4 12"/>
      </svg>`,
    error: `
      <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
        <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
      </svg>`,
    info: `
      <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
        <circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/>
      </svg>`
  };

  const bgColors: Record<ToastType, string> = {
    success: 'bg-success-soft border-success/30 text-success-strong',
    error: 'bg-danger-soft border-danger/30 text-danger-strong',
    info: 'bg-info-soft border-primary/30 text-info-strong'
  };

  const iconColors: Record<ToastType, string> = {
    success: 'bg-success/15 text-success',
    error: 'bg-danger/15 text-danger',
    info: 'bg-primary/15 text-primary'
  };

  const toast = document.createElement('div');
  toast.className = `fixed bottom-4 right-4 z-[200] ${bgColors[tipo]} border rounded-2xl shadow-xl p-4 max-w-sm w-full animate-in slide-in-from-right-5 fade-in duration-300`;

  toast.innerHTML = `
    <div class="flex items-start gap-3">
      <div class="p-1.5 rounded-lg ${iconColors[tipo]} shrink-0">
        ${iconos[tipo]}
      </div>
      <div class="min-w-0">
        <p class="text-sm font-medium break-words" data-toast-mensaje></p>
      </div>
      <button class="ml-auto shrink-0 p-1 hover:opacity-70 transition-opacity" onclick="this.parentElement.parentElement.remove()">
        <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
        </svg>
      </button>
    </div>
  `;

  // El mensaje va como texto: lleva nombres de empresas y alumnos.
  const parrafo = toast.querySelector('[data-toast-mensaje]') as HTMLElement;
  parrafo.textContent = mensaje;
  if (accion) {
    const enlace = document.createElement('button');
    enlace.type = 'button';
    enlace.className = 'mt-1 inline-flex items-center gap-1 text-xs font-bold underline underline-offset-2 hover:opacity-80';
    enlace.innerHTML = `
      <svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <path d="m6 14 1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.54 6a2 2 0 0 1-1.95 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2"/>
      </svg>`;
    enlace.append(accion.texto);
    enlace.addEventListener('click', accion.onClick);
    parrafo.parentElement!.appendChild(enlace);
  }

  document.body.appendChild(toast);

  setTimeout(() => {
    toast.style.transition = 'opacity 0.3s ease-out, transform 0.3s ease-out';
    toast.style.opacity = '0';
    toast.style.transform = 'translateX(100%)';
    setTimeout(() => toast.remove(), 300);
  }, duracion);
}
