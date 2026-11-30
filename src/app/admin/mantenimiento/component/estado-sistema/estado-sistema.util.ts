/** Pantalla «Estado del sistema» (`GET sistema/estado`, Fase 8.6). Puro. */

export interface CapacidadEstado { capacidad: string; presente: boolean; faltan: string[]; efecto_si_falta: string; script: string; }
export interface RestriccionEstado { nombre: string; tabla: string; presente: boolean; efecto_si_falta: string; script: string; }
export interface IndiceEstado {
  nombre: string; tabla: string; presente: boolean; invalido: boolean; obligatorio: boolean; efecto_si_falta: string; script: string;
}
/** T02: avisos de operación. null = el servidor no lo envía o no pudo contarlo. */
export interface OperacionEstado {
  /** Pedidos web cobrados que siguen sin venta. */
  pedidos_pagados_sin_venta: number | null;
  /** De ellos, los de hace más de 3 días (no se reintentan solos). */
  pedidos_pagados_sin_venta_antiguos: number | null;
}
export interface EstadoSistema {
  fecha: string;
  completo: boolean;
  capacidades: CapacidadEstado[];
  restricciones: RestriccionEstado[];
  indices_unicos: IndiceEstado[];
  operacion: OperacionEstado;
}

const contador = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null);

export function leerEstado(r: unknown): EstadoSistema | null {
  const o = r as Partial<EstadoSistema> | null;
  if (!o || !Array.isArray(o.capacidades)) return null;
  return {
    fecha: String(o.fecha ?? ''),
    completo: o.completo === true,
    capacidades: o.capacidades,
    restricciones: Array.isArray(o.restricciones) ? o.restricciones : [],
    indices_unicos: Array.isArray(o.indices_unicos) ? o.indices_unicos : [],
    operacion: {
      pedidos_pagados_sin_venta: contador(o.operacion?.pedidos_pagados_sin_venta),
      pedidos_pagados_sin_venta_antiguos: contador(o.operacion?.pedidos_pagados_sin_venta_antiguos),
    },
  };
}

const NOMBRE_CAPACIDAD: Record<string, string> = {
  idempotenciaVentas: 'Cobro sin duplicados', ventaEstado: 'Anulación de ventas', ventaEmpresa: 'Ventas a empresas',
  ventaDescuento: 'Descuento total de la venta', ventaStockSalida: 'Almacén de salida de cada venta', ventaPagoExtendido: 'Detalle de los pagos',
  cuentasBancarias: 'Cuentas bancarias', credito: 'Crédito y cuentas por cobrar', movimientosPorTurno: 'Ingresos y egresos de caja',
  arqueo: 'Arqueo de caja', ventaStockDevuelto: 'Devoluciones de stock', notasCredito: 'Notas de crédito', ventaAutor: 'Quién vendió',
  ventaCosto: 'Costo de cada venta', ventaReferencia: 'Precio de catálogo de cada venta', recepcionCosto: 'Costo de cada recepción',
  bitacora: 'Actividad (bitácora)', movimientoVenta: 'Devolución en efectivo desde la caja', gastoCategoria: 'Categoría del gasto',
  gastoComprobante: 'Comprobante del gasto', cierreAutomatico: 'Cierre automático de turnos', movimientoUsuario: 'Quién movió el stock',
  movimientoAlmacen: 'Almacén de cada movimiento', movimientoDocumento: 'Documento de cada movimiento', usuarioSucursal: 'Usuarios por local',
  almacenDireccion: 'Dirección de cada almacén',
};

export function nombreCapacidad(clave: string): string {
  return NOMBRE_CAPACIDAD[clave] ?? clave;
}

export interface FilaEstado {
  clave: string;
  nombre: string;
  presente: boolean;
  obligatorio: boolean;
  /** Qué se degrada si falta. */
  efecto: string;
  script: string;
  detalle: string;
}

const mayuscula = (t: string) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : t);

export function filasCapacidades(e: EstadoSistema): FilaEstado[] {
  return ordenar(e.capacidades.map((c) => ({
    clave: c.capacidad, nombre: nombreCapacidad(c.capacidad), presente: !!c.presente, obligatorio: true,
    efecto: mayuscula(c.efecto_si_falta), script: c.script, detalle: c.presente || !c.faltan?.length ? '' : `Falta: ${c.faltan.join(', ')}`,
  })));
}

export function filasProtecciones(e: EstadoSistema): FilaEstado[] {
  const restricciones: FilaEstado[] = e.restricciones.map((r) => ({
    clave: r.nombre, nombre: `Restricción en ${r.tabla}`, presente: !!r.presente, obligatorio: true,
    efecto: mayuscula(r.efecto_si_falta), script: r.script, detalle: r.nombre,
  }));
  const indices: FilaEstado[] = e.indices_unicos.map((i) => ({
    clave: i.nombre, nombre: `Sin duplicados en ${i.tabla}`, presente: !!i.presente, obligatorio: !!i.obligatorio,
    efecto: mayuscula(i.efecto_si_falta), script: i.script,
    detalle: i.invalido ? `${i.nombre}: quedó a medias (inválido) y no protege` : i.nombre,
  }));
  return ordenar([...restricciones, ...indices]);
}

/** Primero lo que falta y es obligatorio, luego lo opcional que falta, y al final lo que ya está. */
function ordenar(filas: FilaEstado[]): FilaEstado[] {
  const peso = (f: FilaEstado) => (f.presente ? 2 : f.obligatorio ? 0 : 1);
  return [...filas].sort((a, b) => peso(a) - peso(b));
}

export function faltanObligatorias(filas: readonly FilaEstado[]): number {
  return filas.filter((f) => !f.presente && f.obligatorio).length;
}

/** Scripts que cubren algo obligatorio que falta, sin repetir y en orden de fase. */
export function scriptsPendientes(filas: readonly FilaEstado[]): { script: string; cuantas: number }[] {
  const cuenta = new Map<string, number>();
  for (const f of filas) if (!f.presente && f.obligatorio && f.script) cuenta.set(f.script, (cuenta.get(f.script) ?? 0) + 1);
  return [...cuenta].map(([script, cuantas]) => ({ script, cuantas })).sort((a, b) => a.script.localeCompare(b.script, 'es', { numeric: true }));
}
