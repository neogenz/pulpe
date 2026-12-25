import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  form,
  minLength,
  pattern,
  required,
  submit,
} from '@angular/forms/signals';
import { beforeEach, describe, expect, it } from 'vitest';
import { SecretField } from './secret-field';

@Component({
  imports: [SecretField],
  template: `
    <pulpe-secret-field
      [field]="form.pin"
      label="PIN"
      testId="pin"
      toggleLabel="Montrer"
      [errors]="{
        required: 'Vide',
        minLength: 'Trop court',
        pattern: 'Chiffres',
      }"
      [(masked)]="masked"
      (input)="typed = typed + 1"
      numeric
    />
    <pulpe-secret-field
      [field]="form.confirm"
      label="Confirmation"
      testId="confirm"
      [masked]="masked()"
    />
  `,
})
class Host {
  readonly masked = signal(true);
  typed = 0;
  readonly form = form(
    signal({ pin: '', confirm: '' }),
    (path) => {
      required(path.pin);
      minLength(path.pin, 4);
      pattern(path.pin, /^\d+$/);
    },
    {
      submission: {
        action: async (sent) => ({
          kind: 'refused',
          message: 'Refusé par le serveur',
          fieldTree: sent.confirm,
        }),
      },
    },
  );
}

describe('SecretField', () => {
  let host: Host;
  let el: HTMLElement;
  let settle: () => Promise<unknown>;
  const input = (testId: string) =>
    el.querySelector<HTMLInputElement>(`[data-testid="${testId}"]`)!;
  const shownErrors = () =>
    [...el.querySelectorAll('mat-error')].map((e) => e.textContent);

  beforeEach(async () => {
    const fixture = TestBed.createComponent(Host);
    host = fixture.componentInstance;
    el = fixture.nativeElement;
    settle = () => fixture.whenStable();
    await settle();
  });

  it('reads out loud what its button does, and the field without a button follows', async () => {
    expect(el.querySelectorAll('button')).toHaveLength(1);
    const button = el.querySelector('button')!;
    expect(button.getAttribute('aria-label')).toBe('Montrer');
    expect(button.getAttribute('aria-pressed')).toBe('false');
    expect(input('pin').type).toBe('password');
    expect(input('confirm').type).toBe('password');

    button.click();
    await settle();

    expect(button.getAttribute('aria-pressed')).toBe('true');
    expect(input('pin').type).toBe('text');
    expect(input('confirm').type).toBe('text');
  });

  it('says one thing at a time, and only once the parent form was sent', async () => {
    expect(shownErrors()).toEqual([]);

    await submit(host.form);
    await settle();
    expect(shownErrors()).toEqual(['Vide']);

    input('pin').value = 'ab';
    input('pin').dispatchEvent(new Event('input', { bubbles: true }));
    await settle();
    expect(shownErrors()).toEqual(['Trop court']);
    expect(host.typed).toBe(1);
  });

  it('shows the message a refusal brings with it', async () => {
    host.form.pin().value.set('1234');

    await submit(host.form);
    await settle();

    expect(shownErrors()).toEqual(['Refusé par le serveur']);
  });
});
