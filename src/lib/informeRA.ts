// ─────────────────────────────────────────────────────────────────────
// GF-105: informe de los resultados de aprendizaje (RA) de un ciclo. Es solo
// informativo: los RA agrupados por modulo, con un ejemplo de actividad
// formativa. Todos los RA registrados se dan de alguna forma en la empresa
// (integros o compartidos), asi que el informe no distingue donde se imparten.
// ─────────────────────────────────────────────────────────────────────

export interface RAInforme {
  modulo: string;
  codigo: string;
  ra: string;
  nombre: string;
  actividadFormativa?: string;
}

export interface ModuloInforme {
  modulo: string;
  codigo: string;
  ras: Array<{ ra: string; nombre: string; actividad: string }>;
}

export interface ResumenInformeRA {
  totalRA: number;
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
      m = { modulo: (r.modulo ?? '').trim(), codigo: (r.codigo ?? '').trim(), ras: [] };
      porModulo.set(clave, m);
    }
    m.ras.push({
      ra: (r.ra ?? '').trim(),
      nombre: (r.nombre ?? '').trim(),
      actividad: (r.actividadFormativa ?? '').trim(),
    });
  }
  return { totalRA: lista.length, modulos: [...porModulo.values()] };
}

const limpio = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '')
  .replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '');

/** Informe_RA_<codigo>_<grupo>.pdf, sin caracteres raros. */
export function nombreFicheroInformeRA(detalle: { codigo?: string; codigoGrupo?: string; ciclo?: string }): string {
  const partes = [detalle.codigo, detalle.codigoGrupo].map(p => limpio(p ?? '')).filter(Boolean);
  if (partes.length === 0 && detalle.ciclo) partes.push(limpio(detalle.ciclo));
  return `Informe_RA${partes.length ? `_${partes.join('_')}` : ''}.pdf`;
}
