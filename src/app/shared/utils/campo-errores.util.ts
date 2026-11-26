/**
 * Errores por campo con la regla «premiar pronto, castigar tarde» (Baymard, GitHub Primer).
 *
 * Puro: la directiva `appCampo` solo traduce eventos del DOM (tecla, salir del campo, guardar) a
 * `siguienteEstado()` y pinta el resultado. Reglas:
 *
 * 1. Un error NUEVO aparece al **salir** del campo, y solo si el campo **no está vacío**
 *    (salir de un campo vacío no castiga: puede que aún no le toque).
 * 2. El obligatorio vacío se marca **al guardar**.
 * 3. Un campo que **ya está en error** se revalida con **cada tecla**: el error se va en cuanto
 *    se corrige (o cambia de texto si el problema pasa a ser otro).
 * 4. Escribir en un campo sin error no muestra nada hasta salir de él.
 *
 * Una regla devuelve `null` si el valor es bueno, o el texto del error en **usted** («Ingrese el
 * nombre de la marca»). Si el campo ya pinta su propio error (p. ej. `app-campo-documento`), la
 * regla puede devolver `{ mensaje, aparte: true }`: cuenta para el foco y el resumen, pero
 * `appCampo` no repite el texto debajo.
 */

export interface ErrorCampo {
  mensaje: string;
  /** El propio control ya muestra el texto: no se repite debajo (sí cuenta para foco y resumen). */
  aparte: boolean;
}

export type ResultadoRegla = string | null | undefined | false | { mensaje: string; aparte?: boolean };

export interface Regla<T = any> {
  (valor: T): ResultadoRegla;
  /** Marca de las reglas de obligatorio: la regla de secciones distingue «pendiente» de «opcional». */
  readonly obligatoria?: boolean;
}

export type EventoCampo = 'tecla' | 'salir' | 'guardar' | 'reiniciar';

/** Lo que se ve: el error mostrado o null. */
export interface EstadoCampo {
  visible: ErrorCampo | null;
}

export const ESTADO_CAMPO_INICIAL: EstadoCampo = Object.freeze({ visible: null });

/** Vacío para la regla 1: null, undefined, texto en blanco, NaN o lista vacía. `0` y `false` no son vacíos. */
export function esVacio(valor: unknown): boolean {
  if (valor === null || valor === undefined) return true;
  if (typeof valor === 'string') return valor.trim() === '';
  if (typeof valor === 'number') return Number.isNaN(valor);
  if (Array.isArray(valor)) return valor.length === 0;
  return false;
}

function aError(r: ResultadoRegla): ErrorCampo | null {
  if (r === null || r === undefined || r === false) return null;
  if (typeof r === 'string') return r.trim() ? { mensaje: r, aparte: false } : null;
  return r.mensaje?.trim() ? { mensaje: r.mensaje, aparte: !!r.aparte } : null;
}

/** Primer error de la lista de reglas (en el orden declarado) o null. */
export function evaluarReglas<T>(valor: T, reglas: Regla<T> | readonly Regla<T>[] | null | undefined): ErrorCampo | null {
  const lista = !reglas ? [] : Array.isArray(reglas) ? reglas : [reglas as Regla<T>];
  for (const regla of lista) {
    const e = aError(regla(valor));
    if (e) return e;
  }
  return null;
}

/** ¿Alguna de las reglas es de obligatorio? */
export function tieneObligatoria(reglas: Regla | readonly Regla[] | null | undefined): boolean {
  const lista = !reglas ? [] : Array.isArray(reglas) ? reglas : [reglas as Regla];
  return lista.some((r) => r.obligatoria === true);
}

function igual(a: ErrorCampo | null, b: ErrorCampo | null): boolean {
  return a === b || (!!a && !!b && a.mensaje === b.mensaje && a.aparte === b.aparte);
}

/**
 * La máquina de estados del campo. Devuelve el MISMO objeto si nada cambió (así la directiva no
 * toca el DOM de balde).
 */
export function siguienteEstado<T>(
  estado: EstadoCampo,
  evento: EventoCampo,
  valor: T,
  reglas: Regla<T> | readonly Regla<T>[] | null | undefined,
): EstadoCampo {
  let visible: ErrorCampo | null;
  switch (evento) {
    case 'reiniciar':
      visible = null;
      break;
    case 'guardar':
      visible = evaluarReglas(valor, reglas);
      break;
    case 'salir':
      visible = estado.visible || !esVacio(valor) ? evaluarReglas(valor, reglas) : null;
      break;
    case 'tecla':
    default:
      visible = estado.visible ? evaluarReglas(valor, reglas) : null;
      break;
  }
  return igual(visible, estado.visible) ? estado : { visible };
}

