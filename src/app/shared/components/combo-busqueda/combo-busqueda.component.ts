import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  forwardRef,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { Observable, Subject, catchError, debounceTime, isObservable, of, switchMap } from 'rxjs';
import {
  TrozoResaltado,
  accionTecla,
  filtrarOpciones,
  ofrecerCrear,
  partesResaltadas,
  textoEstadoCombo,
  textoParaCrear,
} from '../../utils/combo-busqueda.util';

/** De dónde salen las opciones: una lista fija o una función que busca (en memoria o en el servidor). */
export type FuenteCombo<T> = readonly T[] | ((texto: string) => Observable<readonly T[]> | readonly T[]);

let siguiente = 0;

/**
 * Combo con búsqueda (plan «Escribir menos», 1.4). Un `<input role="combobox">` con su lista, para
 * elegir de muchas opciones escribiendo y, si se permite, crear la que falta sin salir de la pantalla.
 *
 *   <app-combo-busqueda inputId="f-marca" name="id_marca" [(ngModel)]="formulario.id_marca"
 *                       [fuente]="marcas" [etiquetaDe]="nombreDe" [valorDe]="idMarcaDe"
 *                       [permitirCrear]="true" [creando]="creandoMarca" (crear)="crearMarca($event)" />
 *
 * Dos modos:
 * - `valor` (por defecto): el `ngModel` es el valor de la opción elegida (`valorDe`, p. ej. el id). El
 *   campo muestra su etiqueta; lo escrito sin elegir se descarta al salir; vaciarlo deja `undefined`.
 * - `texto`: el `ngModel` es lo escrito (como un `<input>`); elegir emite `elegido` y quien lo usa decide
 *   (Recepción agrega la línea y limpia). Enter sin opción activa emite `enterLibre`, para que el escáner
 *   siga mandando.
 *
 * Teclado: ↓/↑ abren y mueven (dan la vuelta), Inicio/Fin, Enter elige, Esc cierra la lista (y solo
 * eso: con la lista abierta la ficha no se cierra). ARIA: `aria-expanded`, `aria-controls`,
 * `aria-activedescendant`, lista `role="listbox"` y un anuncio vivo con «buscando», «sin resultados» o
 * cuántos hay. La lógica (filtrar, teclas, resaltar) está en `combo-busqueda.util.ts` con su spec.
 */
@Component({
  selector: 'app-combo-busqueda',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [{ provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => ComboBusquedaComponent), multi: true }],
  host: { class: 'cb' },
  templateUrl: './combo-busqueda.component.html',
  styleUrl: './combo-busqueda.component.css',
})
export class ComboBusquedaComponent<T = any> implements ControlValueAccessor {
  readonly fuente = input<FuenteCombo<T>>([]);
  readonly etiquetaDe = input<(item: T) => string>((item: any) => String(item?.nombre ?? item ?? ''));
  /** Segunda línea de cada opción (SKU, precio, stock…). */
  readonly detalleDe = input<((item: T) => string) | null>(null);
  readonly valorDe = input<(item: T) => unknown>((item: T) => item);
  readonly modo = input<'valor' | 'texto'>('valor');
  readonly inputId = input('');
  readonly placeholder = input('');
  /** Espera antes de buscar (ms). Por defecto 0 con lista fija y 220 con función. */
  readonly espera = input<number | null>(null);
  /** Letras mínimas para buscar. Por defecto 0 con lista fija y 2 con función. */
  readonly minimo = input<number | null>(null);
  readonly limite = input(8);
  readonly permitirCrear = input(false);
  /** Mientras se crea la opción nueva (la de «Crear “…”» dice «Creando…»). */
  readonly creando = input(false);
  /** Icono `bi-*` de cada opción y del campo. */
  readonly icono = input<string | null>(null);
  /** La primera opción queda activa al escribir (Enter la elige). En Recepción va apagado: Enter es del escáner. */
  readonly activarPrimera = input(true);
  readonly grande = input(false);
  readonly etiquetaAria = input<string | null>(null);

  readonly elegido = output<T>();
  readonly crear = output<string>();
  readonly enterLibre = output<{ texto: string; primero: T | null }>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  readonly idBase = `cb-${++siguiente}`;
  readonly idInput = computed(() => this.inputId() || `${this.idBase}-campo`);
  readonly idLista = computed(() => `${this.idInput()}-lista`);

  readonly texto = signal('');
  readonly valor = signal<unknown>(undefined);
  /** El usuario escribió desde la última elección (en modo valor, se muestra lo escrito y no la etiqueta). */
  readonly editando = signal(false);
  readonly abierta = signal(false);
  readonly activo = signal(-1);
  readonly buscando = signal(false);
  readonly deshabilitado = signal(false);
  private readonly resultadosRemotos = signal<readonly T[]>([]);
  /** Ya respondió la búsqueda para el texto actual (para decir «sin resultados» solo después). */
  private readonly respondio = signal(false);

