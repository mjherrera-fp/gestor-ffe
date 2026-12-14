// ─────────────────────────────────────────────────────────────────────
// GF-105: informe de los resultados de aprendizaje (RA) de un ciclo. Es solo
// informativo: los RA agrupados por modulo, y donde se imparte cada uno.
// ─────────────────────────────────────────────────────────────────────

export interface RAInforme {
  modulo: string;
  codigo: string;
  ra: string;
  nombre: string;
  impartidoEmpresa: boolean;
  actividadFormativa?: string;
}

export interface ModuloInforme {
  modulo: string;
  codigo: string;
  totalRA: number;
  enEmpresa: number;
  ras: Array<{ ra: string; nombre: string; empresa: boolean; actividad: string }>;
}

export interface ResumenInformeRA {
  totalRA: number;
  enEmpresa: number;
  enCentro: number;
  modulos: ModuloInforme[];
}

const COMPARADOR = new Intl.Collator('es', { numeric: true, sensitivity: 'base' });

/** Los RA agrupados por modulo (por codigo y nombre), ordenados como en la pantalla de RA. */
export function resumenInformeRA(ras: RAInforme[] | null | undefined): ResumenInformeRA {
  const lista = (ras ?? []).filter(r => r && (r.ra || r.nombre));
  const porModulo = new Map<string, ModuloInforme>();
  const ordenados = [...lista].sort((a, b) =>
    COMPARADOR.compare(a.codigo ?? '', b.codigo ?? '')
    || COMPARADOR.compare(a.modulo ?? '', b.modulo ?? '')
    || COMPARADOR.compare(a.ra ?? '', b.ra ?? ''));
  for (const r of ordenados) {
    const clave = `${(r.codigo ?? '').trim()}|${(r.modulo ?? '').trim()}`;
    let m = porModulo.get(clave);
    if (!m) {
      m = { modulo: (r.modulo ?? '').trim(), codigo: (r.codigo ?? '').trim(), totalRA: 0, enEmpresa: 0, ras: [] };
      porModulo.set(clave, m);
    }
    m.totalRA++;
    if (r.impartidoEmpresa) m.enEmpresa++;
    m.ras.push({
      ra: (r.ra ?? '').trim(),
      nombre: (r.nombre ?? '').trim(),
      empresa: r.impartidoEmpresa === true,
      actividad: (r.actividadFormativa ?? '').trim(),
    });
  }
  const enEmpresa = lista.filter(r => r.impartidoEmpresa === true).length;
  return { totalRA: lista.length, enEmpresa, enCentro: lista.length - enEmpresa, modulos: [...porModulo.values()] };
}

const limpio = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '')
  .replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '');

/** Informe_RA_<codigo>_<grupo>.pdf, sin caracteres raros. */
export function nombreFicheroInformeRA(detalle: { codigo?: string; codigoGrupo?: string; ciclo?: string }): string {
  const partes = [detalle.codigo, detalle.codigoGrupo].map(p => limpio(p ?? '')).filter(Boolean);
  if (partes.length === 0 && detalle.ciclo) partes.push(limpio(detalle.ciclo));
  return `Informe_RA${partes.length ? `_${partes.join('_')}` : ''}.pdf`;
}