/* ── Resumen al guardar ─────────────────────────────────────────────────────────────────────── */

export interface ErrorConCampo {
  /** id del control (para el foco y el enlace del resumen). */
  id: string;
  /** Etiqueta del campo («Nombre o razón social»), para el resumen. */
  etiqueta?: string;
  mensaje: string;
}

/** A partir de cuántos errores se muestra el resumen arriba (Primer). */
export const UMBRAL_RESUMEN = 3;

export interface PlanErrores {
  total: number;
  /** id del primer campo con error (en el orden de la ficha), o null. */
  primero: string | null;
  /** true con tres errores o más: el foco va al resumen y este enlaza a cada campo. */
  resumen: boolean;
}

export function planDeErrores(errores: readonly ErrorConCampo[]): PlanErrores {
  return {
    total: errores.length,
    primero: errores[0]?.id ?? null,
    resumen: errores.length >= UMBRAL_RESUMEN,
  };
}

/** «1 campo por revisar» / «3 campos por revisar». */
export function tituloResumen(total: number): string {
  return total === 1 ? 'Hay 1 campo por revisar' : `Hay ${total} campos por revisar`;
}

/* ── Reglas de uso común (textos en usted) ───────────────────────────────────────────────────── */

/** Obligatorio: vacío → `mensaje`. Ej.: `obligatorio('Ingrese el nombre de la marca.')`. */
export function obligatorio(mensaje: string): Regla {
  const regla = ((valor: unknown) => (esVacio(valor) ? mensaje : null)) as Regla;
  Object.defineProperty(regla, 'obligatoria', { value: true });
  return regla;
}

/** Largo máximo de un texto (sin contar espacios de los extremos). */
export function largoMaximo(maximo: number, mensaje?: string): Regla {
  return (valor: unknown) => {
    const t = typeof valor === 'string' ? valor.trim() : '';
    return t.length > maximo ? mensaje ?? `Use como máximo ${maximo} caracteres (lleva ${t.length}).` : null;
  };
}

/** Largo mínimo de un texto no vacío (el vacío lo decide `obligatorio`). */
export function largoMinimo(minimo: number, mensaje?: string): Regla {
  return (valor: unknown) => {
    const t = typeof valor === 'string' ? valor.trim() : '';
    return t && t.length < minimo ? mensaje ?? `Escriba al menos ${minimo} caracteres.` : null;
  };
}

const PATRON_CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Correo opcional: vacío es válido; si hay algo, debe tener forma de correo. */
export function correo(mensaje = 'Revise el correo: debe tener la forma nombre@dominio.pe.'): Regla {
  return (valor: unknown) => {
    const t = typeof valor === 'string' ? valor.trim() : '';
    return t && !PATRON_CORREO.test(t) ? mensaje : null;
  };
}

/** URL opcional que empiece por http:// o https://. */
export function url(mensaje = 'Revise la dirección: debe empezar por https://'): Regla {
  return (valor: unknown) => {
    const t = typeof valor === 'string' ? valor.trim() : '';
    return t && !/^https?:\/\/[^\s/]+\.[^\s]{2,}/i.test(t) ? mensaje : null;
  };
}

/**
 * Formato fijo (RUC, ubigeo, serie…): un texto no vacío debe cumplir `formato`. El vacío lo decide `obligatorio`.
 * Ej.: `patron(/^[0-9]{11}$/, 'El RUC lleva 11 dígitos.')`.
 */
export function patron(formato: RegExp, mensaje: string): Regla {
  return (valor: unknown) => {
    const t = typeof valor === 'string' ? valor.trim() : valor === null || valor === undefined ? '' : String(valor);
    return t && !formato.test(t) ? mensaje : null;
  };
}

/** Número entero o decimal dentro de un rango (los extremos valen). El vacío lo decide `obligatorio`. */
export function numeroEntre(minimo: number, maximo: number, mensaje: string): Regla {
  return (valor: unknown) => {
    if (esVacio(valor)) return null;
    const n = typeof valor === 'number' ? valor : Number(String(valor).replace(',', '.'));
    return Number.isFinite(n) && n >= minimo && n <= maximo ? null : mensaje;
  };
}

/** Aplica `regla` solo cuando `condicion()` es verdadera (p. ej. «la clave es obligatoria si aún no hay una»). */
export function cuando(condicion: () => boolean, regla: Regla): Regla {
  const r = ((valor: unknown) => (condicion() ? regla(valor) : null)) as Regla;
  Object.defineProperty(r, 'obligatoria', { get: () => regla.obligatoria === true });
  return r;
}
