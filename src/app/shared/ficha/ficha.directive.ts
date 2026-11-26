import { CdkTrapFocus } from '@angular/cdk/a11y';
import {
  DestroyRef,
  Directive,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  contentChildren,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { Observable, Subscription, take } from 'rxjs';
import { AlertService } from '../services/alert.service';
import { RecientesService } from '../services/recientes.service';
import { ErrorConCampo, planDeErrores } from '../utils/campo-errores.util';
import { claveCrearOtro, leerCrearOtro } from '../utils/crear-otro.util';
import { mensajeDeError } from '../utils/errores-http.util';
import { TEXTOS_DESCARTE, hayCambios as difiere, instantanea } from '../utils/ficha-cambios.util';
import { ControlGuardado, EstadoGuardado, FotoGuardado, tituloErrorGuardado } from '../utils/guardado.util';
import { CampoDirective } from './campo.directive';
import { FichaConCambios, FichasAbiertasService } from './fichas-abiertas.service';

/** Campos que no guardan con Enter: varias líneas y lectores de código de barras. */
const SIN_ENTER = 'textarea, [appEscaner], [data-ficha-sin-enter]';
/** Primer campo editable de la ficha (para el foco inicial). */
const EDITABLE =
  'input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([disabled]):not([readonly]), select:not([disabled]), textarea:not([disabled]):not([readonly])';

export interface OpcionesEnvio<T> {
  /** El servidor respondió bien. Aquí la pantalla refleja la fila y decide si cierra o sigue creando. */
  exito: (respuesta: T) => void;
  /** Texto del motivo cuando falla (por defecto, `mensajeDeError` del servidor). */
  motivo?: (error: unknown) => string;
}

/**
 * La ficha del panel (plan §3.3, V2): el panel lateral de alta y edición, con el comportamiento de
 * todo el panel en una sola pieza. Va sobre el `<form>` que ES el panel:
 *
 *   <form class="adm-panel adm-panel--ancho adm-panel--ficha" *ngIf="panelAbierto" role="dialog"
 *         [appFicha]="modelo" fichaNombre="marcas" fichaObjeto="la marca"
 *         (fichaCerrar)="cerrarPanel()" (ngSubmit)="guardar()" novalidate
 *         animate.enter="mov-entra-derecha" animate.leave="mov-sale-derecha">
 *     <div class="adm-panel__cabecera">… <button type="button" (click)="cancelar()">✕</button></div>
 *     <div class="adm-panel__cuerpo">
 *       <app-ficha-avisos />
 *       …campos con [appCampo]…
 *     </div>
 *     <app-ficha-pie [etiqueta]="editandoId ? 'Guardar cambios' : 'Crear marca'" [crearOtro]="!editandoId" [edicion]="!!editandoId" />
 *   </form>
 *
 * Lo que hace sola:
 * - **Foco**: atrapado en el panel (CDK `cdkTrapFocus`); al abrir, en el primer campo editable (o en
 *   `fichaFoco`); al cerrar, vuelve al botón que la abrió o a la fila nueva (`cerrarEnFila`).
 * - **Teclas**: Esc pide cerrar; Enter guarda (es un `<form>`), salvo en un `textarea` o un campo de
 *   escáner (`appEscaner` o `data-ficha-sin-enter`).
 * - **Guardia de cambios**: compara con el modelo al abrir. Esc, velo, ✕, «Descartar», cambiar de ruta
 *   (`fichaSinCambiosGuard`) o cerrar la pestaña con cambios → «¿Descartar los cambios?».
 * - **Errores por campo**: `validar()` manda «guardar» a cada `appCampo`, enfoca el primero o, con tres
 *   o más, el resumen de `app-ficha-avisos`.
 * - **Guardado**: `enviar()` ignora el doble envío, deja «Guardando…» / «Guardado» en el pie y, si el
 *   servidor falla, la banda roja con «Reintentar» (lo escrito no se toca).
 * - **Crear otro**: la casilla del pie se recuerda por ficha (`fichaNombre`) en `RecientesService`.
 *   Si la pantalla asigna un modelo NUEVO (otra referencia), la ficha vuelve a empezar: huella, errores
 *   y foco en el primer campo.
 */
@Directive({
  selector: '[appFicha]',
  standalone: true,
  exportAs: 'appFicha',
  hostDirectives: [CdkTrapFocus],
  host: {
    class: 'adm-ficha',
    '[attr.aria-busy]': "guardando() ? 'true' : null",
    '(keydown.enter)': 'alPulsarEnter($event)',
    '(document:keydown.escape)': 'alPulsarEscape($event)',
    '(window:beforeunload)': 'antesDeDescargar($event)',
  },
})
export class FichaDirective implements FichaConCambios {
  /** El modelo que se edita (el mismo objeto que usan los `ngModel`). Otra referencia = empezar de nuevo. */
  readonly modelo = input<unknown>(undefined, { alias: 'appFicha' });
  /** Nombre corto para recordar «Crear otro» (`marcas`, `proveedores`…). */
  readonly fichaNombre = input('');
  /** Qué se guarda, con artículo, para la banda de error: «la marca», «el proveedor». */
  readonly fichaObjeto = input('');
  /** id del campo que recibe el foco al abrir (por defecto, el primero editable). */
  readonly fichaFoco = input<string | null | undefined>(null);
  /** Se pidió cerrar y se puede (sin cambios, o el usuario eligió «Descartar»). La pantalla pone `panelAbierto = false`. */
  readonly fichaCerrar = output<void>();

  private readonly el = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly alerta = inject(AlertService);
  private readonly recientes = inject(RecientesService);
  private readonly abiertas = inject(FichasAbiertasService);
  private readonly injector = inject(Injector);

  /** Campos con `appCampo` dentro de la ficha, en el orden del formulario. */
  readonly campos = contentChildren(CampoDirective, { descendants: true });

  private readonly foto = signal<FotoGuardado>({ estado: 'listo', motivo: '' });
  readonly estadoGuardado = computed<EstadoGuardado>(() => this.foto().estado);
  readonly guardando = computed(() => this.foto().estado === 'guardando');
  /** Título y motivo de la banda roja (solo con `estadoGuardado() === 'error'`). */
  readonly errorGuardado = computed(() =>
    this.foto().estado === 'error' ? { titulo: tituloErrorGuardado(this.fichaObjeto()), motivo: this.foto().motivo } : null,
  );
  /** Casilla «Crear otro al guardar». */
  readonly crearOtro = signal(false);
  /** Aviso breve tras crear en serie («Se creó «Truper»…»). */
  readonly avisoCreado = signal('');
  /** El resumen de errores se pidió en el último guardado (tres o más). */
  private readonly resumenPedido = signal(false);
  /** Errores del resumen, vivos: un campo corregido sale de la lista. */
  readonly resumen = computed<ErrorConCampo[]>(() => {
    if (!this.resumenPedido()) return [];
    return this.ordenados()
      .filter((c) => c.error())
      .map((c) => ({ id: c.id, etiqueta: c.etiqueta, mensaje: c.error()!.mensaje }));
  });
  /** id del bloque del resumen (para el foco). */
  readonly idResumen = `ficha-resumen-${Math.random().toString(36).slice(2, 8)}`;

  private readonly control = new ControlGuardado((f) => this.foto.set(f));
  private huella: string | null = null;
  private iniciada = false;
  private destruida = false;
  private peticion: Subscription | null = null;
  private preguntando: Promise<boolean> | null = null;
  private relojAviso: ReturnType<typeof setTimeout> | null = null;
  /** Quién abrió la ficha (el foco vuelve ahí al cerrar). */
  private readonly abridor: HTMLElement | null = (() => {
    const a = typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null;
    return a && a !== document.body ? a : null;
  })();
  /** Destino del foco al cerrar tras un alta (la fila nueva), si la pantalla lo pidió. */
  private focoAlCerrar: string | null = null;

  constructor() {
    this.abiertas.registrar(this);
    // Cada modelo nuevo (abrir, editar otra fila, crear otro) es un comienzo: huella, errores y foco.
    effect(() => {
      const m = this.modelo();
      untracked(() => this.empezar(m));
    });
    afterNextRender(() => this.enfocarInicial());
    inject(DestroyRef).onDestroy(() => this.alDestruir());
  }

  ngOnInit(): void {
    const nombre = this.fichaNombre();
    if (nombre) this.crearOtro.set(leerCrearOtro(this.recientes.listar(claveCrearOtro(nombre))));
  }

  /* ── Guardia de cambios ───────────────────────────────────────────────────────────────── */

  /** ¿Hay algo escrito distinto de lo que había al abrir? */
  hayCambios(): boolean {
    return difiere(this.huella, this.modelo());
  }

  /** Pregunta «¿Descartar los cambios?» solo si hay cambios. true = se puede seguir (descartar o no había nada). */
  confirmarDescarte(): Promise<boolean> {
    if (!this.hayCambios()) return Promise.resolve(true);
    if (this.preguntando) return this.preguntando; // Esc dos veces seguidas: una sola pregunta
    this.preguntando = this.alerta
      .confirm({
        title: TEXTOS_DESCARTE.titulo,
        message: TEXTOS_DESCARTE.mensaje,
        confirmText: TEXTOS_DESCARTE.descartar,
        cancelText: TEXTOS_DESCARTE.seguir,
        type: 'warning',
        danger: true,
        foco: 'cancelar',
        claseCancelar: 'hs-swal-conservar',
      })
      .then((r) => !!r.isConfirmed)
      .finally(() => (this.preguntando = null));
    return this.preguntando;
  }

  /** Esc, velo, ✕ o «Descartar»: cierra si no hay nada que perder o si el usuario lo confirma. */
  async pedirCierre(): Promise<boolean> {
    if (!(await this.confirmarDescarte())) return false;
    this.fichaCerrar.emit();
    return true;
  }

  /* ── Errores por campo ────────────────────────────────────────────────────────────────── */

  /**
   * Valida todos los campos como al guardar. true si no hay errores. Si los hay: foco al primero o,
   * con tres o más, al resumen de arriba. Nunca abre un aviso aparte.
   */
  validar(): boolean {
    const campos = this.ordenados();
    campos.forEach((c) => c.evento('guardar'));
    const conError = campos.filter((c) => c.error());
    const plan = planDeErrores(conError.map((c) => ({ id: c.id, mensaje: c.error()!.mensaje })));
    this.resumenPedido.set(plan.resumen);
    if (!plan.total) return true;
    if (plan.resumen) {
      afterNextRender(() => this.el.querySelector<HTMLElement>('#' + this.idResumen)?.focus(), { injector: this.injector });
    } else {
      conError[0].enfocar();
    }
    return false;
  }

  /** Lleva el foco al campo `id` (enlaces del resumen y marcas de la regla de secciones). */
  irACampo(id: string): void {
    const campo = this.campos().find((c) => c.id === id);
    if (campo) campo.enfocar();
    else this.el.querySelector<HTMLElement>('#' + CSS.escape(id))?.focus();
  }

  /* ── Guardado ─────────────────────────────────────────────────────────────────────────── */

  /**
   * Envía al servidor. Un segundo envío mientras guarda se ignora (una sola petición). Si falla, la
   * banda roja muestra el motivo y «Reintentar»; lo escrito queda tal cual.
   *
   *   if (!this.ficha()!.validar()) return;
   *   this.ficha()!.enviar(() => this.api.crear(payload), { exito: (fila) => … });
   */
  enviar<T>(peticion: () => Observable<T>, opciones: OpcionesEnvio<T>): boolean {
    if (!this.control.empezar()) return false;
    this.avisoCreado.set('');
    this.peticion?.unsubscribe();
    this.peticion = peticion()
      .pipe(take(1))
      .subscribe({
        next: (r) => {
          this.peticion = null;
          this.control.exito(true);
          opciones.exito(r);
        },
        error: (e) => {
          this.peticion = null;
          this.control.fallo(opciones.motivo ? opciones.motivo(e) : mensajeDeError(e, 'Intente de nuevo en unos segundos.'));
        },
      });
    return true;
  }

  /** «Reintentar» de la banda: vuelve a enviar el formulario (valida otra vez y toma lo escrito ahora). */
  reintentar(): void {
    const form = this.el as HTMLFormElement;
    if (typeof form.requestSubmit === 'function') form.requestSubmit();
    else form.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
  }

  /* ── Crear otro ───────────────────────────────────────────────────────────────────────── */

  cambiarCrearOtro(valor: boolean): void {
    this.crearOtro.set(valor);
    const nombre = this.fichaNombre();
    if (nombre) this.recientes.agregar(claveCrearOtro(nombre), valor, undefined, 1);
  }

  /**
   * Tras un alta con «Crear otro»: la pantalla ya asignó el modelo nuevo; aquí queda el aviso breve.
   * (La huella, los errores y el foco los reinicia el cambio de modelo.)
   */
  avisarCreado(texto: string): void {
    this.avisoCreado.set(texto);
    if (this.relojAviso) clearTimeout(this.relojAviso);
    this.relojAviso = setTimeout(() => {
      this.relojAviso = null;
      this.avisoCreado.set('');
    }, 5000);
  }

  /** Tras un alta que cierra la ficha: el foco irá a esta fila (selector CSS) en lugar del botón que abrió. */
  cerrarEnFila(selector: string | null): void {
    this.focoAlCerrar = selector;
  }

  /* ── Internos ─────────────────────────────────────────────────────────────────────────── */

  alPulsarEnter(evento: Event): void {
    const e = evento as KeyboardEvent;
    if (e.isComposing) return;
    const destino = e.target as HTMLElement | null;
    // Implícitamente, Enter en un <input> envía el <form>; aquí solo se frena donde no debe.
    if (destino?.closest?.(SIN_ENTER)) {
      if (destino.tagName !== 'TEXTAREA') e.preventDefault();
    }
  }

  alPulsarEscape(evento: Event): void {
    if (evento.defaultPrevented) return;
    if (typeof document !== 'undefined' && document.querySelector('.swal2-container')) return; // el diálogo se queda con la tecla
    void this.pedirCierre();
  }

  antesDeDescargar(evento: Event): void {
    if (!this.hayCambios()) return;
    evento.preventDefault();
    (evento as BeforeUnloadEvent).returnValue = '';
  }

  private empezar(modelo: unknown): void {
    this.huella = modelo === undefined ? null : instantanea(modelo);
    this.resumenPedido.set(false);
    if (!this.iniciada) {
      this.iniciada = true;
      return;
    }
    // Un modelo nuevo con la ficha ya abierta: editar otra fila o «Crear otro».
    this.campos().forEach((c) => c.evento('reiniciar'));
    if (this.control.estado === 'error') this.control.reiniciar();
    afterNextRender(() => this.enfocarInicial(), { injector: this.injector });
  }

  private enfocarInicial(): void {
    if (this.destruida) return; // cerrándose (animación de salida): el foco vuelve a quien abrió
    const id = this.fichaFoco();
    const destino =
      (id ? this.el.querySelector<HTMLElement>('#' + CSS.escape(id)) : null) ??
      this.el.querySelector<HTMLElement>(`.adm-panel__cuerpo :is(${EDITABLE})`) ??
      this.el.querySelector<HTMLElement>(EDITABLE);
    destino?.focus({ preventScroll: false });
  }

  /** Campos en el orden en que se ven (las consultas siguen el orden del marcado, pero se asegura). */
  private ordenados(): CampoDirective[] {
    return [...this.campos()].sort((a, b) =>
      a.campo === b.campo ? 0 : a.campo.compareDocumentPosition(b.campo) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1,
    );
  }

  private alDestruir(): void {
    this.destruida = true;
    this.abiertas.quitar(this);
    this.control.destruir();
    this.peticion = null; // la respuesta en vuelo la sigue escuchando la pantalla (reflejo en la lista)
    if (this.relojAviso) clearTimeout(this.relojAviso);
    const activo = typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null;
    // Solo se devuelve el foco si estaba en la ficha (o en ninguna parte): no se le roba a quien hizo clic en otro sitio.
    if (activo && activo !== document.body && !this.el.contains(activo)) return;
    const selector = this.focoAlCerrar;
    const abridor = this.abridor;
    setTimeout(() => {
      const fila = selector ? document.querySelector<HTMLElement>(selector) : null;
      const destino = fila ?? (abridor?.isConnected ? abridor : null);
      if (!destino) return;
      destino.focus({ preventScroll: !!fila });
      if (fila) fila.scrollIntoView({ block: 'nearest' });
    }, 0);
  }
}

/**
 * Ejecuta `accion` si se puede dejar la ficha actual (no está abierta, no tiene cambios, o el usuario
 * eligió «Descartar»). Para «Nueva …» o «Editar» con otra ficha abierta en ≥ 1200 px, donde la lista
 * sigue a la vista. Si no hay que preguntar, corre en el acto (síncrono).
 */
export function trasDescartar(ficha: FichaDirective | undefined | null, accion: () => void): void {
  if (!ficha || !ficha.hayCambios()) {
    accion();
    return;
  }
  void ficha.confirmarDescarte().then((ok) => {
    if (ok) accion();
  });
}

/**
 * Lleva a la vista la fila `[data-fila="id"]` tras pintarse (sin quitarle el foco a nadie): para
 * «Crear otro», donde la ficha sigue abierta y la fila nueva aparece resaltada en la lista.
 */
export function mostrarFila(selector: string): void {
  if (typeof document === 'undefined') return;
  setTimeout(() => document.querySelector<HTMLElement>(selector)?.scrollIntoView({ block: 'nearest' }), 0);
}

/**
 * Marca la fila `[data-fila="id"]` para que se desvanezca (150 ms) al quitarla de la lista: llámela justo
 * ANTES de quitar el registro (`despedirFila(selectorFila(id)); this.lista = quitarFila(...)`). Hace falta
 * `animate.leave="mov-fila-sale"` en la fila (ver movimiento.css). Sin la marca, la fila se quita al instante,
 * que es lo que se quiere al buscar o cambiar de página.
 */
export function despedirFila(selector: string): void {
  if (typeof document === 'undefined') return;
  document.querySelector<HTMLElement>(selector)?.setAttribute('data-eliminando', '');
}
