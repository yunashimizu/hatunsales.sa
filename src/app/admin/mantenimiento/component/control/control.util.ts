/**
 * Pantalla «Control»: los interruptores de venta, caja y stock (Fases 6 a 9). Puro.
 * Contratos: `GET|PUT configuracion/control-rebaja | control-caja | control-stock` (solo admin; el PUT cambia
 * solo lo que llega). Aquí no se inventa ningún valor por defecto: se muestra lo que responde el servidor y se
 * envía únicamente lo que el dueño cambió.
 */
import type { Regla } from '../../../../shared/utils/campo-errores.util';

export type ModoRebaja = 'registrar' | 'autorizar' | 'apagado';

export interface ControlRebaja { modo: ModoRebaja; tope_pct: number; bajo_costo: boolean; }
export interface ControlCaja {
  anulacion_credito_con_abonos: 'bloquear' | 'permitir';
  arqueo_ciego: boolean;
  caja_cierre_automatico_horas: number;
  credito_bloqueo_mora_dias: number;
}
export interface ControlStock {
  pedido_vencimiento_horas_pasarela: number;
  pedido_vencimiento_horas_transferencia: number;
  recepcion_guia_repetida: 'avisar' | 'bloquear';
  /** T02: la tarea genera sola la venta de un pedido web cobrado. Ausente = el servidor aún no lo tiene. */
  pedido_reintentar_venta?: boolean;
}

/** Los formularios guardan los números como texto (lo que se escribe). */
export interface FormRebaja { modo: ModoRebaja; tope_pct: string; bajo_costo: boolean; }
export interface FormCaja {
  anulacion_credito_con_abonos: 'bloquear' | 'permitir';
  arqueo_ciego: boolean;
  caja_cierre_automatico_horas: string;
  credito_bloqueo_mora_dias: string;
}
export interface FormStock {
  pedido_vencimiento_horas_pasarela: string;
  pedido_vencimiento_horas_transferencia: string;
  recepcion_guia_repetida: 'avisar' | 'bloquear';
  pedido_reintentar_venta?: boolean;
}

/**
 * Pantallas del front que ya saben convivir con un modo que cambia lo que ve el personal. La tanda C1b
 * (punto de venta y caja) las pone en `true`; mientras tanto, «Control» lo advierte antes de encenderlo.
 */
export const PANTALLAS_PREPARADAS: { autorizacionEnVender: boolean; arqueoCiegoEnCaja: boolean } = {
  autorizacionEnVender: false,
  arqueoCiegoEnCaja: false,
};

export const AVISO_VENDER_SIN_AUTORIZACION =
  'El punto de venta todavía no tiene la ventana para que un administrador autorice: una venta con rebaja sobre el tope (o bajo el costo) quedaría bloqueada hasta cambiar este modo.';
export const AVISO_CAJA_SIN_ARQUEO_CIEGO =
  'La pantalla de Caja todavía no está preparada para el arqueo ciego: al cajero pueden aparecerle montos vacíos o en cero.';

const esNumero = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** null si la respuesta no tiene la forma esperada (se trata como «no se pudo cargar», sin inventar valores). */
export function leerRebaja(r: unknown): ControlRebaja | null {
  const o = r as Partial<ControlRebaja> | null;
  if (!o || !['registrar', 'autorizar', 'apagado'].includes(o.modo as string) || !esNumero(o.tope_pct) || typeof o.bajo_costo !== 'boolean') return null;
  return { modo: o.modo as ModoRebaja, tope_pct: o.tope_pct, bajo_costo: o.bajo_costo };
}

