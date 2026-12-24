import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  provideZonelessChangeDetection,
  signal,
  type Provider,
} from '@angular/core';
import { of, Subject } from 'rxjs';
import {
  CHANTIER_DUPONT,
  COMPTE_COMMUN,
  COMPTE_COURANT,
  CREDIT_AUTO,
  LIVRET,
  REVOLUT,
  TICKET_ASSETS,
  netWorthResponse,
} from '@app/testing/net-worth-fixtures';
import { TestBed } from '@angular/core/testing';
import {
  MatDialogRef,
  MAT_DIALOG_DATA,
  MatDialogModule,
} from '@angular/material/dialog';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';

import { provideTranslocoForTest } from '@app/testing/transloco-testing';
import { createMockBudgetLine } from '@app/testing/mock-factories';
import { PostHogService } from '@core/analytics/posthog';
import { BudgetDetailsStore } from '../../store/budget-details-store';
import { AssetApi } from '@core/asset/asset-api';
import { CurrencyConverterService } from '@core/currency';
import { UserSettingsStore } from '@core/user-settings';
import { TagStore } from '@core/tag';
import { createMockTagStore } from '@app/testing/tag-store.mock';
import { createMockPostHogService } from '@app/testing/mock-posthog';
import type { Asset, BudgetLine, SupportedCurrency } from 'pulpe-shared';
import { EditBudgetLineDialog, type EditBudgetLineDialogData } from './dialog';

const DIRECTIONAL_LABELS = {
  expense: 'Payé depuis',
  saving: 'Pris sur',
  income: 'Reçu sur',
} as const;
const accountLabel = (root: HTMLElement) =>
  (
    root.querySelector(
      'pulpe-account-picker-field:not([list="counterpart"]) mat-label',
    )?.textContent ?? ''
  ).trim();

const TAG_ID = '00000000-0000-4000-8000-0000000000f1';
const SAVINGS_GOAL_ID = '00000000-0000-4000-8000-0000000000f2';
const ASSET_ID = '00000000-0000-4000-8000-0000000000f3';
const OTHER_ASSET_ID = '00000000-0000-4000-8000-0000000000f4';

interface SettingsMock {
  currency: ReturnType<typeof signal<SupportedCurrency>>;
  showCurrencySelector: ReturnType<typeof signal<boolean>>;
}
interface ConverterMock {
  convertWithMetadata: ReturnType<typeof vi.fn>;
}
interface DialogRefMock {
  close: ReturnType<typeof vi.fn>;
}

function configureDialog(
  budgetLine: BudgetLine,
  {
    userCurrency,
    providers = [],
  }: { userCurrency: SupportedCurrency; providers?: Provider[] },
) {
  const dialogRef: DialogRefMock = { close: vi.fn() };
  const settings: SettingsMock = {
    currency: signal<SupportedCurrency>(userCurrency),
    showCurrencySelector: signal(true),
  };
  const converter: ConverterMock = {
    convertWithMetadata: vi.fn(),
  };

  TestBed.configureTestingModule({
    imports: [EditBudgetLineDialog, MatDialogModule, NoopAnimationsModule],
    providers: [
      provideZonelessChangeDetection(),
      ...provideTranslocoForTest(),
      { provide: MatDialogRef, useValue: dialogRef },
      {
        provide: MAT_DIALOG_DATA,
        useValue: {
          budgetLine,
          budgetPeriod: { month: 1, year: 2026 },
        } satisfies EditBudgetLineDialogData,
      },
      { provide: UserSettingsStore, useValue: settings },
      { provide: CurrencyConverterService, useValue: converter },
      { provide: TagStore, useValue: createMockTagStore() },
      ...providers,
    ],
  });

  const fixture = TestBed.createComponent(EditBudgetLineDialog);
  const component = fixture.componentInstance;
  return { fixture, component, dialogRef, converter };
}

