import { LineaVenta, Receptor, TIPO_BOLETA } from '../../../models/admin.models';

/**
 * Borrador del ticket que el cajero está armando en Vender.
 *
 * Se guarda en el navegador (por usuario) para no perder el ticket al recargar, cambiar de pantalla,
 * vencer la sesión o cerrar la pestaña. Son funciones puras: todo acceso a `localStorage` va con
 * try/catch y nunca lanza (sin almacenamiento, el borrador simplemente no existe).
 */
export interface BorradorTicket {
  v: 1;
  id_usuario: number;
  /** Fecha y hora del guardado (ISO). */
  guardado: string;
  id_almacen: number | null;
  lineas: LineaVenta[];
  receptor: Receptor | null;
  tipo: number;
  observaciones: string;
  correo: string;
  cotizacion: { id: number; codigo: string; id_almacen: number | null } | null;
  /** Clave de idempotencia de ESTE ticket: si el cobro quedó a medias, repetirlo no duplica la venta. */
  clave: string;
  /** Se envió el cobro y no llegó respuesta. */
  cobro_en_curso: boolean;
}

/** Un borrador más viejo que esto se descarta al leerlo. */
export const EDAD_MAXIMA_BORRADOR_MS = 7 * 24 * 60 * 60 * 1000;

const PREFIJO_CLAVE = 'hs.pos.borrador.';

const claveAlmacenamiento = (idUsuario: number): string => `${PREFIJO_CLAVE}${idUsuario}`;

const usuarioValido = (idUsuario: unknown): idUsuario is number =>
  typeof idUsuario === 'number' && Number.isInteger(idUsuario) && idUsuario > 0;

const esObjeto = (valor: unknown): valor is Record<string, unknown> =>
  typeof valor === 'object' && valor !== null && !Array.isArray(valor);

const esNumero = (valor: unknown): valor is number => typeof valor === 'number' && Number.isFinite(valor);

const esDecimalesValidos = (valor: unknown): valor is number => esNumero(valor) && Number.isInteger(valor) && valor >= 0 && valor <= 3;

/** Devuelve la línea limpia o null si no sirve (producto, cantidad, precio o descripción inválidos). */
function lineaValida(crudo: unknown): LineaVenta | null {
  if (!esObjeto(crudo)) return null;
  const { id_producto, cantidad, precio_unitario, descripcion } = crudo;
  if (!esNumero(id_producto) || !Number.isInteger(id_producto) || id_producto <= 0) return null;
  if (!esNumero(cantidad) || cantidad <= 0) return null;
  if (!esNumero(precio_unitario) || precio_unitario < 0) return null;
  if (typeof descripcion !== 'string') return null;
  return {
    id_producto,
    descripcion,
    sku: typeof crudo['sku'] === 'string' ? crudo['sku'] : '',
    unidad_medida: typeof crudo['unidad_medida'] === 'string' ? crudo['unidad_medida'] : '',
    cantidad,
    precio_unitario,
    descuento: esNumero(crudo['descuento']) && crudo['descuento'] >= 0 ? crudo['descuento'] : 0,
    stock_disponible: esNumero(crudo['stock_disponible']) ? crudo['stock_disponible'] : 0,
    ...(crudo['permite_fraccion'] === true ? { permite_fraccion: true } : {}),
    ...(esDecimalesValidos(crudo['decimales_cantidad']) ? { decimales_cantidad: crudo['decimales_cantidad'] } : {}),
  };
}

function idAlmacenValido(valor: unknown): number | null {
  return esNumero(valor) && Number.isInteger(valor) && valor > 0 ? valor : null;
}

function cotizacionValida(crudo: unknown): BorradorTicket['cotizacion'] {
  if (!esObjeto(crudo)) return null;
  const { id, codigo } = crudo;
  if (!esNumero(id) || !Number.isInteger(id) || id <= 0) return null;
  return { id, codigo: typeof codigo === 'string' ? codigo : '', id_almacen: idAlmacenValido(crudo['id_almacen']) };
}

function receptorValido(crudo: unknown): Receptor | null {
  if (!esObjeto(crudo)) return null;
  if (typeof crudo['numero_documento'] !== 'string' || typeof crudo['denominacion'] !== 'string') return null;
  return crudo as unknown as Receptor;
}

/**
 * Lee el borrador del usuario. Valida versión, usuario, edad y forma; descarta las líneas inválidas.
 * Si no queda ninguna línea o algo no cuadra, borra la entrada y devuelve null. Nunca lanza.
 */
export function leerBorrador(idUsuario: number, ahora: number = Date.now()): BorradorTicket | null {
  if (!usuarioValido(idUsuario)) return null;
  try {
    const crudo = localStorage.getItem(claveAlmacenamiento(idUsuario));
    if (crudo === null) return null;

    const borrador = normalizar(crudo, idUsuario, ahora);
    if (!borrador) borrarBorrador(idUsuario);
    return borrador;
  } catch {
    return null;
  }
}

function normalizar(crudo: string, idUsuario: number, ahora: number): BorradorTicket | null {
  let dato: unknown;
  try {
    dato = JSON.parse(crudo);
  } catch {
    return null;
  }
  if (!esObjeto(dato) || dato['v'] !== 1 || dato['id_usuario'] !== idUsuario) return null;

  const guardado = typeof dato['guardado'] === 'string' ? dato['guardado'] : '';
  const momento = Date.parse(guardado);
  if (Number.isNaN(momento) || ahora - momento > EDAD_MAXIMA_BORRADOR_MS) return null;

  if (!Array.isArray(dato['lineas'])) return null;
  const lineas = dato['lineas'].map(lineaValida).filter((l): l is LineaVenta => l !== null);
  if (!lineas.length) return null;

  const clave = dato['clave'];
  if (typeof clave !== 'string' || !clave) return null;

  return {
    v: 1,
    id_usuario: idUsuario,
    guardado,
    id_almacen: idAlmacenValido(dato['id_almacen']),
    lineas,
    receptor: receptorValido(dato['receptor']),
    tipo: esNumero(dato['tipo']) ? dato['tipo'] : TIPO_BOLETA,
    observaciones: typeof dato['observaciones'] === 'string' ? dato['observaciones'] : '',
    correo: typeof dato['correo'] === 'string' ? dato['correo'] : '',
    cotizacion: cotizacionValida(dato['cotizacion']),
    clave,
    cobro_en_curso: dato['cobro_en_curso'] === true,
  };
}

/** Guarda el borrador. Devuelve false si no se pudo (sin almacenamiento, lleno, usuario inválido). */
export function guardarBorrador(borrador: BorradorTicket): boolean {
  if (!usuarioValido(borrador.id_usuario)) return false;
  try {
    localStorage.setItem(claveAlmacenamiento(borrador.id_usuario), JSON.stringify(borrador));
    return true;
  } catch {
    return false;
  }
}

export function borrarBorrador(idUsuario: number): void {
  if (!usuarioValido(idUsuario)) return;
  try {
    localStorage.removeItem(claveAlmacenamiento(idUsuario));
  } catch {
    /* sin almacenamiento: no hay nada que borrar */
  }
}
