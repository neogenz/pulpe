import { describe, it, expect, vi, beforeEach } from 'vitest';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { signal, type Provider } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { of, Subject } from 'rxjs';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { PostHogService } from '@core/analytics/posthog';
import { AssetApi } from '@core/asset/asset-api';
import { CurrencyConverterService } from '@core/currency';
import { UserSettingsStore } from '@core/user-settings';
import { TagStore } from '@core/tag';
import { By } from '@angular/platform-browser';
import { AccountPickerField } from '@app/pattern/account-picker/account-picker-field';
import { BudgetDetailsStore } from '../../store/budget-details-store';
import { createMockTagStore } from '@app/testing/tag-store.mock';
import { createMockPostHogService } from '@app/testing/mock-posthog';
import {
  CHANTIER_DUPONT,
  COMPTE_COMMUN,
  COMPTE_COURANT,
  CREDIT_AUTO,
  LIVRET,
  REVOLUT,
  TICKET_ASSETS,
  buildAsset,
  netWorthResponse,
} from '@app/testing/net-worth-fixtures';
import type { Asset, SupportedCurrency, SupportedLocale } from 'pulpe-shared';
import { AddBudgetLineDialog, type BudgetLineDialogData } from './dialog';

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

interface SettingsMock {
  currency: ReturnType<typeof signal<SupportedCurrency>>;
  showCurrencySelector: ReturnType<typeof signal<boolean>>;
  locale: ReturnType<typeof signal<SupportedLocale>>;
  defaultAccountId: ReturnType<typeof signal<string | null>>;
}
interface ConverterMock {
  convertWithMetadata: ReturnType<typeof vi.fn>;
  fetchRate: ReturnType<typeof vi.fn>;
  convert: ReturnType<typeof vi.fn>;
}
interface DialogRefMock {
  close: ReturnType<typeof vi.fn>;
}

function configureDialog({
  userCurrency = 'CHF',
  showCurrencyPref = true,
  defaultAccountId = null,
  providers = [],
}: {
  userCurrency?: SupportedCurrency;
  showCurrencyPref?: boolean;
  defaultAccountId?: string | null;
  providers?: Provider[];
} = {}) {
  const dialogRef: DialogRefMock = { close: vi.fn() };
  const settings: SettingsMock = {
    currency: signal<SupportedCurrency>(userCurrency),
    showCurrencySelector: signal(showCurrencyPref),
    locale: signal<SupportedLocale>('fr'),
    defaultAccountId: signal<string | null>(defaultAccountId),
  };
  const converter: ConverterMock = {
    convertWithMetadata: vi.fn().mockImplementation(async (amount: number) => ({
      convertedAmount: amount,
      metadata: null,
    })),
    fetchRate: vi.fn().mockResolvedValue({ rate: 1 }),
    convert: vi.fn((amount: number) => amount),
  };

  TestBed.configureTestingModule({
    imports: [AddBudgetLineDialog],
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      {
        provide: MAT_DIALOG_DATA,
        useValue: {
          budgetId: '00000000-0000-4000-8000-000000000123',
          budgetMonth: 6,
          budgetYear: 2026,
        } satisfies BudgetLineDialogData,
      },
      { provide: MatDialogRef, useValue: dialogRef },
      { provide: UserSettingsStore, useValue: settings },
      { provide: CurrencyConverterService, useValue: converter },
      { provide: TagStore, useValue: createMockTagStore() },
      ...providers,
    ],
  });

  const fixture = TestBed.createComponent(AddBudgetLineDialog);
  const component = fixture.componentInstance;
  return { fixture, component, dialogRef, converter, settings };
}

