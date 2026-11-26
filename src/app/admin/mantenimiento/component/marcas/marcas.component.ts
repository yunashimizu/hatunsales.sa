import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  OnDestroy,
  OnInit,
  inject,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../../../../auth/service/auth.service';
import { GestionService } from '../../service/gestion.service';
import { NotificationService } from '../../../../shared/services/notification.service';
import { AlertService } from '../../../../shared/services/alert.service';
import { mensajeDeError } from '../../../service/api-base.service';
import { ProductoAdminService } from '../../../service/producto-admin.service';
import { CatalogoService } from '../../../../store/service/catalogo.service';
import { urlMedia } from '../../../../shared/utils/media-url.util';
import { CountUpDirective } from '../../../../shared/ui/count-up.directive';
import { RevealDirective } from '../../../../shared/ui/reveal.directive';
import { BandaErrorComponent } from '../../../../shared/components/banda-error/banda-error.component';
import { FICHA, FichaDirective, despedirFila, mostrarFila, trasDescartar } from '../../../../shared/ficha';
import { obligatorio } from '../../../../shared/utils/campo-errores.util';
import { avisoCreado, modeloParaOtro } from '../../../../shared/utils/crear-otro.util';
import { Resaltado, quitarFila, reflejarFila, selectorFila } from '../../../../shared/utils/reflejo-lista.util';

/** Ficha en blanco. «Crear otro» no conserva nada: cada marca es distinta. */
const MARCA_VACIA = { nombre: '', logo_url: '', activo: true };

@Component({
  selector: 'app-marcas',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, FormsModule, CountUpDirective, RevealDirective, FICHA, BandaErrorComponent],
  templateUrl: './marcas.component.html',
  styleUrl: './marcas.component.css',
})
export class MarcasComponent implements OnInit, OnDestroy {
  marcas: any[] = [];
  cargando = false;
  /** La última carga de la lista falló: la página muestra la banda con «Reintentar» (app-banda-error). */
  errorCarga = false;
  /** Motivo de ese fallo, en español, para la banda. */
  motivoCarga = '';
  editandoId: number | null = null;
  /** Ficha lateral de alta y edición abierta. */
  panelAbierto = false;
  /** Texto del buscador de la lista (filtra en pantalla, no llama al servidor). */
  filtro = '';

  modelo = { ...MARCA_VACIA };

  /** Reglas del campo Nombre (error junto al campo, ver appCampo). */
  readonly reglasNombre = [obligatorio('Ingrese el nombre de la marca.')];

  private readonly cdr = inject(ChangeDetectorRef);
  /** La ficha abierta (foco, Esc, guardia de cambios, errores y guardado). */
  readonly ficha = viewChild(FichaDirective);
  /** Fila resaltada en oro tras guardar. */
  readonly resaltado = new Resaltado(() => this.cdr.markForCheck());

  constructor(
    private readonly gestion: GestionService,
    private readonly ns: NotificationService,
    private readonly alerta: AlertService,
    private readonly catalogoTienda: CatalogoService,
    private readonly auth: AuthService,
    private readonly productosAdmin: ProductoAdminService,
  ) {}

  get puedeEditar(): boolean {
    return this.auth.puedeEditarCatalogo();
  }

  ngOnInit(): void {
    this.cargar();
  }

  ngOnDestroy(): void {
    this.resaltado.destruir();
  }

  identificarMarca(_i: number, m: any): number {
    return m.id_marca;
  }

  get totalActivas(): number {
    return this.marcas.filter((m) => m.activo !== false).length;
  }

  get totalProductos(): number {
    return this.marcas.reduce((sum, m) => sum + Number(m.productos ?? 0), 0);
  }

  get marcasFiltradas(): any[] {
    const texto = this.filtro.trim().toLowerCase();
    if (!texto) return this.marcas;
    return this.marcas.filter((m) => `${m.nombre ?? ''} ${m.slug ?? ''}`.toLowerCase().includes(texto));
  }

  /** La marca con más productos: fondo de escala de las barras de la lista. */
  get maxProductos(): number {
    return Math.max(1, ...this.marcas.map((m) => Number(m.productos ?? 0)));
  }

