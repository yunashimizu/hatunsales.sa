/**
 * Pantalla «Actividad» (bitácora, Fase 6.3): filtros y textos legibles de cada registro. Puro.
 * El contrato es `GET bitacora` y `GET bitacora/acciones` (solo admin).
 */

export interface RegistroActividad {
  id: number;
  fecha: string;
  id_usuario: number | null;
  usuario: string;
  rol: string | null;
  id_autorizador: number | null;
  autorizador: string | null;
  id_almacen: number | null;
  almacen: string | null;
  accion: string;
  entidad: string | null;
  id_entidad: number | null;
  antes: Record<string, unknown> | null;
  despues: Record<string, unknown> | null;
  motivo: string | null;
}

export interface PaginaActividad {
  registros: RegistroActividad[];
  siguiente: number | null;
  /** false mientras falte sql/fase19 en la base. */
  disponible: boolean;
}

export interface AccionActividad {
  accion: string;
  etiqueta: string;
}

export interface FiltroActividad {
  desde: string;
  hasta: string;
  id_usuario: number | null;
  accion: string;
}

export const FILTRO_VACIO: Readonly<FiltroActividad> = Object.freeze({ desde: '', hasta: '', id_usuario: null, accion: '' });

export const REGISTROS_POR_PAGINA = 50;

/** Texto del error de fechas, o '' si el filtro vale. */
export function errorDeFiltro(f: FiltroActividad): string {
  if (f.desde && f.hasta && f.desde > f.hasta) return 'La fecha de inicio no puede ser posterior a la fecha de fin.';
  return '';
}

export function hayFiltro(f: FiltroActividad): boolean {
  return !!(f.desde || f.hasta || f.id_usuario || f.accion);
}

/** Parámetros del GET: solo lo que tiene valor; `antes_de` es el cursor de la página siguiente. */
export function parametrosActividad(f: FiltroActividad, antesDe?: number | null): Record<string, string> {
  const p: Record<string, string> = { limite: String(REGISTROS_POR_PAGINA) };
  if (f.desde) p['desde'] = f.desde;
  if (f.hasta) p['hasta'] = f.hasta;
  if (f.id_usuario) p['id_usuario'] = String(f.id_usuario);
  if (f.accion) p['accion'] = f.accion;
  if (antesDe) p['antes_de'] = String(antesDe);
  return p;
}

/** Defensa ante un servidor que responda otra forma: nunca rompe la pantalla. */
export function leerPagina(r: unknown): PaginaActividad {
  const o = (r ?? {}) as Partial<PaginaActividad>;
  return {
    registros: Array.isArray(o.registros) ? o.registros : [],
    siguiente: typeof o.siguiente === 'number' ? o.siguiente : null,
    disponible: o.disponible !== false,
  };
}

/** «25/11/2026 14:05» en hora de Lima. */
export function fechaHoraLima(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const partes = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(d);
  const v = (tipo: string) => partes.find((p) => p.type === tipo)?.value ?? '';
  return `${v('day')}/${v('month')}/${v('year')} ${v('hour')}:${v('minute')}`;
}

/** Rojo solo para lo que elimina o anula; ámbar para lo que pide mirar; lo demás, neutro. */
export function tonoAccion(accion: string): 'peligro' | 'aviso' | 'neutra' {
  if (accion === 'producto.eliminado' || accion === 'venta.anulada') return 'peligro';
  const mirar = ['venta.rebaja_sobre_tope', 'venta.bajo_costo', 'venta.sin_descontar_stock', 'pedido.cobro_sobre_cancelado', 'recepcion.guia_repetida', 'credito.con_mora'];
  return mirar.includes(accion) ? 'aviso' : 'neutra';
}

const NOMBRE_ENTIDAD: Record<string, string> = {
  venta: 'Venta', producto: 'Producto', comprobante: 'Comprobante', apertura_caja: 'Turno de caja', configuracion: 'Configuración',
  pedido: 'Pedido web', recepcion: 'Recepción', usuario: 'Usuario',
};

export function textoSobre(entidad: string | null, id: number | null): string {
  if (!entidad) return '—';
  const nombre = NOMBRE_ENTIDAD[entidad] ?? entidad;
  return id ? `${nombre} #${id}` : nombre;
}

const ETIQUETA_CLAVE: Record<string, string> = {
  nombre: 'Nombre', descripcion: 'Producto', precio_venta: 'Precio de venta', precio_compra: 'Costo', descuento: 'Descuento',
  precio_referencia: 'Precio de catálogo', precio_cobrado: 'Cobrado', rebaja_pct: 'Rebaja', costo_unitario: 'Costo', cantidad: 'Cantidad',
  tope_pct: 'Tope de rebaja', modo: 'Modo', bajo_costo: 'Controlar venta bajo el costo', sobre_tope: 'Sobre el tope',
  anulacion_credito_con_abonos: 'Anular crédito con abonos', arqueo_ciego: 'Arqueo ciego',
  caja_cierre_automatico_horas: 'Cierre automático (horas)', credito_bloqueo_mora_dias: 'Bloqueo por mora (días)',
  pedido_vencimiento_horas_pasarela: 'Vence pedido con tarjeta (horas)',
  pedido_vencimiento_horas_transferencia: 'Vence pedido por transferencia (horas)', recepcion_guia_repetida: 'Guía repetida',
  stock: 'Stock', motivo: 'Motivo', motivo_sunat: 'Motivo SUNAT', monto: 'Monto', total: 'Total', numero: 'Número', origen: 'Comprobante de origen',
  efecto: 'Efecto', estado: 'Estado', aceptada_sunat: 'Aceptada por SUNAT', monto_conteo: 'Contado', efectivo_esperado: 'Esperado',
  caja: 'Caja', abierta_desde: 'Abierta desde', horas: 'Horas', monto_credito: 'A crédito', id_sucursales: 'Locales', nro_guia: 'Guía',
  confirmada: 'Confirmada', venta_anulada: 'Venta anulada', nota: 'Nota de crédito', baja: 'Baja en SUNAT',
  comprobantes_anulados: 'Comprobantes anulados', stock_devuelto: 'Stock devuelto', cupon_devuelto: 'Cupón devuelto',
  cxc_cerradas: 'Cuentas por cobrar cerradas', referencia: 'Referencia', proveedor: 'Proveedor', clase: 'Forma de pago', tipo: 'Tipo',
  lineas: 'Líneas', deuda: 'Deuda vencida', saldo: 'Saldo', vencimiento: 'Vencimiento', dias_atraso: 'Días de atraso',
};