export function leerCaja(r: unknown): ControlCaja | null {
  const o = r as Partial<ControlCaja> | null;
  if (!o || !['bloquear', 'permitir'].includes(o.anulacion_credito_con_abonos as string) || typeof o.arqueo_ciego !== 'boolean'
    || !esNumero(o.caja_cierre_automatico_horas)) return null;
  return {
    anulacion_credito_con_abonos: o.anulacion_credito_con_abonos as ControlCaja['anulacion_credito_con_abonos'],
    arqueo_ciego: o.arqueo_ciego,
    caja_cierre_automatico_horas: o.caja_cierre_automatico_horas,
    // Un back sin la Fase 9 no trae la clave: 0 = apagado, que es como se comporta.
    credito_bloqueo_mora_dias: esNumero(o.credito_bloqueo_mora_dias) ? o.credito_bloqueo_mora_dias : 0,
  };
}

export function leerStock(r: unknown): ControlStock | null {
  const o = r as Partial<ControlStock> | null;
  if (!o || !esNumero(o.pedido_vencimiento_horas_pasarela) || !esNumero(o.pedido_vencimiento_horas_transferencia)
    || !['avisar', 'bloquear'].includes(o.recepcion_guia_repetida as string)) return null;
  return {
    pedido_vencimiento_horas_pasarela: o.pedido_vencimiento_horas_pasarela,
    pedido_vencimiento_horas_transferencia: o.pedido_vencimiento_horas_transferencia,
    recepcion_guia_repetida: o.recepcion_guia_repetida as ControlStock['recepcion_guia_repetida'],
    ...(typeof o.pedido_reintentar_venta === 'boolean' ? { pedido_reintentar_venta: o.pedido_reintentar_venta } : {}),
  };
}

// ── Reglas de campo (mismos límites que el servidor) ───────────────────

function numeroDe(valor: unknown): number {
  const t = String(valor ?? '').trim().replace(',', '.');
  return t === '' ? Number.NaN : Number(t);
}

export const reglaTope: Regla = Object.assign(
  (v: unknown) => {
    const n = numeroDe(v);
    return Number.isFinite(n) && n >= 0 && n <= 100 ? null : 'Escriba un porcentaje entre 0 y 100.';
  },
  { obligatoria: true },
);

function reglaEntero(minimo: number, maximo: number, unidad: string): Regla {
  return Object.assign(
    (v: unknown) => {
      const n = numeroDe(v);
      return Number.isInteger(n) && (n === 0 || (n >= minimo && n <= maximo))
        ? null
        : `Escriba 0 (apagado) o un número entero de ${unidad} entre ${minimo} y ${maximo}.`;
    },
    { obligatoria: true },
  );
}

export const reglaCierreHoras = reglaEntero(8, 72, 'horas');
export const reglaMoraDias = reglaEntero(1, 365, 'días');
export const reglaVencimientoHoras = reglaEntero(2, 720, 'horas');

// ── Formulario ↔ configuración ─────────────────────────────────────────

export const formRebaja = (c: ControlRebaja): FormRebaja => ({ modo: c.modo, tope_pct: String(c.tope_pct), bajo_costo: c.bajo_costo });
export const formCaja = (c: ControlCaja): FormCaja => ({
  anulacion_credito_con_abonos: c.anulacion_credito_con_abonos,
  arqueo_ciego: c.arqueo_ciego,
  caja_cierre_automatico_horas: String(c.caja_cierre_automatico_horas),
  credito_bloqueo_mora_dias: String(c.credito_bloqueo_mora_dias),
});
export const formStock = (c: ControlStock): FormStock => ({
  pedido_vencimiento_horas_pasarela: String(c.pedido_vencimiento_horas_pasarela),
  pedido_vencimiento_horas_transferencia: String(c.pedido_vencimiento_horas_transferencia),
  recepcion_guia_repetida: c.recepcion_guia_repetida,
  ...(c.pedido_reintentar_venta === undefined ? {} : { pedido_reintentar_venta: c.pedido_reintentar_venta }),
});

/** Solo lo distinto de lo vigente (así un valor que nadie tocó nunca se reescribe). */
function soloCambios<T extends object>(actual: T, nuevo: T): Partial<T> {
  const cambios: Partial<T> = {};
  for (const k of Object.keys(nuevo) as (keyof T)[]) if (nuevo[k] !== actual[k]) cambios[k] = nuevo[k];
  return cambios;
}

