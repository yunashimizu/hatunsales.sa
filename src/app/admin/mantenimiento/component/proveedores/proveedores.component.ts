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
import { ColumnaOrdenable, OrdenMovilComponent } from '../../../../shared/components/orden-movil/orden-movil.component';
import { PiePaginacionComponent } from '../../../../shared/components/pie-paginacion/pie-paginacion.component';
import { CampoDocumentoComponent } from '../../../../shared/components/campo-documento/campo-documento.component';
import { TelefonoDirective } from '../../../../shared/directives/telefono.directive';
import { AlertService } from '../../../../shared/services/alert.service';
import { evaluarDocumento, rucPermitidoAlGuardar, soloDigitos } from '../../../../shared/utils/documento-identidad.util';
import { BandaErrorComponent } from '../../../../shared/components/banda-error/banda-error.component';
import { FICHA, FichaDirective, despedirFila, mostrarFila, trasDescartar } from '../../../../shared/ficha';
import { ResultadoRegla, correo, obligatorio } from '../../../../shared/utils/campo-errores.util';
import { avisoCreado, modeloParaOtro } from '../../../../shared/utils/crear-otro.util';
import { Resaltado, paginaDeIndice, quitarFila, reflejarFila, selectorFila } from '../../../../shared/utils/reflejo-lista.util';
import { ColumnaCsv, exportarCsv } from '../../../../shared/utils/exportar-csv';
import {
  EstadoOrden, alternarOrden, ariaSort, guardarOrden, iconoOrden, leerOrdenGuardado, ordenarLista,
} from '../../../../shared/utils/orden-lista';
import { PaginaLocal, guardarFilasPorPagina, leerFilasPorPagina, paginar } from '../../../../shared/utils/paginacion-local';
import { CampoRelleno, ValoresRelleno } from '../../../../shared/utils/relleno-documento.util';
import { NotificationService } from '../../../../shared/services/notification.service';
import { mensajeDeError } from '../../../service/api-base.service';
import { RecepcionService } from '../../../service/recepcion.service';
import { CountUpDirective } from '../../../../shared/ui/count-up.directive';
import { RevealDirective } from '../../../../shared/ui/reveal.directive';

/** Ficha en blanco. «Crear otro» no conserva nada: cada proveedor tiene sus propios datos. */
const PROVEEDOR_VACIO = { nombre: '', ruc: '', telefono: '', email: '', direccion: '' };

const COLUMNAS_ORDEN: ColumnaOrdenable[] = [
  { clave: 'nombre', titulo: 'Proveedor', tipo: 'texto' },
  { clave: 'ruc', titulo: 'RUC', tipo: 'numero' },
];

@Component({
  selector: 'app-proveedores',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule, FormsModule, RouterLink, CountUpDirective, RevealDirective, PiePaginacionComponent, OrdenMovilComponent,
    CampoDocumentoComponent, TelefonoDirective, FICHA, BandaErrorComponent,
  ],
  templateUrl: './proveedores.component.html',
  styleUrl: './proveedores.component.css',
})
export class ProveedoresComponent implements OnInit, OnDestroy {
  proveedores: any[] = [];
  cargando = false;
  /** La última carga de la lista falló (solo para mostrar el estado de error en pantalla). */
  errorCarga = false;
  /** Motivo de ese fallo, en español, para la banda con «Reintentar» (app-banda-error). */
  motivoCarga = '';
  /** Ficha lateral de alta/edición abierta. */
  panelAbierto = false;
  consultandoRuc = false;
  editandoId: number | null = null;
  private filtroTexto = '';
  /** Buscar vuelve a la primera página. */
  get filtro(): string { return this.filtroTexto; }
  set filtro(valor: string) {
    if (valor === this.filtroTexto) return;
    this.filtroTexto = valor;
    this.pagina = 1;
  }
  orden: EstadoOrden = leerOrdenGuardado('proveedores', COLUMNAS_ORDEN.map((c) => c.clave));
  readonly columnasOrden = COLUMNAS_ORDEN;
  pagina = 1;
  porPagina = leerFilasPorPagina();
  private memoFiltrados?: { lista: any[]; texto: string; orden: EstadoOrden; resultado: any[] };
  private memoPagina?: { lista: any[]; pagina: number; porPagina: number; resultado: PaginaLocal<any> };
  recepcionesProv: any[] = [];
  cargandoRecepciones = false;
  proveedorHistorial: any | null = null;

