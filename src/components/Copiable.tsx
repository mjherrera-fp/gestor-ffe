import React, { useEffect, useRef, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { Title } from './Title.tsx';

/** Copia texto plano al portapapeles, con respaldo si la API no esta disponible. */
export async function copiarTexto(texto: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(texto);
    return true;
  } catch {
    const area = document.createElement('textarea');
    area.value = texto;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    try { return document.execCommand('copy'); } catch { return false; } finally { area.remove(); }
  }
}

interface BotonCopiarProps {
  /** Lo que se copia, sin formato. */
  texto: string;
  /** Siempre visible; por defecto solo al pasar por encima del grupo `copiable`. */
  visible?: boolean;
}

/**
 * Icono de copiar: al pulsarlo copia el texto plano y pasa a un check un
 * momento. Se muestra al pasar por encima del elemento con `group/copiable`
 * que lo contiene, o al tener el foco dentro. No ocupa el clic del padre.
 */
export function BotonCopiar({ texto, visible }: BotonCopiarProps) {
  const [copiado, setCopiado] = useState(false);
  const temporizador = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(temporizador.current), []);

  const copiar = async (e: React.SyntheticEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!(await copiarTexto(texto))) return;
    setCopiado(true);
    clearTimeout(temporizador.current);
    temporizador.current = setTimeout(() => setCopiado(false), 1500);
  };

  return (
    <Title text={copiado ? 'Copiado' : 'Copiar'} className="shrink-0 inline-flex">
      <span
        role="button"
        tabIndex={0}
        aria-label={`Copiar ${texto}`}
        data-copiar={texto}
        onClick={copiar}
        onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') copiar(e); }}
        className={`inline-flex items-center justify-center rounded p-0.5 cursor-pointer transition-opacity focus:opacity-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 ${
          copiado
            ? 'opacity-100 text-success'
            : `${visible ? 'opacity-100' : 'opacity-0 group-hover/copiable:opacity-100 group-focus-within/copiable:opacity-100'} text-text-muted hover:text-primary hover:bg-surface-hover`
        }`}
      >
        {copiado ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
      </span>
    </Title>
  );
}

/**
 * GF-113: un campo de formulario con su icono de copiar al lado. Copia el
 * valor tal y como se lee (una fecha, dd/mm/aaaa). Sin valor, guarda el hueco
 * del icono para que los campos no bailen.
 */
export function CampoCopiable({ texto, children, className = '' }: { texto?: string | number | null; children: React.ReactNode; className?: string }) {
  const valor = texto === null || texto === undefined ? '' : String(texto).trim();
  return (
    <div className={`group/copiable flex items-center gap-1 min-w-0 ${className}`}>
      <div className="flex-1 min-w-0">{children}</div>
      {valor ? <BotonCopiar texto={valor} /> : <span className="w-4 shrink-0" aria-hidden="true" />}
    </div>
  );
}

interface CopiableProps {
  /** Lo que se copia, sin formato. Vacio: se muestra el contenido sin icono. */
  texto?: string | null;
  /** Lo que se ve; por defecto el propio texto. */
  children?: React.ReactNode;
  /** Corta el texto con puntos suspensivos en vez de partirlo. */
  truncar?: boolean;
  className?: string;
}

/**
 * GF-99: dato de contacto que se puede copiar. Al pasar por encima aparece el
 * icono de copiar; al pulsarlo se copia el texto plano y el icono pasa a un
 * check un momento. El icono no ocupa el clic del elemento que lo contiene
 * (una tarjeta que se despliega, un enlace...).
 */
export function Copiable({ texto, children, truncar, className = '' }: CopiableProps) {
  const valor = texto?.trim();
  const contenido = children ?? texto;
  if (!valor) return <>{contenido}</>;

  return (
    <span className={`group/copiable inline-flex items-center gap-1 min-w-0 max-w-full align-middle ${className}`}>
      <span className={truncar ? 'truncate min-w-0' : 'min-w-0 break-words'}>{contenido}</span>
      <BotonCopiar texto={valor} />
    </span>
  );
}
