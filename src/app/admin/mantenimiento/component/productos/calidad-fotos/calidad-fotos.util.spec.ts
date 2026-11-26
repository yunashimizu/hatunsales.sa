import type { EstadoCalidadFotos, PasadaFotos, RevisionFotos } from '../../../../models/admin.models';
import {
  filasDeMejoras, filasDeProblemas, filasDeResto, hayPasada, notaDeRevision, pasoMejorar, porcentaje, resumenDeTanda,
  revisionVieja, textoDeAvance, textoDeEspacio, textoDeFallo, titularDeRevision,
} from './calidad-fotos.util';

const revision = (cambios: Partial<RevisionFotos> = {}): RevisionFotos => ({
  hay_revision: true, en_curso: false, completa: true, total: 10, revisadas: 10, analizadas: 9, mejorarian: 4,
  sin_cambios: 5, omitidas: 0, no_leidas: 1, volver_a_fotografiar: 2, por_accion: { RECORTE: 3, ACLARAR: 1 },
  por_aviso: { BORROSA: 1, MUY_CHICA: 1 }, iniciado_en: null, terminado_en: null, motivo_fin: 'completada', ultimo_error: null,
  ejemplos: [
    { codigo: 'RECORTE', id_imagen: 1, id_producto: 3, producto: 'Taladro', url: '/archivos/1', ancho: 1200, alto: 900 },
    { codigo: 'BORROSA', id_imagen: 2, id_producto: 4, producto: 'Llave', url: '/archivos/2', ancho: 800, alto: 600 },
  ],
  ...cambios,
});

const pasada = (cambios: Partial<PasadaFotos> = {}): PasadaFotos => ({
  en_curso: true, deteniendo: false, tipo: 'diagnostico', procesadas: 3, total: 12, errores: 0, ultimo_error: null,
  mejoradas: 0, sin_cambios: 0, omitidas: 0, saltadas: 0, iniciado_en: null, terminado_en: null, motivo_fin: null, ...cambios,
});

