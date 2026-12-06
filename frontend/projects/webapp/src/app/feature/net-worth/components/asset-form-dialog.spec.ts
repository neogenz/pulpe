import {
  LOCALE_ID,
  provideZonelessChangeDetection,
  signal,
} from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import {
  MAT_DIALOG_DATA,
  MatDialog,
  MatDialogRef,
  MatDialogState,
} from '@angular/material/dialog';
import { NEVER, of, Subject, throwError } from 'rxjs';
import { AssetApi } from '@core/asset/asset-api';
import { createMockDataCache } from '@core/testing';
import {
  buildAsset,
  CARTE_PRO,
  CHANTIER_DUPONT,
  CHANTIER_PORTE,
  COMPTE_COMMUN,
  COMPTE_COURANT,
  COMPTE_PRO,
  REVOLUT,
  TRANSFER_ASSETS,
  netWorthResponse,
} from '@app/testing/net-worth-fixtures';
import { provideTranslocoForTest } from '@app/testing/transloco-testing';
import { PostHogService } from '@core/analytics/posthog';
import { STORAGE_KEYS, StorageService } from '@core/storage';
import { UserSettingsStore } from '@core/user-settings';
import type { Asset, AssetCategory } from 'pulpe-shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AssetFormDialog, type AssetFormDialogData } from './asset-form-dialog';
import { SeparatedGuideDialog } from './separated-guide-dialog';

const CHECKING = '11111111-1111-4111-8111-111111111111';

const categories: AssetCategory[] = [
  { id: CHECKING, name: 'Comptes', total: 0 },
];

const asset: Asset = {
  id: '22222222-2222-4222-8222-222222222222',
  categoryId: CHECKING,
  name: 'UBS',
  currency: 'EUR',
  direction: 'own',
  inPulpe: true,
  separatedFromBudget: false,
  archivedAt: null,
  recordedValue: 1000,
  latestValue: 1000,
  latestRecordedAt: '2026-11-03T10:00:00.000Z',
  convertedValue: 950,
  suggestion: null,
};

