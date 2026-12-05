import { describe, expect, it } from 'vitest';
import { carpetaComun, carpetaDe, destinoCarpeta } from '../src/lib/rutas.ts';

// Las rutas de Windows se escriben con String.raw para no duplicar las barras.
const w = String.raw;

describe('carpetaDe (GF-83)', () => {
  it('devuelve la carpeta del archivo en Windows y en POSIX', () => {
    expect(carpetaDe(w`C:\FFE\docs\Empresa\plan.pdf`)).toBe(w`C:\FFE\docs\Empresa`);
    expect(carpetaDe('/home/p/docs/plan.pdf')).toBe('/home/p/docs');
  });

  it('respeta la raíz', () => {
    expect(carpetaDe(w`C:\plan.pdf`)).toBe('C:\\');
    expect(carpetaDe('/plan.pdf')).toBe('/');
    expect(carpetaDe('plan.pdf')).toBeNull();
  });
});

describe('carpetaComun (GF-83)', () => {
  it('es la carpeta del archivo cuando todos están en la misma', () => {
    expect(carpetaComun([w`C:\FFE\docs\A\x.pdf`, w`C:\FFE\docs\A\y.docx`])).toBe(w`C:\FFE\docs\A`);
  });

  it('es la carpeta más próxima que contiene a todos', () => {
    expect(carpetaComun([
      w`C:\FFE\docs\Empresa\Ana\plan.pdf`,
      w`C:\FFE\docs\Empresa\Luis\plan.pdf`,
      w`C:\FFE\docs\Empresa\relacion.pdf`,
    ])).toBe(w`C:\FFE\docs\Empresa`);
    expect(carpetaComun([w`C:\FFE\docs\A\x.pdf`, w`C:\FFE\docs\B\y.pdf`])).toBe(w`C:\FFE\docs`);
  });

  it('no confunde carpetas con el mismo prefijo de nombre', () => {
    expect(carpetaComun(['/d/docs/Ana/x.pdf', '/d/docs/Anabel/y.pdf'])).toBe('/d/docs');
  });

  it('ignora mayúsculas en Windows pero no en POSIX', () => {
    expect(carpetaComun([w`C:\FFE\Docs\A\x.pdf`, w`c:\ffe\docs\B\y.pdf`])).toBe(w`C:\FFE\Docs`);
    expect(carpetaComun(['/d/Docs/x.pdf', '/d/docs/y.pdf'])).toBe('/d');
  });

  it('devuelve null si no comparten carpeta', () => {
    expect(carpetaComun([w`C:\a\x.pdf`, w`D:\a\y.pdf`])).toBeNull();
    expect(carpetaComun([])).toBeNull();
  });
});

describe('destinoCarpeta (GF-83)', () => {
  it('con un documento selecciona el archivo', () => {
    expect(destinoCarpeta([w`C:\docs\a.pdf`])).toEqual({ ruta: w`C:\docs\a.pdf`, esArchivo: true });
    expect(destinoCarpeta([w`C:\docs\a.pdf`, w`C:\docs\a.pdf`])).toEqual({ ruta: w`C:\docs\a.pdf`, esArchivo: true });
  });

  it('con varios abre la carpeta común', () => {
    expect(destinoCarpeta([w`C:\docs\E\a.pdf`, w`C:\docs\E\b.pdf`])).toEqual({ ruta: w`C:\docs\E`, esArchivo: false });
  });

  it('sin rutas no hay destino', () => {
    expect(destinoCarpeta([])).toBeNull();
    expect(destinoCarpeta([''])).toBeNull();
  });
});
