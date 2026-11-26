/**
 * Fallos de las pantallas que dependen de funciones nuevas del servidor (tanda C1a). El front puede desplegarse
 * antes que el back (404) y el back antes que el SQL: ninguna de las dos cosas debe romper la pantalla.
 * Puro: quien llama pasa el estado HTTP y el motivo ya traducido (`mensajeDeError`).
 */
export type TipoFallo = 'no-disponible' | 'sin-permiso' | 'fallo';

export interface FalloPantalla {
  tipo: TipoFallo;
  titulo: string;
  detalle: string;
  /** Tiene sentido ofrecer «Reintentar». */
  reintentable: boolean;
}

/** `que` completa la frase «No se pudo cargar …» (p. ej. «la actividad»). */
export function describirFallo(estado: number | null | undefined, motivo: string, que: string): FalloPantalla {
  if (estado === 404) {
    return {
      tipo: 'no-disponible',
      titulo: 'El servidor todavía no tiene esta función',
      detalle: `Para ver ${que} hace falta actualizar el servidor. El resto del panel funciona igual.`,
      reintentable: true,
    };
  }
  if (estado === 403) {
    return { tipo: 'sin-permiso', titulo: 'Solo para el administrador', detalle: `Su usuario no puede ver ${que}.`, reintentable: false };
  }
  return {
    tipo: 'fallo',
    titulo: `No se pudo cargar ${que}`,
    detalle: motivo?.trim() || 'Revise la conexión e intente de nuevo.',
    reintentable: true,
  };
}
