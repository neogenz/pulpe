import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { provideTranslocoForTest } from '@app/testing/transloco-testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DefaultAccountDialog,
  type DefaultAccountDialogData,
} from './default-account-dialog';

describe('DefaultAccountDialog', () => {
  const close = vi.fn();
  let fixture: ComponentFixture<DefaultAccountDialog>;

  const byTestId = (id: string) =>
    fixture.nativeElement.querySelector(
      `[data-testid="${id}"]`,
    ) as HTMLElement | null;
  const text = (id: string) =>
    byTestId(id)?.textContent?.replace(/\s+/g, ' ').trim() ?? null;

  const render = (mode: DefaultAccountDialogData['mode']) => {
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        ...provideTranslocoForTest(),
        { provide: MatDialogRef, useValue: { close } },
        {
          provide: MAT_DIALOG_DATA,
          useValue: { accountName: 'Compte courant', mode },
        },
      ],
    });
    fixture = TestBed.createComponent(DefaultAccountDialog);
    fixture.detectChanges();
  };

  beforeEach(() => {
    vi.clearAllMocks();
    TestBed.resetTestingModule();
  });

  it('CA29: says what the default account does, word for word', () => {
    render('set');

    expect(text('default-account-explanation')).toBe(
      'Pulpe choisira toujours ce compte par défaut quand tu ajoutes une dépense ou une épargne. Tu peux le changer à chaque fois.',
    );
  });

  it('CA29: the illustration is hidden from assistive tech and already shows « Payé depuis » filled with the account', () => {
    render('set');

    const illustration = byTestId('default-account-illustration')!;
    expect(illustration.getAttribute('aria-hidden')).toBe('true');
    expect(illustration.textContent).toContain('Ajouter une dépense');
    // A sample description, never an empty grey bar, so the mini window reads as the real form.
    expect(illustration.textContent).toContain('Description');
    expect(illustration.textContent).toContain('Courses');
    expect(illustration.textContent).toContain('Payé depuis');
    // The DOM holds the final frame; reduced motion only drops the CSS animations.
    expect(text('default-account-field')).toBe('Compte courant');
  });

  it('CA29: in set mode the primary button is « Utiliser par défaut » and confirms with true', () => {
    render('set');

    expect(text('default-account-confirm-button')).toBe('Utiliser par défaut');
    byTestId('default-account-confirm-button')!.click();
    expect(close).toHaveBeenCalledWith(true);
  });

  it('CA30: in unset mode the primary button is « Ne plus utiliser par défaut »', () => {
    render('unset');

    expect(text('default-account-confirm-button')).toBe(
      'Ne plus utiliser par défaut',
    );
  });

  it('CA29: « Annuler » closes with nothing', () => {
    render('set');

    expect(text('default-account-cancel-button')).toBe('Annuler');
    byTestId('default-account-cancel-button')!.click();
    expect(close).toHaveBeenCalledWith(undefined);
  });
});
