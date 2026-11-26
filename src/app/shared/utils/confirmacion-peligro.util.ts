/**
 * Texto de la confirmación de lo irreversible (plan V3): una sola regla para todo el panel.
 *
 * Una confirmación destructiva EXIGE un verbo y el nombre de lo que se va a perder:
 *
 *   título   «¿Eliminar al proveedor Aceros del Centro?»
 *   botones  «Eliminar proveedor»  /  «Conservar»      (nunca «Sí» / «Cancelar»)
 *
 * Lógica pura (sin Angular ni SweetAlert): `AlertService.confirmarPeligro` solo traduce esto a un diálogo.
 */

/** Cómo se antepone el objeto en el título. «a» personal para personas: «al proveedor», «a la clienta». */
export type ArticuloObjeto = 'el' | 'la' | 'los' | 'las' | 'al' | 'a la' | 'a los' | 'a las';

interface PeligroComun {
  /** Verbo en infinitivo: «Eliminar», «Anular», «Cancelar», «Desactivar». Es lo que dice el botón. */
  verbo: string;
  /** Qué es, en singular y sin artículo: «proveedor», «categoría», «cotización». */
  objeto: string;
  /** Artículo del título (por defecto «el»). Personas: «al» / «a la» («¿Eliminar al proveedor …?»). */
  articulo?: ArticuloObjeto;
  /** Qué pasa al confirmar (una o dos frases). Sin HTML salvo `allowHtml`. */
  mensaje?: string;
  /** El mensaje es HTML propio (se sanea antes de mostrarlo); escape los datos del usuario. */
  allowHtml?: boolean;
  /** Botón seguro; «Conservar» por defecto. Para otras acciones: «Mantener el pedido», «Seguir editando». */
  conservar?: string;
  /** Sustituye a «Verbo objeto» cuando el texto largo no cabe o suena raro («Anular boleta»). */
  textoConfirmar?: string;
  /** Icono del diálogo (por defecto, advertencia). */
  type?: 'warning' | 'error' | 'info' | 'question';
}

/**
 * Con nombre (lo normal: «Aceros del Centro») o, si lo que se confirma es único y no tiene nombre
 * propio («la emisión electrónica», «la imagen»), `unico: true`.
 */
export type PeligroConfig = PeligroComun & ({ nombre: string; unico?: false } | { unico: true; nombre?: undefined });

export interface ConfirmacionPeligro {
  title: string;
  confirmText: string;
  cancelText: string;
}

export const TEXTO_CONSERVAR = 'Conservar';

function limpio(valor: unknown): string {
  return String(valor ?? '')
    .replace(/\s+/g, ' ')
    .trim();
}

function mayuscula(texto: string): string {
  return texto ? texto.charAt(0).toUpperCase() + texto.slice(1) : texto;
}

/**
 * Arma título y botones. Lanza si falta el verbo o el objeto (es un error de programación, y el tipo ya
 * lo impide). Si el nombre llega vacío (un registro sin nombre) el título omite el nombre en vez de fallar.
 */
export function armarConfirmacionPeligro(config: PeligroConfig): ConfirmacionPeligro {
  const verbo = mayuscula(limpio(config.verbo));
  const objeto = limpio(config.objeto);
  if (!verbo || !objeto) {
    throw new Error('confirmarPeligro exige un verbo y el objeto que se va a perder (p. ej. «Eliminar» + «proveedor»).');
  }
  const articulo = config.articulo ?? 'el';
  const nombre = config.unico ? '' : limpio(config.nombre);
  const partes = [verbo, articulo, objeto, nombre].filter(Boolean);
  return {
    title: `¿${partes.join(' ')}?`,
    confirmText: limpio(config.textoConfirmar) || `${verbo} ${objeto}`,
    cancelText: limpio(config.conservar) || TEXTO_CONSERVAR,
  };
}
