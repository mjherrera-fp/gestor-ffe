import { Car } from 'lucide-react';
import { Title } from '../../../components/Title.tsx';
import type { Alumno } from '../../../types/index.ts';

/**
 * GF-123: coche gris si tiene carnet de conducir; azul si además tiene
 * coche. Sin carnet no se muestra nada.
 */
export function IconoCarnet({ alumno, className = 'h-3.5 w-3.5' }: { alumno: Pick<Alumno, 'carnetConducir' | 'coche'>; className?: string }) {
  if (!alumno.carnetConducir) return null;
  const conCoche = !!alumno.coche;
  const texto = conCoche ? 'Tiene carnet de conducir y coche' : 'Tiene carnet de conducir (sin coche)';
  return (
    <Title text={texto} className="flex">
      <span
        aria-label={texto}
        data-carnet={conCoche ? 'coche' : 'carnet'}
        className={`inline-flex items-center ${conCoche ? 'text-info-strong' : 'text-text-muted'}`}
      >
        <Car className={className} />
      </span>
    </Title>
  );
}