  modelo = { ...PROVEEDOR_VACIO };

  /** Reglas de la ficha (error junto a cada campo, ver appCampo). */
  readonly reglasNombre = [obligatorio('Ingrese el nombre o la razón social.')];
  readonly reglasCorreo = [correo('Revise el correo: debe tener la forma ventas@proveedor.pe.')];
  /** RUC opcional; uno inválido solo impide guardar si se escribió o se cambió (ver `rucPermitidoAlGuardar`). */
  readonly reglasRuc = [(ruc: unknown): ResultadoRegla => this.errorRuc(ruc)];
  /** RUC con el que se abrió la ficha al editar: un RUC antiguo mal digitado que nadie tocó no impide guardar. */
  private rucAlAbrir: string | null = null;

  /** Lo que una consulta de RUC puede rellenar en la ficha (nunca pisa lo ya escrito: ver app-campo-documento). */
  readonly camposRelleno: readonly CampoRelleno[] = ['nombre', 'direccion', 'telefono'];

  /** Proveedores que cumplen la búsqueda, ya ordenados (se recalcula solo cuando algo cambió). */
  get proveedoresFiltrados(): any[] {
    const t = this.filtroTexto.trim().toLowerCase();
    const m = this.memoFiltrados;
    if (m && m.lista === this.proveedores && m.texto === t && m.orden === this.orden) return m.resultado;
    const filtrados = !t ? this.proveedores : this.proveedores.filter((p) =>
      `${p.nombre} ${p.ruc} ${p.telefono} ${p.email}`.toLowerCase().includes(t),
    );
    const orden = this.orden;
    const resultado = orden.clave
      ? ordenarLista(filtrados, (p) => (orden.clave === 'ruc' ? (p.ruc ? String(p.ruc) : null) : p.nombre), orden.dir)
      : filtrados;
    this.memoFiltrados = { lista: this.proveedores, texto: t, orden, resultado };
    return resultado;
  }

  get paginaProveedores(): PaginaLocal<any> {
    const lista = this.proveedoresFiltrados;
    const m = this.memoPagina;
    if (m && m.lista === lista && m.pagina === this.pagina && m.porPagina === this.porPagina) return m.resultado;
    const resultado = paginar(lista, this.pagina, this.porPagina);
    this.memoPagina = { lista, pagina: this.pagina, porPagina: this.porPagina, resultado };
    return resultado;
  }

  ordenar(clave: string): void {
    this.fijarOrden(alternarOrden(this.orden, clave));
  }

  fijarOrden(orden: EstadoOrden): void {
    this.orden = orden;
    guardarOrden('proveedores', orden);
    this.pagina = 1;
  }

  ariaSort(clave: string): 'ascending' | 'descending' | 'none' { return ariaSort(this.orden, clave); }
  iconoOrden(clave: string): string { return iconoOrden(this.orden, clave); }

  irAPagina(pagina: number): void { this.pagina = pagina; }

  cambiarFilasPorPagina(porPagina: number): void {
    this.porPagina = porPagina;
    guardarFilasPorPagina(porPagina);
    this.pagina = 1;
  }

  /** Descarga la lista filtrada y ordenada completa (no solo la página que se ve). */
  exportarCsv(): void {
    const filas = this.proveedoresFiltrados;
    if (!filas.length) return;
    const columnas: ColumnaCsv<any>[] = [
      { titulo: 'Proveedor', valor: (p) => p.nombre },
      { titulo: 'RUC', valor: (p) => (p.ruc ? String(p.ruc) : '') },
      { titulo: 'Teléfono', valor: (p) => p.telefono },
      { titulo: 'Correo', valor: (p) => p.email },
      { titulo: 'Dirección', valor: (p) => p.direccion },
    ];
    const total = exportarCsv('proveedores', columnas, filas);
    this.alerta.toast({ type: 'success', title: `CSV descargado: ${total} ${total === 1 ? 'fila' : 'filas'}` });
  }