  /** URL del logo que se está escribiendo, solo cuando ya parece completa (evita pedir imágenes a medias). */
  get logoVista(): string {
    const url = (this.modelo.logo_url ?? '').trim();
    return /^https?:\/\/[^\s/]+\.[a-z]{2,}([/?#]\S*)?$/i.test(url) ? url : '';
  }

  urlDe(ruta?: string | null): string {
    return urlMedia(ruta);
  }

  cargar(): void {
    this.cargando = true;
    this.errorCarga = false;
    this.cdr.markForCheck();
    this.gestion.getMarcas().subscribe({
      next: (lista) => {
        this.marcas = Array.isArray(lista) ? [...lista] : [];
        this.cargando = false;
        this.cdr.markForCheck();
      },
      error: (error) => {
        this.cargando = false;
        this.errorCarga = true;
        this.motivoCarga = mensajeDeError(error, 'Revise la conexión e intente de nuevo.');
        this.cdr.markForCheck();
      },
    });
  }

  /** Abre la ficha en blanco para un alta (solo con permiso de edición). */
  nuevo(): void {
    if (!this.puedeEditar) return;
    trasDescartar(this.ficha(), () => {
      this.reiniciarModelo();
      this.abrirPanel();
    });
  }

  /** Abre la ficha con los datos de la marca (solo con permiso de edición). */
  editar(m: any): void {
    if (!this.puedeEditar) return;
    trasDescartar(this.ficha(), () => {
      this.editandoId = Number(m.id_marca);
      this.modelo = {
        nombre: m.nombre ?? '',
        logo_url: m.logo_url ?? '',
        activo: m.activo !== false,
      };
      this.abrirPanel();
    });
  }

  /** Velo o ✕: la ficha pregunta si hay cambios sin guardar (Esc lo atiende la propia ficha). */
  cancelar(): void {
    const ficha = this.ficha();
    if (ficha) void ficha.pedirCierre();
    else this.cerrarPanel();
  }

  cerrarPanel(): void {
    if (!this.panelAbierto) return;
    this.panelAbierto = false;
    this.reiniciarModelo();
    this.cdr.markForCheck();
  }

  private reiniciarModelo(): void {
    this.editandoId = null;
    this.modelo = { ...MARCA_VACIA };
  }

  /** El foco inicial, la trampa de foco y Esc los pone la ficha (appFicha). */
  private abrirPanel(): void {
    this.panelAbierto = true;
    this.cdr.markForCheck();
  }

  /** Enter o «Crear marca»: valida junto a cada campo y, si todo está bien, guarda sin recargar la lista. */
  guardar(): void {
    const ficha = this.ficha();
    if (!this.puedeEditar || !ficha || !ficha.validar()) return;
    const payload = {
      nombre: this.modelo.nombre.trim(),
      logo_url: this.modelo.logo_url?.trim() || '',
      activo: this.modelo.activo !== false,
    };
    const idEdicion = this.editandoId;

    ficha.enviar(
      () => (idEdicion ? this.gestion.actualizarMarca(idEdicion, payload) : this.gestion.crearMarca(payload)),
      {
        motivo: (error) => mensajeDeError(error, 'Intente de nuevo en unos segundos.'),
        exito: (item: any) => {
          const fila = {
            ...(item ?? {}),
            id_marca: Number(item?.id_marca ?? idEdicion),
            nombre: item?.nombre ?? payload.nombre,
            logo_url: item?.logo_url ?? payload.logo_url,
            activo: item?.activo !== false,
            productos: item?.productos ?? 0,
          };
          this.catalogoTienda.invalidarCatalogos();
          this.productosAdmin.invalidarCatalogos();
          if (!fila.id_marca) {
            // Servidor antiguo que no devuelve la fila: única vez en que se pide la lista entera.
            this.cerrarPanel();
            this.cargar();
            this.ns.success(idEdicion ? 'Marca actualizada' : 'Marca creada');
            return;
          }
          this.marcas = reflejarFila(this.marcas, fila, (m) => m.id_marca, {
            fusionar: (antes, ahora) => ({ ...antes, ...ahora, productos: ahora.productos || antes.productos || 0 }),
          }).lista;
          if (!idEdicion && this.filtro && !this.marcasFiltradas.some((m) => m.id_marca === fila.id_marca)) this.filtro = '';
          this.resaltado.marcar(fila.id_marca);

          if (!idEdicion && ficha.crearOtro()) {
            this.modelo = modeloParaOtro(this.modelo, MARCA_VACIA);
            ficha.avisarCreado(avisoCreado(fila.nombre, 'la siguiente marca'));
            mostrarFila(selectorFila(fila.id_marca));
          } else {
            if (!idEdicion) ficha.cerrarEnFila(selectorFila(fila.id_marca));
            this.cerrarPanel();
            this.ns.success(idEdicion ? 'Marca actualizada' : 'Marca creada');
          }
          this.cdr.markForCheck();
        },
      },
    );
  }

  async eliminar(m: any): Promise<void> {
    if (!this.puedeEditar) return;
    const ok = await this.alerta.confirmarPeligro({
      verbo: 'Eliminar',
      objeto: 'marca',
      articulo: 'la',
      nombre: m.nombre,
      mensaje: 'Solo si ningún producto la usa. En Productos puede cambiar la marca antes.',
    });
    if (!ok) return;

    this.gestion.eliminarMarca(Number(m.id_marca)).subscribe({
      next: () => {
        despedirFila(selectorFila(m.id_marca));
        this.marcas = quitarFila(this.marcas, m.id_marca, (x) => x.id_marca);
        if (this.editandoId === Number(m.id_marca)) this.cerrarPanel();
        this.catalogoTienda.invalidarCatalogos();
        this.productosAdmin.invalidarCatalogos();
        this.cdr.markForCheck();
        this.ns.success('Marca eliminada');
      },
      error: (error) => {
        this.cdr.markForCheck();
        this.ns.error(mensajeDeError(error, 'No se pudo eliminar'));
      },
    });
  }
}
