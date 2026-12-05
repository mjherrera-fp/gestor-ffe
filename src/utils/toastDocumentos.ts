import { destinoCarpeta } from '../lib/rutas.ts';
import { mostrarToast } from './toast.ts';

/**
 * Toast de documentos guardados en docs/ con un enlace que abre su carpeta en
 * el explorador (GF-83): la del documento si es uno solo, o la carpeta más
 * próxima que los contiene a todos si son varios. Fuera de Electron (o sin
 * rutas) se muestra el toast sin enlace.
 */
export function mostrarToastDocumentos(mensaje: string, rutas: (string | null | undefined)[]) {
  const destino = destinoCarpeta(rutas.filter((r): r is string => typeof r === 'string'));
  const documentos = window.documentos;
  if (!destino || !documentos) {
    mostrarToast(mensaje);
    return;
  }
  mostrarToast(mensaje, 'success', 8000, {
    texto: 'Abrir carpeta',
    onClick: () => {
      documentos.mostrarEnCarpeta(destino.ruta)
        .then(res => { if (!res.ok) mostrarToast(`No se pudo abrir la carpeta. ${res.error ?? ''}`.trim(), 'error'); })
        .catch(() => mostrarToast('No se pudo abrir la carpeta.', 'error'));
    },
  });
}
