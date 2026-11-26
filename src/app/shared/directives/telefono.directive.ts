import { Directive, forwardRef, signal } from '@angular/core';
import { AbstractControl, NG_VALIDATORS, ValidationErrors, Validator } from '@angular/forms';
import { evaluarTelefono } from '../utils/telefono.util';

/**
 * Valida un teléfono opcional con el mismo criterio de WhatsApp (`telefonoValidoPe`):
 *
 *   <input appTelefono #tel="appTelefono" [(ngModel)]="modelo.telefono">
 *   <p class="adm-ayuda adm-ayuda--error" *ngIf="tel.invalido()">{{ tel.mensaje() }}</p>
 *
 * Solo AVISA: pinta el campo (`adm-input--error`, `aria-invalid`) y deja el mensaje en
 * `mensaje()`, pero no impide escribir ni guardar (un fijo con código de ciudad también es un
 * teléfono legítimo). Quien quiera bloquear puede preguntar `tel.invalido()` antes de guardar.
 */
@Directive({
  selector: 'input[appTelefono]',
  standalone: true,
  exportAs: 'appTelefono',
  providers: [{ provide: NG_VALIDATORS, useExisting: forwardRef(() => TelefonoDirective), multi: true }],
  host: {
    '[class.adm-input--error]': 'invalido()',
    '[attr.aria-invalid]': 'invalido() ? "true" : null',
  },
})
export class TelefonoDirective implements Validator {
  /** El texto actual no pasa la validación (vacío no cuenta como error). */
  readonly invalido = signal(false);
  /** Mensaje en español para mostrar junto al campo ('' si no hay error). */
  readonly mensaje = signal('');

  validate(control: AbstractControl): ValidationErrors | null {
    const resultado = evaluarTelefono(control.value);
    const malo = resultado.estado === 'invalido';
    if (this.invalido() !== malo) this.invalido.set(malo);
    if (this.mensaje() !== resultado.mensaje) this.mensaje.set(resultado.mensaje);
    return malo ? { telefono: resultado.mensaje } : null;
  }
}
