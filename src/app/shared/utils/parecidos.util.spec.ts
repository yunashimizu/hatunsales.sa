import {
  buscarDuplicadoExacto, buscarParecidos, codigoEnUso, combinarParecidos, limpiarNombre, normalizarNombre,
  notaParecido, skuEnUso, sonMismoNombre,
} from './parecidos.util';
import * as altaRapida from '../../admin/mantenimiento/component/ventas/producto-rapido/alta-rapida.util';

const catalogo = [
  { id_producto: 1, nombre: 'CEMENTO SOL TIPO I 42.5 KG', sku: 'CEM-01', codigo_barras: '7750000001000' },
  { id_producto: 2, nombre: 'Tubo PVC desagüe 4 pulg x 3 m', sku: 'TUB-4X3', codigo_barras: '7750000001001' },
  { id_producto: 3, nombre: 'Martillo de uña 16 oz', sku: 'MAR-16', codigo_barras: '' },
  { id_producto: 4, nombre: 'Cemento Pacasmayo extraforte 42.5 kg', sku: '', codigo_barras: null },
];

describe('funciones movidas del alta rápida (mismo comportamiento)', () => {
  it('normalizarNombre sigue al slug del backend', () => {
    expect(normalizarNombre('  Cañería  PVC ½"  ')).toBe('caneria-pvc');
    expect(normalizarNombre('Cemento 42,5 kg')).toBe('cemento-42-5-kg');
  });

  it('limpiarNombre colapsa espacios', () => {
    expect(limpiarNombre('  Taladro   percutor  ')).toBe('Taladro percutor');
  });

  it('sonMismoNombre y buscarDuplicadoExacto', () => {
    expect(sonMismoNombre('Cemento Sol tipo I 42,5 kg', 'CEMENTO SOL TIPO I 42.5 KG')).toBe(true);
    expect(buscarDuplicadoExacto('cemento sol tipo i 42.5 kg', catalogo)?.id_producto).toBe(1);
  });

  it('combinarParecidos pone primero el nombre idéntico y no repite ids', () => {
    const r = combinarParecidos('Martillo de uña 16 oz', [[catalogo[0], catalogo[2]], [catalogo[2]]], 3);
    expect(r.map((p) => p.id_producto)).toEqual([3, 1]);
  });

  it('el alta rápida reexporta las mismas funciones (el POS no cambia)', () => {
    expect(altaRapida.normalizarNombre).toBe(normalizarNombre);
    expect(altaRapida.combinarParecidos).toBe(combinarParecidos);
    expect(altaRapida.validarAltaRapida({ modo: 'crear', nombre: '  ', precioVenta: 1, precioCompra: 0, ingresa: 1, seLleva: 1 }))
      .toEqual({ valido: false, campo: 'nombre', mensaje: 'El nombre es obligatorio' });
  });
});

describe('notaParecido', () => {
  it('contiene todas las palabras escritas (la última a medias)', () => {
    expect(notaParecido('cemento so', 'CEMENTO SOL TIPO I 42.5 KG')).toBeGreaterThan(0);
  });

  it('comparte la mayoría de las palabras aunque sobre una', () => {
    expect(notaParecido('Cemento Sol tipo I 42.5 kg bolsa', 'CEMENTO SOL TIPO I 42.5 KG')).toBeGreaterThan(0);
  });

  it('una sola palabra en común no basta si no están todas', () => {
    expect(notaParecido('Cemento blanco Celima', 'Cemento Pacasmayo extraforte 42.5 kg')).toBe(0);
  });

  it('menos de tres letras no compara', () => {
    expect(notaParecido('ce', 'Cemento')).toBe(0);
  });
});

describe('buscarParecidos', () => {
  it('el mismo código de barras va primero', () => {
    const r = buscarParecidos({ nombre: 'Algo nuevo', codigo_barras: ' 7750000001001 ' }, catalogo);
    expect(r[0]).toEqual({ producto: catalogo[1], motivo: 'mismo-codigo' });
  });

  it('el mismo SKU sin mayúsculas', () => {
    const r = buscarParecidos({ sku: 'mar-16' }, catalogo);
    expect(r.map((x) => x.motivo)).toEqual(['mismo-sku']);
  });

  it('nombre idéntico antes que parecido', () => {
    const r = buscarParecidos({ nombre: 'Cemento Sol tipo I 42,5 kg' }, catalogo);
    expect(r[0].motivo).toBe('mismo-nombre');
    expect(r[0].producto.id_producto).toBe(1);
  });

  it('nombre parecido mientras se escribe', () => {
    const r = buscarParecidos({ nombre: 'cemento' }, catalogo);
    expect(r.map((x) => x.producto.id_producto).sort()).toEqual([1, 4]);
    expect(r.every((x) => x.motivo === 'nombre-parecido')).toBe(true);
  });

  it('nunca el producto que se edita', () => {
    const r = buscarParecidos({ nombre: 'CEMENTO SOL TIPO I 42.5 KG', sku: 'CEM-01', excluir: 1 }, catalogo);
    expect(r.some((x) => x.producto.id_producto === 1)).toBe(false);
  });

  it('vacío o sin catálogo, nada', () => {
    expect(buscarParecidos({}, catalogo)).toEqual([]);
    expect(buscarParecidos({ nombre: 'cemento' }, null)).toEqual([]);
  });

  it('respeta el límite', () => {
    expect(buscarParecidos({ nombre: 'cemento' }, catalogo, 1).length).toBe(1);
  });
});

describe('skuEnUso y codigoEnUso', () => {
  it('encuentran al otro producto y excluyen al propio', () => {
    expect(skuEnUso(' cem-01 ', catalogo)?.id_producto).toBe(1);
    expect(skuEnUso('CEM-01', catalogo, 1)).toBeNull();
    expect(codigoEnUso('7750000001000', catalogo)?.id_producto).toBe(1);
    expect(codigoEnUso('', catalogo)).toBeNull();
  });
});