describe('EditBudgetLineDialog — currency edit rules', () => {
  beforeEach(() => TestBed.resetTestingModule());

  it('shows disabled picker and pre-fills originalAmount when line.originalCurrency differs from user currency', () => {
    const line = createMockBudgetLine({
      amount: 120,
      originalAmount: 100,
      originalCurrency: 'EUR',
      targetCurrency: 'CHF',
      exchangeRate: 1.2,
    });

    const { component } = configureDialog(line, {
      userCurrency: 'CHF',
    });

    expect(component['showCurrencySelector']()).toBe(true);
    expect(component['model']().money.amount).toBe(100);
  });

  it('hides picker and uses line.amount when originalCurrency equals user currency', () => {
    const line = createMockBudgetLine({
      amount: 500,
      originalAmount: 500,
      originalCurrency: 'CHF',
      targetCurrency: 'CHF',
      exchangeRate: 1,
    });

    const { component } = configureDialog(line, {
      userCurrency: 'CHF',
    });

    expect(component['showCurrencySelector']()).toBe(false);
    expect(component['model']().money.amount).toBe(500);
  });

  it('hides picker on mono-currency lines (no originalCurrency)', () => {
    const line = createMockBudgetLine({ amount: 200 });

    const { component } = configureDialog(line, {
      userCurrency: 'CHF',
    });

    expect(component['showCurrencySelector']()).toBe(false);
    expect(component['model']().money.amount).toBe(200);
  });

  it('on submit (mono-currency edit), PATCH does not include currency metadata (converter short-circuits same currency)', async () => {
    const line = createMockBudgetLine({ amount: 200 });

    const { component, dialogRef, converter } = configureDialog(line, {
      userCurrency: 'CHF',
    });

    converter.convertWithMetadata.mockResolvedValue({
      convertedAmount: 250,
      metadata: null,
    });

    component['model'].update((m) => ({
      ...m,
      money: { ...m.money, amount: 250 },
      name: 'Updated',
    }));

    await component.handleSubmit();

    expect(converter.convertWithMetadata).toHaveBeenCalledWith(
      250,
      'CHF',
      'CHF',
    );
    expect(dialogRef.close).toHaveBeenCalledTimes(1);
    const patch = dialogRef.close.mock.calls[0][0];
    expect(patch.amount).toBe(250);
    expect(patch).not.toHaveProperty('originalAmount');
    expect(patch).not.toHaveProperty('originalCurrency');
    expect(patch).not.toHaveProperty('targetCurrency');
    expect(patch).not.toHaveProperty('exchangeRate');
  });

  it('on submit (alternate currency edit), converter is called with (amount, EUR, CHF) and PATCH includes fresh metadata', async () => {
    const line = createMockBudgetLine({
      amount: 120,
      originalAmount: 100,
      originalCurrency: 'EUR',
      targetCurrency: 'CHF',
      exchangeRate: 1.2,
    });

    const { component, dialogRef, converter } = configureDialog(line, {
      userCurrency: 'CHF',
    });

    converter.convertWithMetadata.mockResolvedValue({
      convertedAmount: 180,
      metadata: {
        originalAmount: 150,
        originalCurrency: 'EUR',
        targetCurrency: 'CHF',
        exchangeRate: 1.2,
      },
    });

    component['model'].update((m) => ({
      ...m,
      money: { ...m.money, amount: 150 },
    }));

    await component.handleSubmit();

    expect(converter.convertWithMetadata).toHaveBeenCalledWith(
      150,
      'EUR',
      'CHF',
    );
    expect(dialogRef.close).toHaveBeenCalledTimes(1);
    const patch = dialogRef.close.mock.calls[0][0];
    expect(patch.amount).toBe(180);
    expect(patch.originalAmount).toBe(150);
    expect(patch.originalCurrency).toBe('EUR');
    expect(patch.targetCurrency).toBe('CHF');
    expect(patch.exchangeRate).toBe(1.2);
  });

  it('blocks submit and sets conversionError when convertWithMetadata throws on alternate-currency edit', async () => {
    const line = createMockBudgetLine({
      amount: 120,
      originalAmount: 100,
      originalCurrency: 'EUR',
      targetCurrency: 'CHF',
      exchangeRate: 1.2,
    });

    const { component, dialogRef, converter } = configureDialog(line, {
      userCurrency: 'CHF',
    });

    converter.convertWithMetadata.mockRejectedValue(new Error('rate down'));

    component['model'].update((m) => ({
      ...m,
      money: { ...m.money, amount: 150 },
    }));

    await component.handleSubmit();

    expect(dialogRef.close).not.toHaveBeenCalled();
    expect(component['conversionError']()).toBe(true);
  });

  it('originalCurrency falls back to null when budget line has no originalCurrency', () => {
    const line = createMockBudgetLine({ amount: 200 });

    const { component } = configureDialog(line, {
      userCurrency: 'CHF',
    });

    expect(component['originalCurrency']).toBe(null);
  });
});

