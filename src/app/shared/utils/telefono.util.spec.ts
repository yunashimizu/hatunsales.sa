import { MENSAJE_TELEFONO_INVALIDO, evaluarTelefono } from './telefono.util';
import { telefonoValidoPe } from './whatsapp.util';

describe('evaluarTelefono', () => {
  it('vacío, en blanco o nulo no es un error (el teléfono es opcional)', () => {
    for (const texto of ['', '   ', null, undefined]) {
      expect(evaluarTelefono(texto)).toEqual({ estado: 'vacio', mensaje: '' });
    }
  });

  it.each(['987654321', '987 654 321', '+51 987 654 321', '51987654321', '(51) 987-654-321'])('«%s» es válido', (telefono) => {
    expect(evaluarTelefono(telefono)).toEqual({ estado: 'valido', mensaje: '' });
  });

  it.each(['12345', '87654321', '98765432', 'abc', '9876543210123456'])('«%s» es inválido y lo dice', (telefono) => {
    expect(evaluarTelefono(telefono)).toEqual({ estado: 'invalido', mensaje: MENSAJE_TELEFONO_INVALIDO });
  });

  it('dice lo mismo que telefonoValidoPe, que es lo que usa WhatsApp', () => {
    for (const telefono of ['987654321', '12345', '+51 987 654 321', '87654321', '999999999', '0123456789']) {
      expect(evaluarTelefono(telefono).estado === 'valido').toBe(telefonoValidoPe(telefono));
    }
  });
});
