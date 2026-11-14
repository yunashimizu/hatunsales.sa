import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';

import { CategoriasComponent } from './categorias.component';
import { AuthService } from '../../../../auth/service/auth.service';
import { GestionService } from '../../service/gestion.service';
import { AlertService } from '../../../../shared/services/alert.service';
import { NotificationService } from '../../../../shared/services/notification.service';
import { CatalogoService } from '../../../../store/service/catalogo.service';
import { ProductoAdminService } from '../../../service/producto-admin.service';

describe('CategoriasComponent', () => {
  const lista = [
    { id_categoria: 1, nombre: 'Herramientas', descripcion: 'Manuales', color: '#ff0000', activo: true },
    { id_categoria: 2, nombre: 'Pinturas', descripcion: '', color: null, activo: false },
  ];
  const gestion = {
    getCategorias: vi.fn(() => of(lista)),
    crearCategoria: vi.fn(),
    actualizarCategoria: vi.fn(),
    eliminarCategoria: vi.fn(),
  };
  const auth = { puedeEditarCatalogo: vi.fn(() => true) };
  const ns = { error: vi.fn(), success: vi.fn() };
  const alerta = { confirm: vi.fn(), toast: vi.fn(), error: vi.fn() };
  const catalogoTienda = { invalidarCatalogos: vi.fn() };
  const productosAdmin = { invalidarCatalogos: vi.fn() };

  let fixture: ComponentFixture<CategoriasComponent>;
  let component: CategoriasComponent;
  let raiz: HTMLElement;

  async function montar(puedeEditar = true) {
    vi.clearAllMocks();
    auth.puedeEditarCatalogo.mockReturnValue(puedeEditar);
    await TestBed.configureTestingModule({
      imports: [CategoriasComponent],
      providers: [
        { provide: GestionService, useValue: gestion },
        { provide: AuthService, useValue: auth },
        { provide: NotificationService, useValue: ns },
        { provide: AlertService, useValue: alerta },
        { provide: CatalogoService, useValue: catalogoTienda },
        { provide: ProductoAdminService, useValue: productosAdmin },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(CategoriasComponent);
    component = fixture.componentInstance;
    raiz = fixture.nativeElement;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  const panel = () => raiz.querySelector('aside.adm-panel--ficha');

  it('should create', async () => {
    await montar();
    expect(component).toBeTruthy();
  });

  it('el formulario no está en la página hasta que se abre el panel', async () => {
    await montar();
    expect(panel()).toBeNull();
    expect(raiz.querySelector('.adm-pagina--con-ficha')).toBeNull();
  });

  it('«Nueva categoría» abre el panel en blanco', async () => {
    await montar();
    raiz.querySelector<HTMLButtonElement>('header .adm-btn--crear')!.click();
    fixture.detectChanges();
    expect(component.panelAbierto).toBe(true);
    expect(panel()).not.toBeNull();
    expect(raiz.querySelector('.adm-pagina--con-ficha')).not.toBeNull();
    expect(raiz.querySelector('#cat-form-titulo')!.textContent).toContain('Crear categoría');
    expect(raiz.querySelector<HTMLInputElement>('#cat-nombre')!.value).toBe('');
  });

  it('«Cancelar» cierra el panel y limpia el formulario', async () => {
    await montar();
    component.editar(lista[0]);
    fixture.detectChanges();
    raiz.querySelector<HTMLButtonElement>('.adm-panel__pie .adm-btn--cancelar')!.click();
    fixture.detectChanges();
    expect(component.panelAbierto).toBe(false);
    expect(component.editandoId).toBeNull();
    expect(component.modelo.nombre).toBe('');
    expect(panel()).toBeNull();
  });

  it('Esc cierra el panel, salvo que haya un diálogo abierto', async () => {
    await montar();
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

  it('editar abre el panel con los datos de la categoría', async () => {
    await montar();
    raiz.querySelector<HTMLButtonElement>('.cat-acciones .adm-btn-icono--primario')!.click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(component.panelAbierto).toBe(true);
    expect(component.editandoId).toBe(1);
    expect(raiz.querySelector('#cat-form-titulo')!.textContent).toContain('Editar categoría');
    expect(raiz.querySelector<HTMLInputElement>('#cat-nombre')!.value).toBe('Herramientas');
    expect(raiz.querySelector<HTMLTextAreaElement>('#cat-desc')!.value).toBe('Manuales');
  });

  it('Enter en el formulario guarda y, con éxito, cierra el panel', async () => {
    await montar();
    gestion.crearCategoria.mockReturnValue(of({ id_categoria: 9, nombre: 'Nueva', descripcion: '' }));
    component.nuevo();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const nombre = raiz.querySelector<HTMLInputElement>('#cat-nombre')!;
    nombre.value = 'Nueva';
    nombre.dispatchEvent(new Event('input'));
    raiz.querySelector<HTMLFormElement>('#cat-form')!.dispatchEvent(new Event('submit'));
    fixture.detectChanges();
    expect(gestion.crearCategoria).toHaveBeenCalledWith({ nombre: 'Nueva', descripcion: '' });
    expect(component.panelAbierto).toBe(false);
  });

  it('guardar no hace nada mientras ya está guardando', async () => {
    await montar();
    component.modelo.nombre = 'X';
    component.guardando = true;
    component.guardar();
    expect(gestion.crearCategoria).not.toHaveBeenCalled();
    expect(gestion.actualizarCategoria).not.toHaveBeenCalled();
  });

  it('sin permiso de edición no hay botón «Nueva categoría» ni se abre el panel', async () => {
    await montar(false);
    expect(raiz.querySelector('header .adm-btn--crear')).toBeNull();
    expect(raiz.querySelector('.cat-acciones')).toBeNull();
    component.nuevo();
    component.editar(lista[0]);
    fixture.detectChanges();
    expect(component.panelAbierto).toBe(false);
    expect(panel()).toBeNull();
  });
});