  get conRuc(): number {
    return this.proveedores.filter((p) => String(p.ruc || '').replace(/\D/g, '').length === 11).length;
  }

  get conTelefono(): number {
    return this.proveedores.filter((p) => String(p.telefono || '').trim()).length;
  }

  /** Estado del RUC para su insignia: 11 dígitos = válido; algo escrito pero incompleto; o vacío. */
  estadoRuc(p: any): 'valido' | 'incompleto' | 'vacio' {
    if (String(p?.ruc || '').replace(/\D/g, '').length === 11) return 'valido';
    return String(p?.ruc || '').trim() ? 'incompleto' : 'vacio';
  }

  /** Totales del historial abierto (cabecera del panel de recepciones). */
  get unidadesOkProv(): number {
    return this.recepcionesProv.reduce((s, r) => s + (Number(r.unidades_ok) || 0), 0);
  }

  get unidadesObsProv(): number {
    return this.recepcionesProv.reduce((s, r) => s + (Number(r.unidades_obs) || 0), 0);
  }

  private readonly cdr = inject(ChangeDetectorRef);
  /** La ficha abierta (foco, Esc, guardia de cambios, errores y guardado). */
  readonly ficha = viewChild(FichaDirective);
  /** Fila resaltada en oro tras guardar. */
  readonly resaltado = new Resaltado(() => this.cdr.markForCheck());

  constructor(
    private readonly api: RecepcionService,
    private readonly alerta: AlertService,
    private readonly ns: NotificationService,
  ) {}

  ngOnInit(): void {
    this.cargar();
  }

  ngOnDestroy(): void {
    this.resaltado.destruir();
  }

  identificarProveedor(_i: number, p: any): number {
    return p.id_proveedor;
  }