describe('EditBudgetLineDialog — request sent', () => {
  beforeEach(() => TestBed.resetTestingModule());

  it('should send the whole edited forecast, without its goal once it is no longer a saving', async () => {
    const line = createMockBudgetLine({ kind: 'saving', tagIds: [TAG_ID] });
    const { component, dialogRef, converter } = configureDialog(line, {
      userCurrency: 'CHF',
    });
    converter.convertWithMetadata.mockResolvedValue({
      convertedAmount: 250,
      metadata: null,
    });
    component['model'].update((m) => ({
      ...m,
      name: '  Vacances  ',
      money: { ...m.money, amount: 250 },
      recurrence: 'one_off',
      savingsGoalId: SAVINGS_GOAL_ID,
    }));

    await component.handleSubmit();
    component['setKind']('expense');
    await component.handleSubmit();

    const saving = {
      id: line.id,
      templateLineId: null,
      name: 'Vacances',
      amount: 250,
      kind: 'saving',
      recurrence: 'one_off',
      isManuallyAdjusted: true,
      tagIds: [TAG_ID],
      savingsGoalId: SAVINGS_GOAL_ID,
    };
    expect(dialogRef.close.mock.calls).toEqual([
      [saving],
      [{ ...saving, kind: 'expense', savingsGoalId: null }],
    ]);
  });

  it.each([
    ['blank name', { name: '   ' }],
    ['too long name', { name: 'a'.repeat(101) }],
    [
      'negative amount',
      { money: { amount: -5, inputCurrency: 'CHF' as const } },
    ],
  ])('should not close on a %s', async (_case, change) => {
    const { component, dialogRef, converter } = configureDialog(
      createMockBudgetLine(),
      { userCurrency: 'CHF' },
    );
    converter.convertWithMetadata.mockResolvedValue({
      convertedAmount: 1000,
      metadata: null,
    });
    component['model'].update((m) => ({ ...m, ...change }));

    await component.handleSubmit();

    expect(dialogRef.close).not.toHaveBeenCalled();
  });
});

