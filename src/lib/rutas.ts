/**
 * Rutas de los documentos generados en docs/ (GF-83).
 *
 * El servidor devuelve la ruta absoluta de cada documento que guarda. Con un
 * solo documento se abre su carpeta con el archivo seleccionado; con varios, la
 * carpeta más próxima que los contiene a todos.
 */

export interface DestinoCarpeta {
  /** Archivo a seleccionar en el explorador, o carpeta a abrir. */
  ruta: string;
  esArchivo: boolean;
}

/** Separador que usa la ruta: `\` en Windows y `/` en el resto. */
function separadorDe(ruta: string): '\\' | '/' {
  return ruta.includes('\\') ? '\\' : '/';
}

function partes(ruta: string): string[] {
  return ruta.split(/[\\/]+/);
}

/** En Windows las rutas no distinguen mayúsculas (C:\Docs y c:\docs son la misma). */
function esRutaWindows(ruta: string): boolean {
  return /^[a-zA-Z]:[\\/]/.test(ruta) || ruta.startsWith('\\\\');
}

/** Carpeta que contiene el archivo, o null si la ruta no tiene carpeta. */
export function carpetaDe(ruta: string): string | null {
  const p = partes(ruta.replace(/[\\/]+$/, ''));
  if (p.length < 2) return null;
  const carpeta = p.slice(0, -1).join(separadorDe(ruta));
  // "/archivo" y "C:\archivo" están en la raíz.
  if (carpeta === '') return separadorDe(ruta);
  if (/^[a-zA-Z]:$/.test(carpeta)) return carpeta + '\\';
  return carpeta;
}

/**
 * Carpeta más próxima que contiene todos los archivos, o null si no comparten
 * ninguna (por ejemplo, unidades distintas).
 */
export function carpetaComun(rutas: string[]): string | null {
  const carpetas = rutas.map(carpetaDe);
  if (carpetas.length === 0 || carpetas.some(c => c === null)) return null;
  const primera = carpetas[0]!;
  const sep = separadorDe(primera);
  const ignorarMayusculas = esRutaWindows(primera);
  const normalizar = (s: string) => ignorarMayusculas ? s.toLowerCase() : s;

  let comunes = partes(primera.replace(/[\\/]+$/, ''));
  for (const carpeta of carpetas.slice(1)) {
    const otras = partes(carpeta!.replace(/[\\/]+$/, ''));
    let i = 0;
    while (i < comunes.length && i < otras.length && normalizar(comunes[i]) === normalizar(otras[i])) i++;
    comunes = comunes.slice(0, i);
  }
  if (comunes.length === 0) return null;
  const resultado = comunes.join(sep);
  if (resultado === '') return sep;
  if (/^[a-zA-Z]:$/.test(resultado)) return resultado + '\\';
  return resultado;
}

/** Qué abrir en el explorador para los documentos generados, o null si no hay nada. */
export function destinoCarpeta(rutas: string[]): DestinoCarpeta | null {
  const unicas = [...new Set(rutas.filter(r => typeof r === 'string' && r.trim() !== ''))];
  if (unicas.length === 0) return null;
  if (unicas.length === 1) return { ruta: unicas[0], esArchivo: true };
  const carpeta = carpetaComun(unicas);
  return carpeta ? { ruta: carpeta, esArchivo: false } : null;
}