  private readonly esFuncion = computed(() => typeof this.fuente() === 'function');
  private readonly minimoReal = computed(() => this.minimo() ?? (this.esFuncion() ? 2 : 0));
  private readonly lista = computed<readonly T[]>(() => {
    const f = this.fuente();
    return typeof f === 'function' ? [] : Array.isArray(f) ? f : [];
  });

  /** Lo que se filtra: lo escrito mientras se edita; con la etiqueta puesta, todo. */
  private readonly consulta = computed(() => (this.modo() === 'texto' || this.editando() ? this.texto() : ''));

  readonly resultados = computed<readonly T[]>(() => {
    if (this.esFuncion()) return this.resultadosRemotos();
    const q = this.consulta();
    if (textoParaCrear(q).length < this.minimoReal()) return [];
    return filtrarOpciones(this.lista(), q, this.etiquetaDe(), this.limite());
  });

  readonly crearVisible = computed(() => {
    if (!this.permitirCrear() || !this.editando()) return false;
    const comparar = this.esFuncion() ? this.resultados() : this.lista();
    return ofrecerCrear(true, this.texto(), comparar, this.etiquetaDe());
  });
  readonly textoNuevo = computed(() => textoParaCrear(this.texto()));
  readonly total = computed(() => this.resultados().length + (this.crearVisible() ? 1 : 0));

  readonly etiquetaActual = computed(() => {
    if (this.modo() === 'texto') return this.texto();
    const v = this.valor();
    if (v === null || v === undefined || v === '') return '';
    const item = this.lista().find((x) => String(this.valorDe()(x)) === String(v));
    return item ? this.etiquetaDe()(item) : '';
  });
  readonly textoVisible = computed(() => (this.modo() === 'texto' || this.editando() ? this.texto() : this.etiquetaActual()));

  readonly estado = computed<'buscando' | 'vacio' | 'listo'>(() => {
    if (this.buscando()) return 'buscando';
    if (!this.resultados().length && (this.esFuncion() ? this.respondio() || textoParaCrear(this.consulta()).length < this.minimoReal() : true)) return 'vacio';
    return 'listo';
  });
  /** Mensaje dentro de la lista (buscando / sin resultados / escriba más). */
  readonly mensaje = computed(() => {
    const e = this.estado();
    if (e === 'listo') return '';
    if (e === 'vacio' && this.crearVisible()) return '';
    if (e === 'vacio' && !textoParaCrear(this.consulta()) && !this.esFuncion()) return '';
    return textoEstadoCombo(e, this.total(), this.minimoReal(), this.consulta());
  });
  /** Anuncio para lectores de pantalla (solo con la lista abierta). */
  readonly anuncio = computed(() =>
    this.abierta() ? textoEstadoCombo(this.estado(), this.resultados().length, this.minimoReal(), this.consulta()) : '',
  );
  readonly mostrarLista = computed(() => this.abierta() && (this.total() > 0 || !!this.mensaje()));

  private alCambiar: (v: unknown) => void = () => {};
  private alTocar: () => void = () => {};
  private readonly busquedas = new Subject<string>();

  constructor() {
    this.busquedas
      .pipe(
        debounceTime(0),
        switchMap((t) => {
          const f = this.fuente();
          if (typeof f !== 'function' || textoParaCrear(t).length < this.minimoReal()) return of(null);
          const espera = this.espera() ?? 220;
          return new Observable<readonly T[] | null>((obs) => {
            const reloj = setTimeout(() => {
              let r: Observable<readonly T[]> | readonly T[];
              try {
                r = f(t);
              } catch {
                r = [];
              }
              const o = isObservable(r) ? r : of(r);
              const sub = o.pipe(catchError(() => of([] as readonly T[]))).subscribe((v) => obs.next(v));
              obs.add(sub);
            }, espera);
            return () => clearTimeout(reloj);
          });
        }),
        takeUntilDestroyed(inject(DestroyRef)),
      )
      .subscribe((lista) => {
        this.buscando.set(false);
        this.respondio.set(lista !== null);
        this.resultadosRemotos.set(Array.isArray(lista) ? lista.slice(0, this.limite()) : []);
        this.activo.set(this.activarPrimera() && (lista?.length ?? 0) > 0 ? 0 : -1);
      });
  }

  /* ── ControlValueAccessor ─────────────────────────────────────────────────────────────── */

  writeValue(v: unknown): void {
    if (this.modo() === 'texto') {
      const t = v === null || v === undefined ? '' : String(v);
      this.texto.set(t);
      // En el acto, sin esperar al render (como el accesor por defecto de Angular): un lector de códigos
      // escribe el siguiente código milisegundos después del Enter y no debe pegarse al anterior.
      const campo = this.host.querySelector<HTMLInputElement>('input');
      if (campo && campo.value !== t) campo.value = t;
      if (!t) this.cerrar();
    } else {
      this.valor.set(v);
      this.editando.set(false);
    }
  }
  registerOnChange(fn: (v: unknown) => void): void {
    this.alCambiar = fn;
  }
  registerOnTouched(fn: () => void): void {
    this.alTocar = fn;
  }
  setDisabledState(d: boolean): void {
    this.deshabilitado.set(d);
  }

