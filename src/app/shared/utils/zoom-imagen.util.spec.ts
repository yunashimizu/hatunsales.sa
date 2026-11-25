import {
  ESCALA_MAXIMA,
  ESCALA_MINIMA,
  VISTA_INICIAL,
  direccionDeslizamiento,
  distancia,
  indiceVecino,
  limitarDesplazamiento,
  limitarEscala,
  puntoMedio,
  tamanoContenido,
  zoomEnPunto,
} from './zoom-imagen.util';

describe('limitarEscala', () => {
  it('nunca baja de 1 ni sube del máximo, y un valor inválido vuelve a 1', () => {
    expect(limitarEscala(0.3)).toBe(ESCALA_MINIMA);
    expect(limitarEscala(99)).toBe(ESCALA_MAXIMA);
    expect(limitarEscala(2.2)).toBe(2.2);
    expect(limitarEscala(NaN)).toBe(ESCALA_MINIMA);
  });
});

describe('tamanoContenido (object-fit: contain)', () => {
  it('una foto apaisada en un escenario cuadrado se ajusta al ancho', () => {
    expect(tamanoContenido({ ancho: 800, alto: 800 }, { ancho: 2000, alto: 1000 })).toEqual({ ancho: 800, alto: 400 });
  });

  it('una foto vertical se ajusta al alto', () => {
    expect(tamanoContenido({ ancho: 800, alto: 600 }, { ancho: 1000, alto: 2000 })).toEqual({ ancho: 300, alto: 600 });
  });

  it('sin medidas conocidas ocupa todo el escenario', () => {
    const escenario = { ancho: 500, alto: 400 };
    expect(tamanoContenido(escenario, { ancho: 0, alto: 0 })).toEqual(escenario);
  });
});

describe('zoomEnPunto', () => {
  it('ampliar desde el centro no mueve la foto', () => {
    expect(zoomEnPunto(VISTA_INICIAL, 2, { x: 0, y: 0 })).toEqual({ escala: 2, x: 0, y: 0 });
  });

  it('el punto señalado queda fijo: lo que estaba bajo el dedo sigue bajo el dedo', () => {
    const punto = { x: 100, y: -50 };
    const antes = { escala: 1.5, x: 20, y: 10 };
    const despues = zoomEnPunto(antes, 3, punto);

    // Posición en pantalla de lo que está bajo el punto = punto_en_foto * escala + desplazamiento.
    const enFoto = { x: (punto.x - antes.x) / antes.escala, y: (punto.y - antes.y) / antes.escala };
    expect(enFoto.x * despues.escala + despues.x).toBeCloseTo(punto.x);
    expect(enFoto.y * despues.escala + despues.y).toBeCloseTo(punto.y);
  });

  it('respeta los límites de escala', () => {
    expect(zoomEnPunto(VISTA_INICIAL, 50, { x: 0, y: 0 }).escala).toBe(ESCALA_MAXIMA);
    expect(zoomEnPunto({ escala: 2, x: 0, y: 0 }, 0.1, { x: 0, y: 0 }).escala).toBe(ESCALA_MINIMA);
  });
});

describe('limitarDesplazamiento', () => {
  const escenario = { ancho: 800, alto: 600 };
  const contenido = { ancho: 800, alto: 400 };

  it('con la foto entera a la vista no se puede mover', () => {
    expect(limitarDesplazamiento({ escala: 1, x: 120, y: -80 }, escenario, contenido)).toEqual({ escala: 1, x: 0, y: 0 });
  });

  it('ampliada solo se mueve lo que sobra: ni un píxel de fondo', () => {
    // A 2×: 1600×800 dentro de 800×600 → sobra 400 a cada lado en X y 100 en Y.
    expect(limitarDesplazamiento({ escala: 2, x: 999, y: -999 }, escenario, contenido)).toEqual({ escala: 2, x: 400, y: -100 });
    expect(limitarDesplazamiento({ escala: 2, x: 30, y: 20 }, escenario, contenido)).toEqual({ escala: 2, x: 30, y: 20 });
  });
});

describe('geometría de dos dedos', () => {
  it('distancia y punto medio', () => {
    expect(distancia({ x: 0, y: 0 }, { x: 3, y: 4 })).toBe(5);
    expect(puntoMedio({ x: 0, y: 10 }, { x: 10, y: 30 })).toEqual({ x: 5, y: 20 });
  });
});

describe('direccionDeslizamiento', () => {
  it('un arrastre largo hacia la izquierda pasa a la siguiente foto; hacia la derecha, a la anterior', () => {
    expect(direccionDeslizamiento(-160, 10, 800, 400)).toBe('siguiente');
    expect(direccionDeslizamiento(160, -10, 800, 400)).toBe('anterior');
  });

  it('un arrastre corto y lento no cambia de foto', () => {
    expect(direccionDeslizamiento(-30, 0, 800, 600)).toBeNull();
  });

  it('un golpe rápido cuenta aunque sea corto', () => {
    expect(direccionDeslizamiento(-45, 2, 800, 60)).toBe('siguiente');
  });

  it('un arrastre sobre todo vertical (querer desplazar la página) no cambia de foto', () => {
    expect(direccionDeslizamiento(-120, 140, 800, 300)).toBeNull();
  });
});

describe('indiceVecino', () => {
  it('da la vuelta en los dos extremos', () => {
    expect(indiceVecino(4, 5, 'siguiente')).toBe(0);
    expect(indiceVecino(0, 5, 'anterior')).toBe(4);
    expect(indiceVecino(2, 5, 'siguiente')).toBe(3);
  });

  it('sin fotos devuelve 0', () => {
    expect(indiceVecino(0, 0, 'siguiente')).toBe(0);
  });
});
