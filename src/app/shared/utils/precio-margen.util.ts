/**
 * Costo, margen y precio ligados (plan «Escribir menos», 2.6, y el precio sugerido de Recepción, 2.2 / D9).
 *
 * **Margen** = lo que queda del precio FINAL (precio de venta − descuento) tras pagar el costo, en % de ese
 * precio final: `(final − costo) / final`. Es la misma cuenta que ya muestran la lista de Productos y el
 * resumen de la ficha («Margen 15 %»), así el campo y el resumen nunca dicen dos cosas distintas.
 *
 * Todo el dinero se calcula en **céntimos enteros** (sin 0,1 + 0,2 = 0,30000000000000004).
 * Puro: sin Angular (spec en Node).
 */

/** Convierte lo que deja un `<input type=number>` (number, texto con coma, vacío) en número; NaN si no hay dato. */
export function leerNumero(valor: unknown): number {
  if (typeof valor === 'number') return valor;
  if (valor === null || valor === undefined) return NaN;
  const t = String(valor).trim().replace(',', '.');
  return t === '' ? NaN : Number(t);
}

/** Soles → céntimos enteros (redondeo comercial: 0,005 sube). */
export function aCentimos(soles: number): number {
  // 2,675 × 100 = 267,49999999999997 en coma flotante: se corta a 6 decimales antes de redondear.
  const centimos = Number((Math.abs(soles) * 100).toFixed(6));
  return (soles < 0 ? -1 : 1) * Math.round(centimos);
}

/** Redondeo a 2 decimales sin el error de coma flotante. */
export function redondearSoles(soles: number): number {
  return aCentimos(soles) / 100;
}

/** Sube al siguiente múltiplo de S/ 0,10 (28,91 → 29,00; 28,90 → 28,90): nunca deja un margen menor al pedido. */
export function redondearADiez(soles: number): number {
  const c = aCentimos(soles);
  return (Math.ceil(c / 10) * 10) / 100;
}

/** Margen en % con un decimal, o null si no se puede calcular (sin costo o sin precio final). */
export function margenDe(costo: unknown, precioVenta: unknown, descuento: unknown = 0): number | null {
  const c = leerNumero(costo);
  const v = leerNumero(precioVenta);
  const d = Number.isFinite(leerNumero(descuento)) ? leerNumero(descuento) : 0;
  if (!(c > 0) || !Number.isFinite(v)) return null;
  const final = aCentimos(v) - aCentimos(d);
  if (final <= 0) return null;
  const pct = ((final - aCentimos(c)) / final) * 100;
  return Math.round(pct * 10) / 10;
}

/** Margen válido para calcular un precio: de −99 % a 99,9 % (con 100 % el precio sería infinito). */
export const MARGEN_MINIMO = -99;
export const MARGEN_MAXIMO = 99.9;

export function margenValido(margen: unknown): boolean {
  const m = leerNumero(margen);
  return Number.isFinite(m) && m >= MARGEN_MINIMO && m <= MARGEN_MAXIMO;
}

/**
 * Precio de venta que deja `margen` % sobre el precio final, sumando el descuento de la ficha (que se
 * resta al vender). null si falta el costo o el margen no sirve. `redondeo10` sube a S/ 0,10.
 */
export function precioParaMargen(costo: unknown, margen: unknown, descuento: unknown = 0, redondeo10 = false): number | null {
  const c = leerNumero(costo);
  const m = leerNumero(margen);
  const d = Number.isFinite(leerNumero(descuento)) && leerNumero(descuento) > 0 ? leerNumero(descuento) : 0;
  if (!(c > 0) || !margenValido(m)) return null;
  const final = c / (1 - m / 100);
  const precio = final + d;
  return redondeo10 ? redondearADiez(precio) : redondearSoles(precio);
}

/** Qué campo tocó el usuario. */
export type CampoPrecio = 'costo' | 'margen' | 'precio' | 'descuento' | 'redondeo';

