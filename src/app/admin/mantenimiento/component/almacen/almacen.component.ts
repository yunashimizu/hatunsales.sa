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
import { RouterLink } from '@angular/router';
import { GestionService } from '../../service/gestion.service';
import { NotificationService } from '../../../../shared/services/notification.service';
import { AlertService } from '../../../../shared/services/alert.service';
import { mensajeDeError } from '../../../service/api-base.service';
import { CountUpDirective } from '../../../../shared/ui/count-up.directive';
import { RevealDirective } from '../../../../shared/ui/reveal.directive';
import { BandaErrorComponent } from '../../../../shared/components/banda-error/banda-error.component';
import { FICHA, FichaDirective, despedirFila, mostrarFila, trasDescartar } from '../../../../shared/ficha';
import { obligatorio } from '../../../../shared/utils/campo-errores.util';
import { avisoCreado, modeloParaOtro } from '../../../../shared/utils/crear-otro.util';
import { Resaltado, quitarFila, reflejarFila, selectorFila } from '../../../../shared/utils/reflejo-lista.util';

/** Ficha en blanco. «Crear otro» conserva la sucursal: se suelen registrar varios almacenes del mismo local. */
const ALMACEN_VACIO = { nombre: '', descripcion: '', id_sucursal: null as number | null };

@Component({
  selector: 'app-almacen',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, FormsModule, RouterLink, CountUpDirective, RevealDirective, FICHA, BandaErrorComponent],
  templateUrl: './almacen.component.html',
  styleUrl: './almacen.component.css',
})
export class AlmacenComponent implements OnInit, OnDestroy {
  almacenes: any[] = [];
  sucursales: any[] = [];
  cargando = false;
  /** La última carga de la lista falló (solo para mostrar el estado de error en pantalla). */
  errorCarga = false;
  /** Motivo de ese fallo, en español, para la banda con «Reintentar» (app-banda-error). */
  motivoCarga = '';
  editandoId: number | null = null;
  /** Ficha lateral de alta y edición abierta. */
  panelAbierto = false;

  modelo = { ...ALMACEN_VACIO };
  /** Reglas del campo Nombre (error junto al campo, ver appCampo). */
  readonly reglasNombre = [obligatorio('Ingrese el nombre del almacén.')];

  private readonly cdr = inject(ChangeDetectorRef);
  /** La ficha abierta (foco, Esc, guardia de cambios, errores y guardado). */
  readonly ficha = viewChild(FichaDirective);
  /** Fila resaltada en oro tras guardar. */
  readonly resaltado = new Resaltado(() => this.cdr.markForCheck());

  get totalProductos(): number {
    return this.almacenes.reduce((sum, a) => sum + Number(a.productos ?? 0), 0);
  }

  get totalUnidades(): number {
    return this.almacenes.reduce((sum, a) => sum + Number(a.unidades ?? 0), 0);
  }

  /** Almacenes sin ningún producto registrado (para el indicador «Vacíos»). */
  get sinExistencias(): number {
    return this.almacenes.filter((a) => !Number(a.productos ?? 0)).length;
  }

  /** El almacén con más unidades: fondo de escala de las barras de la lista. */
  get maxUnidades(): number {
    return Math.max(1, ...this.almacenes.map((a) => Number(a.unidades ?? 0)));
  }

  constructor(
    private readonly gestion: GestionService,
    private readonly ns: NotificationService,
    private readonly alerta: AlertService,
  ) {}

  ngOnInit(): void {
    this.cargar();
    this.cargarSucursales();
  }

  ngOnDestroy(): void {
    this.resaltado.destruir();
  }

  identificarAlmacen(_i: number, a: any): number {
    return a.id_almacen;
  }

