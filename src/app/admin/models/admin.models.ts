// Tipos que devuelve el backend del panel. Reflejan uno a uno las respuestas
// para no tener que adivinar la forma de los datos en cada componente.

export type OrigenReceptor = 'base' | 'externo' | 'generico';

export interface Receptor {
  origen: OrigenReceptor;
  tipo: 'cliente' | 'empresa';
  id_cliente?: number;
  id_empresa?: number;
  tipo_documento: number;
  numero_documento: string;
  denominacion: string;
  direccion: string;
  email: string;
  telefono: string;
  nombre_comercial?: string;
  estado?: string;
  condicion?: string;
  admite_factura: boolean;
  advertencia?: string;
}

export interface SugerenciaReceptor {
  tipo: 'cliente' | 'empresa';
  id_cliente?: number;
  id_empresa?: number;
  tipo_documento: number;
  numero_documento: string;
  denominacion: string;
}

export interface ProductoVenta {
  id_producto: number;
  nombre: string;
  sku: string;
  codigo_barras: string;
  unidad_medida: string;
  precio_venta: number;
  descuento: number;
  precio_final: number;
  reglas_mayoristas?: { id_regla: number; cantidad_minima: number; descuento_unitario: number }[];
  stock_disponible: number;
  imagen_url: string;
  /** Nombre de la categoría (B1 del catálogo del POS); puede faltar si el servidor aún no lo envía. */
  categoria?: string | null;
  /** Marcado como destacado (alimenta «Frecuentes» en Vender). */
  destacado?: boolean;
}

/** Línea del carrito del mostrador, antes de calcular impuestos. */
export interface LineaVenta {
  id_producto: number;
  descripcion: string;
  sku: string;
  unidad_medida: string;
  cantidad: number;
  precio_unitario: number;
  descuento: number | null;
  stock_disponible: number;
}

export interface ItemPreview {
  id_producto?: number;
  codigo: string;
  codigo_producto_sunat: string;
  unidad_de_medida: string;
  descripcion: string;
  cantidad: number;
  valor_unitario: number;
  precio_unitario: number;
  descuento: number;
  subtotal: number;
  igv: number;
  total: number;
  tipo_de_igv: number;
}

export interface PreviewComprobante {
  emisor: {
    ruc: string;
    razon_social: string;
    direccion: string;
    ubicacion: string;
    logo_url: string;
    nombre_comercial?: string | null;
    telefono?: string | null;
    email?: string | null;
  };
  id_tipo: number;
  tipo_nombre: string;
  serie: string;
  numero: number;
  numero_formateado: string;
  fecha_de_emision: string;
  fecha_de_vencimiento: string;
  moneda: { id_moneda: number; nombre: string; simbolo: string };
  receptor: Receptor;
  items: ItemPreview[];
  porcentaje_igv: number;
  totales: {
    gravada: number;
    exonerada: number;
    inafecta: number;
    descuento: number;
    igv: number;
    total: number;
  };
  importe_en_letras: string;
  observaciones: string;
  nota?: { motivo_codigo: string; motivo_texto: string; documento_modificado: string };
  advertencias: string[];
  /** Aviso del ambiente fiscal (p. ej. BETA o emisión pausada), si el servidor lo manda. */
  aviso?: string | null;
  emision_activa?: boolean;
  /** Solo si ya hay medios de pago elegidos: lo que dirá el comprobante (igual que su PDF). */
  forma_pago?: 'Contado' | 'Credito';
  proveedor_fiscal?: 'sunat_directo';
  ambiente_fiscal?: 'beta' | 'produccion';
  /** Usuario de la sesión (fila ATENDIDO POR de la hoja), si el servidor lo manda. */
  atendido_por?: string | null;
  /** Medios de pago elegidos con su monto (MEDIO DE PAGO de la hoja), si el servidor los manda. */
  pagos_detalle?: PagoDetalle[];
  /** Solo si algún pago es con tarjeta: el recargo ya va como línea en `items` y dentro de `totales.total`. */
  recargo_tarjeta?: {
    porcentaje: number;
    /** Parte de la venta (con IGV, sin recargo) que se cobra con tarjeta. */
    base_tarjeta: number;
    /** Recargo con IGV incluido. */
    monto: number;
    /** Total de los productos antes del recargo. */
    total_sin_recargo: number;
  };
}

/** Un pago tal como sale en «MEDIO DE PAGO» del comprobante (mismo contrato que el back). */
export interface PagoDetalle {
  metodo: string;
  monto: number;
  monto_recibido?: number | null;
  vuelto?: number | null;
}

export interface ComprobanteEmitido {
  id_comprobante?: number;
  serie?: string;
  numero?: number;
  numero_formateado?: string;
  enlace?: string;
  enlace_pdf?: string;
  aceptada_sunat?: boolean;
  sunat_description?: string;
  cadena_qr?: string;
  anulado?: boolean;
  estado?: string;
  error?: string;
  /** true: el comprobante está guardado y su envío a SUNAT sigue en segundo plano. */
  envio_diferido?: boolean;
  /** true: boleta en modo «resumen diario»: se informa a SUNAT en el resumen, no al cobrar. */
  por_resumen?: boolean;
  proveedor_fiscal?: 'sunat_directo';
  ambiente_fiscal?: 'beta' | 'produccion';
  estado_sunat?: string;
  id_envio_ultimo?: number;
  /** ms que tardó SUNAT en responder (solo cuando el envío terminó en el mismo cobro). */
  tiempo_sunat_ms?: number | null;
}

