/**
 * Ayudas puras de Recepción (Tanda C2, plan «Escribir menos» 2.1–2.3). Sin Angular (spec en Node).
 */

/**
 * N.º de guía en formato serie-número: mayúsculas, sin espacios de sobra y con guion entre la serie
 * (4 caracteres que empiezan con letra o son «0001»…) y el número. «t001 123» → «T001-123»;
 * «eg01/00045» → «EG01-00045»; «T001000123» → «T001-000123». Lo que no encaja se deja en mayúsculas.
 * No rellena ceros: el número se compara tal cual con las guías ya registradas.
 */
export function formatearGuia(texto: string | null | undefined): string {
  const t = String(texto ?? '').toUpperCase().replace(/\s+/g, ' ').trim();
  if (!t) return '';
  const separado = t.match(/^([A-Z][A-Z0-9]{3}|\d{4})\s*[-_/ .]\s*(\d{1,8})$/);
  if (separado) return `${separado[1]}-${separado[2]}`;
  const junto = t.match(/^([A-Z][A-Z0-9]{3})(\d{1,8})$/);
  if (junto && /\d/.test(junto[1])) return `${junto[1]}-${junto[2]}`;
  return t;
}

/** ¿Tiene forma de serie-número? (para la ayuda junto al campo; no bloquea). */
export function guiaConFormato(texto: string | null | undefined): boolean {
  return /^([A-Z][A-Z0-9]{3}|\d{4})-\d{1,8}$/.test(formatearGuia(texto));
}

/**
 * Pone primero los usados más recientemente (en el orden de `recientes`, el último primero) y deja el
 * resto en su orden. Ids como texto: 7 y «7» son el mismo.
 */
export function ordenarPorRecientes<T>(lista: readonly T[] | null | undefined, recientes: readonly unknown[] | null | undefined, id: (x: T) => unknown): T[] {
  const base = Array.isArray(lista) ? [...lista] : [];
  const orden = (Array.isArray(recientes) ? recientes : []).map(String);
  const pos = (x: T) => orden.indexOf(String(id(x)));
  const arriba = base.filter((x) => pos(x) >= 0).sort((a, b) => pos(a) - pos(b));
  return [...arriba, ...base.filter((x) => pos(x) < 0)];
}

/** Almacén a elegir al abrir: el último usado si sigue en la lista; si no, el primero; null sin almacenes. */
export function almacenInicial<T>(lista: readonly T[], recientes: readonly unknown[] | null | undefined, id: (x: T) => unknown): number | null {
  const ids = lista.map((x) => Number(id(x))).filter((n) => Number.isFinite(n) && n > 0);
  const ultimo = (Array.isArray(recientes) ? recientes : []).map(Number).find((n) => ids.includes(n));
  return ultimo ?? ids[0] ?? null;
}

/** Qué hacer con Enter en el buscador de Recepción. El escáner (algo que parece código) gana siempre. */
export type DecisionEnter = 'escaner' | 'elegir-primero' | 'sin-resultados' | 'nada';

export function decidirEnter(texto: string, pareceCodigo: boolean, resultados: number): DecisionEnter {
  if (!texto.trim()) return 'nada';
  if (pareceCodigo) return 'escaner';
  return resultados > 0 ? 'elegir-primero' : 'sin-resultados';
}

/** Lo que interesa de la respuesta de `GET recepcion/guia-repetida` (o null si no sirve: back viejo, error). */
export interface AvisoGuia {
  repetida: boolean;
  modo: 'avisar' | 'bloquear';
  mensaje: string;
  idPrevia: number | null;
}

export function leerGuiaRepetida(r: unknown): AvisoGuia | null {
  const x = r as any;
  if (!x || typeof x !== 'object' || typeof x.repetida !== 'boolean') return null;
  return {
    repetida: x.repetida,
    modo: x.modo === 'bloquear' ? 'bloquear' : 'avisar',
    mensaje: String(x.mensaje ?? '').trim() || (x.repetida ? 'Esta guía de este proveedor ya se registró.' : ''),
    idPrevia: Number(x.recepcion_previa?.id_recepcion) || null,
  };
}

/** ¿El error es el 409 de guía repetida que se puede confirmar? Devuelve el mensaje y la previa. */
export function conflictoGuiaRepetida(error: unknown): { mensaje: string; idPrevia: number | null; fecha: string; almacen: string } | null {
  const e = error as any;
  const cuerpo = e?.error ?? {};
  if (e?.status !== 409 || cuerpo?.codigo !== 'RECEPCION_GUIA_REPETIDA' || cuerpo?.confirmable === false) return null;
  const previa = cuerpo?.recepcion_previa ?? {};
  return {
    mensaje: String(cuerpo?.message ?? 'Esta guía de este proveedor ya se registró.'),
    idPrevia: Number(previa?.id_recepcion) || null,
    fecha: previa?.fecha ? String(previa.fecha).slice(0, 10) : '',
    almacen: String(previa?.almacen ?? ''),
  };
}