  cargar(): void {
    this.cargando = true;
    this.errorCarga = false;
    this.cdr.markForCheck();
    this.gestion.getAlmacenesAdmin().subscribe({
      next: (lista) => {
        this.almacenes = Array.isArray(lista) ? [...lista] : [];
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

  /** Abre la ficha en blanco para un alta. */
  nuevo(): void {
    trasDescartar(this.ficha(), () => {
      this.reiniciarModelo();
      this.abrirPanel();
    });
  }

  /** Abre la ficha con los datos del almacén. */
  editar(a: any): void {
    trasDescartar(this.ficha(), () => {
      this.editandoId = Number(a.id_almacen);
      this.modelo = {
        nombre: a.nombre ?? '',
        descripcion: a.descripcion ?? '',
        id_sucursal: a.id_sucursal ? Number(a.id_sucursal) : null,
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
    this.modelo = { ...ALMACEN_VACIO };
  }

  /** El foco inicial, la trampa de foco y Esc los pone la ficha (appFicha). */
  private abrirPanel(): void {
    this.panelAbierto = true;
    this.cdr.markForCheck();
  }

  /** Enter o «Crear almacén»: valida junto a cada campo y, si todo está bien, guarda sin recargar la lista. */
  guardar(): void {
    const ficha = this.ficha();
    if (!ficha || !ficha.validar()) return;
    const payload = {
      nombre: this.modelo.nombre.trim(),
      descripcion: this.modelo.descripcion?.trim() || '',
      id_sucursal: this.modelo.id_sucursal ? Number(this.modelo.id_sucursal) : null,
    };
    const idEdicion = this.editandoId;

    ficha.enviar(
      () => (idEdicion ? this.gestion.actualizarAlmacen(idEdicion, payload) : this.gestion.crearAlmacen(payload)),
      {
        motivo: (error) => mensajeDeError(error, 'Intente de nuevo en unos segundos.'),
        exito: (item: any) => {
          const sucursal = this.sucursales.find((s) => Number(s.id_sucursal) === Number(payload.id_sucursal));
          const fila = {
            sucursal: sucursal?.nombre ?? null,
            ...(item ?? {}),
            id_almacen: Number(item?.id_almacen ?? idEdicion),
            nombre: item?.nombre ?? payload.nombre,
            descripcion: item?.descripcion ?? payload.descripcion,
            id_sucursal: item?.id_sucursal ?? payload.id_sucursal,
          };
          if (!fila.id_almacen) {
            this.cerrarPanel();
            this.cargar();
            this.ns.success(idEdicion ? 'Almacén actualizado' : 'Almacén creado');
            return;
          }
          this.almacenes = reflejarFila(this.almacenes, fila, (a) => a.id_almacen, {
            fusionar: (antes, ahora) => ({ ...antes, ...ahora, productos: ahora.productos ?? antes.productos ?? 0, unidades: ahora.unidades ?? antes.unidades ?? 0 }),
          }).lista;
          this.resaltado.marcar(fila.id_almacen);

          if (!idEdicion && ficha.crearOtro()) {
            this.modelo = modeloParaOtro(this.modelo, ALMACEN_VACIO, ['id_sucursal']);
            ficha.avisarCreado(avisoCreado(fila.nombre, 'el siguiente almacén'));
            mostrarFila(selectorFila(fila.id_almacen));
          } else {
            if (!idEdicion) ficha.cerrarEnFila(selectorFila(fila.id_almacen));
            this.cerrarPanel();
            this.ns.success(idEdicion ? 'Almacén actualizado' : 'Almacén creado');
          }
          this.cdr.markForCheck();
        },
      },
    );
  }

  async eliminar(a: any): Promise<void> {
    const ok = await this.alerta.confirmarPeligro({
      verbo: 'Eliminar',
      objeto: 'almacén',
      nombre: a.nombre,
      mensaje: 'Solo si no tiene productos con stock. Esta acción no se puede deshacer.',
    });
    if (!ok) return;

    this.gestion.eliminarAlmacen(Number(a.id_almacen)).subscribe({
      next: () => {
        despedirFila(selectorFila(a.id_almacen));
        this.almacenes = quitarFila(this.almacenes, a.id_almacen, (x) => x.id_almacen);
        if (this.editandoId === Number(a.id_almacen)) this.cerrarPanel();
        this.cdr.markForCheck();
        this.ns.success('Almacén eliminado');
      },
      error: (error) => {
        this.cdr.markForCheck();
        this.ns.error(mensajeDeError(error, 'No se pudo eliminar'));
      },
    });
  }

  private cargarSucursales(): void {
    this.gestion.getSucursalesAlmacen().subscribe({
      next: (lista) => {
        this.sucursales = Array.isArray(lista) ? lista : [];
        this.cdr.markForCheck();
      },
      error: () => {
        this.sucursales = [];
        this.cdr.markForCheck();
      },
    });
  }
}
