import { TEXTO_CONSERVAR, armarConfirmacionPeligro } from './confirmacion-peligro.util';

describe('armarConfirmacionPeligro', () => {
  it('el título nombra al objeto y los botones son verbos', () => {
    expect(armarConfirmacionPeligro({ verbo: 'Eliminar', objeto: 'proveedor', articulo: 'al', nombre: 'Aceros del Centro' })).toEqual({
      title: '¿Eliminar al proveedor Aceros del Centro?',
      confirmText: 'Eliminar proveedor',
      cancelText: 'Conservar',
    });
  });

  it('sin artículo usa «el»', () => {
    expect(armarConfirmacionPeligro({ verbo: 'Anular', objeto: 'comprobante', nombre: 'B001-45' }).title).toBe('¿Anular el comprobante B001-45?');
  });

  it('los espacios sobrantes del nombre no se cuelan en el título', () => {
    const c = armarConfirmacionPeligro({ verbo: 'Eliminar', objeto: 'marca', articulo: 'la', nombre: '  Truper \n ' });
    expect(c.title).toBe('¿Eliminar la marca Truper?');
  });

  it('pone en mayúscula inicial el verbo aunque llegue en minúscula', () => {
    expect(armarConfirmacionPeligro({ verbo: 'eliminar', objeto: 'rol', nombre: 'Cajero' }).confirmText).toBe('Eliminar rol');
  });

  it('un objeto único, sin nombre propio, usa unico: true', () => {
    const c = armarConfirmacionPeligro({ verbo: 'Apagar', objeto: 'emisión electrónica', articulo: 'la', unico: true });
    expect(c.title).toBe('¿Apagar la emisión electrónica?');
    expect(c.confirmText).toBe('Apagar emisión electrónica');
  });

  it('textoConfirmar y conservar sustituyen a los textos por defecto', () => {
    const c = armarConfirmacionPeligro({
      verbo: 'Cancelar',
      objeto: 'pedido',
      nombre: 'PED-0042',
      textoConfirmar: 'Cancelar pedido',
      conservar: 'Mantener el pedido',
    });
    expect(c).toEqual({ title: '¿Cancelar el pedido PED-0042?', confirmText: 'Cancelar pedido', cancelText: 'Mantener el pedido' });
  });

  it('el botón de conservar por defecto es «Conservar», nunca «Cancelar»', () => {
    expect(TEXTO_CONSERVAR).toBe('Conservar');
    expect(armarConfirmacionPeligro({ verbo: 'Eliminar', objeto: 'almacén', nombre: 'Trastienda' }).cancelText).not.toMatch(/^cancelar$/i);
  });

  it('un nombre vacío no rompe: el título omite el nombre', () => {
    expect(armarConfirmacionPeligro({ verbo: 'Eliminar', objeto: 'categoría', articulo: 'la', nombre: '  ' }).title).toBe('¿Eliminar la categoría?');
  });

  it('sin verbo o sin objeto lanza: es un error de programación', () => {
    expect(() => armarConfirmacionPeligro({ verbo: '', objeto: 'marca', nombre: 'X' })).toThrow(/verbo/);
    expect(() => armarConfirmacionPeligro({ verbo: 'Eliminar', objeto: ' ', nombre: 'X' })).toThrow(/objeto/);
  });
});