export interface EstadoPrecio {
  costo: number | null;
  margen: number | null;
  precio: number | null;
  descuento: number | null;
}

function numeroONull(v: unknown): number | null {
  const n = leerNumero(v);
  return Number.isFinite(n) ? n : null;
}

/**
 * Recalcula los otros campos después de que el usuario tocó `campo` (SOLO tras una acción del usuario:
 * asignar desde código no vuelve a llamar aquí, así no hay bucles).
 *
 * - costo   → con margen escrito, el precio sale del margen; sin margen, el margen sale del precio.
 * - margen  → el precio sale del margen (si hay costo).
 * - precio  → el margen sale del precio (si hay costo).
 * - descuento → el precio se queda; el margen se recalcula.
 * - redondeo → con margen, vuelve a sacar el precio (ahora redondeado).
 *
 * Nunca borra lo que escribió el usuario: si no se puede calcular, el otro campo queda como estaba.
 */
export function recalcularPrecio(campo: CampoPrecio, estado: EstadoPrecio, redondeo10 = false): EstadoPrecio {
  const s: EstadoPrecio = {
    costo: numeroONull(estado.costo),
    margen: numeroONull(estado.margen),
    precio: numeroONull(estado.precio),
    descuento: numeroONull(estado.descuento),
  };
  const desdeMargen = () => {
    const p = precioParaMargen(s.costo, s.margen, s.descuento, redondeo10);
    return p === null ? s : { ...s, precio: p };
  };
  const desdePrecio = () => {
    const m = margenDe(s.costo, s.precio, s.descuento);
    return m === null ? s : { ...s, margen: m };
  };
  switch (campo) {
    case 'margen':
    case 'redondeo':
      return s.margen === null ? s : desdeMargen();
    case 'costo':
      return s.margen !== null && margenValido(s.margen) ? desdeMargen() : desdePrecio();
    case 'precio':
    case 'descuento':
      return desdePrecio();
  }
}

/**
 * Precio sugerido al recibir mercadería (D9): con el margen VIGENTE del producto (su precio de venta y
 * descuento de hoy contra su costo anterior), ¿a cuánto habría que venderlo con el costo nuevo?
 * null si no hay costo anterior, precio o costo nuevo, o si el costo no cambió.
 */
export interface SugerenciaPrecio {
  margenActual: number;
  precioSugerido: number;
  /** El precio de venta de hoy, para comparar. */
  precioActual: number;
}

export function precioSugeridoRecepcion(
  costoAnterior: unknown,
  costoNuevo: unknown,
  precioVenta: unknown,
  descuento: unknown = 0,
): SugerenciaPrecio | null {
  const antes = leerNumero(costoAnterior);
  const ahora = leerNumero(costoNuevo);
  const venta = leerNumero(precioVenta);
  if (!(antes > 0) || !(ahora > 0) || !(venta > 0)) return null;
  if (aCentimos(antes) === aCentimos(ahora)) return null;
  const margen = margenDe(antes, venta, descuento);
  if (margen === null || !margenValido(margen)) return null;
  const precio = precioParaMargen(ahora, margen, descuento, false);
  if (precio === null) return null;
  return { margenActual: margen, precioSugerido: precio, precioActual: redondearSoles(venta) };
}

/** «S/ 1,234.50» igual que el resto del panel (punto decimal, coma de miles), sin depender del navegador. */
export function soles(valor: number): string {
  const n = redondearSoles(Math.abs(valor));
  const [entero, dec] = n.toFixed(2).split('.');
  return `${valor < 0 && n > 0 ? '-' : ''}S/ ${entero.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${dec}`;
}

/** «18 %», «18.5 %». */
export function porcentaje(valor: number): string {
  const r = Math.round(valor * 10) / 10;
  return `${Number.isInteger(r) ? r.toFixed(0) : r.toFixed(1)} %`;
}
