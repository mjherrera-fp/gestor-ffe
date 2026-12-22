import type { Alumno } from '../types/index.ts';

/**
 * GF-123: filtro de alumnos por carnet de conducir y coche, el mismo en
 * Alumnos y en Intereses. «Con carnet» incluye a los que tambien tienen
 * coche; «Sin carnet», a los que no lo tienen o no consta.
 */
export type FiltroCarnet = 'all' | 'carnet' | 'coche' | 'sin_carnet';

export const FILTROS_CARNET: { id: FiltroCarnet; label: string }[] = [
  { id: 'all', label: 'Todos' },
  { id: 'carnet', label: 'Con carnet' },
  { id: 'coche', label: 'Con coche' },
  { id: 'sin_carnet', label: 'Sin carnet' },
];

export function cumpleFiltroCarnet(a: Pick<Alumno, 'carnetConducir' | 'coche'>, filtro: FiltroCarnet): boolean {
  const carnet = !!a.carnetConducir;
  if (filtro === 'carnet') return carnet;
  if (filtro === 'coche') return carnet && !!a.coche;
  if (filtro === 'sin_carnet') return !carnet;
  return true;
}
