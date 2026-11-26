/**
 * «Recientes»: lo último que el usuario eligió en un campo (almacén, proveedor, placa…),
 * para ofrecerlo primero la próxima vez y no volver a escribirlo.
 *
 * Todo es puro: `agregarReciente` no toca el almacenamiento y `crearRecientes` recibe de
 * dónde sacar el `Storage`. Así se prueba en Node y el servicio de Angular queda como pegamento.
 * Si el almacenamiento falla (modo privado, cuota llena, sin permiso), la lista sigue
 * funcionando en memoria mientras la pestaña esté abierta.
 */

/**
 * Claves de lista que existen hoy. `ficha_crear_otro:<ficha>` guarda la casilla «Crear otro al
 * guardar» de cada ficha como una lista de un solo elemento (`[true]` / `[false]`, ver `crear-otro.util`).
 */
export type TipoReciente =
  | 'almacen'
  | 'proveedor'
  | 'transportista'
  | 'placa'
  | 'conductor'
  | 'medio_pago'
  /** Margen recordado por categoría en la ficha de Productos (lista de { id, margen }). */
  | 'margen_categoria'
  | `ficha_crear_otro:${string}`;

/** Cuántos se recuerdan por tipo. */
export const MAX_RECIENTES = 8;

/** Prefijo de las claves de localStorage (mismo estilo que `hs.panel.menu`). */
export const PREFIJO_RECIENTES = 'hs.recientes.';

/** Lo único que se necesita de `Storage`. */
export interface AlmacenTexto {
  getItem(clave: string): string | null;
  setItem(clave: string, valor: string): void;
  removeItem?(clave: string): void;
}

/** Identidad de un elemento: dos con la misma clave son «el mismo». */
export type ClaveReciente<T> = (item: T) => unknown;

/** Por defecto: los textos se comparan sin espacios de los extremos ni mayúsculas; lo demás por valor. */
function claveBasica(item: unknown): unknown {
  return typeof item === 'string' ? item.trim().toLocaleLowerCase('es') : item;
}

/** ¿Es algo que vale la pena recordar? Fuera null, undefined, texto vacío o en blanco. */
function esRecordable(item: unknown): boolean {
  if (item === null || item === undefined) return false;
  if (typeof item === 'string') return item.trim() !== '';
  if (typeof item === 'number') return Number.isFinite(item);
  return true;
}

/**
 * Pone `item` primero. Si ya estaba, se mueve al frente (sin duplicar) y toma la nueva
 * escritura. Devuelve una lista nueva de a lo sumo `max` elementos; no modifica `lista`.
 *
 * Para objetos pase `clave` (p. ej. `(p) => p.id`): sin ella se comparan por referencia.
 */
export function agregarReciente<T>(
  lista: readonly T[] | null | undefined,
  item: T,
  max: number = MAX_RECIENTES,
  clave: ClaveReciente<T> = claveBasica,
): T[] {
  const tope = Number.isFinite(max) ? Math.max(0, Math.floor(max)) : MAX_RECIENTES;
  const actual = Array.isArray(lista) ? [...lista] : [];
  if (!esRecordable(item)) return actual.slice(0, tope);

  const nuevo = typeof item === 'string' ? (item.trim() as unknown as T) : item;
  const k = clave(nuevo);
  const sinRepetido = actual.filter((existente) => !Object.is(clave(existente), k));
  return [nuevo, ...sinRepetido].slice(0, tope);
}

export interface Recientes {
  /** Lo reciente de ese tipo, el más nuevo primero. Nunca lanza. */
  listar<T = string>(tipo: TipoReciente): T[];
  /** Recuerda un elemento y devuelve la lista resultante. Nunca lanza. */
  agregar<T = string>(tipo: TipoReciente, item: T, clave?: ClaveReciente<T>, max?: number): T[];
  /** Olvida la lista de ese tipo. */
  limpiar(tipo: TipoReciente): void;
}

/**
 * Recientes sobre un almacenamiento que puede no existir o fallar.
 * `obtenerAlmacen` se llama en cada operación y puede lanzar o devolver null.
 */
export function crearRecientes(obtenerAlmacen: () => AlmacenTexto | null | undefined): Recientes {
  const memoria = new Map<TipoReciente, unknown[]>();

  const almacen = (): AlmacenTexto | null => {
    try {
      return obtenerAlmacen() ?? null;
    } catch {
      return null;
    }
  };

  const leer = <T>(tipo: TipoReciente): T[] => {
    const a = almacen();
    if (a) {
      try {
        const texto = a.getItem(PREFIJO_RECIENTES + tipo);
        if (texto !== null) {
          const valor: unknown = JSON.parse(texto);
          if (Array.isArray(valor)) {
            const limpia = valor.filter(esRecordable); // un null o un texto vacío colado en el almacenamiento no sirve
            memoria.set(tipo, limpia);
            return [...limpia] as T[];
          }
          return [];
        }
        // Sin nada guardado: lo que haya en memoria (p. ej. si antes falló la escritura) sigue valiendo.
      } catch {
        /* lectura o JSON dañado: se usa la memoria */
      }
    }
    return [...((memoria.get(tipo) as T[] | undefined) ?? [])];
  };

  return {
    listar: <T = string>(tipo: TipoReciente): T[] => leer<T>(tipo),

    agregar: <T = string>(tipo: TipoReciente, item: T, clave?: ClaveReciente<T>, max: number = MAX_RECIENTES): T[] => {
      const lista = agregarReciente<T>(leer<T>(tipo), item, max, clave);
      memoria.set(tipo, lista);
      const a = almacen();
      if (a) {
        try {
          a.setItem(PREFIJO_RECIENTES + tipo, JSON.stringify(lista));
        } catch {
          /* cuota llena o sin permiso: queda en memoria */
        }
      }
      return [...lista];
    },

    limpiar: (tipo: TipoReciente): void => {
      memoria.delete(tipo);
      const a = almacen();
      if (!a) return;
      try {
        if (a.removeItem) a.removeItem(PREFIJO_RECIENTES + tipo);
        else a.setItem(PREFIJO_RECIENTES + tipo, '[]');
      } catch {
        /* sin permiso: no importa */
      }
    },
  };
}
