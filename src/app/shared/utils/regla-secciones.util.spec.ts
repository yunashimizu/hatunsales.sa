import { CampoDeSeccion, avanceFicha, resumirSeccion } from './regla-secciones.util';

const c = (obligatorio: boolean, vacio: boolean, error = false): CampoDeSeccion => ({ obligatorio, vacio, error });

describe('resumirSeccion', () => {
  it('completa: todos los obligatorios con valor y sin errores', () => {
    expect(resumirSeccion('Identificación', [c(true, false), c(false, true)])).toEqual({
      estado: 'completa', errores: 0, texto: 'Completa', etiqueta: 'Identificación: Completa',
    });
  });

  it('pendiente: falta un obligatorio', () => {
    expect(resumirSeccion('Precios', [c(true, false), c(true, true)]).estado).toBe('pendiente');
    expect(resumirSeccion('Precios', [c(true, true)]).texto).toBe('Pendiente');
  });

  it('con errores gana a todo y dice cuántos', () => {
    const r = resumirSeccion('Precios', [c(true, true, true), c(false, false, true), c(true, false)]);
    expect(r).toMatchObject({ estado: 'error', errores: 2, texto: '2 por revisar', etiqueta: 'Precios: 2 por revisar' });
  });

  it('sección opcional: pendiente sin nada escrito, completa con algo', () => {
    expect(resumirSeccion('Descripción', [c(false, true), c(false, true)]).texto).toBe('Pendiente · opcional');
    expect(resumirSeccion('Descripción', [c(false, false), c(false, true)]).estado).toBe('completa');
  });

  it('sin campos: pendiente opcional', () => {
    expect(resumirSeccion('Imágenes', []).texto).toBe('Pendiente · opcional');
  });

  it('avance de la ficha', () => {
    const rs = [resumirSeccion('a', [c(true, false)]), resumirSeccion('b', [c(true, true)]), resumirSeccion('c', [c(true, false, true)])];
    expect(avanceFicha(rs)).toEqual({ completas: 1, total: 3 });
  });
});
