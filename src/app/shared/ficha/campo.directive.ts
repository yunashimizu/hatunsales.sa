import {
  DestroyRef,
  Directive,
  ElementRef,
  Renderer2,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NgControl } from '@angular/forms';
import {
  ESTADO_CAMPO_INICIAL,
  ErrorCampo,
  EstadoCampo,
  EventoCampo,
  Regla,
  esVacio,
  siguienteEstado,
  tieneObligatoria,
} from '../utils/campo-errores.util';

let siguienteId = 0;

/**
 * Error junto al campo, con la regla «premiar pronto, castigar tarde» (`campo-errores.util`).
 *
 *   <input id="marca-nombre" name="nombre" class="adm-input" [(ngModel)]="modelo.nombre"
 *          [appCampo]="reglasNombre">
 *   // en el componente: readonly reglasNombre = [obligatorio('Ingrese el nombre de la marca.')];
 *
 * - Funciona con `ngModel` (lee el valor del `NgControl` del mismo elemento). Sobre un componente que no es
 *   un control (p. ej. `app-campo-documento`) se le pasa el valor con `[campoValor]` y busca dentro el
 *   `<input>` para el foco y los atributos.
 * - Pinta el texto debajo del campo (`<p class="adm-ayuda adm-ayuda--error">`, insertado tras el bloque del
 *   campo dentro de `.adm-campo`), pone `aria-invalid="true"` y suma su id a `aria-describedby`.
 * - La ficha (`appFicha`) lo encuentra sola: al guardar le manda «guardar», enfoca el primero con error y,
 *   con tres o más, muestra el resumen.
 */
@Directive({
  selector: '[appCampo]',
  standalone: true,
  exportAs: 'appCampo',
  host: {
    '(focusout)': 'alSalir()',
  },
})
export class CampoDirective {
  /** Reglas del campo (una o varias, en orden). */
  readonly reglas = input<Regla | readonly Regla[] | null | undefined>(null, { alias: 'appCampo' });
  /** Valor del campo cuando el elemento no es un control de formularios (sin `ngModel`). */
  readonly campoValor = input<unknown>(undefined);

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly renderer = inject(Renderer2);
  private readonly control = inject(NgControl, { optional: true, self: true });

  /** Estado visible (lo calcula la utilidad). */
  readonly estado = signal<EstadoCampo>(ESTADO_CAMPO_INICIAL);
  /** Error mostrado ahora mismo, o null. */
  readonly error = computed<ErrorCampo | null>(() => this.estado().visible);
  /** Valor actual (señal: la regla de secciones lo mira para «completa / pendiente»). */
  readonly valor = signal<unknown>(undefined);
  readonly vacio = computed(() => esVacio(this.valor()));
  readonly obligatorio = computed(() => tieneObligatoria(this.reglas()));

  private nodoError: HTMLElement | null = null;
  private pusoInvalido = false;

  constructor() {
    const destruir = inject(DestroyRef);
    if (this.control) {
      // valueChanges llega DESPUÉS de que ngModel actualizó el valor (tecla, pegado, o un cambio desde la pantalla).
      this.control.valueChanges?.pipe(takeUntilDestroyed(destruir)).subscribe((v) => {
        this.valor.set(v);
        this.evento('tecla');
      });
    } else {
      effect(() => {
        const v = this.campoValor();
        untracked(() => {
          this.valor.set(v);
          this.evento('tecla');
        });
      });
    }
    destruir.onDestroy(() => this.quitarTexto());
  }

  /** El `<input>`/`<select>`/`<textarea>` real (el propio elemento, o el primero que haya dentro). */
  get campo(): HTMLElement {
    const h = this.host;
    if (/^(INPUT|SELECT|TEXTAREA)$/.test(h.tagName)) return h;
    return h.querySelector<HTMLElement>('input:not([type=hidden]), select, textarea') ?? h;
  }

  /** id del control (se crea uno si no tiene: hace falta para el foco y el enlace del resumen). */
  get id(): string {
    const c = this.campo;
    if (!c.id) c.id = `campo-ficha-${++siguienteId}`;
    return c.id;
  }