describe('EditBudgetLineDialog — asset link', () => {
  beforeEach(() => TestBed.resetTestingModule());

  const withNetWorthFlag = (isEnabled: boolean): Provider[] => {
    const postHog = createMockPostHogService();
    postHog.isFeatureEnabled.mockReturnValue(isEnabled);
    return [
      { provide: PostHogService, useValue: postHog },
      {
        provide: AssetApi,
        useValue: {
          getNetWorth$: () => new Subject(),
        },
      },
    ];
  };
  const submit = async (
    line: BudgetLine,
    isEnabled: boolean,
    edit?: (model: ReturnType<typeof configureDialog>['component']) => void,
  ) => {
    const { fixture, component, dialogRef, converter } = configureDialog(line, {
      userCurrency: 'CHF',
      providers: withNetWorthFlag(isEnabled),
    });
    converter.convertWithMetadata.mockResolvedValue({
      convertedAmount: line.amount,
      metadata: null,
    });
    edit?.(component);
    fixture.detectChanges();
    await component.handleSubmit();
    return {
      fixture,
      patch: dialogRef.close.mock.calls[0][0],
    };
  };

  it('should offer no asset field and add no assetId key with the flag off', async () => {
    const line = createMockBudgetLine({ kind: 'saving', assetId: ASSET_ID });

    const { fixture, patch } = await submit(line, false);

    expect(
      fixture.nativeElement.querySelector('[list="counterpart"] mat-select'),
    ).toBeNull();
    expect(patch).not.toHaveProperty('assetId');
  });

  it('should keep the linked asset in the patch when nothing changes', async () => {
    const line = createMockBudgetLine({ kind: 'saving', assetId: ASSET_ID });

    const { patch } = await submit(line, true);

    expect(patch.assetId).toBe(ASSET_ID);
  });

  it('should send the newly chosen asset', async () => {
    const line = createMockBudgetLine({ kind: 'saving', assetId: ASSET_ID });

    const { patch } = await submit(line, true, (component) =>
      component['model'].update((m) => ({ ...m, assetId: OTHER_ASSET_ID })),
    );

    expect(patch.assetId).toBe(OTHER_ASSET_ID);
  });

  it('should clear the asset when the kind changes, so an Épargne turned Dépense is not sent an own asset', async () => {
    const line = createMockBudgetLine({ kind: 'saving', assetId: ASSET_ID });

    const { patch } = await submit(line, true, (component) => {
      component['setKind']('expense');
    });

    expect(patch.assetId).toBeNull();
  });

  it('should give the line its link back when the kind returns to the original', async () => {
    const line = createMockBudgetLine({ kind: 'income', assetId: ASSET_ID });

    const { patch } = await submit(line, true, (component) => {
      for (const kind of ['saving', 'income'] as const) {
        component['setKind'](kind);
      }
    });

    expect(patch.assetId).toBe(ASSET_ID);
  });
});

// Un revenu tiré du patrimoine garde son origine en lecture seule : elle se
// fixe à la création, aucune API ne la déplace.
describe('EditBudgetLineDialog — income drawn from an asset', () => {
  beforeEach(() => TestBed.resetTestingModule());

  const livret: Asset = {
    id: ASSET_ID,
    categoryId: '00000000-0000-4000-8000-0000000000c1',
    name: 'Livret',
    currency: 'CHF',
    direction: 'own',
    inPulpe: false,
    separatedFromBudget: false,
    archivedAt: null,
    recordedValue: 3_000,
    latestValue: 3_000,
    latestRecordedAt: '2026-11-01T08:00:00.000Z',
    convertedValue: 3_000,
    suggestion: null,
  };
  const settle = () => new Promise((resolve) => setTimeout(resolve, 50));

  const open = async (line: BudgetLine, isEnabled = true) => {
    const postHog = createMockPostHogService();
    postHog.isFeatureEnabled.mockReturnValue(isEnabled);
    const context = configureDialog(line, {
      userCurrency: 'CHF',
      providers: [
        { provide: PostHogService, useValue: postHog },
        {
          provide: AssetApi,
          useValue: {
            getNetWorth$: () =>
              of({
                success: true,
                data: {
                  totals: {
                    baseCurrency: 'CHF',
                    gross: 0,
                    debts: 0,
                    net: 0,
                    incomplete: false,
                  },
                  categories: [],
                  assets: [livret],
                },
              }),
          },
        },
      ],
    });
    context.converter.convertWithMetadata.mockResolvedValue({
      convertedAmount: line.amount,
      metadata: null,
    });
    context.fixture.detectChanges();
    await settle();
    context.fixture.detectChanges();
    return context;
  };
  const originLine = (fixture: { nativeElement: HTMLElement }) =>
    fixture.nativeElement.querySelector('[data-testid="asset-origin-line"]');

  it('names the asset read-only, with no picker, for a linked Revenu', async () => {
    const { fixture } = await open(
      createMockBudgetLine({ kind: 'income', assetId: ASSET_ID }),
    );

    const line = originLine(fixture)!;
    expect(line.textContent?.replace(/\s+/g, ' ')).toContain(
      'Pris sur · Livret',
    );
    expect(line.querySelector('mat-icon')?.textContent?.trim()).toBe(
      'account_balance_wallet',
    );
    expect(
      fixture.nativeElement.querySelector('[list="counterpart"]'),
    ).toBeNull();
  });

  it('shows no origin for a Revenu without a link, or with the flag off', async () => {
    const unlinked = await open(
      createMockBudgetLine({ kind: 'income', assetId: null }),
    );
    expect(originLine(unlinked.fixture)).toBeNull();

    TestBed.resetTestingModule();
    const flagOff = await open(
      createMockBudgetLine({ kind: 'income', assetId: ASSET_ID }),
      false,
    );
    expect(originLine(flagOff.fixture)).toBeNull();
  });

  it('shows no origin line for an Épargne, which has its picker instead', async () => {
    const { fixture } = await open(
      createMockBudgetLine({ kind: 'saving', assetId: ASSET_ID }),
    );

    expect(originLine(fixture)).toBeNull();
    expect(
      fixture.nativeElement.querySelector('[list="counterpart"]'),
    ).not.toBeNull();
  });

  it('keeps the link when the Revenu is saved', async () => {
    const { component, dialogRef } = await open(
      createMockBudgetLine({ kind: 'income', assetId: ASSET_ID }),
    );

    await component.handleSubmit();

    expect(dialogRef.close.mock.calls[0][0].assetId).toBe(ASSET_ID);
  });

  it('drops the origin line along with the link when the kind changes', async () => {
    const { fixture, component } = await open(
      createMockBudgetLine({ kind: 'income', assetId: ASSET_ID }),
    );

    component['setKind']('expense');
    fixture.detectChanges();

    expect(originLine(fixture)).toBeNull();
    expect(component['model']().assetId).toBeNull();
  });
});