describe('AssetFormDialog', () => {
  let dialogState = MatDialogState.OPEN;
  const close = vi.fn(() => {
    dialogState = MatDialogState.CLOSED;
  });
  const saveRequest = vi.fn();
  const budgetImpact$ = vi.fn();
  const openDialog = vi.fn();

  function render(
    data: Omit<AssetFormDialogData, 'save'>,
    defaultAccountId: string | null = null,
    netWorthEnabled = true,
    worth: Asset[] = TRANSFER_ASSETS,
  ): ComponentFixture<AssetFormDialog> {
    TestBed.configureTestingModule({
      imports: [AssetFormDialog],
      providers: [
        provideZonelessChangeDetection(),
        ...provideTranslocoForTest(),
        { provide: LOCALE_ID, useValue: 'fr-FR' },
        {
          provide: MatDialogRef,
          useValue: { close, getState: () => dialogState },
        },
        {
          provide: AssetApi,
          useValue: {
            budgetImpact$,
            cache: createMockDataCache(),
            getNetWorth$: vi.fn().mockReturnValue(of(netWorthResponse(worth))),
          },
        },
        { provide: MAT_DIALOG_DATA, useValue: { ...data, save: saveRequest } },
        {
          provide: PostHogService,
          useValue: {
            isFeatureEnabled: vi.fn().mockReturnValue(netWorthEnabled),
          },
        },
        {
          provide: UserSettingsStore,
          useValue: {
            currency: signal('CHF' as const),
            defaultAccountId: signal(defaultAccountId),
          },
        },
      ],
    });
    // The component's own MatDialogModule would otherwise provide the real one.
    TestBed.overrideProvider(MatDialog, { useValue: { open: openDialog } });
    const fixture = TestBed.createComponent(AssetFormDialog);
    fixture.detectChanges();
    return fixture;
  }

  const byTestId = (fixture: ComponentFixture<AssetFormDialog>, id: string) =>
    fixture.nativeElement.querySelector(`[data-testid="${id}"]`) as HTMLElement;

  function type(
    fixture: ComponentFixture<AssetFormDialog>,
    id: string,
    text: string,
  ): void {
    const input = byTestId(fixture, id) as HTMLInputElement;
    input.value = text;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
  }

  async function pickCategory(
    fixture: ComponentFixture<AssetFormDialog>,
    label: string,
  ): Promise<void> {
    byTestId(fixture, 'asset-category-select')
      .querySelector<HTMLElement>('.mat-mdc-select-trigger')!
      .click();
    fixture.detectChanges();
    const option = [
      ...document.querySelectorAll<HTMLElement>('mat-option'),
    ].find((element) => element.textContent?.includes(label));
    option!.click();
    fixture.detectChanges();
    await fixture.whenStable();
  }

  const submitButton = (fixture: ComponentFixture<AssetFormDialog>) =>
    byTestId(fixture, 'asset-submit-button') as HTMLButtonElement;
  // `disabledInteractive` shows the state through aria, not the native attribute.
  const isDisabled = (button: HTMLElement) =>
    button.getAttribute('aria-disabled') === 'true';

  beforeEach(() => {
    TestBed.resetTestingModule();
    // The guide opens by itself once per device: the other cases start with it seen.
    localStorage.setItem(
      STORAGE_KEYS.SEPARATED_GUIDE_SEEN,
      JSON.stringify({ version: 1, data: true, updatedAt: '2026-12-02' }),
    );
    close.mockClear();
    dialogState = MatDialogState.OPEN;
    saveRequest.mockReset().mockResolvedValue(true);
    budgetImpact$.mockReset();
    openDialog.mockReset();
  });

  const optionLabels = (fixture: ComponentFixture<AssetFormDialog>) => {
    byTestId(fixture, 'asset-category-select')
      .querySelector<HTMLElement>('.mat-mdc-select-trigger')!
      .click();
    fixture.detectChanges();
    const labels = [
      ...document.querySelectorAll<HTMLElement>('mat-option'),
    ].map((element) => element.textContent?.trim() ?? '');
    document.body.click();
    return labels;
  };

  it('creates an asset in the Type preselected for what I own', () => {
    const fixture = render({ categories, assets: [asset] });
    expect(isDisabled(submitButton(fixture))).toBe(true);

    type(fixture, 'asset-name-input', 'Compte courant');
    type(fixture, 'asset-value-input', '1250.5');
    expect(isDisabled(submitButton(fixture))).toBe(false);

    submitButton(fixture).click();

    expect(saveRequest).toHaveBeenCalledWith({
      asset: {
        name: 'Compte courant',
        currency: 'CHF',
        direction: 'own',
        inPulpe: false,
        separatedFromBudget: false,
        value: 1250.5,
      },
      category: { id: CHECKING },
    });
  });

  it('preselects « Comptes » as a suggestion when nothing exists yet', () => {
    const fixture = render({ categories: [], assets: [] });
    type(fixture, 'asset-name-input', 'Compte courant');
    type(fixture, 'asset-value-input', '10');
    submitButton(fixture).click();

    expect(saveRequest).toHaveBeenCalledWith(
      expect.objectContaining({ category: { name: 'Comptes' } }),
    );
  });

  it('lists used Types once, then the unused suggestions, then « Autre type… »', () => {
    const fixture = render({ categories, assets: [asset] });

    expect(optionLabels(fixture)).toEqual([
      'Comptes',
      'Épargne',
      'Placements',
      'Cash',
      'Objets de valeur',
      'Biens',
      'Autre type…',
    ]);
  });

  it('switches to the debt suggestions, preselects the first and hides the overdraft box', () => {
    const fixture = render({ categories, assets: [asset] });
    expect(byTestId(fixture, 'asset-overdraft-checkbox')).not.toBeNull();

    byTestId(fixture, 'asset-direction-toggle')
      .querySelectorAll<HTMLElement>('button')[1]
      .click();
    fixture.detectChanges();

    expect(optionLabels(fixture)).toEqual([
      'Crédit',
      'Hypothèque',
      'Leasing',
      'Carte de crédit',
      'Autre type…',
    ]);
    expect(byTestId(fixture, 'asset-overdraft-checkbox')).toBeNull();
    type(fixture, 'asset-name-input', 'Prêt auto');
    type(fixture, 'asset-value-input', '8000');
    submitButton(fixture).click();
    expect(saveRequest).toHaveBeenCalledWith(
      expect.objectContaining({ category: { name: 'Crédit' } }),
    );
  });

  it('asks for a name after « Autre type… » and saves it as the Type', async () => {
    const fixture = render({ categories, assets: [asset] });
    type(fixture, 'asset-name-input', 'Bitcoin');
    type(fixture, 'asset-value-input', '500');
    await pickCategory(fixture, 'Autre type…');
    expect(isDisabled(submitButton(fixture))).toBe(true);

    // Left empty, the field says why saving is off; typing is capped at what
    // the API accepts, so no name can be refused for its length.
    const typeName = byTestId(
      fixture,
      'asset-type-name-input',
    ) as HTMLInputElement;
    typeName.dispatchEvent(new Event('blur'));
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Donne-lui un nom');
    expect(typeName.maxLength).toBe(30);
    expect(
      (byTestId(fixture, 'asset-name-input') as HTMLInputElement).maxLength,
    ).toBe(100);

    type(fixture, 'asset-type-name-input', 'Crypto');
    submitButton(fixture).click();

    expect(saveRequest).toHaveBeenCalledWith(
      expect.objectContaining({ category: { name: 'Crypto' } }),
    );
  });

  it('refuses a negative value', () => {
    const fixture = render({ categories, assets: [asset] });
    type(fixture, 'asset-name-input', 'Compte courant');
    type(fixture, 'asset-value-input', '-10');

    expect(isDisabled(submitButton(fixture))).toBe(true);
  });

  describe('editing', () => {
    const value = (fixture: ComponentFixture<AssetFormDialog>) =>
      (byTestId(fixture, 'asset-value-input') as HTMLInputElement).value;

    it('starts from the current value and sends only a changed value', async () => {
      const fixture = render({ categories, assets: [asset], asset });
      await fixture.whenStable();
      expect(value(fixture)).toBe('1000');
      expect(fixture.nativeElement.textContent).toContain('Ta dernière saisie');

      type(fixture, 'asset-value-input', '1400');
      submitButton(fixture).click();

      expect(saveRequest).toHaveBeenCalledWith({ value: 1400 });
    });

    it('starts from the up-to-date value and recalls my last entry', async () => {
      const livret: Asset = {
        ...asset,
        name: 'Livret',
        currency: 'CHF',
        recordedValue: 10_000,
        latestValue: 10_500,
        latestRecordedAt: `${new Date().getFullYear()}-11-03T10:00:00.000Z`,
      };
      const fixture = render({ categories, assets: [livret], asset: livret });
      await fixture.whenStable();

      expect(value(fixture)).toBe('10500');
      expect(fixture.nativeElement.textContent).toContain(
        'Ta dernière saisie : 10’000.00 CHF, le 3\u00a0novembre',
      );

      submitButton(fixture).click();
      expect(close).toHaveBeenCalledWith();
    });

    it('CA6: warns before saving that the default account will be dropped', () => {
      const revolut = { ...asset, name: 'Revolut' };
      const fixture = render(
        { categories, assets: [revolut], asset: revolut },
        revolut.id,
      );
      expect(byTestId(fixture, 'asset-default-lost-hint')).toBeNull();

      byTestId(fixture, 'asset-counted-in-budget-toggle')
        .querySelector<HTMLElement>('button')!
        .click();
      fixture.detectChanges();

      expect(
        byTestId(fixture, 'asset-default-lost-hint').textContent?.trim(),
      ).toBe('Revolut ne sera plus ton compte par défaut');
    });

    it('CA6: says nothing about the default when the account is not the default', () => {
      const fixture = render({ categories, assets: [asset], asset });
      byTestId(fixture, 'asset-counted-in-budget-toggle')
        .querySelector<HTMLElement>('button')!
        .click();
      fixture.detectChanges();

      expect(byTestId(fixture, 'asset-default-lost-hint')).toBeNull();
    });

    describe('announcement before changing the side', () => {
      const impact = {
        movementCount: 3,
        firstMonth: { month: 10, year: 2026 },
        lastMonth: { month: 11, year: 2026 },
        currentMonth: { month: 11, year: 2026 },
        available: { before: 11000, after: 6000 },
      };
      const answerWith = (confirmed: boolean) =>
        openDialog.mockReturnValue({ afterClosed: () => of(confirmed) });
      const toggle = (fixture: ComponentFixture<AssetFormDialog>) => {
        byTestId(fixture, 'asset-counted-in-budget-toggle')
          .querySelector<HTMLElement>('button')!
          .click();
        fixture.detectChanges();
      };
      const save = async (fixture: ComponentFixture<AssetFormDialog>) => {
        submitButton(fixture).click();
        await fixture.whenStable();
        fixture.detectChanges();
      };
      const announced = () => openDialog.mock.calls[0][1].data;

      it('CA1: announces the server figures before saving, and cancelling keeps the form open', async () => {
        budgetImpact$.mockReturnValue(of({ success: true, data: impact }));
        answerWith(false);
        const fixture = render({ categories, assets: [asset], asset });
        toggle(fixture);
        await save(fixture);

        expect(budgetImpact$).toHaveBeenCalledWith(asset.id, true);
        expect(announced().title).toBe('Séparer UBS du budget ?');
        expect(announced().message).toBe(
          "3 mouvements d'octobre à novembre quittent ton budget. Ton disponible de novembre passe de 11’000 à 6’000.",
        );
        expect(close).not.toHaveBeenCalled();
      });

      it.each([
        [
          '« Annuler »',
          (f: ComponentFixture<AssetFormDialog>) =>
            byTestId(f, 'asset-cancel-button').click(),
        ],
        [
          'Escape or a backdrop click',
          () => {
            dialogState = MatDialogState.CLOSED;
          },
        ],
      ])(
        'opens no announcement when %s closed the form during the read',
        async (_name, dismiss) => {
          const read = new Subject<unknown>();
          budgetImpact$.mockReturnValue(read);
          const fixture = render({ categories, assets: [asset], asset });
          toggle(fixture);
          submitButton(fixture).click();
          dismiss(fixture);
          read.next({ success: true, data: impact });
          read.complete();
          await fixture.whenStable();

          expect(openDialog).not.toHaveBeenCalled();
        },
      );

      it('CA2: confirming closes the form with the change', async () => {
        budgetImpact$.mockReturnValue(of({ success: true, data: impact }));
        answerWith(true);
        const fixture = render({ categories, assets: [asset], asset });
        toggle(fixture);
        await save(fixture);

        expect(saveRequest).toHaveBeenCalledWith({
          updates: { separatedFromBudget: true },
        });
      });

      it('CA4: putting the account back announces the return', async () => {
        budgetImpact$.mockReturnValue(
          of({
            success: true,
            data: { ...impact, available: { before: 6000, after: 11000 } },
          }),
        );
        answerWith(true);
        const separated = { ...asset, separatedFromBudget: true };
        const fixture = render({
          categories,
          assets: [separated],
          asset: separated,
        });
        toggle(fixture);
        await save(fixture);

        expect(budgetImpact$).toHaveBeenCalledWith(asset.id, false);
        expect(announced().title).toBe('Remettre UBS dans le budget ?');
        expect(announced().message).toBe(
          "3 mouvements d'octobre à novembre reviennent dans ton budget. Ton disponible de novembre passe de 6’000 à 11’000.",
        );
      });

      it('CA5: adds the default-account sentence for the default account', async () => {
        budgetImpact$.mockReturnValue(of({ success: true, data: impact }));
        answerWith(true);
        const fixture = render(
          { categories, assets: [asset], asset },
          asset.id,
        );
        toggle(fixture);
        await save(fixture);

        expect(announced().message).toContain(
          'UBS ne sera plus ton compte par défaut.',
        );
      });

      it('CA8: saves at once, without announcement, when no movement changes side', async () => {
        budgetImpact$.mockReturnValue(
          of({
            success: true,
            data: {
              ...impact,
              movementCount: 0,
              firstMonth: null,
              lastMonth: null,
              available: null,
            },
          }),
        );
        const fixture = render({ categories, assets: [asset], asset });
        toggle(fixture);
        await save(fixture);

        expect(openDialog).not.toHaveBeenCalled();
        expect(saveRequest).toHaveBeenCalledWith({
          updates: { separatedFromBudget: true },
        });
      });

      it('asks nothing when the side does not change', async () => {
        const fixture = render({ categories, assets: [asset], asset });
        type(fixture, 'asset-name-input', 'UBS Pro');
        await save(fixture);

        expect(budgetImpact$).not.toHaveBeenCalled();
        expect(saveRequest).toHaveBeenCalledWith({
          updates: { name: 'UBS Pro' },
        });
      });

      it('shows an error and saves nothing when the dry run fails', async () => {
        budgetImpact$.mockReturnValue(throwError(() => new Error('boom')));
        const fixture = render({ categories, assets: [asset], asset });
        toggle(fixture);
        await save(fixture);

        expect(byTestId(fixture, 'asset-impact-error').textContent).toContain(
          'Impossible de calculer',
        );
        expect(openDialog).not.toHaveBeenCalled();
        expect(close).not.toHaveBeenCalled();
      });
    });

    it('sends only a changed name', () => {
      const fixture = render({ categories, assets: [asset], asset });
      type(fixture, 'asset-name-input', 'UBS Pro');
      submitButton(fixture).click();

      expect(saveRequest).toHaveBeenCalledWith({
        updates: { name: 'UBS Pro' },
      });
    });

    it('stays open with what was typed when the save is refused, and closes once it succeeds', async () => {
      saveRequest.mockResolvedValueOnce(false);
      const fixture = render({ categories, assets: [asset], asset });
      type(fixture, 'asset-name-input', 'UBS Pro');

      submitButton(fixture).click();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(close).not.toHaveBeenCalled();
      expect(
        (byTestId(fixture, 'asset-name-input') as HTMLInputElement).value,
      ).toBe('UBS Pro');

      submitButton(fixture).click();
      await fixture.whenStable();

      expect(saveRequest).toHaveBeenCalledTimes(2);
      expect(close).toHaveBeenCalledWith(true);
    });

    it('shows « Enregistrer » disabled while the save is pending', async () => {
      let answer!: (isSaved: boolean) => void;
      saveRequest.mockReturnValueOnce(
        new Promise((resolve) => (answer = resolve)),
      );
      const fixture = render({ categories, assets: [asset], asset });
      type(fixture, 'asset-name-input', 'UBS Pro');

      submitButton(fixture).click();
      fixture.detectChanges();

      expect(isDisabled(submitButton(fixture))).toBe(true);
      answer(true);
      await fixture.whenStable();
    });

    it('cannot be left while the save is pending, and can again once it is refused', async () => {
      let answer!: (isSaved: boolean) => void;
      saveRequest.mockReturnValueOnce(
        new Promise((resolve) => (answer = resolve)),
      );
      const fixture = render({
        categories,
        assets: [asset],
        asset,
        isFullScreen: true,
      });
      const dialogRef = TestBed.inject(MatDialogRef);
      type(fixture, 'asset-name-input', 'UBS Pro');

      submitButton(fixture).click();
      fixture.detectChanges();
      byTestId(fixture, 'asset-cancel-button').click();
      byTestId(fixture, 'asset-close-button').click();
      // Back to the stored name: an untouched submit must not close either.
      type(fixture, 'asset-name-input', asset.name);
      submitButton(fixture).click();

      expect(close).not.toHaveBeenCalled();
      expect(dialogRef.disableClose).toBe(true);
      expect(isDisabled(byTestId(fixture, 'asset-cancel-button'))).toBe(true);
      expect(isDisabled(byTestId(fixture, 'asset-close-button'))).toBe(true);

      answer(false);
      await fixture.whenStable();
      fixture.detectChanges();

      expect(dialogRef.disableClose).toBe(false);
      byTestId(fixture, 'asset-cancel-button').click();
      expect(close).toHaveBeenCalledOnce();
    });

    it('saves once when « Enregistrer » is pressed again as the sheet closes', async () => {
      const fixture = render({ categories, assets: [asset], asset });
      type(fixture, 'asset-name-input', 'UBS Pro');

      submitButton(fixture).click();
      await fixture.whenStable();
      submitButton(fixture).click();
      await fixture.whenStable();

      expect(saveRequest).toHaveBeenCalledOnce();
    });

    it('closes without a request when nothing changed', () => {
      const fixture = render({ categories, assets: [asset], asset });
      submitButton(fixture).click();

      expect(close).toHaveBeenCalledWith();
    });

    it('shows the magnitude of an overdrawn account with the box ticked, and my signed entry', async () => {
      const overdrawn = {
        ...asset,
        recordedValue: -250,
        latestValue: -250,
        latestRecordedAt: '2020-11-03T10:00:00.000Z',
      };
      const fixture = render({
        categories,
        assets: [overdrawn],
        asset: overdrawn,
      });
      await fixture.whenStable();

      expect(value(fixture)).toBe('250');
      expect(
        byTestId(fixture, 'asset-overdraft-checkbox').querySelector('input')!
          .checked,
      ).toBe(true);
      const hint = fixture.nativeElement
        .querySelector('mat-hint')
        .textContent.replace(/\s+/g, ' ');
      expect(hint).toContain(
        'Ta dernière saisie : −250,00 €, le 3 novembre 2020',
      );
    });

    it('recalls a positive entry without a sign once checked lines overdrew the account', async () => {
      // Livret entered at 400, then 1 000 of expenses checked: −600 today.
      const livret: Asset = {
        ...asset,
        currency: 'CHF',
        recordedValue: 400,
        latestValue: -600,
        latestRecordedAt: `${new Date().getFullYear()}-11-03T10:00:00.000Z`,
      };
      const fixture = render({ categories, assets: [livret], asset: livret });
      await fixture.whenStable();

      expect(value(fixture)).toBe('600');
      expect(
        byTestId(fixture, 'asset-overdraft-checkbox').querySelector('input')!
          .checked,
      ).toBe(true);
      expect(
        fixture.nativeElement.querySelector('mat-hint').textContent,
      ).toContain('Ta dernière saisie : 400.00 CHF, le 3\u00a0novembre');
    });
  });

  describe('separated guide (PUL-394)', () => {
    const TOGGLE = 'asset-counted-in-budget-toggle';
    const flip = (fixture: ComponentFixture<AssetFormDialog>) => {
      byTestId(fixture, TOGGLE).querySelector<HTMLElement>('button')!.click();
      fixture.detectChanges();
    };
    const isSeen = () =>
      TestBed.inject(StorageService).get<boolean>(
        STORAGE_KEYS.SEPARATED_GUIDE_SEEN,
      );
    const guideOpenings = () =>
      openDialog.mock.calls.filter(([view]) => view === SeparatedGuideDialog);

    beforeEach(() => {
      localStorage.clear();
      openDialog.mockReturnValue({ afterClosed: () => of(undefined) });
    });

    it.each([
      ['editing', { categories, assets: [asset], asset }],
      ['creating', { categories, assets: [] }],
    ] as const)(
      'CA1: opens over the form once when the toggle goes to « non » (%s), before anything is saved',
      (_label, data) => {
        const fixture = render({ ...data, assets: [...data.assets] });

        flip(fixture);

        expect(guideOpenings()).toHaveLength(1);
        const [, config] = guideOpenings()[0];
        expect(config.data).toEqual({ source: 'auto' });
        expect(config.ariaLabelledBy).toBe('separated-guide-title');
        expect(config.width).toBe('560px');
        expect(close).not.toHaveBeenCalled();
      },
    );

    it('CA1: takes the form size on a phone', () => {
      const fixture = render({
        categories,
        assets: [asset],
        asset,
        isFullScreen: true,
      });

      flip(fixture);

      expect(guideOpenings()[0][1].panelClass).toBe('full-screen-dialog');
    });

    it('marks the guide seen as it opens, not when it closes', () => {
      openDialog.mockReturnValue({ afterClosed: () => NEVER });
      const fixture = render({ categories, assets: [asset], asset });
      expect(isSeen()).toBeNull();

      flip(fixture);

      expect(isSeen()).toBe(true);
    });

    it('CA5: gives the form back as it was left, on « non », with nothing saved', () => {
      const fixture = render({ categories, assets: [asset], asset });

      flip(fixture);
      fixture.detectChanges();

      expect(
        byTestId(fixture, TOGGLE)
          .querySelector('button')!
          .getAttribute('aria-checked'),
      ).toBe('false');
      expect(byTestId(fixture, 'asset-separated-hint')).not.toBeNull();
      expect(close).not.toHaveBeenCalled();
    });

    it('CA6: does not open by itself once seen on this device', () => {
      localStorage.setItem(
        STORAGE_KEYS.SEPARATED_GUIDE_SEEN,
        JSON.stringify({ version: 1, data: true, updatedAt: '2026-12-02' }),
      );
      const fixture = render({ categories, assets: [asset], asset });

      flip(fixture);

      expect(guideOpenings()).toHaveLength(0);
    });

    it('CA6: does not open again on « oui » then « non » once seen', () => {
      const fixture = render({ categories, assets: [asset], asset });

      flip(fixture);
      flip(fixture);
      flip(fixture);

      expect(guideOpenings()).toHaveLength(1);
    });

    it('does not open by itself when the account is already separate, nor when going back to « oui »', () => {
      const fixture = render({
        categories,
        assets: [asset],
        asset: { ...asset, separatedFromBudget: true },
      });
      expect(guideOpenings()).toHaveLength(0);

      flip(fixture);

      expect(guideOpenings()).toHaveLength(0);
    });

    it.each([
      ['« oui »', false],
      ['« non »', true],
    ])(
      'CA6: « Comment ça marche ? » opens it on %s with the help source',
      (_label, separated) => {
        const fixture = render({
          categories,
          assets: [asset],
          asset: { ...asset, separatedFromBudget: separated },
        });
        localStorage.setItem(
          STORAGE_KEYS.SEPARATED_GUIDE_SEEN,
          JSON.stringify({ version: 1, data: true, updatedAt: '2026-12-02' }),
        );

        byTestId(fixture, 'separated-guide-link').click();

        expect(guideOpenings()).toHaveLength(1);
        expect(guideOpenings()[0][1].data).toEqual({ source: 'help' });
        expect(isSeen()).toBe(true);
      },
    );

    it('opens a single guide when the link is pressed twice', () => {
      openDialog.mockReturnValue({ afterClosed: () => NEVER });
      const fixture = render({ categories, assets: [asset], asset });

      byTestId(fixture, 'separated-guide-link').click();
      byTestId(fixture, 'separated-guide-link').click();

      expect(guideOpenings()).toHaveLength(1);
    });

    it('shows neither the toggle nor the link when the feature is off', () => {
      const fixture = render(
        { categories, assets: [asset], asset },
        null,
        false,
      );

      expect(byTestId(fixture, TOGGLE)).toBeNull();
      expect(byTestId(fixture, 'separated-guide-link')).toBeNull();
    });
  });

  describe('funded creation (PUL-393)', () => {
    const settle = () => new Promise((resolve) => setTimeout(resolve, 50));
    const budgetAccounts = [COMPTE_COURANT, ...TRANSFER_ASSETS.slice(1)];

    async function openFundedForm(
      overrides: { separated?: boolean; value?: string } = {},
    ): Promise<ComponentFixture<AssetFormDialog>> {
      const fixture = render({ categories, assets: budgetAccounts });
      type(fixture, 'asset-name-input', 'Chantier Martin');
      type(fixture, 'asset-value-input', overrides.value ?? '3000');
      if (overrides.separated !== false) {
        byTestId(fixture, 'asset-counted-in-budget-toggle')
          .querySelector<HTMLElement>('button')!
          .click();
      }
      fixture.detectChanges();
      await settle();
      fixture.detectChanges();
      return fixture;
    }

    async function pickSource(
      fixture: ComponentFixture<AssetFormDialog>,
      id: string,
    ): Promise<void> {
      byTestId(fixture, 'asset-funded-from-select')
        .querySelector<HTMLElement>('.mat-mdc-select-trigger')!
        .click();
      fixture.detectChanges();
      await settle();
      document
        .querySelector<HTMLElement>(
          `[data-testid="asset-funded-from-option-${id}"]`,
        )!
        .click();
      fixture.detectChanges();
      await settle();
      fixture.detectChanges();
    }

    it('CA11: asks where the money is, on « Non », then announces the account and sends it', async () => {
      const fixture = await openFundedForm();
      const select = byTestId(fixture, 'asset-funded-from-select');

      expect(select).not.toBeNull();
      expect(select.textContent).toContain('Non');
      expect(byTestId(fixture, 'asset-funded-from-sentence')).toBeNull();

      await pickSource(fixture, COMPTE_COURANT.id);

      expect(
        byTestId(fixture, 'asset-funded-from-sentence').textContent?.replace(
          /[\s\u202f\u00a0]+/g,
          ' ',
        ),
      ).toContain('Compte courant passera de 5’000 à 2’000');
      byTestId(fixture, 'asset-funded-from-budget-no')
        .querySelector<HTMLElement>('input')!
        .click();
      fixture.detectChanges();
      submitButton(fixture).click();
      expect(saveRequest.mock.calls[0][0].asset.fundedFromAssetId).toBe(
        COMPTE_COURANT.id,
      );
    });

    it('CA12: « Non » sends no source', async () => {
      const fixture = await openFundedForm();

      submitButton(fixture).click();

      expect(saveRequest.mock.calls[0][0].asset).not.toHaveProperty(
        'fundedFromAssetId',
      );
    });

    it.each([
      ['an account counted in the budget', { separated: false }],
      ['a value of 0', { value: '0' }],
    ])('CA13: does not ask for %s', async (_label, overrides) => {
      const fixture = await openFundedForm(overrides);

      expect(byTestId(fixture, 'asset-funded-from-select')).toBeNull();
    });

    it('CA13: does not ask for a debt', async () => {
      const fixture = await openFundedForm();
      byTestId(fixture, 'asset-direction-toggle')
        .querySelectorAll<HTMLElement>('button')[1]
        .click();
      fixture.detectChanges();
      await settle();
      fixture.detectChanges();

      expect(byTestId(fixture, 'asset-funded-from-select')).toBeNull();
    });

    it('CA13: does not ask when editing', async () => {
      const fixture = render({
        categories,
        assets: budgetAccounts,
        asset: {
          ...asset,
          currency: 'CHF',
          separatedFromBudget: true,
          latestValue: 3000,
        },
      });
      await settle();
      fixture.detectChanges();

      expect(byTestId(fixture, 'asset-funded-from-select')).toBeNull();
    });

    it.each([
      [
        'back in the budget',
        (f: ComponentFixture<AssetFormDialog>) =>
          byTestId(f, 'asset-counted-in-budget-toggle')
            .querySelector<HTMLElement>('button')!
            .click(),
      ],
      [
        'in EUR',
        (f: ComponentFixture<AssetFormDialog>) =>
          f.componentInstance['setCurrency']('EUR'),
      ],
      [
        'overdrawn',
        (f: ComponentFixture<AssetFormDialog>) =>
          byTestId(f, 'asset-overdraft-checkbox')
            .querySelector<HTMLElement>('input')!
            .click(),
      ],
    ])(
      'CA13: drops the sentence once the account is %s after the choice',
      async (_label, change) => {
        const fixture = await openFundedForm();
        await pickSource(fixture, COMPTE_COURANT.id);
        expect(byTestId(fixture, 'asset-funded-from-sentence')).not.toBeNull();

        change(fixture);
        fixture.detectChanges();
        await settle();
        fixture.detectChanges();

        expect(byTestId(fixture, 'asset-funded-from-sentence')).toBeNull();
      },
    );

    it('CA13: sends nothing once the value went back to 0 after the choice', async () => {
      const fixture = await openFundedForm();
      await pickSource(fixture, COMPTE_COURANT.id);
      type(fixture, 'asset-value-input', '0');

      submitButton(fixture).click();

      expect(saveRequest.mock.calls[0][0].asset).not.toHaveProperty(
        'fundedFromAssetId',
      );
    });

    describe('« Son argent est sur » and « Cet argent compte-t-il déjà dans ton budget ? » (PUL-393)', () => {
      const squash = (text: string | null | undefined) =>
        (text ?? '').replace(/[\s\u202f\u00a0]+/g, ' ').trim();
      const LIVRET_EUR = buildAsset({
        id: '00000000-0000-4000-8000-000000000b07',
        name: 'Livret EUR',
        currency: 'EUR',
      });
      const radio = (
        fixture: ComponentFixture<AssetFormDialog>,
        answer: 'yes' | 'no',
      ) => byTestId(fixture, `asset-funded-from-budget-${answer}`);
      const isChecked = (
        fixture: ComponentFixture<AssetFormDialog>,
        answer: 'yes' | 'no',
      ) =>
        radio(fixture, answer).querySelector<HTMLInputElement>('input')!
          .checked;
      const answer = async (
        fixture: ComponentFixture<AssetFormDialog>,
        which: 'yes' | 'no',
      ) => {
        radio(fixture, which).querySelector<HTMLElement>('input')!.click();
        fixture.detectChanges();
        await settle();
        fixture.detectChanges();
      };
      const pickOption = async (
        fixture: ComponentFixture<AssetFormDialog>,
        select: string,
        optionTestId: string,
      ) => {
        byTestId(fixture, select)
          .querySelector<HTMLElement>('.mat-mdc-select-trigger')!
          .click();
        fixture.detectChanges();
        await settle();
        document
          .querySelector<HTMLElement>(`[data-testid="${optionTestId}"]`)!
          .click();
        fixture.detectChanges();
        await settle();
        fixture.detectChanges();
      };
      const sent = () => saveRequest.mock.calls[0][0].asset;

      it('asks nothing without a source', async () => {
        const fixture = await openFundedForm();

        expect(byTestId(fixture, 'asset-funded-from-budget')).toBeNull();
      });

      it('shows both answers unchecked, each with its effect, and holds « Ajouter » back', async () => {
        const fixture = await openFundedForm();
        await pickSource(fixture, COMPTE_COURANT.id);

        expect(squash(fixture.nativeElement.textContent)).toContain(
          'Cet argent compte-t-il déjà dans ton budget ?',
        );
        expect(squash(radio(fixture, 'yes').textContent)).toContain(
          'Je le note en Dépense ce mois-ci : ton disponible baisse de 3’000.',
        );
        expect(squash(radio(fixture, 'no').textContent)).toContain(
          'Ton disponible ne bouge pas',
        );
        expect(isChecked(fixture, 'yes')).toBe(false);
        expect(isChecked(fixture, 'no')).toBe(false);
        expect(isDisabled(submitButton(fixture))).toBe(true);
      });

      it('follows the amount in the sentence of « Oui »', async () => {
        const fixture = await openFundedForm();
        await pickSource(fixture, COMPTE_COURANT.id);
        type(fixture, 'asset-value-input', '3500');

        expect(squash(radio(fixture, 'yes').textContent)).toContain(
          'baisse de 3’500.',
        );
      });

      it('prefills « Son argent est sur » with the source', async () => {
        const fixture = await openFundedForm();
        await pickSource(fixture, COMPTE_COURANT.id);

        expect(
          byTestId(fixture, 'asset-holding-account-select').textContent,
        ).toContain('Compte courant');
      });

      it.each([
        ['yes', true],
        ['no', false],
      ] as const)(
        'sends « %s » with the source and the holding account',
        async (which, expected) => {
          const fixture = await openFundedForm();
          await pickSource(fixture, COMPTE_COURANT.id);
          await answer(fixture, which);
          expect(isDisabled(submitButton(fixture))).toBe(false);

          submitButton(fixture).click();

          expect(sent()).toMatchObject({
            fundedFromAssetId: COMPTE_COURANT.id,
            holdingAccountId: COMPTE_COURANT.id,
            fundedFromBudget: expected,
          });
        },
      );

      it('sends the holding account changed after the source', async () => {
        const fixture = await openFundedForm();
        await pickSource(fixture, COMPTE_COURANT.id);
        await pickOption(
          fixture,
          'asset-holding-account-select',
          `asset-holding-account-option-${REVOLUT.id}`,
        );
        await answer(fixture, 'yes');

        submitButton(fixture).click();

        expect(sent().holdingAccountId).toBe(REVOLUT.id);
        expect(sent().fundedFromAssetId).toBe(COMPTE_COURANT.id);
      });

      it('clears the answer when the source changes, then the question when it is cleared, keeping the holding account', async () => {
        const fixture = await openFundedForm();
        await pickSource(fixture, COMPTE_COURANT.id);
        await answer(fixture, 'yes');

        await pickSource(fixture, REVOLUT.id);
        expect(isChecked(fixture, 'yes')).toBe(false);
        expect(isDisabled(submitButton(fixture))).toBe(true);
        expect(
          byTestId(fixture, 'asset-holding-account-select').textContent,
        ).toContain('Revolut');

        byTestId(fixture, 'asset-funded-from-select')
          .querySelector<HTMLElement>('.mat-mdc-select-trigger')!
          .click();
        fixture.detectChanges();
        await settle();
        [...document.querySelectorAll<HTMLElement>('mat-option')]
          .find((option) => option.textContent?.trim() === 'Non')!
          .click();
        fixture.detectChanges();
        await settle();
        fixture.detectChanges();

        expect(byTestId(fixture, 'asset-funded-from-budget')).toBeNull();
        expect(isDisabled(submitButton(fixture))).toBe(false);
        expect(
          byTestId(fixture, 'asset-holding-account-select').textContent,
        ).toContain('Revolut');
        submitButton(fixture).click();
        expect(sent()).not.toHaveProperty('fundedFromBudget');
        expect(sent().holdingAccountId).toBe(REVOLUT.id);
      });

      it('sends the holding account of an account with no source, and no answer', async () => {
        const fixture = await openFundedForm();
        await pickOption(
          fixture,
          'asset-holding-account-select',
          `asset-holding-account-option-${COMPTE_COURANT.id}`,
        );

        submitButton(fixture).click();

        expect(sent().holdingAccountId).toBe(COMPTE_COURANT.id);
        expect(sent()).not.toHaveProperty('fundedFromBudget');
        expect(sent()).not.toHaveProperty('fundedFromAssetId');
      });

      it.each([
        [
          'a debt',
          async (f: ComponentFixture<AssetFormDialog>) => {
            byTestId(f, 'asset-direction-toggle')
              .querySelectorAll<HTMLElement>('button')[1]
              .click();
          },
        ],
        [
          'an account counted in the budget',
          async (f: ComponentFixture<AssetFormDialog>) => {
            byTestId(f, 'asset-counted-in-budget-toggle')
              .querySelector<HTMLElement>('button')!
              .click();
          },
        ],
      ])(
        'has neither the question nor the field for %s',
        async (_label, change) => {
          const fixture = await openFundedForm();
          await pickSource(fixture, COMPTE_COURANT.id);

          await change(fixture);
          fixture.detectChanges();
          await settle();
          fixture.detectChanges();

          expect(byTestId(fixture, 'asset-funded-from-budget')).toBeNull();
          expect(byTestId(fixture, 'asset-holding-account-select')).toBeNull();
        },
      );

      it('has neither the question nor the field with the feature off', () => {
        const fixture = render(
          { categories, assets: budgetAccounts },
          null,
          false,
        );

        expect(byTestId(fixture, 'asset-funded-from-budget')).toBeNull();
        expect(byTestId(fixture, 'asset-holding-account-select')).toBeNull();
      });

      it('does not ask for an account in another currency than the budget, and offers it its own accounts', async () => {
        const assets = [...budgetAccounts, LIVRET_EUR];
        const fixture = render({ categories, assets }, null, true, assets);
        fixture.componentInstance['setCurrency']('EUR');
        type(fixture, 'asset-name-input', 'Chantier Lyon');
        type(fixture, 'asset-value-input', '3000');
        byTestId(fixture, 'asset-counted-in-budget-toggle')
          .querySelector<HTMLElement>('button')!
          .click();
        fixture.detectChanges();
        await settle();
        fixture.detectChanges();
        await pickSource(fixture, LIVRET_EUR.id);

        expect(byTestId(fixture, 'asset-funded-from-budget')).toBeNull();
        expect(isDisabled(submitButton(fixture))).toBe(false);
        expect(
          byTestId(fixture, 'asset-holding-account-select').textContent,
        ).toContain('Livret EUR');
        submitButton(fixture).click();
        expect(sent()).not.toHaveProperty('fundedFromBudget');
        expect(sent().holdingAccountId).toBe(LIVRET_EUR.id);
      });

      it('keeps only the field of the edit form when editing', async () => {
        const fixture = render({
          categories,
          assets: budgetAccounts,
          asset: { ...CHANTIER_DUPONT },
        });
        await settle();
        fixture.detectChanges();

        expect(byTestId(fixture, 'asset-funded-from-budget')).toBeNull();
        expect(byTestId(fixture, 'asset-funded-from-select')).toBeNull();
        expect(
          byTestId(fixture, 'asset-holding-account-select'),
        ).not.toBeNull();
      });
    });
  });

  describe('« Son argent est sur » and the bank balance (PUL-391)', () => {
    const settle = () => new Promise((resolve) => setTimeout(resolve, 50));
    const squash = (text: string | null | undefined) =>
      (text ?? '').replace(/[\s\u202f\u00a0]+/g, ' ').trim();
    const BUDGET_SIDE = [COMPTE_PRO, REVOLUT, COMPTE_COMMUN, CARTE_PRO];

    async function openEdit(
      edited: Asset,
      assets: Asset[],
      netWorthEnabled = true,
    ): Promise<ComponentFixture<AssetFormDialog>> {
      const fixture = render(
        { categories, assets, asset: edited },
        null,
        netWorthEnabled,
        assets,
      );
      await settle();
      fixture.detectChanges();
      return fixture;
    }

    async function openPicker(
      fixture: ComponentFixture<AssetFormDialog>,
    ): Promise<string[]> {
      byTestId(fixture, 'asset-holding-account-select')
        .querySelector<HTMLElement>('.mat-mdc-select-trigger')!
        .click();
      fixture.detectChanges();
      await settle();
      return [...document.querySelectorAll('mat-option')].map(
        (option) => option.textContent?.trim() ?? '',
      );
    }

    it('offers « Aucun » then the budget accounts to a separated account, never itself, a debt or a separated one', async () => {
      const fixture = await openEdit(CHANTIER_DUPONT, [
        CHANTIER_DUPONT,
        ...BUDGET_SIDE,
      ]);

      expect(await openPicker(fixture)).toEqual([
        'Aucun',
        'Compte pro',
        'Revolut',
      ]);
      expect(fixture.nativeElement.textContent).toContain('Son argent est sur');
      expect(fixture.nativeElement.textContent).toContain(
        'Le compte du budget où cet argent se trouve à la banque.',
      );
    });

    it('sends the chosen link alone, then null for « Aucun »', async () => {
      const fixture = await openEdit(CHANTIER_DUPONT, [
        CHANTIER_DUPONT,
        ...BUDGET_SIDE,
      ]);
      await openPicker(fixture);
      document
        .querySelector<HTMLElement>(
          `[data-testid="asset-holding-account-option-${COMPTE_PRO.id}"]`,
        )!
        .click();
      fixture.detectChanges();
      await settle();
      submitButton(fixture).click();

      expect(saveRequest).toHaveBeenCalledWith({
        updates: { holdingAccountId: COMPTE_PRO.id },
      });
    });

    it('sends null when « Aucun » replaces the link, and nothing when it stays', async () => {
      const fixture = await openEdit(CHANTIER_PORTE, [
        CHANTIER_PORTE,
        ...BUDGET_SIDE,
      ]);
      submitButton(fixture).click();
      expect(close).toHaveBeenLastCalledWith();

      await openPicker(fixture);
      [...document.querySelectorAll<HTMLElement>('mat-option')]
        .find((option) => option.textContent?.trim() === 'Aucun')!
        .click();
      fixture.detectChanges();
      await settle();
      submitButton(fixture).click();

      expect(saveRequest).toHaveBeenLastCalledWith({
        updates: { holdingAccountId: null },
      });
    });

    it.each([
      ['an account counted in the budget', COMPTE_PRO, true],
      ['a separated debt', CARTE_PRO, true],
      ['a separated account with the feature off', CHANTIER_DUPONT, false],
    ])('has no field on %s', async (_label, edited, enabled) => {
      const fixture = await openEdit(
        edited,
        [CHANTIER_DUPONT, ...BUDGET_SIDE],
        enabled,
      );

      expect(byTestId(fixture, 'asset-holding-account-select')).toBeNull();
      // The picker also checks the flag itself: the form must not even mount it.
      expect(
        fixture.nativeElement.querySelector('pulpe-account-picker-field'),
      ).toBeNull();
    });

    it('hides the field once the account is counted in the budget again', async () => {
      const fixture = await openEdit(CHANTIER_PORTE, [
        CHANTIER_PORTE,
        ...BUDGET_SIDE,
      ]);
      byTestId(fixture, 'asset-counted-in-budget-toggle')
        .querySelector<HTMLElement>('button')!
        .click();
      fixture.detectChanges();

      expect(byTestId(fixture, 'asset-holding-account-select')).toBeNull();
    });

    describe('« Modifier » the account that carries it', () => {
      const assets = [COMPTE_PRO, CHANTIER_PORTE, REVOLUT];
      const forBudget = (fixture: ComponentFixture<AssetFormDialog>) =>
        squash(byTestId(fixture, 'asset-for-budget').textContent);

      it('shows the bank balance, what is held and what stays for the budget', async () => {
        const fixture = await openEdit(COMPTE_PRO, assets);
        const text = squash(fixture.nativeElement.textContent);

        expect(
          (byTestId(fixture, 'asset-value-input') as HTMLInputElement).value,
        ).toBe('25000');
        expect(text).toContain('À la banque');
        expect(text).toContain('Dont Chantier Dupont −20’000.00');
        expect(forBudget(fixture)).toBe('5’000.00 CHF');
      });

      it('records 6 000 for 26 000 at the bank', async () => {
        const fixture = await openEdit(COMPTE_PRO, assets);
        type(fixture, 'asset-value-input', '26000');

        expect(forBudget(fixture)).toBe('6’000.00 CHF');
        submitButton(fixture).click();
        expect(saveRequest).toHaveBeenCalledWith({ value: 6000 });
      });

      it('records -5 000 for 15 000 at the bank', async () => {
        const fixture = await openEdit(COMPTE_PRO, assets);
        type(fixture, 'asset-value-input', '15000');

        expect(forBudget(fixture)).toBe('−5’000.00 CHF');
        submitButton(fixture).click();
        expect(saveRequest).toHaveBeenCalledWith({ value: -5000 });
      });

      it('records nothing when the bank balance is left alone', async () => {
        const fixture = await openEdit(COMPTE_PRO, assets);
        submitButton(fixture).click();

        expect(close).toHaveBeenCalledWith();
      });

      it('records no value when « Compter dans mon budget du mois » is turned off with the bank balance untouched', async () => {
        budgetImpact$.mockReturnValue(
          of({
            success: true,
            data: {
              movementCount: 0,
              firstMonth: null,
              lastMonth: null,
              currentMonth: { month: 11, year: 2026 },
              available: null,
            },
          }),
        );
        const fixture = await openEdit(COMPTE_PRO, assets);
        byTestId(fixture, 'asset-counted-in-budget-toggle')
          .querySelector<HTMLElement>('button')!
          .click();
        fixture.detectChanges();
        submitButton(fixture).click();
        await settle();

        expect(saveRequest).toHaveBeenCalledWith({
          updates: { separatedFromBudget: true },
        });
      });

      describe('« Compter dans mon budget du mois » switched with the field', () => {
        const toggle = async (fixture: ComponentFixture<AssetFormDialog>) => {
          byTestId(fixture, 'asset-counted-in-budget-toggle')
            .querySelector<HTMLElement>('button')!
            .click();
          fixture.detectChanges();
          await settle();
          fixture.detectChanges();
        };
        const field = (fixture: ComponentFixture<AssetFormDialog>) =>
          (byTestId(fixture, 'asset-value-input') as HTMLInputElement).value;

        beforeEach(() => {
          budgetImpact$.mockReturnValue(
            of({
              success: true,
              data: {
                movementCount: 0,
                firstMonth: null,
                lastMonth: null,
                currentMonth: { month: 11, year: 2026 },
                available: null,
              },
            }),
          );
        });

        it('puts the own value back when turned off untouched, and the bank balance when turned on again', async () => {
          // Refused, so the sheet stays open for the second toggle.
          saveRequest.mockResolvedValueOnce(false);
          const fixture = await openEdit(COMPTE_PRO, assets);

          await toggle(fixture);
          expect(field(fixture)).toBe('5000');
          expect(squash(fixture.nativeElement.textContent)).toContain(
            'Valeur actuelle',
          );
          submitButton(fixture).click();
          await settle();
          expect(saveRequest).toHaveBeenCalledWith({
            updates: { separatedFromBudget: true },
          });

          close.mockClear();
          await toggle(fixture);
          expect(field(fixture)).toBe('25000');
          submitButton(fixture).click();
          await settle();
          expect(close).toHaveBeenCalledWith();
        });

        it('never replaces a value the user typed', async () => {
          const fixture = await openEdit(COMPTE_PRO, assets);
          type(fixture, 'asset-value-input', '27000');

          await toggle(fixture);

          expect(field(fixture)).toBe('27000');
        });
      });

      it('shows a held account in overdraft with its sign', async () => {
        const overdrawn = { ...CHANTIER_PORTE, latestValue: -500 };
        const fixture = await openEdit(COMPTE_PRO, [
          COMPTE_PRO,
          overdrawn,
          REVOLUT,
        ]);

        const text = squash(fixture.nativeElement.textContent);
        expect(text).toContain('Dont Chantier Dupont +500.00');
        expect(text).not.toContain('−-');
      });

      it('shows no « Pour ton budget » line while the value is empty', async () => {
        const fixture = await openEdit(COMPTE_PRO, assets);
        type(fixture, 'asset-value-input', '');

        expect(byTestId(fixture, 'asset-for-budget')).toBeNull();
      });

      it('stays the plain form without a held account', async () => {
        const fixture = await openEdit(COMPTE_PRO, [COMPTE_PRO, REVOLUT]);

        expect(fixture.nativeElement.textContent).not.toContain('Dont');
        expect(byTestId(fixture, 'asset-for-budget')).toBeNull();
        expect(fixture.nativeElement.textContent).not.toContain('À la banque');
      });
    });
  });
});