export function cambiosRebaja(actual: ControlRebaja, f: FormRebaja): Partial<ControlRebaja> {
  return soloCambios(actual, { modo: f.modo, tope_pct: Math.round(numeroDe(f.tope_pct) * 100) / 100, bajo_costo: f.bajo_costo });
}

export function cambiosCaja(actual: ControlCaja, f: FormCaja): Partial<ControlCaja> {
  return soloCambios(actual, {
    anulacion_credito_con_abonos: f.anulacion_credito_con_abonos,
    arqueo_ciego: f.arqueo_ciego,
    caja_cierre_automatico_horas: numeroDe(f.caja_cierre_automatico_horas),
    credito_bloqueo_mora_dias: numeroDe(f.credito_bloqueo_mora_dias),
  });
}

export function cambiosStock(actual: ControlStock, f: FormStock): Partial<ControlStock> {
  return soloCambios(actual, {
    pedido_vencimiento_horas_pasarela: numeroDe(f.pedido_vencimiento_horas_pasarela),
    pedido_vencimiento_horas_transferencia: numeroDe(f.pedido_vencimiento_horas_transferencia),
    recepcion_guia_repetida: f.recepcion_guia_repetida,
    ...(actual.pedido_reintentar_venta === undefined ? {} : { pedido_reintentar_venta: f.pedido_reintentar_venta === true }),
  });
}

// ── Lo que conviene confirmar antes de guardar ─────────────────────────

export function riesgosRebaja(cambios: Partial<ControlRebaja>, preparadas = PANTALLAS_PREPARADAS): string[] {
  if (cambios.modo !== 'autorizar') return [];
  const r = ['Las rebajas sobre el tope dejarán de pasar sin la contraseña de un administrador.'];
  if (!preparadas.autorizacionEnVender) r.push(AVISO_VENDER_SIN_AUTORIZACION);
  return r;
}

export function riesgosCaja(cambios: Partial<ControlCaja>, preparadas = PANTALLAS_PREPARADAS): string[] {
  const r: string[] = [];
  if (cambios.anulacion_credito_con_abonos === 'permitir') r.push('Anular una venta a crédito con abonos deja la cuenta en cero sin registrar la devolución de lo cobrado.');
  if (cambios.arqueo_ciego === true) {
    r.push('El cajero y el vendedor dejarán de ver el efectivo esperado hasta enviar su conteo.');
    if (!preparadas.arqueoCiegoEnCaja) r.push(AVISO_CAJA_SIN_ARQUEO_CIEGO);
  }
  if (cambios.caja_cierre_automatico_horas) r.push(`Los turnos abiertos hace más de ${cambios.caja_cierre_automatico_horas} horas se cerrarán solos, incluidos los que ya estén así.`);
  if (cambios.credito_bloqueo_mora_dias) r.push(`No se dará crédito nuevo a quien tenga deuda vencida hace más de ${cambios.credito_bloqueo_mora_dias} días.`);
  return r;
}

export function riesgosStock(cambios: Partial<ControlStock>): string[] {
  const r: string[] = [];
  if (cambios.pedido_vencimiento_horas_pasarela || cambios.pedido_vencimiento_horas_transferencia) {
    r.push('Los pedidos web sin pagar que superen el plazo se cancelarán solos (devuelven stock y cupón), incluidos los que ya estén esperando.');
  }
  if (cambios.recepcion_guia_repetida === 'bloquear') r.push('Una guía repetida del mismo proveedor pedirá confirmación antes de sumar stock.');
  if (cambios.pedido_reintentar_venta === true) {
    r.push('Los pedidos web cobrados sin venta de los últimos 3 días generarán su venta (con fecha de hoy) y su comprobante sin que nadie lo revise.');
  }
  return r;
}

// ── Lo que se ve en las tarjetas ───────────────────────────────────────

export interface DatoControl { etiqueta: string; valor: string; nota: string; encendido: boolean; }