export interface ComprobanteFila {
  id_comprobante: number;
  id_tipo?: number;
  tipo_nombre: string;
  serie: string;
  numero: number;
  numero_formateado: string;
  fecha_de_emision: string;
  creado_en: string;
  cliente_numero_doc: string;
  cliente_denominacion: string;
  moneda_simbolo: string;
  total: number;
  estado: string;
  aceptada_sunat: boolean;
  anulado: boolean;
  sunat_description?: string;
  error_mensaje?: string;
  enlace?: string;
  enlace_pdf?: string;
  proveedor_fiscal?: 'sunat_directo' | null;
  ambiente_fiscal?: 'beta' | 'produccion' | null;
  estado_sunat?: string | null;
  id_envio_ultimo?: number | null;
  /** Qué hacer a continuación según SUNAT (REINTENTAR, RECUPERAR_CDR, EMITIR_NUEVO…). */
  accion_sunat?: string | null;
  id_venta?: number | null;
  /** Solo notas: comprobante que modifican y su serie-número ('F001-12'). */
  id_comprobante_modificado?: number | null;
  doc_modificado?: string | null;
  /** Último día (yyyy-mm-dd, Lima) para que SUNAT lo reciba por envío individual. */
  fecha_limite_envio?: string | null;
  /** Pasó la fecha límite de envío sin que SUNAT lo aceptara. */
  vencido?: boolean;
  puede_reintentar?: boolean;
  puede_recuperar_cdr?: boolean;
  /** Solo lo ejecuta un administrador. */
  puede_confirmar_manual?: boolean;
  puede_nota_credito?: boolean;
  puede_anular: boolean;
}

export interface VentaRegistrada {
  id_venta: number;
  fecha: string;
  origen: string;
  cliente_denominacion: string;
  subtotal: number;
  igv: number;
  total: number;
  comprobante?: ComprobanteEmitido;
  comprobante_error?: string;
  /** Recargo por pago con tarjeta (con IGV) que ya está dentro de `total`. */
  recargo_tarjeta?: number;
}

export interface Paginado<T> {
  datos: T[];
  total: number;
  pagina: number;
  por_pagina: number;
}

export interface FilaInventario {
  id_inventario: number;
  id_producto: number;
  producto: string;
  sku: string;
  codigo_barras: string;
  unidad_medida: string;
  categoria: string;
  id_almacen: number;
  almacen: string;
  sucursal: string;
  stock: number;
  stock_minimo: number;
  precio_compra: number;
  precio_venta: number;
  valorizado: number;
  estado: 'sin_stock' | 'bajo' | 'ok';
  imagen_url: string;
}

export interface ResumenInventario {
  productos: number;
  sin_stock: number;
  bajo_stock: number;
  valorizado: number;
  unidades: number;
}

export interface Almacen {
  id_almacen: number;
  nombre: string;
  sucursal: string;
}

export interface MovimientoInventario {
  id_movimiento: number;
  id_producto: number;
  producto: string;
  tipo: string;
  cantidad: number;
  descripcion: string;
  fecha: string;
  sucursal_origen: string;
  sucursal_destino: string;
}

export interface ImagenProducto {
  id_imagen: number;
  url: string;
  thumb_url: string;
  is_primary: boolean;
  orden: number;
  /** Rótulo opcional de la foto («vista lateral»). */
  descripcion?: string | null;
  mime?: string;
  size?: number;
  width?: number;
  height?: number;
}

export interface ProductoAdmin {
  id_producto: number;
  nombre: string;
  descripcion: string;
  descripcion_corta: string;
  codigo_barras: string;
  sku: string;
  /** Código de producto SUNAT (catálogo 25, UNSPSC, 8 dígitos); null si aún no se cargó. */
  codigo_sunat: string | null;
  precio_compra: number;
  precio_venta: number;
  descuento: number;
  unidad_medida: string;
  id_categoria?: number;
  categoria: string;
  id_marca?: number;
  marca: string;
  estado: boolean;
  destacado: boolean;
  imagen_url: string;
  thumb_url: string;
  total_imagenes: number;
  stock_total: number;
  creado_en?: string;
}

export interface OpcionCategoria {
  id_categoria: number;
  nombre: string;
}

export interface OpcionMarca {
  id_marca: number;
  nombre: string;
}

/** Tipos de comprobante tal como los identifica nuestra base de datos. */
export const TIPO_FACTURA = 1;
export const TIPO_BOLETA = 2;
export const TIPO_NOTA_CREDITO = 7;
export const TIPO_NOTA_DEBITO = 8;

/** Ventas netas de una hora del día (0-23). */
export interface VentaPorHora {
  hora: number;
  total: number;
  ventas: number;
}

/** Respuesta de `GET reportes/ventas-por-hora` (contrato B2). `comparacion` = mismo día de la semana anterior. */
export interface VentasPorHora {
  fecha: string;
  horas: VentaPorHora[];
  comparacion: { fecha: string; horas: VentaPorHora[] };
}
