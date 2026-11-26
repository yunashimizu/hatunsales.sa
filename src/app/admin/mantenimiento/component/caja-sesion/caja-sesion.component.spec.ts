import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { urlConstants } from '../../../../constants/urlConstants';
import { AuthService } from '../../../../auth/service/auth.service';
import { AlertService } from '../../../../shared/services/alert.service';
import { CajaSesionComponent } from './caja-sesion.component';

describe('CajaSesionComponent: compatibilidad y estado verificado', () => {
  let component: CajaSesionComponent;
  let http: HttpTestingController;
  const alerta = {
    toast: vi.fn(),
    error: vi.fn(),
    confirm: vi.fn(async () => ({ isConfirmed: true })),
  };
  const apertura = {
    id_apertura: 12,
    id_caja: 1,
    caja_nombre: 'Caja 1',
    id_sucursal: 1,
    sucursal_nombre: 'Principal',
    id_usuario: 1,
    fecha: null,
    monto_inicial: 50,
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    await TestBed.configureTestingModule({
      imports: [CajaSesionComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AlertService, useValue: alerta },
      ],
    })
      .overrideComponent(CajaSesionComponent, { set: { template: '' } })
      .compileComponents();
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(CajaSesionComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => http.verify());

  it('conserva el cierre anterior si el servidor aún no ofrece arqueos', async () => {
    http.expectOne(urlConstants.caja.sesion).flush({ abierta: true, modo: 'blando', apertura });
    http.expectOne(urlConstants.caja.disponibles).flush({ items: [] });
    component.arqueoDisponible = false;
    component.montoConteo = 100;
    component.observacion = 'Cierre de prueba';
    await component.cerrarSinArqueo();
    const cierre = http.expectOne(urlConstants.caja.cerrar);
    expect(cierre.request.body).toEqual({
      id_apertura: 12,
      monto_conteo: 100,
      observacion: 'Cierre de prueba',
    });
    cierre.flush({ cerrada: true });
    http
      .expectOne(urlConstants.caja.sesion)
      .flush({ abierta: false, modo: 'blando', apertura: null });
    http.expectOne(urlConstants.caja.disponibles).flush({ items: [] });
    expect(component.idTurnoArqueo).toBe(12);
  });

  it('usa el flujo de arqueo cuando el nuevo módulo está disponible', async () => {
    http.expectOne(urlConstants.caja.sesion).flush({ abierta: true, modo: 'blando', apertura });
    http.expectOne(urlConstants.caja.disponibles).flush({ items: [] });
    component.arqueoDisponible = true;
    await component.cerrarSinArqueo();
    http.expectNone((r) => r.method === 'POST');
    expect(alerta.confirm).not.toHaveBeenCalled();
  });

  it('bloquea la apertura cuando no se pudo comprobar la sesión actual', () => {
    http
      .expectOne(urlConstants.caja.sesion)
      .flush({ message: 'Servidor ocupado' }, { status: 503, statusText: 'Service Unavailable' });
    http
      .expectOne(urlConstants.caja.disponibles)
      .flush({ items: [{ id_caja: 1, nombre: 'Caja libre', ocupada: false }] });
    component.abrir();
    expect(component.errorSesion).toBeTruthy();
    http.expectNone((r) => r.method === 'POST');
  });
});