  /* ── Eventos ──────────────────────────────────────────────────────────────────────────── */

  alEscribir(valor: string): void {
    this.texto.set(valor);
    this.editando.set(true);
    if (this.modo() === 'texto') this.alCambiar(valor);
    this.abierta.set(true);
    if (this.esFuncion()) {
      const basta = textoParaCrear(valor).length >= this.minimoReal();
      this.buscando.set(basta);
      this.respondio.set(false);
      if (!basta) this.resultadosRemotos.set([]);
      this.busquedas.next(valor);
    } else {
      this.activo.set(this.activarPrimera() && this.resultados().length ? 0 : -1);
    }
  }

  abrir(): void {
    if (this.deshabilitado() || this.abierta()) return;
    this.abierta.set(true);
    if (!this.esFuncion()) this.activo.set(this.activarPrimera() && this.resultados().length ? this.indiceDelValor() : -1);
  }

  alTecla(evento: KeyboardEvent): void {
    if (evento.isComposing) return;
    const accion = accionTecla(evento.key, this.mostrarLista(), this.activo(), this.total());
    switch (accion.tipo) {
      case 'nada':
        return;
      case 'abrir':
        evento.preventDefault();
        this.abierta.set(true);
        this.activo.set(this.total() ? accion.activo : -1);
        return;
      case 'mover':
        evento.preventDefault();
        this.activo.set(accion.activo);
        this.verActiva();
        return;
      case 'elegir':
        evento.preventDefault();
        this.elegir(accion.activo);
        return;
      case 'cerrar':
        evento.preventDefault();
        this.cerrar();
        if (this.modo() === 'valor') this.editando.set(false);
        return;
      case 'enter-libre':
        if (this.modo() === 'texto') {
          evento.preventDefault();
          this.enterLibre.emit({ texto: this.texto(), primero: (this.resultados()[0] as T) ?? null });
        }
        return;
    }
  }

  alSalir(): void {
    this.alTocar();
    this.cerrar();
    if (this.modo() === 'valor' && this.editando()) {
      // Vaciar el campo quita la elección; lo escrito sin elegir se descarta (vuelve la etiqueta).
      if (!textoParaCrear(this.texto())) {
        this.valor.set(undefined);
        this.alCambiar(undefined);
      }
      this.editando.set(false);
    }
  }

  elegir(indice: number): void {
    const lista = this.resultados();
    if (indice >= 0 && indice < lista.length) {
      const item = lista[indice] as T;
      if (this.modo() === 'valor') {
        const v = this.valorDe()(item);
        this.valor.set(v);
        this.alCambiar(v);
        this.editando.set(false);
      }
      this.cerrar();
      this.elegido.emit(item);
      return;
    }
    if (indice === lista.length && this.crearVisible() && !this.creando()) {
      this.cerrar();
      this.crear.emit(this.textoNuevo());
    }
  }

  partes(item: T): TrozoResaltado[] {
    return partesResaltadas(this.etiquetaDe()(item), this.consulta());
  }

  detalle(item: T): string {
    const f = this.detalleDe();
    return f ? f(item) : '';
  }

  idOpcion(i: number): string {
    return `${this.idInput()}-op-${i}`;
  }

  /**
   * Vacía el campo EN EL ACTO (DOM, texto y modelo) y cierra la lista. Para el escáner: el siguiente código
   * llega milisegundos después del Enter, antes del próximo render, y no debe pegarse al anterior.
   */
  limpiar(): void {
    const campo = this.host.querySelector<HTMLInputElement>('input');
    if (campo) campo.value = '';
    this.texto.set('');
    this.editando.set(false);
    this.resultadosRemotos.set([]);
    this.buscando.set(false);
    this.busquedas.next('');
    this.cerrar();
    if (this.modo() === 'texto') this.alCambiar('');
  }

  /** Lleva el foco al campo (lo usa quien contiene el combo). */
  enfocar(): void {
    this.host.querySelector<HTMLInputElement>('input')?.focus();
  }

  private cerrar(): void {
    this.abierta.set(false);
    this.activo.set(-1);
  }

  private indiceDelValor(): number {
    const v = this.valor();
    const i = this.resultados().findIndex((x) => String(this.valorDe()(x)) === String(v));
    return i >= 0 ? i : 0;
  }

  private verActiva(): void {
    const id = this.idOpcion(this.activo());
    queueMicrotask(() => this.host.querySelector(`#${CSS.escape(id)}`)?.scrollIntoView({ block: 'nearest' }));
  }
}