describe('EditBudgetLineDialog — account field (PUL-378)', () => {
  beforeEach(() => TestBed.resetTestingModule());

  const withTicketAssets = (isEnabled: boolean): Provider[] => {
    const postHog = createMockPostHogService();
    postHog.isFeatureEnabled.mockReturnValue(isEnabled);
    return [
      { provide: PostHogService, useValue: postHog },
      {
        provide: AssetApi,
        useValue: {
          getNetWorth$: () => of(netWorthResponse(TICKET_ASSETS)),
        },
      },
    ];
  };
  const open = async (line: BudgetLine, isEnabled = true) => {
    const context = configureDialog(line, {
      userCurrency: 'CHF',
      providers: withTicketAssets(isEnabled),
    });
    context.converter.convertWithMetadata.mockResolvedValue({
      convertedAmount: line.amount,
      metadata: null,
    });
    context.fixture.detectChanges();
    await context.fixture.whenStable();
    context.fixture.detectChanges();
    return context;
  };
  const sent = (dialogRef: { close: ReturnType<typeof vi.fn> }) =>
    dialogRef.close.mock.calls[0][0];

  it('CA1: shows « Compte » on the account the prévision carries', async () => {
    const { fixture, component } = await open(
      createMockBudgetLine({ accountId: COMPTE_COURANT.id }),
    );

    expect(
      fixture.nativeElement.querySelector(
        'pulpe-account-picker-field mat-select',
      ),
    ).not.toBeNull();
    expect(component['model']().accountId).toBe(COMPTE_COURANT.id);
    expect(accountLabel(fixture.nativeElement)).toBe(
      DIRECTIONAL_LABELS[component['model']().kind],
    );
  });

  it('sends the new account, and null for « Aucun »', async () => {
    const line = createMockBudgetLine({ accountId: COMPTE_COURANT.id });
    const moved = await open(line);
    moved.component['model'].update((m) => ({ ...m, accountId: REVOLUT.id }));
    await moved.component.handleSubmit();
    TestBed.resetTestingModule();
    const cleared = await open(line);
    cleared.component['model'].update((m) => ({ ...m, accountId: null }));
    await cleared.component.handleSubmit();

    expect(sent(moved.dialogRef).accountId).toBe(REVOLUT.id);
    expect(sent(cleared.dialogRef).accountId).toBeNull();
  });

  it('CA26: sends no accountId with the flag off, so the account is kept', async () => {
    const { component, dialogRef } = await open(
      createMockBudgetLine({ accountId: COMPTE_COURANT.id }),
      false,
    );

    await component.handleSubmit();

    expect(sent(dialogRef)).not.toHaveProperty('accountId');
  });
});

