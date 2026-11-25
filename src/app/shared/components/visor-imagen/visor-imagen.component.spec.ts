import { ComponentFixture, TestBed } from '@angular/core/testing';

import { VisorImagenComponent } from './visor-imagen.component';

const FOTOS = ['/f/1.jpg', '/f/2.jpg', '/f/3.jpg'];

describe('VisorImagenComponent', () => {
  let fixture: ComponentFixture<VisorImagenComponent>;

  const el = (selector: string): HTMLElement | null => fixture.nativeElement.querySelector(selector);
  const todos = (selector: string): HTMLElement[] => Array.from(fixture.nativeElement.querySelectorAll(selector));
  const entrada = (nombre: string, valor: unknown) => fixture.componentRef.setInput(nombre, valor);
  const teclear = (key: string) => document.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
  const siguienteTick = () => new Promise<void>((resolver) => setTimeout(resolver));

  /** Abre el visor con una galería, como lo hacen la tienda y el panel. */
  function abrir(extra: Record<string, unknown> = {}) {
    entrada('urls', FOTOS);
    for (const [nombre, valor] of Object.entries(extra)) entrada(nombre, valor);
    fixture.detectChanges();
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [VisorImagenComponent] });
    fixture = TestBed.createComponent(VisorImagenComponent);
    fixture.detectChanges();
  });

  afterEach(() => {
    // Cierra y limpia: el visor bloquea el desplazamiento de la página mientras está abierto.
    entrada('urls', []);
    fixture.detectChanges();
    fixture.destroy();
    document.documentElement.style.overflow = '';
  });

  it('cerrado no pinta nada', () => {
    expect(el('.visor')).toBeNull();
  });

  it('abierto en una foto de la galería muestra el contador, las miniaturas y la foto pedida', () => {
    abrir({ indice: 1 });

    expect(el('.visor__contador')!.textContent).toContain('2 / 3');
    expect(el('.visor__img')!.getAttribute('src')).toBe('/f/2.jpg');
    expect(todos('.visor__mini')).toHaveLength(3);
    expect(todos('.visor__mini')[1].classList).toContain('visor__mini--activa');
  });

  it('con una sola foto no ofrece flechas, contador ni tira', () => {
    entrada('url', '/f/sola.jpg');
    fixture.detectChanges();

    expect(el('.visor__img')!.getAttribute('src')).toBe('/f/sola.jpg');
    expect(el('.visor__nav')).toBeNull();
    expect(el('.visor__contador')).toBeNull();
    expect(el('.visor__tira')).toBeNull();
  });

  it('pasa de foto con las flechas, avisa el índice y da la vuelta en los extremos', () => {
    const avisados: number[] = [];
    fixture.componentInstance.indiceChange.subscribe((i) => avisados.push(i));
    abrir({ indice: 2 });

    el('.visor__nav--siguiente')!.click(); // de la última a la primera
    fixture.detectChanges();
    expect(el('.visor__img')!.getAttribute('src')).toBe('/f/1.jpg');

    el('.visor__nav--anterior')!.click(); // de la primera a la última
    fixture.detectChanges();
    expect(el('.visor__img')!.getAttribute('src')).toBe('/f/3.jpg');

    expect(avisados).toEqual([0, 2]);
  });

  it('el teclado navega y Escape cierra', () => {
    let cerrado = 0;
    fixture.componentInstance.cerrar.subscribe(() => cerrado++);
    abrir();

    teclear('ArrowRight');
    fixture.detectChanges();
    expect(el('.visor__contador')!.textContent).toContain('2 / 3');

    teclear('ArrowLeft');
    fixture.detectChanges();
    expect(el('.visor__contador')!.textContent).toContain('1 / 3');

    teclear('Escape');
    expect(cerrado).toBe(1);
  });

  it('cerrado no responde al teclado de la página', () => {
    let cerrado = 0;
    fixture.componentInstance.cerrar.subscribe(() => cerrado++);

    teclear('Escape');
    teclear('ArrowRight');

    expect(cerrado).toBe(0);
  });

  it('tocar una miniatura lleva a esa foto', () => {
    abrir();

    todos('.visor__mini')[2].click();
    fixture.detectChanges();

    expect(el('.visor__img')!.getAttribute('src')).toBe('/f/3.jpg');
    expect(todos('.visor__mini')[2].getAttribute('aria-current')).toBe('true');
  });

  it('la tira usa las miniaturas dadas; sin ellas, las mismas fotos', () => {
    abrir({ miniaturas: ['/m/1.jpg', '/m/2.jpg', '/m/3.jpg'] });
    expect(todos('.visor__mini img').map((i) => i.getAttribute('src'))).toEqual(['/m/1.jpg', '/m/2.jpg', '/m/3.jpg']);

    entrada('miniaturas', []);
    fixture.detectChanges();
    expect(todos('.visor__mini img').map((i) => i.getAttribute('src'))).toEqual(FOTOS);
  });

  it('muestra el texto de la foto actual y lo usa como descripción de la imagen', () => {
    abrir({ pies: ['Frente', 'Vista lateral', ''], indice: 1 });

    expect(el('.visor__texto')!.textContent).toContain('Vista lateral');
    expect(el('.visor__img')!.getAttribute('alt')).toBe('Vista lateral');

    el('.visor__nav--siguiente')!.click(); // la tercera no tiene texto
    fixture.detectChanges();
    expect(el('.visor__texto')).toBeNull();
  });

  it('mientras está abierto la página de atrás no se desplaza, y al cerrar se restaura', () => {
    document.documentElement.style.overflow = 'auto';
    abrir();
    expect(document.documentElement.style.overflow).toBe('hidden');

    entrada('urls', []);
    fixture.detectChanges();
    expect(document.documentElement.style.overflow).toBe('auto');
  });

  it('al cerrar devuelve el foco a lo que lo tenía antes de abrir', async () => {
    const abridor = document.createElement('button');
    document.body.appendChild(abridor);
    abridor.focus();

    abrir();
    await siguienteTick();
    expect(document.activeElement).toBe(el('.visor'));

    entrada('urls', []);
    fixture.detectChanges();
    expect(document.activeElement).toBe(abridor);

    abridor.remove();
  });

  it('una foto que no carga muestra un aviso en vez de un recuadro vacío', () => {
    abrir();

    el('.visor__img')!.dispatchEvent(new Event('error'));
    fixture.detectChanges();

    expect(el('.visor__estado--error')!.textContent).toContain('No se pudo cargar la foto');
  });

  it('alejar solo se habilita con la foto ampliada, y acercar lo logra', () => {
    abrir();
    const alejar = el('button[aria-label="Alejar"]') as HTMLButtonElement;
    expect(alejar.disabled).toBe(true);

    (el('button[aria-label="Acercar"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(alejar.disabled).toBe(false);

    alejar.click(); // 1,5× → 1×: vuelve a su sitio
    fixture.detectChanges();
    expect(alejar.disabled).toBe(true);
  });
});
