import { limpiarNombre, type Adenda } from './adendas.ts';

/**
 * GF-104: gestor documental de «Otros documentos» de un alumno en su relacion.
 * Cada documento es de un tipo, y las versiones se cuentan por tipo: la carta,
 * el calendario, cada adenda configurada y los «Otro», uno por cada nombre.
 */
export type TipoOtroDocumento = 'carta' | 'calendario' | 'adenda' | 'otro';

export const NOMBRE_TIPO_DOCUMENTO: Record<Exclude<TipoOtroDocumento, 'adenda' | 'otro'>, string> = {
  carta: 'Carta de inicio',
  calendario: 'Calendario',
};

export const MAX_TITULO_OTRO = 80;

/** Lo que identifica el tipo de un documento guardado. */
export interface TipoDocumento {
  tipo: TipoOtroDocumento;
  /** Solo en las adendas. Se conserva aunque se borre la adenda. */
  adendaId: number | null;
  /** Nombre que se muestra: el del tipo fijo, el de la adenda o el escrito en «Otro». */
  titulo: string;
}

export interface OtroDocumento extends TipoDocumento {
  id: number;
  relacionId: number;
  alumnoId: number;
  nombreFichero: string;
  comentario: string | null;
  version: number;
  fechaSubida: string;
}

/** Clave del tipo en los desplegables: "carta", "calendario", "adenda:5", "otro" u "otro:seguro". */
export function claveTipo(t: Pick<TipoDocumento, 'tipo' | 'adendaId' | 'titulo'>): string {
  if (t.tipo === 'adenda') return `adenda:${t.adendaId}`;
  if (t.tipo === 'otro') return `otro:${t.titulo.trim().toLocaleLowerCase('es')}`;
  return t.tipo;
}

export interface OpcionTipo { clave: string; etiqueta: string }

/** Tipos que se pueden elegir al subir un documento. */
export function opcionesTipo(adendas: Adenda[]): OpcionTipo[] {
  return [
    { clave: 'carta', etiqueta: NOMBRE_TIPO_DOCUMENTO.carta },
    { clave: 'calendario', etiqueta: NOMBRE_TIPO_DOCUMENTO.calendario },
    ...adendas.map(a => ({ clave: `adenda:${a.id}`, etiqueta: `Adenda: ${a.titulo}` })),
    { clave: 'otro', etiqueta: 'Otro' },
  ];
}

/** "Adenda: Cambio de horario"; en el resto, su titulo. */
export const etiquetaTipo = (t: Pick<TipoDocumento, 'tipo' | 'titulo'>): string =>
  t.tipo === 'adenda' ? `Adenda: ${t.titulo}` : t.titulo;

/** Tipos que hay en la lista, sin repetir, para el filtro. */
export function tiposPresentes(docs: TipoDocumento[]): OpcionTipo[] {
  const vistos = new Map<string, string>();
  for (const d of docs) if (!vistos.has(claveTipo(d))) vistos.set(claveTipo(d), etiquetaTipo(d));
  return [...vistos].map(([clave, etiqueta]) => ({ clave, etiqueta }))
    .sort((a, b) => a.etiqueta.localeCompare(b.etiqueta, 'es'));
}

/**
 * El tipo elegido al subir (clave del desplegable y nombre de «Otro»), o el
 * error a mostrar.
 */
export function resolverTipo(clave: unknown, tituloOtro: unknown, adendas: Adenda[]): TipoDocumento | { error: string } {
  if (clave === 'carta' || clave === 'calendario') return { tipo: clave, adendaId: null, titulo: NOMBRE_TIPO_DOCUMENTO[clave] };
  if (clave === 'otro') {
    const titulo = typeof tituloOtro === 'string' ? tituloOtro.trim().replace(/\s+/g, ' ') : '';
    if (!titulo) return { error: 'Escribe qué documento es.' };
    if (titulo.length > MAX_TITULO_OTRO) return { error: `El nombre no puede pasar de ${MAX_TITULO_OTRO} caracteres.` };
    return { tipo: 'otro', adendaId: null, titulo };
  }
  const id = typeof clave === 'string' ? /^adenda:(\d+)$/.exec(clave)?.[1] : undefined;
  if (!id) return { error: 'Elige el tipo de documento.' };
  const adenda = adendas.find(a => a.id === Number(id));
  if (!adenda) return { error: 'Esa adenda ya no existe.' };
  return { tipo: 'adenda', adendaId: Number(id), titulo: adenda.titulo };
}

/** Nombre propuesto: CART_<grupo>_<dni>.pdf, ADEN_<titulo>_<grupo>_<dni>.pdf... */
export function nombreOtroDocumento(t: Pick<TipoDocumento, 'tipo' | 'titulo'>, codigoGrupo: string, dni: string): string {
  const inicio = {
    carta: 'CART',
    calendario: 'CALE',
    adenda: `ADEN_${limpiarNombre(t.titulo)}`,
    otro: limpiarNombre(t.titulo) || 'DOC',
  }[t.tipo];
  return `${[inicio, codigoGrupo, dni].filter(Boolean).join('_')}.pdf`;
}