describe('EditBudgetLineDialog — counterpart account (PUL-392)', () => {
  beforeEach(() => TestBed.resetTestingModule());

  const open = async (line: BudgetLine, assets: Asset[]) => {
    const postHog = createMockPostHogService();
    postHog.isFeatureEnabled.mockReturnValue(true);
    const context = configureDialog(line, {
      userCurrency: 'CHF',
      providers: [
        { provide: PostHogService, useValue: postHog },
        {
          provide: AssetApi,
          useValue: {
            getNetWorth$: () => of(netWorthResponse(assets)),
          },
        },
      ],
    });
    context.fixture.detectChanges();
    await context.fixture.whenStable();
    context.fixture.detectChanges();
    return context;
  };
  const everything = [
    COMPTE_COURANT,
    LIVRET,
    CREDIT_AUTO,
    CHANTIER_DUPONT,
    COMPTE_COMMUN,
  ];
  const stored = (overrides: Partial<BudgetLine>) =>
    createMockBudgetLine({ accountId: COMPTE_COURANT.id, ...overrides });

  it('CA14: shows a counterpart the list no longer offers, and does not bring it back once changed', async () => {
    const { fixture, component } = await open(
      stored({ kind: 'expense', assetId: COMPTE_COMMUN.id }),
      [
        COMPTE_COURANT,
        CREDIT_AUTO,
        { ...COMPTE_COMMUN, separatedFromBudget: false },
      ],
    );

    expect(
      fixture.nativeElement
        .querySelector('[list="counterpart"] .mat-mdc-select-trigger')
        .textContent.trim(),
    ).toBe('Compte commun');

    component['model'].update((m) => ({ ...m, assetId: CREDIT_AUTO.id }));
    fixture.detectChanges();
    fixture.nativeElement
      .querySelector('[list="counterpart"] .mat-mdc-select-trigger')
      .dispatchEvent(new Event('click'));
    fixture.detectChanges();
    await fixture.whenStable();
    expect(
      document.querySelector(
        '[data-testid="counterpart-picker-option-' + COMPTE_COMMUN.id + '"]',
      ),
    ).toBeNull();
  });

  it('CA9: a Dépense kept as an Épargne keeps its account, and back to the stored nature restores it', async () => {
    const { component } = await open(
      stored({ kind: 'expense', assetId: COMPTE_COMMUN.id }),
      everything,
    );

    component['setKind']('saving');
    expect(component['model']().assetId).toBe(COMPTE_COMMUN.id);

    component['setKind']('income');
    expect(component['model']().assetId).toBeNull();
    component['setKind']('expense');
    expect(component['model']().assetId).toBe(COMPTE_COMMUN.id);
  });

  it('CA9: a Dépense on Crédit auto turned Épargne goes back to « Aucun »', async () => {
    const { component } = await open(
      stored({ kind: 'expense', assetId: CREDIT_AUTO.id }),
      everything,
    );

    component['setKind']('saving');

    expect(component['model']().assetId).toBeNull();
  });

  it('CA3: a stored Revenu « Tiré de » keeps its origin line, and its « Compte » offers no separated account', async () => {
    const { fixture } = await open(
      stored({ kind: 'income', assetId: LIVRET.id }),
      everything,
    );

    expect(
      fixture.nativeElement.querySelector('[data-testid="asset-origin-line"]')
        .textContent,
    ).toContain('Livret');
    const account = fixture.nativeElement.querySelector(
      'pulpe-account-picker-field:not([list])',
    );
    account
      .querySelector('.mat-mdc-select-trigger')
      .dispatchEvent(new Event('click'));
    fixture.detectChanges();
    await fixture.whenStable();
    const options = Array.from(
      document.querySelectorAll('.cdk-overlay-container mat-option'),
    ).map((option) => (option.textContent ?? '').trim());
    expect(options.join('|')).not.toMatch(/Chantier Dupont|Compte commun/);
  });

  it('keeps a frozen Revenu origin on an archived account when the « Compte » changes', async () => {
    const archived = { ...LIVRET, archivedAt: '2026-11-30T08:00:00.000Z' };
    const { component, dialogRef, converter } = await open(
      stored({
        kind: 'income',
        assetId: archived.id,
        accountId: CHANTIER_DUPONT.id,
      }),
      [COMPTE_COURANT, archived, CHANTIER_DUPONT],
    );
    converter.convertWithMetadata.mockResolvedValue({
      convertedAmount: 100,
      metadata: null,
    });

    component['setAccount'](COMPTE_COURANT.id);
    await component.handleSubmit();

    expect(dialogRef.close.mock.calls[0][0].assetId).toBe(archived.id);
  });

  it('CA3: moving « Compte » to a separated account clears the counterpart it no longer offers', async () => {
    const { component } = await open(
      stored({ kind: 'saving', assetId: LIVRET.id }),
      everything,
    );

    component['setAccount'](CHANTIER_DUPONT.id);

    expect(component['model']().assetId).toBeNull();
  });
});

