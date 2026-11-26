/**
 * Regla de secciones (plan §3.3): la cinta métrica que dice cuánto falta y dónde está el error en
 * las fichas de tres secciones o más (Productos, Clientes empresa, Guía).
 *
 *   ● completa   (oro)    todos sus obligatorios tienen valor y ninguno tiene error
 *   ◆ con errores (rojo)   algún campo muestra un error; la marca lleva cuántos
 *   ○ pendiente  (platino) falta algún obligatorio, o es una sección opcional sin nada escrito
 *
 * Puro: el componente `app-seccion-ficha` le pasa el estado de sus campos.
 */

export type EstadoSeccion = 'completa' | 'error' | 'pendiente';

export interface CampoDeSeccion {
  /** El campo tiene una regla de obligatorio. */
  obligatorio: boolean;
  /** El valor está vacío (ver `esVacio`). */
  vacio: boolean;
  /** El campo muestra un error ahora mismo. */
  error: boolean;
}

export interface ResumenSeccion {
  estado: EstadoSeccion;
  /** Cuántos campos de la sección muestran error. */
  errores: number;
  /** Texto a la derecha del título: «Completa», «2 por revisar», «Pendiente», «Pendiente · opcional». */
  texto: string;
  /** Texto para lectores de pantalla en la marca: «Precios: 2 por revisar». */
  etiqueta: string;
}

export function resumirSeccion(titulo: string, campos: readonly CampoDeSeccion[]): ResumenSeccion {
  const errores = campos.filter((c) => c.error).length;
  const obligatorios = campos.filter((c) => c.obligatorio);
  const opcional = obligatorios.length === 0;
  let estado: EstadoSeccion;
  if (errores > 0) estado = 'error';
  else if (opcional) estado = campos.some((c) => !c.vacio) ? 'completa' : 'pendiente';
  else estado = obligatorios.every((c) => !c.vacio) ? 'completa' : 'pendiente';

  const texto =
    estado === 'error' ? `${errores} por revisar` : estado === 'completa' ? 'Completa' : opcional ? 'Pendiente · opcional' : 'Pendiente';
  return { estado, errores, texto, etiqueta: `${titulo.trim()}: ${texto}` };
}

/** Avance de la ficha entera (para una barra o un «2 de 4»): secciones completas sobre el total. */
export function avanceFicha(resumenes: readonly ResumenSeccion[]): { completas: number; total: number } {
  return { completas: resumenes.filter((r) => r.estado === 'completa').length, total: resumenes.length };
}
