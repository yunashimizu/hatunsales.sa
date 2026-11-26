import type { MejoraFotoResumen } from '../../admin/models/admin.models';
import {
  avisoPorTamano,
  bandaDeAvisos,
  frasesDeAcciones,
  marcasDeFoto,
  situacionDeFoto,
  sufijoDeSubida,
  textoDeAviso,
  unirGaleria,
} from './mejora-foto.util';

const foto = (id: number, extra: Partial<MejoraFotoResumen> = {}): MejoraFotoResumen => ({
  id_imagen: id,
  estado: 'sin_cambios',
  publicada: 'original',
  url_original: `/archivos/${id}`,
  url_mejorada: null,
  ancho_original: 1200,
  alto_original: 900,
  acciones: [],
  avisos: [],
  version: 1,
  ...extra,
});
const mejorada = (id: number, extra: Partial<MejoraFotoResumen> = {}) =>
  foto(id, { estado: 'mejorada', publicada: 'mejorada', url_mejorada: `/archivos/${id + 100}`, ...extra });

describe('avisoPorTamano', () => {
  it('menos de 480 px de lado mayor es «muy chica», menos de 900 «chica», 900 o más nada', () => {
    expect(avisoPorTamano(240, 180)).toMatchObject({ codigo: 'MUY_CHICA', etiqueta: 'Muy chica', medida: '240 × 180' });
    expect(avisoPorTamano(180, 479)?.codigo).toBe('MUY_CHICA');
    expect(avisoPorTamano(480, 300)?.codigo).toBe('CHICA');
    expect(avisoPorTamano(899, 899)?.codigo).toBe('CHICA');
    expect(avisoPorTamano(900, 100)).toBeNull();
  });

  it('sin medidas no avisa', () => {
    expect(avisoPorTamano(undefined, undefined)).toBeNull();
    expect(avisoPorTamano(0, 0)).toBeNull();
  });
});

describe('textos', () => {
  it('traduce las acciones a palabras e ignora un código desconocido', () => {
    expect(frasesDeAcciones(['RECORTE', 'ACLARAR', 'ENFOQUE', 'OTRA' as any])).toEqual([
      'Se recortó el borde vacío', 'Se aclaró', 'Se enfocó',
    ]);
    expect(frasesDeAcciones(undefined)).toEqual([]);
  });

  it('la foto muy chica lleva su tamaño', () => {
    expect(textoDeAviso('MUY_CHICA', 240, 180)).toBe(
      'Foto muy chica (240 × 180). Se verá borrosa: si puede, suba una más grande.',
    );
  });
});

describe('marcasDeFoto', () => {
  it('mejorada publicada, original elegida o ninguna marca si se publicó tal cual', () => {
    expect(marcasDeFoto(mejorada(1)).version).toBe('Mejorada');
    expect(marcasDeFoto(mejorada(1, { estado: 'original_elegido', publicada: 'original' })).version).toBe('Original');
    expect(marcasDeFoto(foto(1))).toEqual({ version: null, aviso: null });
    expect(marcasDeFoto(foto(1, { estado: 'pendiente' })).version).toBeNull();
  });

  it('muestra solo el aviso más importante y dice si es fuerte', () => {
    expect(marcasDeFoto(foto(1, { avisos: ['COMPRIMIDA', 'BORROSA', 'MUY_CHICA'] })).aviso)
      .toMatchObject({ texto: 'Muy chica', fuerte: true });
    expect(marcasDeFoto(foto(1, { avisos: ['CHICA'] })).aviso).toMatchObject({ texto: 'Chica', fuerte: false });
  });
});

describe('bandaDeAvisos', () => {
  it('sin avisos fuertes no hay banda', () => {
    expect(bandaDeAvisos([])).toBeNull();
    expect(bandaDeAvisos([foto(1), foto(2, { avisos: ['CHICA', 'COMPRIMIDA'] })])).toBeNull();
  });

  it('una foto muy chica: dice el tamaño y a cuál lleva «Ver»', () => {
    const banda = bandaDeAvisos([foto(1), foto(7, { avisos: ['MUY_CHICA'], ancho_original: 240, alto_original: 180 })]);
    expect(banda).toEqual({
      titulo: 'Conviene revisar 1 foto',
      lineas: ['1 foto es muy chica (240 × 180). Se verá borrosa en la tienda: si puede, suba una más grande.'],
      idImagen: 7,
    });
  });

  it('junta por tipo y cuenta cada foto una sola vez en el título', () => {
    const banda = bandaDeAvisos([
      foto(1, { avisos: ['MUY_CHICA', 'BORROSA'] }),
      foto(2, { avisos: ['MUY_CHICA'] }),
    ]);
    expect(banda?.titulo).toBe('Conviene revisar 2 fotos');
    expect(banda?.lineas).toHaveLength(2);
    expect(banda?.lineas[0]).toContain('2 fotos son muy chicas');
    expect(banda?.lineas[1]).toContain('1 foto está borrosa');
  });
});

describe('sufijoDeSubida', () => {
  it('cuenta solo las que quedaron publicadas como mejoradas', () => {
    expect(sufijoDeSubida([])).toBe('');
    expect(sufijoDeSubida([foto(1)])).toBe('');
    expect(sufijoDeSubida([mejorada(1), foto(2)])).toBe(' · 1 mejorada automáticamente');
    expect(sufijoDeSubida([mejorada(1), mejorada(2)])).toBe(' · 2 mejoradas automáticamente');
  });
});

describe('situacionDeFoto', () => {
  it('con las dos versiones se compara y dice cuál se ve', () => {
    expect(situacionDeFoto(mejorada(1))).toMatchObject({ dosVersiones: true, mensaje: 'En la tienda se ve la mejorada.' });
    expect(situacionDeFoto(mejorada(1, { estado: 'original_elegido', publicada: 'original' })))
      .toMatchObject({ dosVersiones: true, mensaje: 'En la tienda se ve la original.' });
  });

  it('una foto que estaba bien lo dice y no ofrece mejorar', () => {
    expect(situacionDeFoto(foto(1))).toEqual({
      dosVersiones: false, mejorarAhora: false, mensaje: 'Esta foto ya estaba bien: se publicó tal cual.',
    });
    expect(situacionDeFoto(foto(1, { avisos: ['BORROSA'] })).mensaje).toBe('No se cambió nada: la foto se publicó tal cual.');
  });

  it('pendiente, error u original elegida sin mejorada ofrecen «Mejorar ahora»; la omitida no', () => {
    for (const estado of ['pendiente', 'error', 'original_elegido'] as const) {
      expect(situacionDeFoto(foto(1, { estado })).mejorarAhora).toBe(true);
    }
    expect(situacionDeFoto(foto(1, { estado: 'omitida' })).mejorarAhora).toBe(false);
  });
});

describe('unirGaleria', () => {
  it('agrega las nuevas al final sin perder las que ya estaban', () => {
    const r = unirGaleria([{ id_imagen: 1 }, { id_imagen: 2 }], [{ id_imagen: 3 }]);
    expect(r.map((i) => i.id_imagen)).toEqual([1, 2, 3]);
  });

  it('no duplica una repetida', () => {
    const r = unirGaleria([{ id_imagen: 1, v: 'a' }], [{ id_imagen: 1, v: 'b' }]);
    expect(r).toEqual([{ id_imagen: 1, v: 'b' }]);
  });
});
