import React from 'react';
import { textoContador } from '../lib/contador.ts';

/**
 * GF-119: el numero de registros al comienzo de un listado. Si hay filtro,
 * cuantos lo cumplen del total ("10 de 25 alumnos").
 */
export function ContadorRegistros({ visibles, total, singular, plural, className = '' }: {
  visibles: number;
  total: number;
  singular: string;
  plural?: string;
  className?: string;
}) {
  return (
    <p
      aria-live="polite"
      data-contador
      className={`text-[10px] font-bold text-text-muted uppercase tracking-wider whitespace-nowrap ${className}`}
    >
      {textoContador(visibles, total, singular, plural)}
    </p>
  );
}