describe('calidad-fotos.util', () => {
  it('las filas dicen en palabras qué mejoraría, con sus ejemplos y sin las que están en cero', () => {
    const mejoras = filasDeMejoras(revision());
    expect(mejoras.map((f) => [f.titulo, f.cuantas])).toEqual([['Recortar el borde vacío', 3], ['Aclarar', 1]]);
    expect(mejoras[0].ejemplos.map((e) => e.producto)).toEqual(['Taladro']);
    expect(filasDeProblemas(revision()).map((f) => f.titulo)).toEqual(['Muy chicas', 'Borrosas']);
    expect(filasDeResto(revision()).map((f) => [f.codigo, f.cuantas])).toEqual([['SIN_CAMBIOS', 5], ['NO_LEIDA', 1]]);
  });

  it('el titular dice que no se cambió nada', () => {
    expect(titularDeRevision(revision())).toBe('Se revisaron 10 fotos sin cambiar nada');
    expect(titularDeRevision(revision({ revisadas: 1 }))).toBe('Se revisó 1 foto sin cambiar nada');
    expect(titularDeRevision(revision({ en_curso: true, revisadas: 4 }))).toBe('Revisando… 4 de 10');
    expect(titularDeRevision(revision({ total: 0, revisadas: 0 }))).toBe('No hay fotos pendientes de revisar.');
  });

  it('la nota avisa si se detuvo, si falló o si quedaron fotos fuera', () => {
    expect(notaDeRevision(revision(), 10)).toBeNull();
    expect(notaDeRevision(revision(), 25)).toContain('Quedan 15 fotos sin revisar');
    expect(notaDeRevision(revision({ motivo_fin: 'detenida', revisadas: 4 }), 25)).toContain('Usted la detuvo');
    expect(notaDeRevision(revision({ motivo_fin: 'fallos' }), 25)).toContain('varios fallos');
    expect(notaDeRevision(revision({ en_curso: true }), 25)).toBeNull();
  });

  it('avance y porcentaje', () => {
    expect(porcentaje(3, 12)).toBe(25);
    expect(porcentaje(0, 0)).toBe(0);
    expect(textoDeAvance(pasada())).toBe('Revisando 3 de 12');
    expect(textoDeAvance(pasada({ tipo: 'mejora', deteniendo: true }))).toBe('Mejorando 3 de 12 · deteniendo…');
  });

  it('hay pasada si lo dice el estado o la revisión', () => {
    const estado = (en_curso: boolean) => ({ lote: pasada({ en_curso }) }) as EstadoCalidadFotos;
    expect(hayPasada(null, null)).toBe(false);
    expect(hayPasada(estado(false), revision())).toBe(false);
    expect(hayPasada(estado(true), null)).toBe(true);
    expect(hayPasada(estado(false), revision({ en_curso: true }))).toBe(true);
  });

  const conTotales = (fotos: number, pendientes: number, disponible = true) =>
    ({ disponible, totales: { fotos, pendientes } }) as EstadoCalidadFotos;

  it('mejorar exige el script y haber visto una revisión', () => {
    expect(pasoMejorar(conTotales(900, 900, false), revision()).impedimento).toContain('fase23_mejora_fotos.sql');
    expect(pasoMejorar(conTotales(900, 900), null).impedimento).toContain('Primero revise');
    expect(pasoMejorar(conTotales(900, 900), revision({ hay_revision: false })).impedimento).toContain('Primero revise');
    expect(pasoMejorar(conTotales(900, 900), revision({ en_curso: true })).impedimento).toContain('Primero revise');
    expect(pasoMejorar(conTotales(900, 0), revision()).impedimento).toBe('No quedan fotos por procesar.');
    expect(pasoMejorar(conTotales(900, 900), revision())).toEqual({ boton: 'Mejorar 200 de prueba', cuantas: 200, impedimento: null });
  });

  it('el botón dice cuántas: la prueba primero, después las siguientes', () => {
    expect(pasoMejorar(conTotales(50, 50), revision()).boton).toBe('Mejorar 50 de prueba');
    expect(pasoMejorar(conTotales(900, 700), revision()).boton).toBe('Mejorar las siguientes 200');
  });

  it('resumen de la última tanda', () => {
    expect(resumenDeTanda(pasada({ tipo: 'diagnostico', en_curso: false }))).toBeNull();
    expect(resumenDeTanda(pasada({ tipo: 'mejora' }))).toBeNull();
    const r = resumenDeTanda(pasada({ tipo: 'mejora', en_curso: false, procesadas: 12, total: 12, mejoradas: 1, sin_cambios: 9, errores: 2, motivo_fin: 'completada' }))!;
    expect(r).toEqual({ titulo: 'Última tanda: 12 de 12', detalle: '1 mejorada · 9 sin cambios · 2 con error', problema: null });
    expect(resumenDeTanda(pasada({ tipo: 'mejora', en_curso: false, motivo_fin: 'detenida' }))!.titulo).toBe('Tanda detenida: 3 de 12');
    expect(resumenDeTanda(pasada({ tipo: 'mejora', en_curso: false, motivo_fin: 'fallos', ultimo_error: 'disco lleno' }))!.problema).toContain('disco lleno');
  });

  it('avisa si la revisión es de antes de la última tanda', () => {
    const lote = pasada({ tipo: 'mejora', iniciado_en: '2026-11-25T11:00:00.000Z' });
    expect(revisionVieja(revision({ terminado_en: '2026-11-25T10:00:00.000Z' }), lote)).toBe(true);
    expect(revisionVieja(revision({ terminado_en: '2026-11-25T12:00:00.000Z' }), lote)).toBe(false);
    expect(revisionVieja(null, lote)).toBe(false);
  });

  it('espacio de las versiones mejoradas', () => {
    expect(textoDeEspacio(0)).toBe('');
    expect(textoDeEspacio(2000)).toBe('menos de 1 MB');
    expect(textoDeEspacio(52 * 1024 * 1024)).toBe('52 MB');
  });

  it('los fallos se explican en palabras sencillas', () => {
    expect(textoDeFallo(404, 'Cannot GET')).toContain('falta desplegar');
    expect(textoDeFallo(403, 'x')).toContain('administrador');
    expect(textoDeFallo(503, 'Falta ejecutar el script')).toBe('Falta ejecutar el script');
  });
});