const NOMBRE_MODO: Record<ModoRebaja, string> = { registrar: 'Registrar', autorizar: 'Autorizar', apagado: 'Apagado' };
const NOTA_MODO: Record<ModoRebaja, string> = {
  registrar: 'La venta pasa y la rebaja grande queda en Actividad con el nombre de quien vendió.',
  autorizar: 'La rebaja grande necesita la contraseña de un administrador.',
  apagado: 'No se controla ni se anota ninguna rebaja.',
};

export const nombreModoRebaja = (m: ModoRebaja) => NOMBRE_MODO[m];
export const notaModoRebaja = (m: ModoRebaja) => NOTA_MODO[m];

export function datosRebaja(c: ControlRebaja): DatoControl[] {
  return [
    { etiqueta: 'Control de rebajas', valor: NOMBRE_MODO[c.modo], nota: NOTA_MODO[c.modo], encendido: c.modo !== 'apagado' },
    { etiqueta: 'Tope sin autorización', valor: `${c.tope_pct} %`, nota: 'Para vendedor y caja, sobre el precio de catálogo. El administrador no tiene tope.', encendido: c.modo !== 'apagado' },
    { etiqueta: 'Venta bajo el costo', valor: c.bajo_costo ? 'Se controla' : 'No se controla', nota: 'Usa el mismo modo que las rebajas.', encendido: c.modo !== 'apagado' && c.bajo_costo },
  ];
}

export function datosCaja(c: ControlCaja): DatoControl[] {
  const h = c.caja_cierre_automatico_horas;
  const m = c.credito_bloqueo_mora_dias;
  const bloquea = c.anulacion_credito_con_abonos === 'bloquear';
  return [
    { etiqueta: 'Anular crédito con abonos', valor: bloquea ? 'Bloqueado' : 'Permitido', nota: bloquea ? 'Se pide una nota de crédito y devolver lo abonado.' : 'La cuenta queda en cero al anular.', encendido: bloquea },
    { etiqueta: 'Arqueo ciego', valor: c.arqueo_ciego ? 'Encendido' : 'Apagado', nota: 'El cajero no ve el efectivo esperado antes de contar.', encendido: c.arqueo_ciego },
    { etiqueta: 'Cierre automático de turnos', valor: h ? `A las ${h} horas` : 'Apagado', nota: 'Cierra los turnos olvidados.', encendido: h > 0 },
    { etiqueta: 'Bloqueo de crédito por mora', valor: m ? `Desde ${m} días vencidos` : 'Apagado', nota: 'El administrador sí puede vender a crédito (queda anotado).', encendido: m > 0 },
  ];
}

export function datosStock(c: ControlStock): DatoControl[] {
  const p = c.pedido_vencimiento_horas_pasarela;
  const t = c.pedido_vencimiento_horas_transferencia;
  const bloquea = c.recepcion_guia_repetida === 'bloquear';
  return [
    { etiqueta: 'Pedido con tarjeta sin pagar', valor: p ? `Vence a las ${p} horas` : 'No vence', nota: 'Sugerido: 24 horas.', encendido: p > 0 },
    { etiqueta: 'Pedido por transferencia sin pagar', valor: t ? `Vence a las ${t} horas` : 'No vence', nota: 'Incluye Yape y Plin. Sugerido: 48 horas.', encendido: t > 0 },
    { etiqueta: 'Guía de proveedor repetida', valor: bloquea ? 'Pide confirmación' : 'Solo avisa', nota: 'Al recibir mercadería con una guía ya registrada.', encendido: bloquea },
    ...(c.pedido_reintentar_venta === undefined ? [] : [{
      etiqueta: 'Reintento de la venta web', valor: c.pedido_reintentar_venta ? 'Encendido' : 'Apagado',
      nota: 'Genera sola la venta de un pedido cobrado que se quedó sin ella (últimos 3 días).', encendido: c.pedido_reintentar_venta,
    }]),
  ];
}
