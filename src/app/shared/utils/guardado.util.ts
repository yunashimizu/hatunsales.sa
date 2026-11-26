/**
 * Guardado de una ficha: el botón NUNCA se apaga (Primer, Atlassian).
 *
 *   listo ──enviar──▶ guardando ──ok──▶ guardado (1,5 s) ──▶ listo
 *                          │
 *                          └──falla──▶ error (banda roja con el motivo y «Reintentar»)
 *
 * - Mientras guarda, un segundo clic (o un segundo Enter) se ignora: una sola petición.
 * - Al fallar, lo escrito no se toca; la ficha enseña la banda hasta que se reintente o se cierre.
 *
 * Puro salvo el temporizador, que se inyecta (en las pruebas, uno falso).
 */

export type EstadoGuardado = 'listo' | 'guardando' | 'guardado' | 'error';

/** Cuánto se queda «Guardado» en el botón (§3.5). */
export const DURACION_GUARDADO_MS = 1500;

export interface Temporizador {
  poner(fn: () => void, ms: number): unknown;
  quitar(id: unknown): void;
}

export const TEMPORIZADOR_REAL: Temporizador = {
  poner: (fn, ms) => setTimeout(fn, ms),
  quitar: (id) => clearTimeout(id as ReturnType<typeof setTimeout>),
};

/** Texto del botón según el estado. `etiqueta` nombra lo que hace: «Crear marca», «Guardar cambios». */
export function textoBotonGuardar(estado: EstadoGuardado, etiqueta: string): string {
  if (estado === 'guardando') return 'Guardando…';
  if (estado === 'guardado') return 'Guardado';
  return etiqueta;
}

/** Icono (Bootstrap Icons) del botón según el estado. */
export function iconoBotonGuardar(estado: EstadoGuardado): string {
  return estado === 'guardando' ? 'bi-arrow-repeat adm-girando' : 'bi-check-lg';
}

/** Cierra la frase con punto si no lo trae («Error interno» → «Error interno.»), para que la banda se lea seguida. */
export function fraseCompleta(texto: string | null | undefined): string {
  const t = (texto ?? '').trim();
  if (!t) return '';
  return /[.!?…:]$/.test(t) ? t : `${t}.`;
}

/** Título de la banda de error: «No se pudo guardar la marca». */
export function tituloErrorGuardado(objeto?: string | null): string {
  const o = (objeto ?? '').trim();
  return o ? `No se pudo guardar ${o}` : 'No se pudieron guardar los cambios';
}

export interface FotoGuardado {
  estado: EstadoGuardado;
  /** Motivo del último fallo (texto del servidor ya traducido) o ''. */
  motivo: string;
}

/**
 * Control del guardado. `alCambiar` se llama con cada transición (la directiva lo vuelca en señales).
 */
export class ControlGuardado {
  private foto: FotoGuardado = { estado: 'listo', motivo: '' };
  private reloj: unknown = null;

  constructor(
    private readonly alCambiar: (foto: FotoGuardado) => void = () => {},
    private readonly temporizador: Temporizador = TEMPORIZADOR_REAL,
    private readonly duracionGuardado = DURACION_GUARDADO_MS,
  ) {}

  get estado(): EstadoGuardado {
    return this.foto.estado;
  }

  get motivo(): string {
    return this.foto.motivo;
  }

  get ocupado(): boolean {
    return this.foto.estado === 'guardando';
  }

  /** Intenta empezar a guardar. false si ya hay un guardado en curso (el doble clic se ignora). */
  empezar(): boolean {
    if (this.ocupado) return false;
    this.limpiarReloj();
    this.poner({ estado: 'guardando', motivo: '' });
    return true;
  }

  /** El servidor respondió bien. Con `mostrarGuardado` el botón enseña «Guardado» 1,5 s; si no, vuelve a «listo». */
  exito(mostrarGuardado = true): void {
    this.limpiarReloj();
    if (!mostrarGuardado) {
      this.poner({ estado: 'listo', motivo: '' });
      return;
    }
    this.poner({ estado: 'guardado', motivo: '' });
    this.reloj = this.temporizador.poner(() => {
      this.reloj = null;
      if (this.foto.estado === 'guardado') this.poner({ estado: 'listo', motivo: '' });
    }, this.duracionGuardado);
  }

  /** El servidor falló: queda la banda con el motivo. */
  fallo(motivo: string): void {
    this.limpiarReloj();
    this.poner({ estado: 'error', motivo: fraseCompleta(motivo) || 'Intente de nuevo en unos segundos.' });
  }

  /** Vuelve a «listo» (al cerrar o al reabrir la ficha). */
  reiniciar(): void {
    this.limpiarReloj();
    if (this.foto.estado !== 'listo' || this.foto.motivo) this.poner({ estado: 'listo', motivo: '' });
  }

  /** Al destruir la ficha: que el reloj no dispare sobre algo que ya no existe. */
  destruir(): void {
    this.limpiarReloj();
  }

  private poner(foto: FotoGuardado): void {
    this.foto = foto;
    this.alCambiar(foto);
  }

  private limpiarReloj(): void {
    if (this.reloj !== null) {
      this.temporizador.quitar(this.reloj);
      this.reloj = null;
    }
  }
}
