import React, { useState, useMemo } from 'react';
import { Search } from 'lucide-react';
import { LimpiarBusqueda } from '../../../components/LimpiarBusqueda.tsx';
import { ContadorRegistros } from '../../../components/ContadorRegistros.tsx';
import { SeguridadSocialData } from '../../../types/index.ts';
import { SeguridadSocialTable } from './SeguridadSocialTable.tsx';

interface Ctx {
  ssData: SeguridadSocialData | null;
}

type FilterType = 'todos' | 'conFFE' | 'enCurso';

function alumnoTieneFFE(alumnoId: number, datos: Record<string, number>): boolean {
  return Object.entries(datos).some(([key, val]) => key.startsWith(`${alumnoId}_`) && val > 0);
}

function hoyLocalISO(): string {
  const d = new Date();
  const mes = String(d.getMonth() + 1).padStart(2, '0');
  const dia = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mes}-${dia}`;
}

function alumnoEnCurso(alumno: { fechaInicio: string | null; fechaFin: string | null }, hoy: string): boolean {
  if (!alumno.fechaInicio || !alumno.fechaFin) return false;
  return alumno.fechaInicio <= hoy && hoy <= alumno.fechaFin;
}

export function SeguridadSocialTab({ ctx }: { ctx: Ctx }) {
  const [searchTerm, setSearchTerm] = useState('');
  const [filterType, setFilterType] = useState<FilterType>('todos');

  if (!ctx.ssData) {
    return (
      <div className="flex items-center justify-center h-64">
        <p className="text-text-muted font-medium">No hay datos de seguridad social</p>
      </div>
    );
  }

  if (ctx.ssData.meses.length === 0) {
    return (
      <div className="flex items-center justify-center h-64">
        <p className="text-text-muted font-medium">No hay alumnos con prácticas en este curso</p>
      </div>
    );
  }

  const filteredAlumnos = useMemo(() => {
    let result = ctx.ssData!.alumnos;

    if (filterType === 'conFFE') {
      result = result.filter(a => alumnoTieneFFE(a.id, ctx.ssData!.datos));
    } else if (filterType === 'enCurso') {
      const hoy = hoyLocalISO();
      result = result.filter(a => alumnoEnCurso(a, hoy));
    }

    if (searchTerm.trim()) {
      const term = searchTerm.toLowerCase();
      result = result.filter(a =>
        a.nombre.toLowerCase().includes(term) ||
        a.apellidos.toLowerCase().includes(term)
      );
    }

    return result;
  }, [ctx.ssData, searchTerm, filterType]);

  const filteredDatos = useMemo(() => {
    const ids = new Set(filteredAlumnos.map(a => a.id));
    return Object.fromEntries(
      Object.entries(ctx.ssData!.datos).filter(([key]) => {
        const alumnoId = Number(key.split('_')[0]);
        return ids.has(alumnoId);
      })
    );
  }, [ctx.ssData, filteredAlumnos]);

  const filteredData: SeguridadSocialData = {
    meses: ctx.ssData.meses,
    alumnos: filteredAlumnos,
    datos: filteredDatos,
  };

  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-lg font-bold text-text-main">Seguridad Social</h3>
        <p className="text-xs text-text-muted mt-1">
          Días trabajados por alumno en cada mes del período de prácticas.
        </p>
        <ul className="text-xs text-text-muted mt-1 checklist list-emerald-600 pl-5">
          <li>Sólo se contabilizan los días según lo establecido en la relación de alumnos.</li>
        </ul>
      </div>

      <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3">
        <div className="relative w-full sm:w-64">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-text-muted" />
          <input
            type="text"
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            placeholder="Buscar alumno..."
            className="pl-9 pr-8 py-2 text-sm bg-surface-card border border-border-base rounded-lg w-full focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all"
          />
          <LimpiarBusqueda valor={searchTerm} onLimpiar={() => setSearchTerm('')} />
        </div>

        <div className="flex items-center gap-1 bg-surface-hover p-0.5 rounded-lg">
          {([
            { id: 'todos' as FilterType, label: 'Todos' },
            { id: 'conFFE' as FilterType, label: 'Con FFE' },
            { id: 'enCurso' as FilterType, label: 'En curso' },
          ]).map(opt => (
            <button
              key={opt.id}
              onClick={() => setFilterType(opt.id)}
              className={`px-3 py-1.5 text-xs font-bold rounded-md transition-all ${filterType === opt.id
                  ? 'bg-surface-card text-text-main shadow-sm'
                  : 'text-text-muted hover:text-text-main'
                }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {/* GF-119: con filtro, cuantos lo cumplen del total. */}
        <ContadorRegistros visibles={filteredAlumnos.length} total={ctx.ssData.alumnos.length} singular="alumno" />
      </div>

      <SeguridadSocialTable data={filteredData} />
    </div>
  );
}
