import { formatDate } from './dateUtils.ts';

/**
 * GF-101: tipos de adenda al Anexo I (relacion de alumnos). Todas usan la
 * misma plantilla; cada tipo pone su titulo (va en el encabezado) y el texto
 * de la modificacion.
 */
export interface Adenda {
  id?: number;
  titulo: string;
  texto: string;
}

export const MAX_TITULO_ADENDA = 120;

/** Titulo y texto sin espacios de mas. */
export function normalizarAdenda(datos: unknown): Adenda {
  const d = (datos ?? {}) as Partial<Adenda>;
  return {
    titulo: typeof d.titulo === 'string' ? d.titulo.trim() : '',
    texto: typeof d.texto === 'string' ? d.texto.trim() : '',
  };
}

/** Error a mostrar al guardar una adenda, o null si es valida. */
export function errorAdenda(a: Adenda): string | null {
  if (!a.titulo) return 'El título es obligatorio.';
  if (a.titulo.length > MAX_TITULO_ADENDA) return `El título no puede pasar de ${MAX_TITULO_ADENDA} caracteres.`;
  if (!a.texto) return 'El texto es obligatorio.';
  return null;
}

type Dia = { inicio?: string; fin?: string; horas?: number } | undefined;
const DIAS: Array<[string, string]> = [
  ['lunes', 'Lunes'], ['martes', 'Martes'], ['miercoles', 'Miércoles'], ['jueves', 'Jueves'],
  ['viernes', 'Viernes'], ['sabado', 'Sábado'], ['domingo', 'Domingo'],
];

/**
 * Horario de la relacion en una linea: los dias seguidos con la misma franja
 * se juntan. "Lunes a viernes de 09:00 a 14:00", o varios tramos separados
 * por "; " si cambia algun dia.
 */
export function textoHorario(horario: Record<string, Dia> | null | undefined): string {
  if (!horario) return '';
  const tramos: Array<{ desde: string; hasta: string; franja: string }> = [];
  let anterior = -2;
  DIAS.forEach(([clave, nombre], i) => {
    const d = horario[clave];
    // Sin franja, o un dia sin horas (00:00 a 00:00, 0 h): no se trabaja.
    if (!d?.inicio || !d?.fin || d.inicio === d.fin) return;
    if (typeof d.horas === 'number' && d.horas <= 0) return;
    const franja = `de ${d.inicio} a ${d.fin}`;
    const ultimo = tramos[tramos.length - 1];
    if (ultimo && ultimo.franja === franja && anterior === i - 1) ultimo.hasta = nombre;
    else tramos.push({ desde: nombre, hasta: nombre, franja });
    anterior = i;
  });
  return tramos.map(t => {
    const dias = t.desde === t.hasta ? t.desde : `${t.desde} a ${t.hasta.toLowerCase()}`;
    return `${dias} ${t.franja}`;
  }).join('; ');
}

/** "Del 01/10/2026 al 20/12/2026"; con una sola fecha, solo esa. */
export function textoFechas(inicio: string | null | undefined, fin: string | null | undefined): string {
  const i = formatDate(inicio);
  const f = formatDate(fin);
  if (i && f) return `Del ${i} al ${f}`;
  if (i) return `Desde el ${i}`;
  if (f) return `Hasta el ${f}`;
  return '';
}

/** Sin tildes ni caracteres raros, para nombres de fichero. */
export const limpiarNombre = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '')
  .replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '');

/** GF-102: la adenda se genera en Word o en PDF. */
export type FormatoAdenda = 'docx' | 'pdf';

/** Nombre del fichero: Adenda_<titulo>_<nombre>_<apellidos>.<docx|pdf>, sin caracteres raros. */
export function nombreFicheroAdenda(titulo: string, alumno: { nombre: string; apellidos: string }, formato: FormatoAdenda = 'docx'): string {
  return `Adenda_${limpiarNombre(titulo)}_${limpiarNombre(alumno.nombre)}_${limpiarNombre(alumno.apellidos)}.${formato}`;
}

/** GF-102: el ZIP con todas las adendas de un alumno. */
export function nombreZipAdendas(alumno: { nombre: string; apellidos: string }): string {
  return `Adendas_${limpiarNombre(alumno.nombre)}_${limpiarNombre(alumno.apellidos)}.zip`;
}
