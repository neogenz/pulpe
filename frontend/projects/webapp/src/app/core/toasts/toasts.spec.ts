import { TestBed } from '@angular/core/testing';
import { MatSnackBar } from '@angular/material/snack-bar';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@core/api/api-error';
import { provideTranslocoForTest } from '@app/testing/transloco-testing';
import { Toasts } from './toasts';

describe('Toasts', () => {
  const open = vi.fn();
  let toasts: Toasts;

  beforeEach(() => {
    open.mockClear();
    TestBed.configureTestingModule({
      providers: [
        provideTranslocoForTest(),
        { provide: MatSnackBar, useValue: { open } },
      ],
    });
    toasts = TestBed.inject(Toasts);
  });

  // The third argument stays empty: a `duration: undefined` in it would replace
  // the 5 seconds the app sets, and the toast would never leave.
  it('closes with "Fermer" and keeps the duration of the app', () => {
    toasts.show('Enregistré');

    expect(open.mock.lastCall).toStrictEqual(['Enregistré', 'Fermer', {}]);
  });

  it('keeps the button and the look a call asks for', () => {
    toasts.show('Pointé', { action: 'Annuler', panelClass: 'ph-no-capture' });
    expect(open.mock.lastCall).toStrictEqual([
      'Pointé',
      'Annuler',
      { panelClass: 'ph-no-capture' },
    ]);

    toasts.show('Pointé', { action: null });
    expect(open.mock.lastCall).toStrictEqual(['Pointé', undefined, {}]);
  });

  it('shows a refusal in the error color, from its text or from the error', () => {
    toasts.error('Mois introuvable', { duration: 8000 });
    expect(open.mock.lastCall).toStrictEqual([
      'Mois introuvable',
      'Fermer',
      { duration: 8000, panelClass: ['pulpe-snackbar-error'] },
    ]);

    toasts.error(new ApiError('nope', 'ERR_BUDGET_NOT_FOUND', 404, null));
    expect(open.mock.lastCall?.[0]).toBe('Budget introuvable');
  });

  it('tells whether a write went through, and why when it did not', async () => {
    expect(await toasts.attempt(async () => undefined)).toBe(true);
    expect(open).not.toHaveBeenCalled();

    const refused = toasts.attempt(async () => {
      throw new ApiError('nope', 'ERR_BUDGET_NOT_FOUND', 404, null);
    });
    expect(await refused).toBe(false);
    expect(open.mock.lastCall?.[0]).toBe('Budget introuvable');
  });
});
