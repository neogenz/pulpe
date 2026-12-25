import {
  ApplicationRef,
  provideZonelessChangeDetection,
  signal,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import {
  MAT_BOTTOM_SHEET_DATA,
  MatBottomSheet,
  MatBottomSheetRef,
} from '@angular/material/bottom-sheet';
import {
  MAT_DIALOG_DATA,
  MatDialog,
  MatDialogRef,
} from '@angular/material/dialog';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { of, Subject } from 'rxjs';
import type { SupportedCurrency } from 'pulpe-shared';

import { provideTranslocoForTest } from '@app/testing/transloco-testing';
import { createMockTagStore } from '@app/testing/tag-store.mock';
import { CurrencyConverterService } from '@core/currency';
import { TagStore } from '@core/tag';
import { UserSettingsStore } from '@core/user-settings';
import {
  AddTransactionDialog,
  type AddTransactionDialogData,
} from './add-transaction-dialog';
import {
  AddTransactionForm,
  type TransactionFormData,
} from './add-transaction-form';

const FRAMES = ['bottom sheet', 'dialog'] as const;

/** `answer` is what the user says to « abandonner la saisie ? ». */
async function configure(
  frame: (typeof FRAMES)[number] = 'bottom sheet',
  answer = true,
) {
  const close = vi.fn();
  const backdropClick = new Subject<MouseEvent>();
  const keydownEvents = new Subject<KeyboardEvent>();
  const ref = {
    [frame === 'dialog' ? 'close' : 'dismiss']: close,
    backdropClick: () => backdropClick,
    keydownEvents: () => keydownEvents,
  };
  const askDiscard = vi.fn(() => ({ afterClosed: () => of(answer) }));
  const persist = vi.fn<(tx: TransactionFormData) => Promise<string | null>>(
    async () => null,
  );
  const data = {
    persist,
    effectMonth: () => null,
  } satisfies AddTransactionDialogData;

  TestBed.configureTestingModule({
    imports: [AddTransactionDialog],
    providers: [
      provideZonelessChangeDetection(),
      provideAnimationsAsync(),
      ...provideTranslocoForTest(),
      frame === 'dialog'
        ? { provide: MatDialogRef, useValue: ref }
        : { provide: MatBottomSheetRef, useValue: ref },
      {
        provide: frame === 'dialog' ? MAT_DIALOG_DATA : MAT_BOTTOM_SHEET_DATA,
        useValue: data,
      },
      {
        provide: UserSettingsStore,
        useValue: {
          currency: signal<SupportedCurrency>('CHF'),
          showCurrencySelector: signal(true),
        },
      },
      {
        provide: CurrencyConverterService,
        useValue: {
          convertWithMetadata: vi.fn(async (amount: number) => ({
            convertedAmount: amount,
            metadata: null,
          })),
        },
      },
      { provide: TagStore, useValue: createMockTagStore() },
    ],
  });
  TestBed.overrideProvider(MatDialog, { useValue: { open: askDiscard } });

  const fixture = TestBed.createComponent(AddTransactionDialog);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  TestBed.tick();

  const host = fixture.nativeElement as HTMLElement;
  const click = (selector: string) =>
    host.querySelector<HTMLElement>(selector)?.click();
  return {
    fixture,
    component: fixture.componentInstance,
    host,
    close,
    askDiscard,
    persist,
    form: fixture.debugElement.query(By.directive(AddTransactionForm))
      .componentInstance as AddTransactionForm,
    exits: {
      'the cross': () => click('button[matIconButton]'),
      cancel: () => click('[data-testid="transaction-cancel-button"]'),
      Escape: () =>
        keydownEvents.next(new KeyboardEvent('keydown', { key: 'Escape' })),
      'a click outside': () => backdropClick.next(new MouseEvent('click')),
    },
  };
}

/**
 * Ouvre la feuille par le vrai `MatBottomSheet`, donc dans le conteneur que
 * Material fabrique — le seul contexte où le nom accessible existe.
 */
async function openThroughMaterial() {
  TestBed.configureTestingModule({
    providers: [
      provideZonelessChangeDetection(),
      provideAnimationsAsync(),
      ...provideTranslocoForTest(),
      {
        provide: UserSettingsStore,
        useValue: {
          currency: signal<SupportedCurrency>('CHF'),
          showCurrencySelector: signal(true),
        },
      },
      {
        provide: CurrencyConverterService,
        useValue: { convertWithMetadata: vi.fn() },
      },
      { provide: TagStore, useValue: createMockTagStore() },
    ],
  });

  TestBed.inject(MatBottomSheet).open(AddTransactionDialog, {
    data: {
      persist: vi.fn(),
      effectMonth: () => null,
    } satisfies AddTransactionDialogData,
  });
  await TestBed.inject(ApplicationRef).whenStable();
  TestBed.tick();

  return document.querySelector('mat-bottom-sheet-container') as HTMLElement;
}

function aTransaction(): TransactionFormData {
  return {
    name: 'Courses',
    amount: 25,
    kind: 'expense',
    checkedAt: null,
  };
}

const EXITS = ['the cross', 'cancel', 'Escape', 'a click outside'] as const;

describe('AddTransactionDialog', () => {
  beforeEach(() => TestBed.resetTestingModule());
  afterEach(() => vi.restoreAllMocks());

  // Le titre vit dans la coque, la nature dans le formulaire : c'est la seule
  // liaison qui traverse les deux composants, donc la seule qui peut casser
  // sans qu'aucun des deux ne cesse de compiler.
  it.each(FRAMES)(
    'should complete its title with the chosen nature in a %s',
    async (frame) => {
      const { fixture, form, host } = await configure(frame);
      const title = () => host.querySelector('h2')?.textContent?.trim();

      expect(title()).toBe('Noter une dépense');

      form['model'].update((model) => ({ ...model, kind: 'income' as const }));
      fixture.detectChanges();

      expect(title()).toBe('Noter un revenu');
    },
  );

  // Le nom que les lecteurs d'écran annoncent à l'ouverture. Il vit sur un
  // conteneur que Material fabrique, hors du template : si la désignation
  // manquait sa cible, la feuille s'annoncerait sans nom sans que rien ne
  // casse. On vérifie donc où pointe la référence, pas qu'elle existe.
  it('should be named after its own heading', async () => {
    const container = await openThroughMaterial();

    const titleId = container.getAttribute('aria-labelledby') ?? '';

    expect(document.getElementById(titleId)?.textContent?.trim()).toBe(
      'Noter une dépense',
    );
  });

  describe.each(FRAMES)('closing the %s', (frame) => {
    it.each(EXITS)(
      'should go without a question by %s while nothing is typed',
      async (exit) => {
        const { fixture, exits, close, askDiscard } = await configure(frame);

        exits[exit]();
        await fixture.whenStable();

        expect(askDiscard).not.toHaveBeenCalled();
        expect(close).toHaveBeenCalledOnce();
      },
    );

    it.each(EXITS)(
      'should keep a typed transaction when the user declines to discard it after %s',
      async (exit) => {
        const { fixture, exits, close, askDiscard, form } = await configure(
          frame,
          false,
        );
        form['model'].update((model) => ({ ...model, name: 'Courses' }));

        exits[exit]();
        await fixture.whenStable();

        expect(askDiscard).toHaveBeenCalledOnce();
        expect(close).not.toHaveBeenCalled();
      },
    );
  });

  // Une écriture partie ne s'annule pas en fermant la feuille : elle atterrit
  // quand même. Fermer là aurait donc fait croire à un renoncement, puis rendu
  // le montant enregistré. Les quatre sorties passent par `close()`.
  it('should refuse to close while the write is still out', async () => {
    const { component, close, askDiscard, persist, form } = await configure();
    form['model'].update((model) => ({ ...model, name: 'Courses' }));
    persist.mockReturnValue(new Promise<string | null>(() => undefined));

    void component['onCreated'](aTransaction());
    await component['close']();

    expect(askDiscard).not.toHaveBeenCalled();
    expect(close).not.toHaveBeenCalled();
  });

  it('should discard a typed transaction once the user confirms', async () => {
    const { component, close, form } = await configure();
    form['model'].update((model) => ({ ...model, name: 'Courses' }));

    await component['close']();

    expect(close).toHaveBeenCalledOnce();
  });

  it.each(FRAMES)(
    'should delegate submission to the form in a %s',
    async (frame) => {
      const submitSpy = vi
        .spyOn(AddTransactionForm.prototype, 'submit')
        .mockResolvedValue();
      const { host } = await configure(frame);

      host
        .querySelector<HTMLElement>(
          'pulpe-loading-button[testId="transaction-submit-button"]',
        )
        ?.click();

      expect(submitSpy).toHaveBeenCalledOnce();
    },
  );

  it('should close once the write is accepted', async () => {
    const { component, close, persist } = await configure();

    await component['onCreated'](aTransaction());

    expect(persist).toHaveBeenCalledWith(aTransaction());
    expect(close).toHaveBeenCalledOnce();
  });

  // The sheet holds the only copy of the amount, the label, the tags and the
  // savings source. Dismissing first and writing afterwards meant an expired
  // session or a 500 cost the whole entry and returned a toast — while the
  // same fields get a confirmation dialog before a stray click may drop them.
  it.each(FRAMES)(
    'should keep what was typed in the %s when the write is refused',
    async (frame) => {
      const { component, close, persist, fixture, host } =
        await configure(frame);
      persist.mockResolvedValue('Impossible d’enregistrer');

      await component['onCreated'](aTransaction());
      fixture.detectChanges();

      expect(close).not.toHaveBeenCalled();
      expect(
        host.querySelector('[data-testid="transaction-refusal"]')?.textContent,
      ).toContain('Impossible d’enregistrer');
    },
  );
});