describe('EditBudgetLineDialog — movement effect (PUL-389)', () => {
  beforeEach(() => TestBed.resetTestingModule());

  const CHECKED_AT = '2026-11-02T08:00:00.000Z';
  const salaire = createMockBudgetLine({
    id: '00000000-0000-4000-8000-0000000000a1',
    kind: 'income',
    amount: 6000,
    accountId: COMPTE_COURANT.id,
    checkedAt: CHECKED_AT,
  });
  const menuisier = createMockBudgetLine({
    id: '00000000-0000-4000-8000-0000000000a2',
    kind: 'expense',
    amount: 5000,
    accountId: CHANTIER_DUPONT.id,
    checkedAt: CHECKED_AT,
  });

  const open = async () => {
    const postHog = createMockPostHogService();
    postHog.isFeatureEnabled.mockReturnValue(true);
    const context = configureDialog(menuisier, {
      userCurrency: 'CHF',
      providers: [
        { provide: PostHogService, useValue: postHog },
        {
          provide: AssetApi,
          useValue: {
            getNetWorth$: () =>
              of(
                netWorthResponse([
                  COMPTE_COURANT,
                  {
                    ...CHANTIER_DUPONT,
                    latestValue: 15_000,
                    convertedValue: 15_000,
                  },
                ]),
              ),
          },
        },
        {
          provide: BudgetDetailsStore,
          useValue: {
            movementEffectMonth: () => ({
              ledger: {
                budgetLines: [salaire, menuisier],
                transactions: [],
                rollover: 0,
              },
              sectionAccountIds: [CHANTIER_DUPONT.id],
            }),
          },
        },
      ],
    });
    context.fixture.detectChanges();
    await context.fixture.whenStable();
    context.fixture.detectChanges();
    return context;
  };
  const lines = (fixture: { nativeElement: HTMLElement }, testId: string) =>
    Array.from(
      fixture.nativeElement.querySelectorAll(`[data-testid="${testId}"]`),
    ).map((node) =>
      (node.textContent ?? '').replace(/[\u202f\u00a0\s]+/g, ' ').trim(),
    );

  it('CA27: shows nothing until the account changes, then only that change', async () => {
    const { fixture, component } = await open();
    expect(lines(fixture, 'movement-effect-verdict')).toEqual([]);

    component['setAccount'](COMPTE_COURANT.id);
    fixture.detectChanges();

    expect(lines(fixture, 'movement-effect-verdict')).toEqual([
      'Ton disponible baisse de 5’000',
    ]);
    expect(lines(fixture, 'movement-effect-account')).toEqual([
      'Compte courant −5’000 5’000 → 0',
      'Chantier Dupont +5’000 15’000 → 20’000',
    ]);
  });
});