  cargar(): void {
    this.cargando = true;
    this.errorCarga = false;
    this.cdr.markForCheck();
    this.api.listarProveedores().subscribe({
      next: (lista) => {
        this.proveedores = Array.isArray(lista) ? [...lista] : [];
        this.cargando = false;
        this.cdr.markForCheck();
      },
      error: (e) => {
        this.cargando = false;
        this.errorCarga = true;
        this.motivoCarga = mensajeDeError(e, 'Revise la conexión e intente de nuevo.');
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

  /** Abre la ficha con los datos del proveedor. */
  editar(p: any): void {
    trasDescartar(this.ficha(), () => {
      this.editandoId = Number(p.id_proveedor);
      this.modelo = {
        nombre: p.nombre ?? '',
        ruc: p.ruc ?? '',
        telefono: p.telefono ?? '',
        email: p.email ?? '',
        direccion: p.direccion ?? '',
      };
      this.rucAlAbrir = String(p.ruc ?? '').trim();
      this.abrirPanel();
    });
  }

  /** Velo o ✕: la ficha pregunta si hay cambios sin guardar (Esc lo atiende la propia ficha). */
  cancelar(): void {
    const ficha = this.ficha();
    if (ficha) void ficha.pedirCierre();
    else this.cerrarPanel();
  }

  /** Cierra la ficha y deja el formulario en blanco. */
  cerrarPanel(): void {
    if (!this.panelAbierto) return;
    this.panelAbierto = false;
    this.reiniciarModelo();
    this.cdr.markForCheck();
  }

  private reiniciarModelo(): void {
    this.editandoId = null;
    this.rucAlAbrir = null;
    this.modelo = { ...PROVEEDOR_VACIO };
  }

  /**
   * La ficha y el historial comparten el mismo lugar: se abre una y se cierra la otra. El foco inicial
   * (RUC en un alta, nombre al editar: ver `fichaFoco` en la plantilla), la trampa de foco y Esc los pone la ficha.
   */
  private abrirPanel(): void {
    this.proveedorHistorial = null;
    this.recepcionesProv = [];
    this.panelAbierto = true;
    this.cdr.markForCheck();
  }

  /** Regla del RUC: el que no pasa la validación solo bloquea si se escribió o cambió en esta ficha. */
  private errorRuc(valor: unknown): ResultadoRegla {
    const ruc = String(valor ?? '').trim();
    if (rucPermitidoAlGuardar(ruc, this.editandoId ? this.rucAlAbrir : undefined)) return null;
    const evaluacion = evaluarDocumento(ruc, 'ruc');
    // Con 11 dígitos inválidos app-campo-documento ya pinta «RUC no válido» bajo el campo: no se repite.
    if (evaluacion.estado === 'invalido') return { mensaje: evaluacion.mensaje || 'RUC no válido: revise los dígitos.', aparte: true };
    const n = soloDigitos(ruc).length;
    return `El RUC lleva 11 dígitos (escribió ${n}).`;
  }

  /** El campo de RUC consultó solo: rellena los datos que llegaron (solo vacíos, o todos si el usuario pulsó «Usar datos de SUNAT»). */
  aplicarDatosDocumento(valores: ValoresRelleno): void {
    if (valores.nombre !== undefined) this.modelo.nombre = valores.nombre;
    if (valores.direccion !== undefined) this.modelo.direccion = valores.direccion;
    if (valores.telefono !== undefined) this.modelo.telefono = valores.telefono;
    this.cdr.markForCheck();
  }

  buscarRuc(): void {
    const ruc = (this.modelo.ruc ?? '').replace(/\D/g, '');
    if (ruc.length !== 11) {
      this.alerta.toast({ type: 'warning', title: 'Ingrese un RUC de 11 dígitos' });
      return;
    }
    this.consultandoRuc = true;
    this.cdr.markForCheck();
    this.api.guardarProveedorPorRuc(ruc).subscribe({
      next: (resp) => {
        this.consultandoRuc = false;
        this.modelo.nombre = resp?.razon_social || resp?.nombre || this.modelo.nombre;
        this.modelo.ruc = resp?.ruc || ruc;
        this.modelo.direccion = resp?.direccion || this.modelo.direccion;
        this.cdr.markForCheck();
        if (resp?.id_proveedor) {
          // El servidor ya lo registró: la ficha pasa a edición y la fila entra en la lista sin pedirla entera.
          this.alerta.toast({ type: 'success', title: 'Proveedor cargado desde SUNAT' });
          this.editandoId = Number(resp.id_proveedor);
          this.rucAlAbrir = String(this.modelo.ruc ?? '').trim();
          this.proveedores = reflejarFila(this.proveedores, { ...resp, id_proveedor: this.editandoId, nombre: this.modelo.nombre, ruc: this.modelo.ruc, direccion: this.modelo.direccion }, (x) => x.id_proveedor).lista;
          this.resaltado.marcar(this.editandoId);
        } else {
          this.alerta.toast({ type: 'success', title: 'Datos SUNAT listos para guardar' });
        }
      },
      error: (e) => {
        this.consultandoRuc = false;
        this.cdr.markForCheck();
        this.ns.error('No se pudo consultar el RUC', { mensaje: mensajeDeError(e) });
      },
    });
  }

  /** Enter o «Crear proveedor»: valida junto a cada campo y, si todo está bien, guarda sin recargar la lista. */
  guardar(): void {
    const ficha = this.ficha();
    if (!ficha || !ficha.validar()) return;
    const payload = {
      nombre: this.modelo.nombre.trim(),
      ruc: this.modelo.ruc?.trim() || undefined,
      telefono: this.modelo.telefono?.trim() || undefined,
      email: this.modelo.email?.trim() || undefined,
      direccion: this.modelo.direccion?.trim() || undefined,
    };
    const idEdicion = this.editandoId;

    ficha.enviar(
      () => (idEdicion ? this.api.actualizarProveedor(idEdicion, payload) : this.api.crearProveedor(payload)),
      {
        motivo: (e) => mensajeDeError(e, 'Intente de nuevo en unos segundos.'),
        exito: (item: any) => {
          const fila = {
            ...payload,
            ...(item ?? {}),
            id_proveedor: Number(item?.id_proveedor ?? idEdicion),
          };
          if (!fila.id_proveedor) {
            // Servidor antiguo que no devuelve la fila: única vez en que se pide la lista entera.
            this.cerrarPanel();
            this.cargar();
            this.alerta.toast({ type: 'success', title: idEdicion ? 'Proveedor actualizado' : 'Proveedor creado' });
            return;
          }
          this.proveedores = reflejarFila(this.proveedores, fila, (p) => p.id_proveedor).lista;
          this.irAFila(fila.id_proveedor);
          this.resaltado.marcar(fila.id_proveedor);

          if (!idEdicion && ficha.crearOtro()) {
            this.modelo = modeloParaOtro(this.modelo, PROVEEDOR_VACIO);
            ficha.avisarCreado(avisoCreado(fila.nombre, 'el siguiente proveedor'));
            mostrarFila(selectorFila(fila.id_proveedor));
          } else {
            if (!idEdicion) ficha.cerrarEnFila(selectorFila(fila.id_proveedor));
            this.cerrarPanel();
            this.alerta.toast({ type: 'success', title: idEdicion ? 'Proveedor actualizado' : 'Proveedor creado' });
          }
          this.cdr.markForCheck();
        },
      },
    );
  }

  /** Lleva la paginación a la página de la fila (y quita la búsqueda si la escondía). */
  private irAFila(id: number): void {
    const posicion = () => this.proveedoresFiltrados.findIndex((p) => String(p.id_proveedor) === String(id));
    let pos = posicion();
    if (pos < 0 && this.filtro) {
      this.filtro = '';
      pos = posicion();
    }
    if (pos >= 0) this.pagina = paginaDeIndice(pos, this.porPagina);
  }

  verRecepciones(p: any): void {
    trasDescartar(this.ficha(), () => this.abrirRecepciones(p));
  }

  private abrirRecepciones(p: any): void {
    if (this.panelAbierto) this.cerrarPanel();
    this.proveedorHistorial = p;
    this.cargandoRecepciones = true;
    this.recepcionesProv = [];
    this.cdr.markForCheck();
    this.api.listarRecepciones(Number(p.id_proveedor)).subscribe({
      next: (lista) => {
        this.recepcionesProv = Array.isArray(lista) ? lista : [];
        this.cargandoRecepciones = false;
        this.cdr.markForCheck();
      },
      error: (e) => {
        this.cargandoRecepciones = false;
        this.cdr.markForCheck();
        this.ns.error('No se pudieron cargar las recepciones', { mensaje: mensajeDeError(e) });
      },
    });
  }

  cerrarRecepciones(): void {
    this.proveedorHistorial = null;
    this.recepcionesProv = [];
  }

  async eliminar(p: any): Promise<void> {
    const ok = await this.alerta.confirmarPeligro({
      verbo: 'Eliminar',
      objeto: 'proveedor',
      articulo: 'al',
      nombre: p.nombre,
      mensaje: 'Dejará de aparecer en la lista de proveedores.',
    });
    if (!ok) return;

    this.api.eliminarProveedor(Number(p.id_proveedor)).subscribe({
      next: () => {
        despedirFila(selectorFila(p.id_proveedor));
        this.proveedores = quitarFila(this.proveedores, p.id_proveedor, (x) => x.id_proveedor);
        if (this.editandoId === Number(p.id_proveedor)) this.cerrarPanel();
        this.cdr.markForCheck();
        this.alerta.toast({ type: 'success', title: 'Proveedor eliminado' });
      },
      error: (e) => {
        this.cdr.markForCheck();
        this.ns.error('No se pudo eliminar el proveedor', { mensaje: mensajeDeError(e) });
      },
    });
  }
}