const DINERO = new Set(['precio_venta', 'precio_compra', 'precio_referencia', 'precio_cobrado', 'costo_unitario', 'descuento', 'monto', 'total', 'monto_conteo', 'efectivo_esperado', 'monto_credito', 'saldo', 'deuda']);
const PORCENTAJE = new Set(['tope_pct', 'rebaja_pct']);

function etiqueta(clave: string): string {
  const conocida = ETIQUETA_CLAVE[clave];
  if (conocida) return conocida;
  const t = clave.replace(/_/g, ' ');
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/** Los identificadores internos no le dicen nada a quien lee (salvo los locales asignados). */
function seOculta(clave: string): boolean {
  return clave !== 'id_sucursales' && /^id(_|$)/.test(clave);
}

export interface NombresActividad {
  sucursales?: ReadonlyMap<number, string>;
}

export function textoValor(clave: string, valor: unknown, nombres: NombresActividad = {}): string {
  if (valor === null || valor === undefined || valor === '') return '—';
  if (typeof valor === 'boolean') return valor ? 'Sí' : 'No';
  if (clave === 'id_sucursales' && Array.isArray(valor)) {
    return valor.length ? valor.map((v) => nombres.sucursales?.get(Number(v)) ?? `local ${v}`).join(', ') : 'Sin restricción';
  }
  if (DINERO.has(clave) && typeof valor !== 'object' && Number.isFinite(Number(valor))) return `S/ ${Number(valor).toFixed(2)}`;
  if (PORCENTAJE.has(clave) && Number.isFinite(Number(valor))) return `${Number(valor)} %`;
  if (Array.isArray(valor)) return valor.length ? valor.map((v) => (v && typeof v === 'object' ? textoObjeto(v as Record<string, unknown>, nombres) : String(v))).join(' · ') : '—';
  if (typeof valor === 'object') return textoObjeto(valor as Record<string, unknown>, nombres);
  if (clave === 'abierta_desde') return fechaHoraLima(String(valor));
  return String(valor).replace(/_/g, ' ');
}

function textoObjeto(o: Record<string, unknown>, nombres: NombresActividad): string {
  const { descripcion, cantidad, ...resto } = o;
  const partes = Object.entries(resto)
    .filter(([k, v]) => !seOculta(k) && v !== null && v !== undefined && v !== false && v !== '')
    .map(([k, v]) => `${etiqueta(k)}: ${textoValor(k, v, nombres)}`);
  const cabeza = descripcion ? `${cantidad !== undefined && cantidad !== null ? `${cantidad} × ` : ''}${descripcion}` : '';
  if (!cabeza) {
    if (cantidad !== undefined && cantidad !== null) partes.unshift(`Cantidad: ${cantidad}`);
    return partes.join(', ') || '—';
  }
  return partes.length ? `${cabeza} (${partes.join(', ')})` : cabeza;
}

const iguales = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/**
 * Líneas de «qué pasó»: lo que cambió como «antes → después» y lo nuevo como «Etiqueta: valor». Lo que no
 * cambió no se repite (en un cambio de precio se conserva el nombre del producto como contexto).
 */
export function detalleDeRegistro(r: Pick<RegistroActividad, 'antes' | 'despues'>, nombres: NombresActividad = {}): string[] {
  const antes = r.antes ?? {};
  const despues = r.despues ?? {};
  const lineas: string[] = [];
  const claves = [...new Set([...Object.keys(antes), ...Object.keys(despues)])].filter((k) => !seOculta(k));
  for (const k of claves) {
    const enAntes = k in antes;
    const enDespues = k in despues;
    const a = antes[k];
    const d = despues[k];
    if (enAntes && enDespues) {
      if (!iguales(a, d)) lineas.push(`${etiqueta(k)}: ${textoValor(k, a, nombres)} → ${textoValor(k, d, nombres)}`);
      else if (k === 'nombre') lineas.unshift(`Producto: ${textoValor(k, d, nombres)}`);
      continue;
    }
    const v = enDespues ? d : a;
    if (v === null || v === undefined || v === '') continue;
    if (k === 'lineas' && Array.isArray(v)) {
      for (const linea of v) if (linea && typeof linea === 'object') lineas.push(textoObjeto(linea as Record<string, unknown>, nombres));
      continue;
    }
    lineas.push(`${etiqueta(k)}: ${textoValor(k, v, nombres)}`);
  }
  return lineas;
}