  /** Envía un evento a la máquina de estados y pinta el resultado si cambió. */
  evento(tipo: EventoCampo): void {
    const antes = this.estado();
    const despues = siguienteEstado(antes, tipo, this.leerValor(), this.reglas());
    if (despues === antes) return;
    this.estado.set(despues);
    this.pintar(despues.visible);
  }

  /** Lleva el foco al campo (lo usa la ficha y el resumen de errores). */
  enfocar(): void {
    const c = this.campo;
    c.focus();
    if (typeof c.scrollIntoView === 'function') c.scrollIntoView({ block: 'nearest' });
  }

  /** Etiqueta visible del campo (para el resumen), sin el «opcional». */
  get etiqueta(): string {
    const label = this.host.ownerDocument?.querySelector(`label[for="${CSS.escape(this.id)}"]`);
    if (!label) return '';
    const copia = label.cloneNode(true) as HTMLElement;
    copia.querySelectorAll('.adm-etiqueta__opcional').forEach((n) => n.remove());
    return (copia.textContent ?? '').replace(/\s+/g, ' ').trim();
  }

  alSalir(): void {
    this.evento('salir');
  }

  private leerValor(): unknown {
    if (this.control) return this.control.value;
    const v = this.campoValor();
    return v === undefined ? (this.campo as HTMLInputElement).value : v;
  }

  private get idTexto(): string {
    return `${this.id}-error-campo`;
  }

  private pintar(error: ErrorCampo | null): void {
    const campo = this.campo;
    const r = this.renderer;
    if (error) {
      r.setAttribute(campo, 'aria-invalid', 'true');
      this.pusoInvalido = true;
    } else if (this.pusoInvalido) {
      r.removeAttribute(campo, 'aria-invalid');
      this.pusoInvalido = false;
    }

    if (!error || error.aparte) {
      this.quitarTexto();
      return;
    }
    if (!this.nodoError) {
      const p = r.createElement('p') as HTMLElement;
      r.addClass(p, 'adm-ayuda');
      r.addClass(p, 'adm-ayuda--error');
      r.addClass(p, 'fx-error-campo');
      r.setAttribute(p, 'id', this.idTexto);
      const icono = r.createElement('i');
      r.addClass(icono, 'bi');
      r.addClass(icono, 'bi-exclamation-circle');
      r.setAttribute(icono, 'aria-hidden', 'true');
      r.appendChild(p, icono);
      r.appendChild(p, r.createElement('span'));
      const ancla = this.ancla();
      r.insertBefore(ancla.parentNode, p, ancla.nextSibling);
      this.nodoError = p;
      this.describir(true);
    }
    const span = this.nodoError.querySelector('span');
    if (span && span.textContent !== error.mensaje) span.textContent = error.mensaje;
  }

  private quitarTexto(): void {
    if (!this.nodoError) return;
    this.nodoError.remove();
    this.nodoError = null;
    this.describir(false);
  }

  /** Suma o quita el id del texto en `aria-describedby`, sin tocar lo que ya hubiera. */
  private describir(poner: boolean): void {
    const campo = this.campo;
    const ids = (campo.getAttribute('aria-describedby') ?? '').split(/\s+/).filter((x) => x && x !== this.idTexto);
    if (poner) ids.unshift(this.idTexto);
    if (ids.length) campo.setAttribute('aria-describedby', ids.join(' '));
    else campo.removeAttribute('aria-describedby');
  }

  /** Tras qué nodo va el texto: el bloque del campo que es hijo directo de `.adm-campo` (salta envoltorios con icono o afijo). */
  private ancla(): Node {
    let nodo: HTMLElement = this.host;
    while (nodo.parentElement && !nodo.parentElement.classList.contains('adm-campo')) {
      if (nodo.parentElement.tagName === 'FORM' || nodo.parentElement.classList.contains('adm-panel__cuerpo')) break;
      nodo = nodo.parentElement;
    }
    return nodo.parentElement?.classList.contains('adm-campo') ? nodo : this.host;
  }
}
