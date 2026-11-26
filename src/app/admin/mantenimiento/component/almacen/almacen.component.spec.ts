import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Subject, of } from 'rxjs';

import { AlmacenComponent } from './almacen.component';
import { GestionService } from '../../service/gestion.service';
import { AlertService } from '../../../../shared/services/alert.service';
import { NotificationService } from '../../../../shared/services/notification.service';

describe('AlmacenComponent', () => {
  const lista = [
    { id_almacen: 1, nombre: 'Principal', descripcion: 'Trastienda', id_sucursal: 7, sucursal: 'Centro', productos: 3, unidades: 20 },
    { id_almacen: 2, nombre: 'Anexo', descripcion: '', id_sucursal: null, sucursal: null, productos: 0, unidades: 0 },
  ];
  const gestion = {
    getAlmacenesAdmin: vi.fn(() => of(lista)),
    getSucursalesAlmacen: vi.fn(() => of([{ id_sucursal: 7, nombre: 'Centro' }])),
    crearAlmacen: vi.fn(),
    actualizarAlmacen: vi.fn(),
    eliminarAlmacen: vi.fn(),
  };
  const ns = { error: vi.fn(), success: vi.fn() };
  const alerta = { confirm: vi.fn(), toast: vi.fn(), error: vi.fn() };

  let fixture: ComponentFixture<AlmacenComponent>;
  let component: AlmacenComponent;
  let raiz: HTMLElement;

  beforeEach(async () => {
    vi.clearAllMocks();
    await TestBed.configureTestingModule({
      imports: [AlmacenComponent],
      providers: [
        provideRouter([]),
        { provide: GestionService, useValue: gestion },
        { provide: NotificationService, useValue: ns },
        { provide: AlertService, useValue: alerta },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(AlmacenComponent);
    component = fixture.componentInstance;
    raiz = fixture.nativeElement;
    fixture.detectChanges();
    await fixture.whenStable();
  });

  const panel = () => raiz.querySelector('form.adm-panel--ficha');

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('el formulario no está en la página hasta que se abre el panel', () => {
    expect(panel()).toBeNull();
    expect(raiz.querySelector('.adm-pagina--con-ficha')).toBeNull();
  });

  it('«Nuevo almacén» abre el panel en blanco', () => {
    raiz.querySelector<HTMLButtonElement>('header .adm-btn--crear')!.click();
    fixture.detectChanges();
    expect(component.panelAbierto).toBe(true);
    expect(panel()).not.toBeNull();
    expect(raiz.querySelector('.adm-pagina--con-ficha')).not.toBeNull();
    expect(raiz.querySelector('#alm-form-titulo')!.textContent).toContain('Nuevo almacén');
    expect(raiz.querySelector<HTMLInputElement>('#alm-nombre')!.value).toBe('');
  });

  it('«Cancelar» cierra el panel y limpia el formulario', async () => {
    component.editar(lista[0]);
    fixture.detectChanges();
    raiz.querySelector<HTMLButtonElement>('.adm-panel__pie .adm-btn--cancelar')!.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(alerta.confirm).not.toHaveBeenCalled(); // sin cambios no pregunta
    expect(component.panelAbierto).toBe(false);
    expect(component.editandoId).toBeNull();
    expect(component.modelo.nombre).toBe('');
    expect(panel()).toBeNull();
  });

  it('Esc cierra el panel, salvo que haya un diálogo abierto', async () => {
    component.nuevo();
    fixture.detectChanges();
    const dialogo = document.createElement('div');
    dialogo.className = 'swal2-container';
    document.body.appendChild(dialogo);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(component.panelAbierto).toBe(true);
    dialogo.remove();

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await fixture.whenStable();
    fixture.detectChanges();
    expect(component.panelAbierto).toBe(false);
    expect(panel()).toBeNull();
  });

  it('editar abre el panel con los datos del almacén', async () => {
    raiz.querySelector<HTMLButtonElement>('tbody .adm-btn-icono--primario')!.click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(component.panelAbierto).toBe(true);
    expect(component.editandoId).toBe(1);
    expect(raiz.querySelector('#alm-form-titulo')!.textContent).toContain('Editar almacén');
    expect(raiz.querySelector<HTMLInputElement>('#alm-nombre')!.value).toBe('Principal');
    expect(raiz.querySelector<HTMLInputElement>('#alm-desc')!.value).toBe('Trastienda');
  });

  it('el estado vacío «Registrar el primero» abre el panel', () => {
    gestion.getAlmacenesAdmin.mockReturnValueOnce(of([]));
    component.cargar();
    fixture.detectChanges();
    raiz.querySelector<HTMLButtonElement>('.adm-vacio .adm-btn--crear')!.click();
    fixture.detectChanges();
    expect(component.panelAbierto).toBe(true);
    expect(panel()).not.toBeNull();
  });

  it('Enter en el formulario guarda y, con éxito, cierra el panel', async () => {
    gestion.crearAlmacen.mockReturnValue(of({ id_almacen: 9, nombre: 'Nuevo' }));
    component.nuevo();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const input = raiz.querySelector<HTMLInputElement>('#alm-nombre')!;
    input.value = 'Nuevo';
    input.dispatchEvent(new Event('input'));
    raiz.querySelector<HTMLFormElement>('form.adm-panel--ficha')!.dispatchEvent(new Event('submit'));
    fixture.detectChanges();
    expect(gestion.crearAlmacen).toHaveBeenCalledWith({ nombre: 'Nuevo', descripcion: '', id_sucursal: null });
    expect(component.panelAbierto).toBe(false);
  });

  it('doble envío mientras guarda: una sola petición', async () => {
    const enCurso = new Subject<any>();
    gestion.crearAlmacen.mockReturnValue(enCurso);
    component.nuevo();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const nombre = raiz.querySelector<HTMLInputElement>('#alm-nombre')!;
    nombre.value = 'X';
    nombre.dispatchEvent(new Event('input'));
    const form = raiz.querySelector<HTMLFormElement>('form.adm-panel--ficha')!;
    form.dispatchEvent(new Event('submit'));
    form.dispatchEvent(new Event('submit'));
    fixture.detectChanges();
    expect(gestion.crearAlmacen).toHaveBeenCalledTimes(1);
    expect(raiz.querySelector('.adm-btn--guardar')!.textContent).toContain('Guardando…');
  });

  it('guardar vacío marca el campo, no llama al servidor ni abre avisos', async () => {
    component.nuevo();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    raiz.querySelector<HTMLFormElement>('form.adm-panel--ficha')!.dispatchEvent(new Event('submit'));
    fixture.detectChanges();
    expect(gestion.crearAlmacen).not.toHaveBeenCalled();
    expect(ns.error).not.toHaveBeenCalled();
    expect(raiz.querySelector('#alm-nombre')!.getAttribute('aria-invalid')).toBe('true');
    expect(raiz.querySelector('#alm-nombre-error-campo')).not.toBeNull();
  });
});
