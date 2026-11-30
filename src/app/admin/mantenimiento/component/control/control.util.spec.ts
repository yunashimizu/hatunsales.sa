import {
  AVISO_CAJA_SIN_ARQUEO_CIEGO, AVISO_VENDER_SIN_AUTORIZACION, ControlCaja, ControlRebaja, ControlStock, cambiosCaja, cambiosRebaja,
  cambiosStock, datosCaja, datosRebaja, datosStock, formCaja, formRebaja, formStock, leerCaja, leerRebaja, leerStock, reglaCierreHoras,
  reglaMoraDias, reglaTope, reglaVencimientoHoras, riesgosCaja, riesgosRebaja, riesgosStock,
} from './control.util';

const rebaja: ControlRebaja = { modo: 'registrar', tope_pct: 10, bajo_costo: true };
const caja: ControlCaja = { anulacion_credito_con_abonos: 'bloquear', arqueo_ciego: false, caja_cierre_automatico_horas: 0, credito_bloqueo_mora_dias: 0 };
const stock: ControlStock = { pedido_vencimiento_horas_pasarela: 0, pedido_vencimiento_horas_transferencia: 0, recepcion_guia_repetida: 'avisar' };
const sinPreparar = { autorizacionEnVender: false, arqueoCiegoEnCaja: false };
const preparadas = { autorizacionEnVender: true, arqueoCiegoEnCaja: true };

describe('control.util', () => {
  it('abrir y guardar sin tocar nada no envía ningún cambio', () => {
    expect(cambiosRebaja(rebaja, formRebaja(rebaja))).toEqual({});
    expect(cambiosCaja(caja, formCaja(caja))).toEqual({});
    expect(cambiosStock(stock, formStock(stock))).toEqual({});
  });

  it('envía solo lo que cambió, con números y coma decimal', () => {
    expect(cambiosRebaja(rebaja, { ...formRebaja(rebaja), tope_pct: '12,5' })).toEqual({ tope_pct: 12.5 });
    expect(cambiosCaja(caja, { ...formCaja(caja), caja_cierre_automatico_horas: '16' })).toEqual({ caja_cierre_automatico_horas: 16 });
    expect(cambiosStock(stock, { ...formStock(stock), recepcion_guia_repetida: 'bloquear' })).toEqual({ recepcion_guia_repetida: 'bloquear' });
  });

  it('las reglas repiten los límites del servidor', () => {
    expect(reglaTope('0')).toBeNull();
    expect(reglaTope('100')).toBeNull();
    expect(reglaTope('101')).toBeTruthy();
    expect(reglaTope('')).toBeTruthy();
    expect(reglaCierreHoras('0')).toBeNull();
    expect(reglaCierreHoras('7')).toBeTruthy();
    expect(reglaCierreHoras('72')).toBeNull();
    expect(reglaCierreHoras('8.5')).toBeTruthy();
    expect(reglaMoraDias('366')).toBeTruthy();
    expect(reglaVencimientoHoras('1')).toBeTruthy();
    expect(reglaVencimientoHoras('720')).toBeNull();
  });

  it('autorizar y arqueo ciego advierten mientras el front no esté preparado', () => {
    expect(riesgosRebaja({ modo: 'autorizar' }, sinPreparar)).toContain(AVISO_VENDER_SIN_AUTORIZACION);
    expect(riesgosRebaja({ modo: 'autorizar' }, preparadas)).not.toContain(AVISO_VENDER_SIN_AUTORIZACION);
    expect(riesgosRebaja({ modo: 'apagado' }, sinPreparar)).toEqual([]);
    expect(riesgosCaja({ arqueo_ciego: true }, sinPreparar)).toContain(AVISO_CAJA_SIN_ARQUEO_CIEGO);
    expect(riesgosCaja({ arqueo_ciego: true }, preparadas)).toHaveLength(1);
    expect(riesgosCaja({ arqueo_ciego: false, caja_cierre_automatico_horas: 0 }, sinPreparar)).toEqual([]);
    expect(riesgosStock({ pedido_vencimiento_horas_pasarela: 24 })).toHaveLength(1);
    expect(riesgosStock({ pedido_vencimiento_horas_pasarela: 0 })).toEqual([]);
  });

  it('T02: el reintento de la venta web solo existe si el servidor lo manda, y se envía solo si cambió', () => {
    // Un servidor sin T02 no manda la clave: ni se muestra ni se envía.
    expect(leerStock(stock)).not.toHaveProperty('pedido_reintentar_venta');
    expect(formStock(stock)).not.toHaveProperty('pedido_reintentar_venta');
    expect(cambiosStock(stock, { ...formStock(stock), pedido_reintentar_venta: true })).toEqual({});
    expect(datosStock(stock)).toHaveLength(3);

    const apagado: ControlStock = { ...stock, pedido_reintentar_venta: false };
    expect(leerStock(apagado)).toEqual(apagado);
    expect(cambiosStock(apagado, formStock(apagado))).toEqual({});
    expect(cambiosStock(apagado, { ...formStock(apagado), pedido_reintentar_venta: true })).toEqual({ pedido_reintentar_venta: true });
    expect(datosStock(apagado)[3]).toMatchObject({ valor: 'Apagado', encendido: false });
    expect(datosStock({ ...stock, pedido_reintentar_venta: true })[3]).toMatchObject({ valor: 'Encendido', encendido: true });
  });

  it('T02: encender el reintento pide confirmación; apagarlo no', () => {
    expect(riesgosStock({ pedido_reintentar_venta: true })).toHaveLength(1);
    expect(riesgosStock({ pedido_reintentar_venta: false })).toEqual([]);
  });

  it('no inventa valores si la respuesta no tiene la forma esperada', () => {
    expect(leerRebaja([])).toBeNull();
    expect(leerRebaja(rebaja)).toEqual(rebaja);
    expect(leerCaja({})).toBeNull();
    expect(leerCaja({ anulacion_credito_con_abonos: 'bloquear', arqueo_ciego: false, caja_cierre_automatico_horas: 0 })?.credito_bloqueo_mora_dias).toBe(0);
    expect(leerStock(null)).toBeNull();
    expect(leerStock(stock)).toEqual(stock);
  });

  it('las tarjetas dicen el valor vigente en palabras', () => {
    expect(datosRebaja(rebaja).map((d) => d.valor)).toEqual(['Registrar', '10 %', 'Se controla']);
    expect(datosCaja(caja).map((d) => d.valor)).toEqual(['Bloqueado', 'Apagado', 'Apagado', 'Apagado']);
    expect(datosStock(stock).map((d) => d.valor)).toEqual(['No vence', 'No vence', 'Solo avisa']);
    expect(datosRebaja({ ...rebaja, modo: 'apagado' }).every((d) => !d.encendido)).toBe(true);
  });
});