describe('CajaSesionComponent: apertura con o sin efectivo', () => {
  let fixture: ComponentFixture<CajaSesionComponent>;
  let http: HttpTestingController;
  const alerta = {
    toast: vi.fn(),
    error: vi.fn(),
    confirm: vi.fn(async () => ({ isConfirmed: true })),
  };
  const caja = (sugerido: number | null | undefined) => ({
    id_caja: 7,
    nombre: 'Caja 2',
    id_sucursal: 1,
    sucursal_nombre: 'Principal',
    ocupada: false,
    sugerido_inicial: sugerido,
  });

  const el = (selector: string) => fixture.nativeElement.querySelector(selector) as HTMLElement | null;
  const texto = (nodo: HTMLElement | null = fixture.nativeElement) => nodo?.textContent?.replace(/\s+/g, ' ') ?? '';

  async function montar(sugerido: number | null | undefined = 80, apertura: unknown = null): Promise<void> {
    fixture = TestBed.createComponent(CajaSesionComponent);
    fixture.detectChanges();
    http.expectOne(urlConstants.caja.sesion).flush({ abierta: !!apertura, modo: 'blando', apertura });
    http.expectOne(urlConstants.caja.disponibles).flush({ items: [caja(sugerido)] });
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  async function escribirMonto(valor: string): Promise<void> {
    const campo = el('#monto-ini') as HTMLInputElement;
    campo.value = valor;
    campo.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    fixture.detectChanges();
  }

  async function abrirYResponder(): Promise<{ body: unknown }> {
    (el('button.adm-btn--primario') as HTMLButtonElement).click();
    const peticion = http.expectOne(urlConstants.caja.abrir);
    const body = peticion.request.body;
    peticion.flush({ id_apertura: 99 });
    http.expectOne(urlConstants.caja.sesion).flush({ abierta: false, modo: 'blando', apertura: null });
    http.expectOne(urlConstants.caja.disponibles).flush({ items: [caja(80)] });
    return { body };
  }

  beforeEach(async () => {
    vi.clearAllMocks();
    await TestBed.configureTestingModule({
      imports: [CajaSesionComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AlertService, useValue: alerta },
      ],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('ofrece «Con efectivo» por defecto, con campo decimal y el sugerido a la vista', async () => {
    await montar(80);
    expect(el('#modo-con-efectivo')?.getAttribute('aria-checked')).toBe('true');
    expect(el('#modo-sin-efectivo')?.getAttribute('aria-checked')).toBe('false');
    const campo = el('#monto-ini') as HTMLInputElement;
    expect(campo.getAttribute('inputmode')).toBe('decimal');
    expect(texto()).toContain('Dejó S/ 80.00 el último turno');
    expect(el('#aviso-diferencia')).toBeNull();
  });

  it('«Usar sugerido» rellena el monto y no muestra aviso', async () => {
    await montar(80);
    (el('#usar-sugerido') as HTMLButtonElement).click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect((el('#monto-ini') as HTMLInputElement).value).toBe('80');
    expect(el('#aviso-diferencia')).toBeNull();
    expect(fixture.componentInstance.montoInicial).toBe(80);
  });

  it('avisa en ámbar cuánto difiere del sugerido, sin bloquear', async () => {
    await montar(80);
    await escribirMonto('100.5');
    expect(el('#aviso-diferencia')?.textContent).toContain('Difiere S/ 20.50 del sugerido');
    expect(el('#aviso-diferencia')?.classList.contains('adm-aviso--aviso')).toBe(true);
    expect(el('#aviso-diferencia')?.parentElement?.getAttribute('aria-live')).toBe('polite');
    const { body } = await abrirYResponder();
    expect(body).toEqual({ id_caja: 7, monto_inicial: 100.5 });
  });

  it('con efectivo envía monto_inicial redondeado a céntimos y sin sin_efectivo', async () => {
    await montar(null);
    await escribirMonto('50.456');
    const { body } = await abrirYResponder();
    expect(body).toEqual({ id_caja: 7, monto_inicial: 50.46 });
    expect(alerta.toast).toHaveBeenCalledWith(expect.objectContaining({ type: 'success' }));
  });

  it('«Sin efectivo» oculta el monto y envía sin_efectivo: true (sin monto_inicial)', async () => {
    await montar(null);
    await escribirMonto('30');
    (el('#modo-sin-efectivo') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(el('#monto-ini')).toBeNull();
    expect(texto()).toContain('S/ 0.00');
    const { body } = await abrirYResponder();
    expect(body).toEqual({ id_caja: 7, sin_efectivo: true });
    expect(body).not.toHaveProperty('monto_inicial');
  });

  it('sin efectivo con un sugerido distinto de cero también avisa de la diferencia', async () => {
    await montar(80);
    (el('#modo-sin-efectivo') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(el('#aviso-diferencia')?.textContent).toContain('Difiere S/ 80.00 del sugerido');
  });

  it('no inventa un sugerido cuando la caja no tiene cierre previo', async () => {
    await montar(null);
    expect(el('#usar-sugerido')).toBeNull();
    expect(texto()).not.toContain('Dejó');
    await escribirMonto('10');
    expect(el('#aviso-diferencia')).toBeNull();
  });

  it('con efectivo y sin monto no abre y explica por qué', async () => {
    await montar(80);
    (el('button.adm-btn--primario') as HTMLButtonElement).click();
    fixture.detectChanges();
    http.expectNone((r) => r.method === 'POST');
    expect(el('#monto-ini-error')?.textContent).toContain('Sin efectivo');
    expect(el('#monto-ini')?.getAttribute('aria-invalid')).toBe('true');
  });

  it('rechaza montos negativos o por encima del tope del servidor', async () => {
    await montar(null);
    await escribirMonto('-5');
    (el('button.adm-btn--primario') as HTMLButtonElement).click();
    http.expectNone((r) => r.method === 'POST');
    await escribirMonto('10000000');
    (el('button.adm-btn--primario') as HTMLButtonElement).click();
    http.expectNone((r) => r.method === 'POST');
    expect(el('#monto-ini-error')?.textContent).toContain('9 999 999.99');
  });

  it('un turno antiguo con monto_inicial NULL se muestra «sin dato», no 0', async () => {
    await montar(null, {
      id_apertura: 5,
      id_caja: 7,
      caja_nombre: 'Caja 2',
      id_sucursal: 1,
      sucursal_nombre: 'Principal',
      id_usuario: 1,
      fecha: null,
      monto_inicial: null,
    });
    expect(texto()).toContain('sin dato');
    // El arqueo hijo pide sus datos al montarse; no es objeto de esta prueba.
    http.match((r) => r.url.includes('/caja/arqueo') || r.url.includes('/caja/movimientos'));
  });
  describe('contar billetes y monedas al abrir', () => {
    async function abrirPanel(): Promise<void> {
      (el('#desglose-toggle') as HTMLButtonElement).click();
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    }

    async function contar(centimos: number, cantidad: string): Promise<void> {
      const campo = el(`#den-${centimos}`) as HTMLInputElement;
      campo.value = cantidad;
      campo.dispatchEvent(new Event('input'));
      await fixture.whenStable();
      fixture.detectChanges();
    }

    it('el desglose está plegado por defecto y se despliega con aria-expanded', async () => {
      await montar(null);
      const boton = el('#desglose-toggle') as HTMLButtonElement;
      expect(texto()).toContain('Contar billetes y monedas');
      expect(boton.getAttribute('aria-expanded')).toBe('false');
      expect(el('#desglose-panel')).toBeNull();
      await abrirPanel();
      expect(boton.getAttribute('aria-expanded')).toBe('true');
      expect(el('#desglose-panel')).not.toBeNull();
    });

    it('lista las 11 denominaciones del sol con etiqueta, entero numérico y subtotal', async () => {
      await montar(null);
      await abrirPanel();
      const etiquetas = Array.from(fixture.nativeElement.querySelectorAll('.caja-den__etiqueta')).map((n) =>
        (n as HTMLElement).textContent?.trim(),
      );
      expect(etiquetas).toEqual([
        'S/ 200', 'S/ 100', 'S/ 50', 'S/ 20', 'S/ 10', 'S/ 5', 'S/ 2', 'S/ 1', 'S/ 0.50', 'S/ 0.20', 'S/ 0.10',
      ]);
      const campos = Array.from(fixture.nativeElement.querySelectorAll('.caja-den__input')) as HTMLInputElement[];
      expect(campos).toHaveLength(11);
      for (const c of campos) {
        expect(c.getAttribute('inputmode')).toBe('numeric');
        expect(c.getAttribute('min')).toBe('0');
        expect(c.getAttribute('step')).toBe('1');
        expect(fixture.nativeElement.querySelector(`label[for="${c.id}"]`)).not.toBeNull();
      }
      expect(Array.from(fixture.nativeElement.querySelectorAll('legend')).map((n) => (n as HTMLElement).textContent?.trim())).toEqual(['Billetes', 'Monedas']);
      expect(el('#desglose-total')?.getAttribute('aria-live')).toBe('polite');
    });

    it('el total contado rellena «Monto inicial» y se abre enviando solo id_caja y monto_inicial', async () => {
      await montar(null);
      await abrirPanel();
      await contar(10_000, '2'); // S/ 200
      await contar(500, '3'); // S/ 15
      await contar(50, '1'); // S/ 0.50
      expect(texto(el('#desglose-total'))).toContain('Total contado: S/ 215.50');
      expect((el('#monto-ini') as HTMLInputElement).value).toBe('215.5');
      expect(fixture.componentInstance.montoInicial).toBe(215.5);
      const { body } = await abrirYResponder();
      expect(body).toEqual({ id_caja: 7, monto_inicial: 215.5 });
    });

    it('editar el monto a mano descarta el conteo y lo avisa con discreción', async () => {
      await montar(null);
      await abrirPanel();
      await contar(2_000, '4'); // S/ 80
      expect(fixture.componentInstance.conteoConDatos).toBe(true);
      await escribirMonto('95');
      expect(fixture.componentInstance.conteoConDatos).toBe(false);
      expect((el('#den-2000') as HTMLInputElement).value).toBe('');
      expect(texto(el('#desglose-aviso'))).toContain('se descartó el conteo');
      expect(el('#desglose-aviso')?.parentElement?.getAttribute('aria-live')).toBe('polite');
      expect(fixture.componentInstance.montoInicial).toBe(95);
      const { body } = await abrirYResponder();
      expect(body).toEqual({ id_caja: 7, monto_inicial: 95 });
    });

    it('escribir en el monto un valor igual al conteo no lo descarta', async () => {
      await montar(null);
      await abrirPanel();
      await contar(1_000, '5'); // S/ 50
      await escribirMonto('50');
      expect(fixture.componentInstance.conteoConDatos).toBe(true);
      expect(el('#desglose-aviso')).toBeNull();
    });

    it('una cantidad con decimales se marca y no se suma', async () => {
      await montar(null);
      await abrirPanel();
      await contar(500, '2');
      await contar(100, '1.5');
      expect(el('#den-100')?.getAttribute('aria-invalid')).toBe('true');
      expect(el('#den-error')?.textContent).toContain('números enteros');
      expect(texto(el('#desglose-total'))).toContain('Total contado: S/ 10.00');
    });

    it('«Borrar conteo» vacía las cantidades y el monto', async () => {
      await montar(null);
      await abrirPanel();
      await contar(500, '2');
      expect((el('#monto-ini') as HTMLInputElement).value).toBe('10');
      (el('#desglose-limpiar') as HTMLButtonElement).click();
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      expect((el('#den-500') as HTMLInputElement).value).toBe('');
      expect(fixture.componentInstance.montoInicial).toBeNull();
      expect(texto(el('#desglose-total'))).toContain('Total contado: S/ 0.00');
    });

    it('con «Sin efectivo» no se ofrece el desglose', async () => {
      await montar(null);
      (el('#modo-sin-efectivo') as HTMLButtonElement).click();
      fixture.detectChanges();
      expect(el('#desglose-toggle')).toBeNull();
    });

    it('«Usar sugerido» con un conteo distinto lo descarta con aviso', async () => {
      await montar(80);
      await abrirPanel();
      await contar(1_000, '1'); // S/ 10
      (el('#usar-sugerido') as HTMLButtonElement).click();
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      expect(fixture.componentInstance.montoInicial).toBe(80);
      expect(fixture.componentInstance.conteoConDatos).toBe(false);
      expect(texto(el('#desglose-aviso'))).toContain('monto sugerido');
    });
  });
});

describe('CajaSesionComponent: tablero de cajas por local', () => {
  let fixture: ComponentFixture<CajaSesionComponent>;
  let http: HttpTestingController;
  const alerta = {
    toast: vi.fn(),
    error: vi.fn(),
    confirm: vi.fn(async () => ({ isConfirmed: true })),
  };
  // Horas locales: el pipe `date` las muestra en la zona del navegador.
  const a0805 = new Date(2026, 10, 9, 8, 5).toISOString();
  const a0810 = new Date(2026, 10, 9, 8, 10).toISOString();
  const cajas = [
    { id_caja: 5, nombre: 'Caja 5', id_sucursal: null, sucursal_nombre: null, ocupada: false, sugerido_inicial: null },
    { id_caja: 1, nombre: 'Caja 1', id_sucursal: 1, sucursal_nombre: 'Lurín', ocupada: false, sugerido_inicial: 150 },
    { id_caja: 2, nombre: 'Caja 2', id_sucursal: 1, sucursal_nombre: 'Lurín', ocupada: true, sugerido_inicial: null, ocupada_por: 'Ana Quispe', abierta_en: a0805, es_mia: false },
    { id_caja: 3, nombre: 'Caja 3', id_sucursal: 2, sucursal_nombre: 'Pachacámac', ocupada: false, sugerido_inicial: null },
  ];

  const el = (selector: string) => fixture.nativeElement.querySelector(selector) as HTMLElement | null;
  const todos = (selector: string) => Array.from(fixture.nativeElement.querySelectorAll(selector)) as HTMLElement[];
  const texto = (nodo: HTMLElement | null = fixture.nativeElement) => nodo?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const opcion = (id: number) => el(`button.caja-opcion[data-caja="${id}"]`) as HTMLButtonElement;

  async function montar(items: unknown[], apertura: unknown = null): Promise<void> {
    fixture = TestBed.createComponent(CajaSesionComponent);
    fixture.detectChanges();
    http.expectOne(urlConstants.caja.sesion).flush({ abierta: !!apertura, modo: 'blando', apertura });
    http.expectOne(urlConstants.caja.disponibles).flush({ items });
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  beforeEach(async () => {
    vi.clearAllMocks();
    await TestBed.configureTestingModule({
      imports: [CajaSesionComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AlertService, useValue: alerta },
      ],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('agrupa las cajas por local en el orden de llegada y deja «Sin local» al final', async () => {
    await montar(cajas);
    const nombres = todos('.caja-local__nombre').map((n) => texto(n));
    expect(nombres).toEqual(['Lurín', 'Pachacámac', 'Sin local']);
    const lurin = el('.caja-local[data-local="1"]');
    expect(texto(lurin)).toContain('2 cajas · 1 libre');
    expect(Array.from(lurin!.querySelectorAll('button.caja-opcion')).map((b) => b.getAttribute('data-caja'))).toEqual(['1', '2']);
    // Solo los locales con id enlazan a su arqueo
    const enlaces = todos('a.caja-local__arqueo');
    expect(enlaces).toHaveLength(2);
    expect(enlaces[0].getAttribute('href')).toContain('/dashboard/mantenimiento/arqueo-caja?id_sucursal=1');
    expect(el('.caja-local[data-local="sin-local"] a.caja-local__arqueo')).toBeNull();
    // El select de antes ya no existe
    expect(el('#caja-sel')).toBeNull();
  });

  it('preselecciona la primera libre, la marca con anillo y titula el formulario con caja y local', async () => {
    await montar(cajas);
    expect(fixture.componentInstance.idCajaElegida).toBe(5);
    expect(opcion(5).classList.contains('caja-opcion--elegida')).toBe(true);
    expect(opcion(5).getAttribute('aria-pressed')).toBe('true');
    expect(texto(el('#caja-abrir-titulo'))).toBe('Abrir turno · Caja 5');

    opcion(1).click();
    fixture.detectChanges();
    expect(fixture.componentInstance.idCajaElegida).toBe(1);
    expect(opcion(1).classList.contains('caja-opcion--elegida')).toBe(true);
    expect(opcion(1).querySelector('.bi-check-circle-fill')).not.toBeNull();
    expect(opcion(5).getAttribute('aria-pressed')).toBe('false');
    expect(texto(el('#caja-abrir-titulo'))).toBe('Abrir turno · Caja 1 · Lurín');
    expect(texto(opcion(1))).toContain('Dejó S/ 150.00');
    // El sugerido del formulario sale de la caja elegida
    expect(texto()).toContain('Dejó S/ 150.00 el último turno');
  });

  it('abre el turno con la caja elegida en el tablero', async () => {
    await montar(cajas);
    opcion(3).click();
    fixture.detectChanges();
    (el('#modo-sin-efectivo') as HTMLButtonElement).click();
    fixture.detectChanges();
    (el('#caja-abrir button.adm-btn--primario') as HTMLButtonElement).click();
    const peticion = http.expectOne(urlConstants.caja.abrir);
    expect(peticion.request.body).toEqual({ id_caja: 3, sin_efectivo: true });
    peticion.flush({ id_apertura: 99 });
    http.expectOne(urlConstants.caja.sesion).flush({ abierta: false, modo: 'blando', apertura: null });
    http.expectOne(urlConstants.caja.disponibles).flush({ items: cajas });
  });

  it('una ocupada no se puede elegir y muestra quién la tiene y desde cuándo', async () => {
    await montar(cajas);
    const ocupada = opcion(2);
    expect(ocupada.disabled).toBe(true);
    expect(ocupada.classList.contains('caja-opcion--ocupada')).toBe(true);
    expect(texto(ocupada)).toContain('Ocupada');
    expect(texto(ocupada)).toContain('Ana Quispe · desde las 08:05');
    fixture.componentInstance.elegirCaja(cajas[2] as any);
    expect(fixture.componentInstance.idCajaElegida).toBe(5);
  });

  it('con turno abierto el tablero es de solo lectura y marca «Tu turno»', async () => {
    const mias = cajas.map((c) => (c.id_caja === 1 ? { ...c, ocupada: true, ocupada_por: 'Rosa', abierta_en: a0810, es_mia: true } : c));
    await montar(mias, {
      id_apertura: 40, id_caja: 1, caja_nombre: 'Caja 1', id_sucursal: 1, sucursal_nombre: 'Lurín',
      id_usuario: 1, fecha: a0810, monto_inicial: 100,
    });
    http.match((r) => r.url.includes('/caja/arqueo') || r.url.includes('/caja/movimientos'));
    expect(el('#caja-abrir')).toBeNull();
    expect(el('#caja-estado')).not.toBeNull();
    expect(texto(el('#caja-tablero-nota'))).toContain('Ya tienes un turno abierto. Ciérralo para cambiar de caja.');
    const botones = todos('button.caja-opcion') as HTMLButtonElement[];
    expect(botones.length).toBe(4);
    expect(botones.every((b) => b.disabled)).toBe(true);
    expect(el('.caja-opcion--elegida')).toBeNull();
    expect(opcion(1).classList.contains('caja-opcion--mia')).toBe(true);
    expect(texto(opcion(1))).toContain('Tu turno · desde las 08:10');
    fixture.componentInstance.elegirCaja(cajas[3] as any);
    expect(el('.caja-opcion--elegida')).toBeNull();
  });

  it('sin los campos nuevos del back sigue funcionando (solo no aparece el nombre)', async () => {
    const viejas = cajas.map(({ id_caja, nombre, id_sucursal, sucursal_nombre, ocupada }) => ({ id_caja, nombre, id_sucursal, sucursal_nombre, ocupada }));
    await montar(viejas);
    expect(todos('.caja-local').length).toBe(3);
    expect(texto(opcion(2))).toContain('Turno abierto');
    expect(texto(opcion(2))).not.toContain('desde las');
    expect(fixture.componentInstance.idCajaElegida).toBe(5);
    expect(texto(el('#caja-abrir-titulo'))).toBe('Abrir turno · Caja 5');
  });

  it('sin cajas registradas lo explica dentro del tablero y no deja abrir', async () => {
    await montar([]);
    expect(texto(el('#caja-tablero'))).toContain('No hay cajas registradas. Pide a quien administra el sistema que las cree.');
    expect(texto(el('#caja-abrir-titulo'))).toBe('Elija una caja libre');
    expect((el('#caja-abrir button.adm-btn--primario') as HTMLButtonElement).disabled).toBe(true);
  });

  it('al volver a la pestaña pide de nuevo el tablero, como mucho cada 15 s', async () => {
    await montar(cajas);
    const c = fixture.componentInstance;
    c.alVolverALaPestana();
    http.expectNone(urlConstants.caja.disponibles);
    (c as any).ultimaConsultaCajas = Date.now() - 16_000;
    window.dispatchEvent(new Event('focus'));
    http.expectOne(urlConstants.caja.disponibles).flush({ items: cajas });
    http.expectNone(urlConstants.caja.sesion);
  });
});

/**
 * Fase 7: todos los locales (también los que no tienen cajas), resumen, y alta / renombrado /
 * desactivación de cajas solo para el admin. Las acciones van FUERA del botón-tarjeta de cada caja.
 */
describe('CajaSesionComponent: locales y administración de cajas (Fase 7)', () => {
  let fixture: ComponentFixture<CajaSesionComponent>;
  let http: HttpTestingController;
  let esAdmin = true;
  const alerta = {
    toast: vi.fn(),
    error: vi.fn(),
    confirm: vi.fn(async () => ({ isConfirmed: true })),
    pedirTexto: vi.fn(async (): Promise<string | null> => null),
    confirmarPeligro: vi.fn(async () => true),
  };
  const sucursales = [
    { id_sucursal: 1, nombre: 'Lurín', direccion: 'Av. Lima 123' },
    { id_sucursal: 2, nombre: 'Pachacámac', direccion: null },
    { id_sucursal: 3, nombre: 'Villa', direccion: null },
  ];
  const cajas = [
    { id_caja: 1, nombre: 'Caja 1', id_sucursal: 1, sucursal_nombre: 'Lurín', ocupada: false, activa: true, sugerido_inicial: null },
    { id_caja: 2, nombre: 'Caja 2', id_sucursal: 1, sucursal_nombre: 'Lurín', ocupada: true, activa: true, sugerido_inicial: null, ocupada_por: 'Ana Quispe', abierta_en: null, es_mia: false },
    { id_caja: 3, nombre: 'Caja 3', id_sucursal: 2, sucursal_nombre: 'Pachacámac', ocupada: false, activa: true, sugerido_inicial: null },
  ];
  const desactivada = { id_caja: 4, nombre: 'Caja vieja', id_sucursal: 1, sucursal_nombre: 'Lurín', ocupada: false, activa: false, sugerido_inicial: null };

  const el = (selector: string) => fixture.nativeElement.querySelector(selector) as HTMLElement | null;
  const todos = (selector: string) => Array.from(fixture.nativeElement.querySelectorAll(selector)) as HTMLElement[];
  const texto = (nodo: HTMLElement | null = fixture.nativeElement) => nodo?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const local = (id: number) => el(`.caja-local[data-local="${id}"]`) as HTMLElement;
  const opcion = (id: number) => el(`button.caja-opcion[data-caja="${id}"]`) as HTMLButtonElement;
  const item = (id: number) => el(`.caja-item[data-item="${id}"]`) as HTMLElement;
  const insignias = () => todos('#caja-resumen-tablero .adm-insignia').map((n) => texto(n));
  const macrotarea = () => new Promise<void>((r) => setTimeout(r));

  async function montar(items: unknown[] = cajas, locales: unknown[] | null = sucursales): Promise<void> {
    fixture = TestBed.createComponent(CajaSesionComponent);
    fixture.detectChanges();
    http.expectOne(urlConstants.caja.sesion).flush({ abierta: false, modo: 'blando', apertura: null });
    http.expectOne(urlConstants.caja.disponibles).flush(locales ? { items, sucursales: locales } : { items });
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  /** Responde la recarga del tablero que sigue a cada acción de administrar. */
  async function recargaDelTablero(items: unknown[] = cajas): Promise<void> {
    http.expectOne(urlConstants.caja.disponibles).flush({ items, sucursales });
    fixture.detectChanges();
    await fixture.whenStable();
  }

  beforeEach(async () => {
    vi.clearAllMocks();
    esAdmin = true;
    alerta.pedirTexto.mockImplementation(async () => null);
    alerta.confirmarPeligro.mockImplementation(async () => true);
    await TestBed.configureTestingModule({
      imports: [CajaSesionComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AlertService, useValue: alerta },
        { provide: AuthService, useValue: { puedeVer: (roles: string[]) => esAdmin && roles.includes('admin') } },
      ],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('muestra todos los locales, también el que no tiene cajas, y no los reordena', async () => {
    await montar();
    expect(todos('.caja-local__nombre').map((n) => texto(n))).toEqual(['Lurín', 'Pachacámac', 'Villa']);
    expect(texto(local(3))).toContain('Sin cajas');
    expect(local(3).querySelectorAll('button.caja-opcion').length).toBe(0);
    expect(texto(local(1))).toContain('2 cajas · 1 libre');
    // Un local sin cajas sigue siendo un local real: enlaza a su arqueo.
    expect(local(3).querySelector('a.caja-local__arqueo')).not.toBeNull();
  });

  it('resume en la cabecera «3 locales · 3 cajas · 1 libre…» sin contar las desactivadas', async () => {
    await montar([...cajas, desactivada]);
    expect(insignias()).toEqual(['3 locales', '3 cajas', '2 libres', '1 desactivada']);
  });

  it('usa el singular y no inventa «desactivadas» cuando no hay', async () => {
    await montar([cajas[0]], [sucursales[0]]);
    expect(insignias()).toEqual(['1 local', '1 caja', '1 libre']);
  });

  it('el admin ve «Agregar caja» en los locales con cajas, «Crear caja» en el vacío, y lápiz y desactivar en cada caja', async () => {
    await montar();
    expect(texto(el('.caja-local[data-local="1"] .caja-local__agregar'))).toBe('Agregar caja');
    expect(texto(el('.caja-local[data-local="2"] .caja-local__agregar'))).toBe('Agregar caja');
    expect(texto(el('.caja-local[data-local="3"] .caja-local__crear'))).toBe('Crear caja');
    expect(todos('.caja-local__agregar, .caja-local__crear').every((b) => b.classList.contains('adm-btn--crear'))).toBe(true);
    for (const id of [1, 2, 3]) {
      const lapiz = item(id).querySelector('.adm-btn-icono--primario') as HTMLElement;
      const desactivar = item(id).querySelector('.adm-btn-icono--peligro') as HTMLElement;
      expect(lapiz.getAttribute('aria-label')).toBe(`Renombrar Caja ${id}`);
      expect(lapiz.getAttribute('title')).toBeTruthy();
      expect(desactivar.getAttribute('aria-label')).toBe(`Desactivar Caja ${id}`);
      expect(desactivar.getAttribute('title')).toBeTruthy();
    }
  });

  it('quien no es admin no ve ningún botón de administrar y el local vacío le dice a quién pedirlo', async () => {
    esAdmin = false;
    await montar();
    expect(todos('.caja-local__agregar, .caja-local__crear, .caja-item__acciones, .adm-btn-icono')).toHaveLength(0);
    expect(texto(local(3))).toContain('Pide a quien administra que cree la caja de este local');
    // Y puede elegir y abrir como siempre
    expect(opcion(1).disabled).toBe(false);
  });

  it('los botones de administrar están FUERA del botón-tarjeta (sin botón dentro de botón)', async () => {
    await montar();
    expect(todos('button.caja-opcion button, button.caja-opcion .adm-btn-icono')).toHaveLength(0);
    for (const id of [1, 2, 3]) {
      expect(item(id).querySelector('button.caja-opcion')).toBe(opcion(id));
      expect(opcion(id).parentElement).toBe(item(id));
      expect(item(id).querySelector('.caja-item__acciones')?.parentElement).toBe(item(id));
    }
  });

  it('crear: pide el nombre con «Caja N» propuesto, llama al servicio, avisa y recarga', async () => {
    await montar();
    alerta.pedirTexto.mockImplementation(async () => 'Caja rápida');
    (el('.caja-local[data-local="1"] .caja-local__agregar') as HTMLButtonElement).click();
    await macrotarea();
    expect(alerta.pedirTexto).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Nueva caja en Lurín', valorInicial: 'Caja 3', maximo: 100 }),
    );
    const peticion = http.expectOne(urlConstants.caja.cajas);
    expect(peticion.request.method).toBe('POST');
    expect(peticion.request.body).toEqual({ id_sucursal: 1, nombre: 'Caja rápida' });
    peticion.flush({ id_caja: 9, nombre: 'Caja rápida' });
    expect(alerta.toast).toHaveBeenCalledWith(expect.objectContaining({ type: 'success', title: 'Caja creada' }));
    await recargaDelTablero([...cajas, { ...cajas[0], id_caja: 9, nombre: 'Caja rápida' }]);
    fixture.detectChanges();
    expect(opcion(9)).not.toBeNull();
  });

  it('crear en el local vacío propone «Caja 1»', async () => {
    await montar();
    (el('.caja-local[data-local="3"] .caja-local__crear') as HTMLButtonElement).click();
    await macrotarea();
    expect(alerta.pedirTexto).toHaveBeenCalledWith(expect.objectContaining({ title: 'Nueva caja en Villa', valorInicial: 'Caja 1' }));
    http.expectNone(urlConstants.caja.cajas);
  });

  it('crear: si se cancela el cuadro no se llama al servidor', async () => {
    await montar();
    await fixture.componentInstance.agregarCaja(fixture.componentInstance.locales[0]);
    http.expectNone(urlConstants.caja.cajas);
    expect(alerta.toast).not.toHaveBeenCalled();
  });

  it('crear: un nombre repetido (409) muestra el motivo y deja el tablero al día', async () => {
    await montar();
    alerta.pedirTexto.mockImplementation(async () => 'Caja 1');
    await fixture.componentInstance.agregarCaja(fixture.componentInstance.locales[0]);
    http
      .expectOne(urlConstants.caja.cajas)
      .flush({ message: 'Ya hay una caja con ese nombre en este local', codigo: 'CAJA_NOMBRE_REPETIDO' }, { status: 409, statusText: 'Conflict' });
    expect(alerta.error).toHaveBeenCalledTimes(1);
    expect(alerta.toast).not.toHaveBeenCalled();
    await recargaDelTablero();
    expect(fixture.componentInstance.administrando).toBe(false);
  });

  it('renombrar: pide el nombre actual, manda PATCH solo con el nombre y recarga', async () => {
    await montar();
    alerta.pedirTexto.mockImplementation(async () => 'Mostrador');
    (item(1).querySelector('.adm-btn-icono--primario') as HTMLButtonElement).click();
    await macrotarea();
    expect(alerta.pedirTexto).toHaveBeenCalledWith(expect.objectContaining({ valorInicial: 'Caja 1', maximo: 100 }));
    const peticion = http.expectOne(`${urlConstants.caja.cajas}/1`);
    expect(peticion.request.method).toBe('PATCH');
    expect(peticion.request.body).toEqual({ nombre: 'Mostrador' });
    peticion.flush({ id_caja: 1, nombre: 'Mostrador' });
    await recargaDelTablero();
  });

  it('renombrar: sin cambios o cancelando no se llama al servidor', async () => {
    await montar();
    alerta.pedirTexto.mockImplementation(async () => 'Caja 1');
    await fixture.componentInstance.renombrarCaja(cajas[0] as any);
    alerta.pedirTexto.mockImplementation(async () => null);
    await fixture.componentInstance.renombrarCaja(cajas[0] as any);
    http.expectNone((r) => r.method === 'PATCH');
  });

  it('desactivar: confirma con aviso de peligro y manda PATCH activa:false', async () => {
    await montar();
    (item(1).querySelector('.adm-btn-icono--peligro') as HTMLButtonElement).click();
    await macrotarea();
    expect(alerta.confirmarPeligro).toHaveBeenCalledWith(expect.objectContaining({ title: '¿Desactivar Caja 1?' }));
    const peticion = http.expectOne(`${urlConstants.caja.cajas}/1`);
    expect(peticion.request.method).toBe('PATCH');
    expect(peticion.request.body).toEqual({ activa: false });
    peticion.flush({ id_caja: 1, activa: false });
    await recargaDelTablero([{ ...cajas[0], activa: false }, ...cajas.slice(1)]);
    fixture.detectChanges();
    expect(texto(opcion(1))).toContain('Desactivada');
  });

  it('desactivar: si no se confirma, no pasa nada', async () => {
    await montar();
    alerta.confirmarPeligro.mockImplementation(async () => false);
    await fixture.componentInstance.desactivarCaja(cajas[0] as any);
    http.expectNone((r) => r.method === 'PATCH');
  });

  it('desactivar una caja con turno abierto avisa y no pide confirmación ni llama al servidor', async () => {
    await montar();
    expect(item(2).querySelector('.adm-btn-icono--peligro')?.getAttribute('aria-disabled')).toBe('true');
    (item(2).querySelector('.adm-btn-icono--peligro') as HTMLButtonElement).click();
    await macrotarea();
    expect(alerta.toast).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'warning', title: 'Cierre el turno de esta caja antes de desactivarla' }),
    );
    expect(alerta.confirmarPeligro).not.toHaveBeenCalled();
    http.expectNone((r) => r.method === 'PATCH');
  });

  it('una caja desactivada se ve apagada con «Desactivada», no se puede elegir y se reactiva con «Activar»', async () => {
    await montar([desactivada, ...cajas]);
    const tarjeta = opcion(4);
    expect(tarjeta.disabled).toBe(true);
    expect(tarjeta.classList.contains('caja-opcion--desactivada')).toBe(true);
    expect(tarjeta.classList.contains('caja-opcion--libre')).toBe(false);
    expect(texto(tarjeta)).toContain('Desactivada');
    fixture.componentInstance.elegirCaja(desactivada as any);
    expect(fixture.componentInstance.idCajaElegida).not.toBe(4);

    const activar = item(4).querySelector('.caja-item__acciones button') as HTMLButtonElement;
    expect(texto(activar)).toBe('Activar');
    expect(item(4).querySelector('.adm-btn-icono--peligro')).toBeNull();
    activar.click();
    await macrotarea();
    const peticion = http.expectOne(`${urlConstants.caja.cajas}/4`);
    expect(peticion.request.body).toEqual({ activa: true });
    peticion.flush({ id_caja: 4, activa: true });
    await recargaDelTablero([{ ...desactivada, activa: true }, ...cajas]);
  });

  it('la preselección y cajasLibres ignoran las desactivadas', async () => {
    await montar([desactivada, ...cajas]);
    const c = fixture.componentInstance;
    expect(c.idCajaElegida).toBe(1);
    expect(c.cajasLibres.map((x) => x.id_caja)).toEqual([1, 3]);
    expect(texto(el('#caja-abrir-titulo'))).toBe('Abrir turno · Caja 1 · Lurín');
  });

  it('el admin que tiene todas las libres desactivadas no queda con una caja elegida', async () => {
    await montar([{ ...cajas[0], activa: false }], [sucursales[0]]);
    expect(fixture.componentInstance.idCajaElegida).toBeNull();
    expect(texto(el('#caja-abrir-titulo'))).toBe('Elija una caja libre');
  });

  it('un servidor anterior (sin «sucursales» ni «activa») sigue funcionando: agrupa por cajas', async () => {
    const viejas = cajas.map(({ id_caja, nombre, id_sucursal, sucursal_nombre, ocupada }) => ({ id_caja, nombre, id_sucursal, sucursal_nombre, ocupada }));
    await montar(viejas, null);
    expect(todos('.caja-local__nombre').map((n) => texto(n))).toEqual(['Lurín', 'Pachacámac']);
    expect(insignias()).toEqual(['2 locales', '3 cajas', '2 libres']);
    expect(el('.caja-local[data-local="3"]')).toBeNull();
    expect(opcion(1).disabled).toBe(false);
    expect(opcion(2).disabled).toBe(true);
    expect(fixture.componentInstance.idCajaElegida).toBe(1);
    expect(todos('.caja-opcion--desactivada')).toHaveLength(0);
  });

  it('la caché de locales se invalida cuando cambia cualquiera de las dos listas', async () => {
    await montar();
    const c = fixture.componentInstance;
    const antes = c.locales;
    expect(c.locales).toBe(antes);
    c.sucursales = [...c.sucursales, { id_sucursal: 4, nombre: 'Nueva', direccion: null }];
    expect(c.locales).not.toBe(antes);
    expect(c.locales.map((l) => l.nombre)).toContain('Nueva');
    const medio = c.locales;
    c.cajas = [...c.cajas];
    expect(c.locales).not.toBe(medio);
  });
});
