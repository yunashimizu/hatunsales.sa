import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';

import { UsuariosComponent } from './usuarios.component';
import { ControlAdminService } from '../../../service/control-admin.service';
import { GestionService } from '../../service/gestion.service';
import { AlertService } from '../../../../shared/services/alert.service';
import { NotificationService } from '../../../../shared/services/notification.service';

describe('UsuariosComponent', () => {
  const usuarios = [
    { id_usuario: 1, nombre: 'Ana Admin', email: 'ana@hs.pe', id_rol: 1, rol: 'admin', estado: true },
    { id_usuario: 2, nombre: 'Beto Vende', email: 'beto@hs.pe', id_rol: 2, rol: 'vendedor', estado: false },
  ];
  const roles = [
    { id_rol: 1, nombre: 'admin' },
    { id_rol: 2, nombre: 'vendedor' },
    { id_rol: 5, nombre: 'cliente' },
  ];
  const gestion = {
    getUsuariosAdmin: vi.fn(() => of(usuarios)),
    getUsuariosAdminAlt: vi.fn(() => of(usuarios)),
    getRoles: vi.fn(() => of(roles)),
    getRolesAdmin: vi.fn(() => of(roles)),
    crearUsuarioAdmin: vi.fn(),
    actualizarUsuarioAdmin: vi.fn(),
    eliminarUsuarioAdmin: vi.fn(),
    cambiarRolAdmin: vi.fn(),
  };
  const ns = { error: vi.fn(), success: vi.fn() };
  /** Usuarios por local: aquí, como antes de aplicar la fase 21 (sin columna ni ficha). */
  const apiControl = {
    sucursales: vi.fn(() => of([])),
    localesDeUsuarios: vi.fn(() => of({ disponible: false, asignaciones: [] })),
    guardarLocales: vi.fn(),
  };
  const alerta = { confirm: vi.fn(), toast: vi.fn(), error: vi.fn() };

  let fixture: ComponentFixture<UsuariosComponent>;
  let component: UsuariosComponent;
  let raiz: HTMLElement;

  beforeEach(async () => {
    vi.clearAllMocks();
    await TestBed.configureTestingModule({
      imports: [UsuariosComponent],
      providers: [
        { provide: GestionService, useValue: gestion },
        { provide: NotificationService, useValue: ns },
        { provide: AlertService, useValue: alerta },
        { provide: ControlAdminService, useValue: apiControl },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(UsuariosComponent);
    component = fixture.componentInstance;
    raiz = fixture.nativeElement;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  });

  const panel = () => raiz.querySelector('aside.adm-panel--ficha');

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('el formulario no está en la página hasta que se abre el panel', () => {
    expect(panel()).toBeNull();
    expect(raiz.querySelector('.adm-pagina--con-ficha')).toBeNull();
  });

  it('«Nuevo usuario» abre el panel en blanco', () => {
    raiz.querySelector<HTMLButtonElement>('header .adm-btn--crear')!.click();
    fixture.detectChanges();
    expect(component.panelAbierto).toBe(true);
    expect(panel()).not.toBeNull();
    expect(raiz.querySelector('.adm-pagina--con-ficha')).not.toBeNull();
    expect(raiz.querySelector('#usr-form-titulo')!.textContent).toContain('Crear usuario');
    expect(raiz.querySelector<HTMLInputElement>('#usr-nombre')!.value).toBe('');
    expect(raiz.querySelector('#usr-estado')).toBeNull();
  });

  it('«Cancelar» cierra el panel y limpia el formulario', () => {
    component.editar(usuarios[1]);
    fixture.detectChanges();
    raiz.querySelector<HTMLButtonElement>('.adm-panel__pie .adm-btn--cancelar')!.click();
    fixture.detectChanges();
    expect(component.panelAbierto).toBe(false);
    expect(component.editando).toBeNull();
    expect(component.formulario.nombre).toBe('');
    expect(panel()).toBeNull();
  });

  it('Esc cierra el panel, salvo que haya un diálogo abierto', () => {
    component.nuevo();
    fixture.detectChanges();
    const dialogo = document.createElement('div');
    dialogo.className = 'swal2-container';
    document.body.appendChild(dialogo);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(component.panelAbierto).toBe(true);
    dialogo.remove();

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    fixture.detectChanges();
    expect(component.panelAbierto).toBe(false);
    expect(panel()).toBeNull();
  });

  it('editar abre el panel con los datos del usuario y el interruptor de estado', async () => {
    raiz.querySelectorAll<HTMLButtonElement>('tbody .adm-btn-icono--primario')[1].click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(component.panelAbierto).toBe(true);
    expect(raiz.querySelector('#usr-form-titulo')!.textContent).toContain('Editar usuario');
    expect(raiz.querySelector<HTMLInputElement>('#usr-nombre')!.value).toBe('Beto Vende');
    expect(raiz.querySelector<HTMLInputElement>('#usr-email')!.value).toBe('beto@hs.pe');
    expect(raiz.querySelector<HTMLInputElement>('#usr-estado')!.checked).toBe(false);
  });

  it('Enter en el formulario guarda y, con éxito, cierra el panel', async () => {
    gestion.crearUsuarioAdmin.mockReturnValue(of({ id_usuario: 9, nombre: 'Nuevo', email: 'nuevo@hs.pe', rol: 'vendedor' }));
    component.nuevo();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const poner = (id: string, valor: string) => {
      const el = raiz.querySelector<HTMLInputElement>(id)!;
      el.value = valor;
      el.dispatchEvent(new Event('input'));
    };
    poner('#usr-nombre', 'Nuevo');
    poner('#usr-email', 'nuevo@hs.pe');
    poner('#usr-pass', 'secreto1');
    raiz.querySelector<HTMLFormElement>('#usr-form')!.dispatchEvent(new Event('submit'));
    fixture.detectChanges();
    expect(gestion.crearUsuarioAdmin).toHaveBeenCalledTimes(1);
    expect(gestion.crearUsuarioAdmin.mock.calls[0][0]).toMatchObject({ nombre: 'Nuevo', email: 'nuevo@hs.pe', id_rol: 2 });
    expect(component.panelAbierto).toBe(false);
  });

  it('guardar no hace nada mientras ya está guardando', () => {
    component.formulario = { nombre: 'X', email: 'x@hs.pe', password: 'secreto1', id_rol: 2, estado: true };
    component.guardando = true;
    component.guardar();
    expect(gestion.crearUsuarioAdmin).not.toHaveBeenCalled();
    expect(gestion.actualizarUsuarioAdmin).not.toHaveBeenCalled();
  });
});