describe('AddBudgetLineDialog', () => {
  beforeEach(() => TestBed.resetTestingModule());

  // Le verbe porte le temps, le nom porte la nature : « Prévoir » ici, « Noter »
  // sur la homepage. Un titre figé laissait les deux écrans se ressembler.
  it('should complete its title with the chosen nature', () => {
    const { fixture, component } = configureDialog();
    const title = (): string =>
      fixture.nativeElement.querySelector('h2').textContent.trim();
    fixture.detectChanges();

    expect(title()).toBe('Prévoir une dépense');

    component['model'].update((m) => ({ ...m, kind: 'saving' as const }));
    fixture.detectChanges();

    expect(title()).toBe('Prévoir une épargne');
  });

  describe('submit', () => {
    it('should open its button once the name and the amount are filled', async () => {
      const { fixture, component } = configureDialog();
      const button = (): HTMLButtonElement =>
        fixture.nativeElement.querySelector('[data-testid="add-new-line"]');
      await fixture.whenStable();
      expect(button().disabled).toBe(true);

      component['model'].update((m) => ({ ...m, name: 'Loyer' }));
      await fixture.whenStable();
      expect(button().disabled).toBe(true);

      component['model'].update((m) => ({
        ...m,
        money: { amount: 1200, inputCurrency: 'CHF' },
      }));
      await fixture.whenStable();
      expect(button().disabled).toBe(false);
    });

    it('should close with budget line data when form is valid', async () => {
      const { component, dialogRef } = configureDialog();
      component['model'].update((m) => ({
        ...m,
        name: 'Loyer',
        kind: 'expense',
        recurrence: 'fixed',
        money: { amount: 1200, inputCurrency: 'CHF' },
      }));

      await component['handleSubmit']();

      expect(dialogRef.close).toHaveBeenCalledWith({
        mode: 'single',
        value: expect.objectContaining({
          budgetId: '00000000-0000-4000-8000-000000000123',
          name: 'Loyer',
          amount: 1200,
          kind: 'expense',
          recurrence: 'fixed',
          isManuallyAdjusted: true,
        }),
      });
    });

    it('should send the whole saving, with its goal and its tags', async () => {
      const { component, dialogRef } = configureDialog();
      component['model'].update((m) => ({
        ...m,
        name: 'Vacances',
        kind: 'saving',
        recurrence: 'fixed',
        tagIds: [TAG_ID],
        savingsGoalId: SAVINGS_GOAL_ID,
        money: { amount: 1200, inputCurrency: 'CHF' },
      }));

      await component['handleSubmit']();

      expect(dialogRef.close.mock.calls[0][0]).toEqual({
        mode: 'single',
        value: {
          budgetId: '00000000-0000-4000-8000-000000000123',
          name: 'Vacances',
          amount: 1200,
          kind: 'saving',
          recurrence: 'fixed',
          isManuallyAdjusted: true,
          checkedAt: null,
          tagIds: [TAG_ID],
          savingsGoalId: SAVINGS_GOAL_ID,
        },
      });
    });

    it.each([
      ['blank name', { name: '   ' }],
      ['too long name', { name: 'a'.repeat(101) }],
      [
        'negative amount',
        { money: { amount: -5, inputCurrency: 'CHF' as const } },
      ],
    ])('should not close on a %s', async (_case, change) => {
      const { component, dialogRef } = configureDialog();
      component['model'].update((m) => ({
        ...m,
        name: 'Loyer',
        money: { amount: 1200, inputCurrency: 'CHF' },
        ...change,
      }));

      await component['handleSubmit']();

      expect(dialogRef.close).not.toHaveBeenCalled();
    });

    it('should not close when currency conversion fails', async () => {
      const { component, dialogRef, converter } = configureDialog();
      converter.convertWithMetadata.mockRejectedValue(new Error('API down'));
      component['model'].update((m) => ({
        ...m,
        name: 'Loyer',
        money: { amount: 1200, inputCurrency: 'CHF' },
      }));

      await component['handleSubmit']();

      expect(dialogRef.close).not.toHaveBeenCalled();
      expect(component['conversionError']()).toBe(true);
    });

    it('should trim whitespace from name', async () => {
      const { component, dialogRef } = configureDialog();
      component['model'].update((m) => ({
        ...m,
        name: '  Assurance  ',
        money: { amount: 385, inputCurrency: 'CHF' },
      }));

      await component['handleSubmit']();

      expect(dialogRef.close).toHaveBeenCalledWith({
        mode: 'single',
        value: expect.objectContaining({ name: 'Assurance' }),
      });
    });
  });

  describe('checked toggle', () => {
    it('names the switch for screen readers', () => {
      const { fixture } = configureDialog();
      fixture.detectChanges();

      const toggle: HTMLElement = fixture.nativeElement.querySelector(
        'mat-slide-toggle button[role="switch"]',
      );

      expect(toggle.getAttribute('aria-label')).toBe('Déjà pointé');
    });

    it('should set checkedAt to null by default', async () => {
      const { component, dialogRef } = configureDialog();
      component['model'].update((m) => ({
        ...m,
        name: 'Test',
        money: { amount: 10, inputCurrency: 'CHF' },
      }));

      await component['handleSubmit']();

      expect(dialogRef.close).toHaveBeenCalledWith({
        mode: 'single',
        value: expect.objectContaining({ checkedAt: null }),
      });
    });

    it('should set checkedAt to ISO string when isChecked is true', async () => {
      const { component, dialogRef } = configureDialog();
      component['model'].update((m) => ({
        ...m,
        name: 'Test',
        money: { amount: 10, inputCurrency: 'CHF' },
        isChecked: true,
      }));

      await component['handleSubmit']();

      const callArg = dialogRef.close.mock.calls[0][0];
      expect(callArg.mode).toBe('single');
      expect(callArg.value.checkedAt).toBeDefined();
      expect(typeof callArg.value.checkedAt).toBe('string');
      expect(() => new Date(callArg.value.checkedAt)).not.toThrow();
    });
  });

  describe('cancel', () => {
    it('should close without data', () => {
      const { component, dialogRef } = configureDialog();
      component['cancel']();

      expect(dialogRef.close).toHaveBeenCalledWith();
    });
  });

  describe('spread amount mode', () => {
    it('should default the amount mode to total', () => {
      const { component } = configureDialog();

      expect(component['amountMode']()).toBe('total');
    });

    it('should submit a total-mode spread payload by default', async () => {
      const { component, dialogRef } = configureDialog();
      component['model'].update((m) => ({
        ...m,
        name: 'Assurance',
        kind: 'expense',
        money: { amount: 600, inputCurrency: 'CHF' },
      }));
      component['setMode']('spread');

      await component['handleSubmit']();

      expect(dialogRef.close).toHaveBeenCalledWith({
        mode: 'spread',
        value: expect.objectContaining({
          name: 'Assurance',
          kind: 'expense',
          mode: 'total',
          totalAmount: 600,
        }),
      });
      const { value: dto } = dialogRef.close.mock.calls[0][0];
      expect(dto).not.toHaveProperty('perMonthAmount');
      expect(dto.months).toHaveLength(6);
    });

    it('should submit a perMonth-mode spread payload when selected', async () => {
      const { component, dialogRef } = configureDialog();
      component['model'].update((m) => ({
        ...m,
        name: 'Assurance',
        kind: 'expense',
        money: { amount: 100, inputCurrency: 'CHF' },
      }));
      component['setMode']('spread');
      component['setAmountMode']('perMonth');

      await component['handleSubmit']();

      expect(dialogRef.close).toHaveBeenCalledWith({
        mode: 'spread',
        value: expect.objectContaining({
          mode: 'perMonth',
          perMonthAmount: 100,
        }),
      });
      const { value: dto } = dialogRef.close.mock.calls[0][0];
      expect(dto).not.toHaveProperty('totalAmount');
    });

    it('should split an uneven total preserving the sum to the cent', () => {
      const { component } = configureDialog();
      component['model'].update((m) => ({
        ...m,
        money: { amount: 4000, inputCurrency: 'CHF' },
      }));
      component['setMode']('spread');
      component['spreadMonths'].setEnd('2026-8');

      const amounts = component['breakdownRows']().map((row) => row.amount);

      // Cents-preserving division (4000 / 3): the remainder cent lands on the
      // first month so Σ === 4000 exactly. NOT integer-unit [1334, 1333, 1333].
      expect(amounts).toEqual([1333.34, 1333.33, 1333.33]);
      const sumCents = amounts.reduce((acc, a) => acc + Math.round(a * 100), 0);
      expect(sumCents).toBe(400000);
    });
  });

  describe('savings-goal link', () => {
    it('should keep the goal picker visible for a spread saving', () => {
      const { fixture, component } = configureDialog();
      component['model'].update((m) => ({ ...m, kind: 'saving' }));
      component['setMode']('spread');

      fixture.detectChanges();

      expect(
        fixture.nativeElement.querySelector('pulpe-savings-goal-picker-field'),
      ).not.toBeNull();
    });

    it('should clear the selected goal when kind stops being saving', () => {
      const { component } = configureDialog();
      component['model'].update((m) => ({
        ...m,
        kind: 'saving',
        savingsGoalId: SAVINGS_GOAL_ID,
      }));

      component['onKindChange']('expense');

      expect(component['model']().savingsGoalId).toBeNull();
    });

    it('should submit the selected goal with a spread saving', async () => {
      const { component, dialogRef } = configureDialog();
      component['model'].update((m) => ({
        ...m,
        name: 'Maison',
        kind: 'saving',
        savingsGoalId: SAVINGS_GOAL_ID,
        money: { amount: 600, inputCurrency: 'CHF' },
      }));
      component['setMode']('spread');

      await component['handleSubmit']();

      expect(dialogRef.close).toHaveBeenCalledWith({
        mode: 'spread',
        value: expect.objectContaining({ savingsGoalId: SAVINGS_GOAL_ID }),
      });
    });

    // The server refuses the WHOLE fan-out as soon as one month falls past the
    // goal's deadline, and the fan-out reaches the LAST selected month. Handing
    // the picker the anchor (juin 2026) would green-light a goal that expires
    // before novembre 2026, the default end of the spread range.
    it('validates a savings goal against the last spread month, not the anchor', () => {
      const { component } = configureDialog();
      component['model'].update((m) => ({ ...m, kind: 'saving' }));

      expect(component['budgetPeriod']()).toEqual({ year: 2026, month: 6 });

      component['setMode']('spread');

      expect(component['budgetPeriod']()).toEqual({ year: 2026, month: 11 });
    });
  });

  describe('asset link', () => {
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
    const pickerOf = (fixture: { nativeElement: HTMLElement }) =>
      fixture.nativeElement.querySelector('[list="counterpart"]');

    it('should offer no asset field and add no assetId key with the flag off', async () => {
      const { fixture, component, dialogRef } = configureDialog({
        providers: withNetWorthFlag(false),
      });
      component['model'].update((m) => ({
        ...m,
        name: 'Épargne mensuelle',
        kind: 'saving',
        assetId: ASSET_ID,
        money: { amount: 500, inputCurrency: 'CHF' },
      }));

      fixture.detectChanges();
      await component['handleSubmit']();

      expect(pickerOf(fixture)?.querySelector('mat-select') ?? null).toBeNull();
      const { value } = dialogRef.close.mock.calls[0][0];
      expect(value).not.toHaveProperty('assetId');
    });

    it('should offer the counterpart field to a saving and an expense, not to an income', () => {
      const { fixture, component } = configureDialog({
        providers: withNetWorthFlag(true),
      });

      component['model'].update((m) => ({ ...m, kind: 'saving' }));
      fixture.detectChanges();
      expect(pickerOf(fixture)).not.toBeNull();

      component['model'].update((m) => ({ ...m, kind: 'expense' }));
      fixture.detectChanges();
      expect(pickerOf(fixture)).not.toBeNull();

      component['model'].update((m) => ({ ...m, kind: 'income' }));
      fixture.detectChanges();
      expect(pickerOf(fixture)).toBeNull();
    });

    it('should send the chosen asset with a single line', async () => {
      const { component, dialogRef } = configureDialog({
        providers: withNetWorthFlag(true),
      });
      component['model'].update((m) => ({
        ...m,
        name: 'Épargne mensuelle',
        kind: 'saving',
        assetId: ASSET_ID,
        money: { amount: 500, inputCurrency: 'CHF' },
      }));

      await component['handleSubmit']();

      expect(dialogRef.close).toHaveBeenCalledWith({
        mode: 'single',
        value: expect.objectContaining({ assetId: ASSET_ID }),
      });
    });

    it('should send an explicit null when no asset is chosen', async () => {
      const { component, dialogRef } = configureDialog({
        providers: withNetWorthFlag(true),
      });
      component['model'].update((m) => ({
        ...m,
        name: 'Loyer',
        money: { amount: 1200, inputCurrency: 'CHF' },
      }));

      await component['handleSubmit']();

      const { value } = dialogRef.close.mock.calls[0][0];
      expect(value.assetId).toBeNull();
    });

    it('should send the chosen asset with a spread, and none with the flag off', async () => {
      const on = configureDialog({ providers: withNetWorthFlag(true) });
      on.component['model'].update((m) => ({
        ...m,
        name: 'Épargne',
        kind: 'saving',
        assetId: ASSET_ID,
        money: { amount: 600, inputCurrency: 'CHF' },
      }));
      on.component['setMode']('spread');
      await on.component['handleSubmit']();

      expect(on.dialogRef.close).toHaveBeenCalledWith({
        mode: 'spread',
        value: expect.objectContaining({ assetId: ASSET_ID }),
      });

      TestBed.resetTestingModule();
      const off = configureDialog({ providers: withNetWorthFlag(false) });
      off.component['model'].update((m) => ({
        ...m,
        name: 'Épargne',
        kind: 'saving',
        assetId: ASSET_ID,
        money: { amount: 600, inputCurrency: 'CHF' },
      }));
      off.component['setMode']('spread');
      await off.component['handleSubmit']();

      const { value } = off.dialogRef.close.mock.calls[0][0];
      expect(value).not.toHaveProperty('assetId');
    });
  });

  describe('account field (PUL-378)', () => {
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
    const fill = (component: AddBudgetLineDialog) =>
      component['model'].update((m) => ({
        ...m,
        name: 'Loyer',
        money: { amount: 1500, inputCurrency: 'CHF' },
      }));
    const submitted = async (
      component: AddBudgetLineDialog,
      dialogRef: DialogRefMock,
    ) => {
      await component['handleSubmit']();
      return dialogRef.close.mock.calls[0][0].value;
    };

    it('CA1: shows the « Compte » field with the flag on', async () => {
      const { fixture } = configureDialog({
        providers: withTicketAssets(true),
      });
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(
        fixture.nativeElement.querySelector(
          'pulpe-account-picker-field mat-select',
        ),
      ).not.toBeNull();
      expect(accountLabel(fixture.nativeElement)).toBe(
        DIRECTIONAL_LABELS[fixture.componentInstance['model']().kind],
      );
    });

    it('CA3: starts on « Aucun » and sends an explicit null accountId', async () => {
      const { component, dialogRef } = configureDialog({
        providers: withTicketAssets(true),
      });
      fill(component);

      expect(component['model']().accountId).toBeNull();
      expect((await submitted(component, dialogRef)).accountId).toBeNull();
    });

    it('CA29: starts on the default account, which can be changed or cleared', async () => {
      const { component, dialogRef } = configureDialog({
        defaultAccountId: COMPTE_COURANT.id,
        providers: withTicketAssets(true),
      });
      fill(component);

      expect(component['model']().accountId).toBe(COMPTE_COURANT.id);
      expect((await submitted(component, dialogRef)).accountId).toBe(
        COMPTE_COURANT.id,
      );

      component['model'].update((m) => ({ ...m, accountId: REVOLUT.id }));
      dialogRef.close.mockClear();
      expect((await submitted(component, dialogRef)).accountId).toBe(
        REVOLUT.id,
      );

      component['model'].update((m) => ({ ...m, accountId: null }));
      dialogRef.close.mockClear();
      expect((await submitted(component, dialogRef)).accountId).toBeNull();
    });

    it('CA29: a spread carries the account on every occurrence', async () => {
      const { component, dialogRef } = configureDialog({
        defaultAccountId: COMPTE_COURANT.id,
        providers: withTicketAssets(true),
      });
      fill(component);
      component['setMode']('spread');

      expect((await submitted(component, dialogRef)).accountId).toBe(
        COMPTE_COURANT.id,
      );
    });

    it('CA2: with the flag off the field is absent and the payload has no accountId', async () => {
      const { fixture, component, dialogRef } = configureDialog({
        defaultAccountId: COMPTE_COURANT.id,
        providers: withTicketAssets(false),
      });
      fill(component);
      fixture.detectChanges();

      expect(
        fixture.nativeElement.querySelector(
          'pulpe-account-picker-field mat-select',
        ),
      ).toBeNull();
      expect(await submitted(component, dialogRef)).not.toHaveProperty(
        'accountId',
      );

      component['setMode']('spread');
      dialogRef.close.mockClear();
      expect(await submitted(component, dialogRef)).not.toHaveProperty(
        'accountId',
      );
    });

    it('hides « Compte » on « Remettre le mois prochain », which carries no account', () => {
      const { fixture, component } = configureDialog({
        providers: withTicketAssets(true),
      });
      component['model'].update((m) => ({ ...m, kind: 'income' }));
      fixture.detectChanges();
      expect(
        fixture.nativeElement.querySelector('pulpe-account-picker-field'),
      ).not.toBeNull();

      component['setIncomeOrigin']('repayNextMonth');
      fixture.detectChanges();

      expect(
        fixture.nativeElement.querySelector('pulpe-account-picker-field'),
      ).toBeNull();
    });
  });

  describe('counterpart account (PUL-392)', () => {
    const assets = [
      COMPTE_COURANT,
      LIVRET,
      CREDIT_AUTO,
      CHANTIER_DUPONT,
      COMPTE_COMMUN,
    ];
    const salaire = {
      id: '00000000-0000-4000-8000-0000000000a1',
      kind: 'income',
      amount: 6000,
      accountId: COMPTE_COURANT.id,
      assetId: null,
      checkedAt: '2026-11-01T08:00:00.000Z',
    };
    const configure = (accountId: string | null = COMPTE_COURANT.id) => {
      const postHog = createMockPostHogService();
      postHog.isFeatureEnabled.mockReturnValue(true);
      const context = configureDialog({
        defaultAccountId: accountId,
        providers: [
          { provide: PostHogService, useValue: postHog },
          {
            provide: AssetApi,
            useValue: {
              getNetWorth$: () => of(netWorthResponse(assets)),
            },
          },
          {
            provide: BudgetDetailsStore,
            useValue: {
              movementEffectMonth: () => ({
                ledger: {
                  budgetLines: [salaire],
                  transactions: [],
                  rollover: 0,
                },
                sectionAccountIds: [],
              }),
            },
          },
        ],
      });
      return context;
    };
    const render = async ({ fixture }: ReturnType<typeof configure>) => {
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    };
    const label = ({ fixture }: ReturnType<typeof configure>) =>
      fixture.nativeElement
        .querySelector('[list="counterpart"] mat-label')
        ?.textContent.trim() ?? null;

    it('CA9: a Dépense versée sur Compte commun keeps it as an Épargne, and back', async () => {
      const context = configure();
      const { component } = context;
      await render(context);
      component['model'].update((m) => ({
        ...m,
        assetId: COMPTE_COMMUN.id,
      }));

      component['setKind']('saving');
      expect(component['model']().assetId).toBe(COMPTE_COMMUN.id);
      component['setKind']('expense');
      expect(component['model']().assetId).toBe(COMPTE_COMMUN.id);
    });

    it('CA9: the counterpart the new nature does not offer is cleared, always across a Revenu', async () => {
      const context = configure();
      const { component } = context;
      await render(context);

      component['model'].update((m) => ({ ...m, assetId: CREDIT_AUTO.id }));
      component['setKind']('saving');
      expect(component['model']().assetId).toBeNull();

      component['setKind']('expense');
      component['model'].update((m) => ({ ...m, assetId: COMPTE_COMMUN.id }));
      component['setKind']('income');
      expect(component['model']().assetId).toBeNull();

      component['setKind']('saving');
      component['model'].update((m) => ({ ...m, assetId: LIVRET.id }));
      component['setKind']('income');
      expect(component['model']().assetId).toBeNull();
    });

    it('CA1, CA3: the field is named after its list, and a debt-only list reads « Dette remboursée »', async () => {
      const context = configure();
      await render(context);
      expect(label(context)).toBe('Versée sur');

      TestBed.resetTestingModule();
      const onlyDebts = configureDialog({
        providers: [
          {
            provide: PostHogService,
            useValue: Object.assign(createMockPostHogService(), {
              isFeatureEnabled: () => true,
            }),
          },
          {
            provide: AssetApi,
            useValue: {
              getNetWorth$: () => of(netWorthResponse([CREDIT_AUTO])),
            },
          },
        ],
      });
      await render(onlyDebts);
      expect(label(onlyDebts)).toBe('Dette remboursée');
    });

    it('CA2: « Compte » never offers the account chosen in « Versée sur »', async () => {
      const context = configure();
      const { component, fixture } = context;
      await render(context);

      component['model'].update((m) => ({ ...m, assetId: COMPTE_COMMUN.id }));
      fixture.detectChanges();

      const accountField = fixture.debugElement
        .queryAll(By.directive(AccountPickerField))
        .map((field) => field.componentInstance as AccountPickerField)
        .find((field) => field.list() === 'account');
      expect(accountField?.linkedId()).toBe(COMPTE_COMMUN.id);
    });

    it('CA3: moving « Compte » to a separated account clears what it no longer offers', async () => {
      const context = configure();
      const { component } = context;
      await render(context);

      component['model'].update((m) => ({ ...m, assetId: COMPTE_COMMUN.id }));
      component['setAccount'](CHANTIER_DUPONT.id);
      expect(component['model']().assetId).toBeNull();

      component['setKind']('saving');
      component['model'].update((m) => ({ ...m, assetId: LIVRET.id }));
      component['setAccount'](CHANTIER_DUPONT.id);
      expect(component['model']().assetId).toBeNull();
      component['setAccount'](COMPTE_COURANT.id);
      expect(component['model']().assetId).toBeNull();
    });

    it('CA3: the Revenu origin leaves with a separated « Compte », back on the regular one', async () => {
      const context = configure();
      const { component } = context;
      await render(context);
      component['setKind']('income');
      component['setIncomeOrigin']('asset');
      component['model'].update((m) => ({ ...m, assetId: LIVRET.id }));
      expect(component['isAssetOriginOffered']()).toBe(true);

      component['setAccount'](CHANTIER_DUPONT.id);

      expect(component['isAssetOriginOffered']()).toBe(false);
      expect(component['incomeOrigin']()).toBe('regular');
      expect(component['model']().assetId).toBeNull();
    });

    it('CA10: an Épargne without goal paid into Compte commun offers the Dépense, which keeps everything', async () => {
      const context = configure();
      const { fixture, component } = context;
      await render(context);
      component['setKind']('saving');
      component['model'].update((m) => ({
        ...m,
        assetId: COMPTE_COMMUN.id,
        money: { amount: 1500, inputCurrency: 'CHF' },
      }));
      fixture.detectChanges();

      const suggestion = fixture.nativeElement.querySelector(
        '[data-testid="expense-suggestion"]',
      );
      expect(suggestion.textContent.replace(/\s+/g, ' ').trim()).toMatch(
        /^Si ces 1.?500 paient un loyer ou des courses, c'est une Dépense\.$/,
      );
      fixture.nativeElement
        .querySelector('[data-testid="expense-suggestion-convert"]')
        .click();

      expect(component['model']()).toEqual(
        expect.objectContaining({
          kind: 'expense',
          assetId: COMPTE_COMMUN.id,
          accountId: COMPTE_COURANT.id,
        }),
      );
      expect(component['model']().money.amount).toBe(1500);
    });

    it('CA10: nothing with a goal, nor on an account of the budget', async () => {
      const context = configure();
      const { fixture, component } = context;
      await render(context);
      component['setKind']('saving');
      component['model'].update((m) => ({
        ...m,
        assetId: COMPTE_COMMUN.id,
        money: { amount: 1500, inputCurrency: 'CHF' },
      }));
      const shown = () => {
        fixture.detectChanges();
        return (
          fixture.nativeElement.querySelector(
            '[data-testid="expense-suggestion"]',
          ) !== null
        );
      };
      expect(shown()).toBe(true);

      component['model'].update((m) => ({
        ...m,
        savingsGoalId: SAVINGS_GOAL_ID,
      }));
      expect(shown()).toBe(false);

      component['model'].update((m) => ({
        ...m,
        savingsGoalId: null,
        assetId: LIVRET.id,
      }));
      expect(shown()).toBe(false);
    });

    it('CA4, CA11: the Dépense versée sur Compte commun announces both accounts, money first', async () => {
      const context = configure();
      const { fixture, component } = context;
      await render(context);
      component['model'].update((m) => ({
        ...m,
        name: 'Ma part du compte commun',
        assetId: COMPTE_COMMUN.id,
        isChecked: true,
        money: { amount: 1500, inputCurrency: 'CHF' },
      }));
      fixture.detectChanges();

      const text = (selector: string) =>
        Array.from<HTMLElement>(
          fixture.nativeElement.querySelectorAll(selector),
        ).map((node) =>
          (node.textContent ?? '').replace(/[\u202f\u00a0\s]+/g, ' ').trim(),
        );
      expect(text('[data-testid="movement-effect-verdict"]')).toEqual([
        'Ton disponible baisse de 1’500',
      ]);
      expect(text('[data-testid="movement-effect-account"]')).toEqual([
        'Compte courant −1’500 5’000 → 3’500',
        'Compte commun +1’500 4’000 → 5’500',
      ]);
    });
  });

  describe('currency create rules', () => {
    it('should initialize money slice with user currency', () => {
      const { component } = configureDialog({ userCurrency: 'EUR' });

      expect(component['model']().money.inputCurrency).toBe('EUR');
      expect(component['model']().money.amount).toBeNull();
    });

    it('should call convertWithMetadata with (amount, inputCurrency, userCurrency) and include metadata in payload when currencies differ', async () => {
      const { component, dialogRef, converter } = configureDialog({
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
        name: 'Loyer',
        kind: 'expense',
        recurrence: 'fixed',
        money: { amount: 150, inputCurrency: 'EUR' },
      }));

      await component['handleSubmit']();

      expect(converter.convertWithMetadata).toHaveBeenCalledWith(
        150,
        'EUR',
        'CHF',
      );
      expect(dialogRef.close).toHaveBeenCalledTimes(1);
      const { value: dto } = dialogRef.close.mock.calls[0][0];
      expect(dto.amount).toBe(180);
      expect(dto.originalAmount).toBe(150);
      expect(dto.originalCurrency).toBe('EUR');
      expect(dto.targetCurrency).toBe('CHF');
      expect(dto.exchangeRate).toBe(1.2);
    });

    it.each([
      ['total', { totalAmount: 180, totalOriginalAmount: 150 }],
      ['perMonth', { perMonthAmount: 180, perMonthOriginalAmount: 150 }],
    ] as const)(
      'should name both amounts of a spread after its mode: %s',
      async (mode, amounts) => {
        const { component, dialogRef, converter } = configureDialog({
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
          name: 'Assurance',
          kind: 'expense',
          money: { amount: 150, inputCurrency: 'EUR' },
        }));
        component['setMode']('spread');
        component['setAmountMode'](mode);

        await component['handleSubmit']();

        const { value } = dialogRef.close.mock.calls[0][0];
        expect(value).toMatchObject({
          ...amounts,
          originalCurrency: 'EUR',
          targetCurrency: 'CHF',
          exchangeRate: 1.2,
        });
        expect(value).not.toHaveProperty('originalAmount');
      },
    );

    it('should omit metadata fields from payload when inputCurrency equals userCurrency', async () => {
      const { component, dialogRef, converter } = configureDialog({
        userCurrency: 'CHF',
      });
      converter.convertWithMetadata.mockResolvedValue({
        convertedAmount: 1200,
        metadata: null,
      });

      component['model'].update((m) => ({
        ...m,
        name: 'Loyer',
        kind: 'expense',
        recurrence: 'fixed',
        money: { amount: 1200, inputCurrency: 'CHF' },
      }));

      await component['handleSubmit']();

      expect(converter.convertWithMetadata).toHaveBeenCalledWith(
        1200,
        'CHF',
        'CHF',
      );
      expect(dialogRef.close).toHaveBeenCalledTimes(1);
      const { value: dto } = dialogRef.close.mock.calls[0][0];
      expect(dto.amount).toBe(1200);
      expect(dto).not.toHaveProperty('originalAmount');
      expect(dto).not.toHaveProperty('originalCurrency');
      expect(dto).not.toHaveProperty('targetCurrency');
      expect(dto).not.toHaveProperty('exchangeRate');
    });
  });

  describe('savings withdrawal shortcut (saving kind)', () => {
    it('should render the pioche button only for the saving kind', () => {
      const { fixture, component } = configureDialog();

      component['model'].update((m) => ({ ...m, kind: 'saving' }));
      fixture.detectChanges();
      expect(
        fixture.nativeElement.querySelector(
          '[data-testid="open-savings-withdrawal"]',
        ),
      ).not.toBeNull();

      component['model'].update((m) => ({ ...m, kind: 'expense' }));
      fixture.detectChanges();
      expect(
        fixture.nativeElement.querySelector(
          '[data-testid="open-savings-withdrawal"]',
        ),
      ).toBeNull();
    });

    it('should close with savingsWithdrawal mode and no prefill when no amount was typed', () => {
      const { component, dialogRef } = configureDialog();

      component['requestSavingsWithdrawal']();

      expect(dialogRef.close).toHaveBeenCalledWith({
        mode: 'savingsWithdrawal',
      });
    });

    it('should carry the typed amount, trimmed name and input currency as prefill', () => {
      const { component, dialogRef } = configureDialog();
      component['model'].update((m) => ({
        ...m,
        name: '  Vacances  ',
        kind: 'saving',
        money: { amount: 250, inputCurrency: 'CHF' },
      }));

      component['requestSavingsWithdrawal']();

      expect(dialogRef.close).toHaveBeenCalledWith({
        mode: 'savingsWithdrawal',
        prefill: { amount: 250, source: 'Vacances', inputCurrency: 'CHF' },
      });
    });
  });

  // PUL-329 v2 — les trois origines d'un revenu sont exclusives : une prévision
  // tirée d'un objectif n'est ni une pioche PUL-292 ni une ligne pointable, et
  // rien ne doit pouvoir en soumettre deux à la fois.
  describe('income origin (PUL-329 v2)', () => {
    const asPlannedWithdrawal = () => {
      const context = configureDialog();
      context.component['model'].update((m) => ({
        ...m,
        name: 'Apport cuisine',
        kind: 'income',
        recurrence: 'one_off',
        money: { amount: 500, inputCurrency: 'CHF' },
      }));
      context.component['setIncomeOrigin']('savingsGoal');
      return context;
    };

    it('refuses to submit until a goal is picked', () => {
      const { component } = asPlannedWithdrawal();

      expect(component['canSubmit']()).toBe(false);

      component['model'].update((m) => ({
        ...m,
        sourceSavingsGoalId: SAVINGS_GOAL_ID,
      }));

      expect(component['canSubmit']()).toBe(true);
    });

    it('sends the source and never a checked forecast', async () => {
      const { component, dialogRef } = asPlannedWithdrawal();
      component['model'].update((m) => ({
        ...m,
        sourceSavingsGoalId: SAVINGS_GOAL_ID,
        isChecked: true,
      }));

      await component['handleSubmit']();

      const { value: dto } = dialogRef.close.mock.calls[0][0];
      expect(dto.sourceSavingsGoalId).toBe(SAVINGS_GOAL_ID);
      expect(dto.checkedAt).toBeNull();
    });

    it('drops the picked goal as soon as the origin changes', () => {
      const { component } = asPlannedWithdrawal();
      component['model'].update((m) => ({
        ...m,
        sourceSavingsGoalId: SAVINGS_GOAL_ID,
      }));

      component['setIncomeOrigin']('repayNextMonth');

      expect(component['model']().sourceSavingsGoalId).toBeNull();
    });

    it('drops the picked goal as soon as the kind stops being an income', () => {
      const { component } = asPlannedWithdrawal();
      component['model'].update((m) => ({
        ...m,
        sourceSavingsGoalId: SAVINGS_GOAL_ID,
      }));

      component['onKindChange']('expense');

      expect(component['incomeOrigin']()).toBe('regular');
      expect(component['model']().sourceSavingsGoalId).toBeNull();
    });

    it('omits the source entirely on an ordinary income', async () => {
      const { component, dialogRef } = configureDialog();
      component['model'].update((m) => ({
        ...m,
        name: 'Salaire',
        kind: 'income',
        recurrence: 'fixed',
        money: { amount: 5000, inputCurrency: 'CHF' },
      }));

      await component['handleSubmit']();

      const { value: dto } = dialogRef.close.mock.calls[0][0];
      expect(dto).not.toHaveProperty('sourceSavingsGoalId');
    });

    it('routes the PUL-292 origin to the savings-withdrawal flow, not to a line', async () => {
      const { component, dialogRef } = configureDialog();
      component['model'].update((m) => ({
        ...m,
        name: 'Coup dur',
        kind: 'income',
        recurrence: 'one_off',
        money: { amount: 250, inputCurrency: 'CHF' },
      }));
      component['setIncomeOrigin']('repayNextMonth');

      await component['handleSubmit']();

      expect(dialogRef.close).toHaveBeenCalledWith(
        expect.objectContaining({ mode: 'savingsWithdrawal' }),
      );
    });
  });

  // « Tiré de mon patrimoine » : un revenu tiré d'un élément `own`. Il prend
  // la place de l'origine objectif (jamais les deux dans la requête) et ne
  // s'offre que si le flag est actif et qu'il existe un élément à débiter.
  describe('income drawn from an asset', () => {
    const ownAsset = (overrides: Partial<Asset> = {}) =>
      buildAsset({
        id: ASSET_ID,
        recordedValue: 3_000,
        latestValue: 3_000,
        convertedValue: 3_000,
        ...overrides,
      });

    const configureIncome = async (isEnabled: boolean, assets: Asset[]) => {
      const postHog = createMockPostHogService();
      postHog.isFeatureEnabled.mockReturnValue(isEnabled);
      const context = configureDialog({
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
                    assets,
                  },
                }),
            },
          },
        ],
      });
      context.component['model'].update((m) => ({
        ...m,
        name: 'Retrait livret',
        kind: 'income',
        recurrence: 'one_off',
        money: { amount: 1000, inputCurrency: 'CHF' },
      }));
      context.fixture.detectChanges();
      await context.fixture.whenStable();
      context.fixture.detectChanges();
      return context;
    };

    const originOptions = async (
      fixture: ComponentFixture<unknown>,
    ): Promise<string[]> => {
      fixture.nativeElement
        .querySelector(
          '[data-testid="new-line-income-origin"] .mat-mdc-select-trigger',
        )!
        .dispatchEvent(new Event('click'));
      fixture.detectChanges();
      await fixture.whenStable();
      return Array.from(
        document.querySelectorAll('.cdk-overlay-container mat-option'),
      ).map((option) => (option.textContent ?? '').trim());
    };

    it('is offered last when the flag is on and an own asset is active', async () => {
      const { fixture, component } = await configureIncome(true, [ownAsset()]);

      expect(component['isAssetOriginOffered']()).toBe(true);
      expect((await originOptions(fixture)).at(-1)).toBe(
        'Tiré de mon patrimoine',
      );
    });

    it('is not offered with the flag off, even when assets exist', async () => {
      const { fixture, component } = await configureIncome(false, [ownAsset()]);

      expect(component['isAssetOriginOffered']()).toBe(false);
      expect(await originOptions(fixture)).not.toContain(
        'Tiré de mon patrimoine',
      );
    });

    it('is not offered without an active own asset', async () => {
      const { component } = await configureIncome(true, [
        ownAsset({ archivedAt: '2026-10-01T08:00:00.000Z' }),
        ownAsset({
          id: '00000000-0000-4000-8000-0000000000f4',
          direction: 'owe',
        }),
      ]);

      expect(component['isAssetOriginOffered']()).toBe(false);
    });

    it('shows the « Tiré de » picker only for this origin', async () => {
      const { fixture, component } = await configureIncome(true, [ownAsset()]);
      const picker = () =>
        fixture.nativeElement.querySelector('[list="counterpart"]');

      expect(picker()).toBeNull();

      component['setIncomeOrigin']('asset');
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(picker()).not.toBeNull();
      expect(picker().querySelector('mat-label').textContent.trim()).toBe(
        'Tiré de',
      );
    });

    it('keeps only one origin when the user switches between asset and goal', async () => {
      const { component } = await configureIncome(true, [ownAsset()]);

      component['setIncomeOrigin']('asset');
      component['model'].update((m) => ({ ...m, assetId: ASSET_ID }));
      component['setIncomeOrigin']('savingsGoal');
      expect(component['model']().assetId).toBeNull();

      component['model'].update((m) => ({
        ...m,
        sourceSavingsGoalId: SAVINGS_GOAL_ID,
      }));
      component['setIncomeOrigin']('asset');
      expect(component['model']().sourceSavingsGoalId).toBeNull();
    });

    it('drops the asset as soon as the kind stops being an income', async () => {
      const { component } = await configureIncome(true, [ownAsset()]);
      component['setIncomeOrigin']('asset');
      component['model'].update((m) => ({ ...m, assetId: ASSET_ID }));

      component['onKindChange']('expense');

      expect(component['incomeOrigin']()).toBe('regular');
      expect(component['model']().assetId).toBeNull();
    });

    it('sends the asset, no goal source, and keeps the « Déjà pointé » toggle', async () => {
      const { component, dialogRef } = await configureIncome(true, [
        ownAsset(),
      ]);
      component['setIncomeOrigin']('asset');
      component['model'].update((m) => ({
        ...m,
        assetId: ASSET_ID,
        isChecked: true,
      }));

      await component['handleSubmit']();

      const { value: dto } = dialogRef.close.mock.calls[0][0];
      expect(dto.assetId).toBe(ASSET_ID);
      expect(dto).not.toHaveProperty('sourceSavingsGoalId');
      expect(dto.checkedAt).not.toBeNull();
    });

    it('saves a plain Revenu when « Aucun » stays picked', async () => {
      const { component, dialogRef } = await configureIncome(true, [
        ownAsset(),
      ]);
      component['setIncomeOrigin']('asset');

      expect(component['canSubmit']()).toBe(true);
      await component['handleSubmit']();

      const { value: dto } = dialogRef.close.mock.calls[0][0];
      expect(dto.assetId).toBeNull();
    });
  });

  describe('a11y conversion error announcement', () => {
    beforeEach(() => TestBed.resetTestingModule());

    it('should expose role="alert" on the conversion error block when conversionError is true', () => {
      const { fixture, component } = configureDialog();

      component['conversionError'].set(true);
      fixture.detectChanges();

      const errorEl = fixture.nativeElement.querySelector('p[role="alert"]');
      expect(errorEl).not.toBeNull();
      expect(errorEl?.textContent?.trim().length).toBeGreaterThan(0);
    });

    it('should NOT render the alert element when conversionError is false', () => {
      const { fixture, component } = configureDialog();

      component['conversionError'].set(false);
      fixture.detectChanges();

      const errorEl = fixture.nativeElement.querySelector('p[role="alert"]');
      expect(errorEl).toBeNull();
    });
  });
});
