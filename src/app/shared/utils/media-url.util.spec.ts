import { dominio } from '../../constants/urlConstants';
import { ANCHOS_IMAGEN, srcsetImagen, urlImagenAncho, urlMedia } from './media-url.util';

const CLOUD = 'https://res.cloudinary.com/demo/image/upload';

describe('urlMedia', () => {
  it('deja pasar http(s), data:, blob: y assets/ sin tocarlos', () => {
    for (const ruta of ['https://a.pe/x.jpg', 'data:image/png;base64,AAA', 'blob:http://localhost/1234', 'assets/img/x.svg']) {
      expect(urlMedia(ruta)).toBe(ruta);
    }
  });

  it('una ruta de la API se completa con el dominio y vacío devuelve el placeholder', () => {
    expect(urlMedia('/archivos/12')).toBe(`${dominio}archivos/12`);
    expect(urlMedia('  ', 'assets/vacio.svg')).toBe('assets/vacio.svg');
  });
});

describe('urlImagenAncho · almacén en base de datos', () => {
  it('agrega ?w= a una imagen /archivos/N', () => {
    expect(urlImagenAncho('/archivos/12', 480)).toBe(`${dominio}archivos/12?w=480`);
    expect(urlImagenAncho(`${dominio}archivos/12`, 160)).toBe(`${dominio}archivos/12?w=160`);
  });

  it('no repite el parámetro si la URL ya tiene consulta', () => {
    expect(urlImagenAncho('/archivos/12?w=800', 160)).toBe(`${dominio}archivos/12?w=800`);
  });
});

describe('urlImagenAncho · Cloudinary', () => {
  it('cambia la transformación por el ancho pedido, sin recortar', () => {
    expect(urlImagenAncho(`${CLOUD}/f_auto,q_auto,w_1200,c_limit/hatunsales/productos/3/abc.jpg`, 480))
      .toBe(`${CLOUD}/f_auto,q_auto,w_480,c_limit/hatunsales/productos/3/abc.jpg`);
  });

  it('corrige las miniaturas viejas que se pidieron con c_fill (recortaban la foto)', () => {
    expect(urlImagenAncho(`${CLOUD}/f_auto,q_auto,w_400,h_400,c_fill/hatunsales/productos/3/abc.jpg`, 160))
      .toBe(`${CLOUD}/f_auto,q_auto,w_160,c_limit/hatunsales/productos/3/abc.jpg`);
  });

  it('una URL de Cloudinary que no generó el sistema (sin f_auto) se deja como está', () => {
    const ajena = `${CLOUD}/e_grayscale/foto.jpg`;
    expect(urlImagenAncho(ajena, 480)).toBe(ajena);
  });
});

describe('urlImagenAncho · lo que no se puede reducir', () => {
  it('uploads/ (legado), assets/, blob: y data: se devuelven iguales', () => {
    expect(urlImagenAncho('uploads/logo.png', 320)).toBe(`${dominio}uploads/logo.png`);
    for (const ruta of ['assets/img/x.svg', 'blob:http://localhost/1', 'data:image/png;base64,AAA']) {
      expect(urlImagenAncho(ruta, 320)).toBe(ruta);
    }
  });

  it('sin ruta devuelve el placeholder tal cual', () => {
    expect(urlImagenAncho(null, 320, 'assets/vacio.svg')).toBe('assets/vacio.svg');
    expect(urlImagenAncho('', 320)).toBe('');
  });
});

describe('srcsetImagen', () => {
  it('arma una versión por ancho para que el navegador elija', () => {
    expect(srcsetImagen('/archivos/7', [320, 640])).toBe(`${dominio}archivos/7?w=320 320w, ${dominio}archivos/7?w=640 640w`);
  });

  it('con una imagen que no se puede reducir devuelve vacío (basta el src)', () => {
    expect(srcsetImagen('uploads/logo.png', [320, 640])).toBe('');
    expect(srcsetImagen(null, [320])).toBe('');
  });

  it('la lista de anchos coincide con la del servidor', () => {
    expect([...ANCHOS_IMAGEN]).toEqual([160, 320, 480, 640, 800, 1200, 1600]);
  });
});
