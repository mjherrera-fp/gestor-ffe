/**
 * GF-119: cuantos registros muestra un listado. Sin filtro, el total
 * ("25 alumnos"); con filtro, los que lo cumplen del total ("10 de 25
 * alumnos"). El nombre va en singular o plural segun el numero que lo
 * acompana: "1 alumno", "1 de 25 alumnos".
 */
export function textoContador(visibles: number, total: number, singular: string, plural = `${singular}s`): string {
  const nombre = (n: number) => (n === 1 ? singular : plural);
  return visibles === total ? `${total} ${nombre(total)}` : `${visibles} de ${total} ${nombre(total)}`;
}
