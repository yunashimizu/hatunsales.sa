import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { leerCatalogo25 } from '../../../template/facturacion-sunat/productos-sin-codigo/catalogo-sunat-25';
import { copiaDeProducto, leerSkuSugerido, margenRecordado, palabrasClave, sugerirCodigoSunat } from './productos-ficha.util';

// El catálogo real de assets (el mismo JSON que carga la ficha).
const clases = leerCatalogo25(JSON.parse(readFileSync(resolve(process.cwd(), 'public/assets/sunat/catalogo-25-ferreteria.json'), 'utf8'))).clases;

describe('palabrasClave', () => {
  it('quita cifras, medidas y conectores', () => {
    expect(palabrasClave('Cemento Sol tipo I 42,5 kg')).toEqual(['cemento', 'sol']);
    expect(palabrasClave('Tubo PVC desagüe 4 pulg x 3 m')).toEqual(['tubo', 'pvc', 'desague']);
  });
});

describe('sugerirCodigoSunat', () => {
  it('cemento → cemento y cal primero', () => {
    const s = sugerirCodigoSunat(clases, 'Cemento Sol tipo I 42,5 kg');
    expect(s.origen).toBe('nombre');
    expect(s.clases[0].codigo).toBe('30111600');
    // «sol» no trae «soldadura» (la palabra debe empezar así)
    expect(s.clases.some((c) => /soldadura/i.test(c.nombre))).toBe(false);
  });

  it('taladro → herramientas eléctricas', () => {
    expect(sugerirCodigoSunat(clases, 'Taladro percutor 750 W').clases.map((c) => c.codigo)).toContain('27112700');
  });

  it('tubo PVC muestra también la tubería de PVC', () => {
    expect(sugerirCodigoSunat(clases, 'Tubo PVC desagüe 4 pulg x 3 m').clases.map((c) => c.codigo)).toContain('40171500');
  });

  it('sin nada en el nombre, usa la categoría', () => {
    const s = sugerirCodigoSunat(clases, 'Qwerty XZ-9', 'Pinturas');
    expect(s.origen).toBe('categoria');
    expect(s.clases.length).toBeGreaterThan(0);
  });

  it('nada coincide → vacío, nunca inventa', () => {
    expect(sugerirCodigoSunat(clases, 'Qwerty', 'Zzz')).toEqual({ clases: [], origen: null });
    expect(sugerirCodigoSunat([], 'Cemento')).toEqual({ clases: [], origen: null });
  });

  it('respeta el límite', () => {
    expect(sugerirCodigoSunat(clases, 'cable tubo pintura', null, 2).clases.length).toBeLessThanOrEqual(2);
  });
});

describe('copiaDeProducto', () => {
  const p = {
    nombre: 'Martillo 16 oz', sku: 'MAR-16', codigo_barras: '775', stock_total: 9, codigo_sunat: '27111800',
    precio_compra: '18.5', precio_venta: 25, descuento: 0, unidad_medida: 'NIU', id_categoria: 3, id_marca: 2,
    estado: true, destacado: true, descripcion: 'D', descripcion_corta: 'C',
  };
  it('copia sin SKU, sin código, sin stock; nombre con (copia)', () => {
    const c = copiaDeProducto(p);
    expect(c.nombre).toBe('Martillo 16 oz (copia)');
    expect(c.sku).toBe('');
    expect(c.codigo_barras).toBe('');
    expect(c.stock).toBeUndefined();
    expect(c.precio_compra).toBe(18.5);
    expect(c.id_categoria).toBe(3);
    expect(c.id_marca).toBe(2);
    expect(c.codigo_sunat).toBe('27111800');
    expect(c.destacado).toBe(false);
  });
});

describe('leerSkuSugerido', () => {
  it('lee la forma real del back: { sugerencia, prefijo, correlativo }', () => {
    expect(leerSkuSugerido({ sugerencia: 'HER-0008', prefijo: 'HER', correlativo: 8 })).toBe('HER-0008');
  });

  it('acepta varias formas y descarta lo raro', () => {
    expect(leerSkuSugerido({ sku: 'CEM-014' })).toBe('CEM-014');
    expect(leerSkuSugerido({ siguiente: 'HER-002' })).toBe('HER-002');
    expect(leerSkuSugerido('TUB-9')).toBe('TUB-9');
    expect(leerSkuSugerido({ data: { sku: 'X-1' } })).toBe('X-1');
    expect(leerSkuSugerido({})).toBeNull();
    expect(leerSkuSugerido({ sku: 'con espacio' })).toBeNull();
    expect(leerSkuSugerido(null)).toBeNull();
  });
});

describe('margenRecordado', () => {
  it('lee el de la categoría', () => {
    expect(margenRecordado([{ id: 3, margen: 18 }, { id: 4, margen: 30 }], 4)).toBe(30);
    expect(margenRecordado([{ id: 3, margen: 18 }], '3')).toBe(18);
    expect(margenRecordado([{ id: 3, margen: 18 }], 5)).toBeNull();
    expect(margenRecordado(null, 3)).toBeNull();
    expect(margenRecordado([{ id: 3, margen: 150 }], 3)).toBeNull();
  });
});
