import { TestBed, type ComponentFixture } from '@angular/core/testing';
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
import { describe, it, expect, beforeEach, vi, type Mock } from 'vitest';
import { MatDialogRef, MAT_DIALOG_DATA } from '@angular/material/dialog';
import { provideTranslocoForTest } from '@app/testing/transloco-testing';
import { UserSettingsStore } from '@core/user-settings';
import { PostHogService } from '@core/analytics/posthog';
import { AssetApi } from '@core/asset/asset-api';
import { CurrencyConverterService } from '@core/currency';
import { createMockDataCache } from '@core/testing';
import { createMockPostHogService } from '@app/testing/mock-posthog';
import type { TemplateLine } from 'pulpe-shared';
import { TemplateDetailsStore } from '../services/template-details-store';
import {
  EditTemplateLineDialog,
  type EditTemplateLineDialogData,
} from './edit-template-line-dialog';
import type { TemplateLineFormInput } from '../services/template-line-store';

const baseLine: TemplateLine = {
  id: 'line-1',
  templateId: 'template-1',
  savingsGoalId: null,
  assetId: null,
  name: 'Loyer',
  amount: 1500,
  kind: 'expense',
  recurrence: 'fixed',
  description: '',
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
};

const ASSET_ID = '00000000-0000-4000-8000-0000000000f3';

interface SetupOptions {
  line?: TemplateLine;
  templateName?: string;
  providers?: Provider[];
  defaultAccountId?: string | null;
}

function setup(options: SetupOptions = {}): {
  fixture: ComponentFixture<EditTemplateLineDialog>;
  component: EditTemplateLineDialog;
  dialogRef: { close: Mock };
  converter: { convertWithMetadata: Mock };
} {
  const dialogRef = { close: vi.fn() };
  const converter = {
    convertWithMetadata: vi
      .fn()
      .mockResolvedValue({ convertedAmount: 0, metadata: null }),
  };

  const mockUserSettings = {
    currency: signal('CHF' as const),
    settings: signal(null),
    showCurrencySelector: signal(false),
    locale: signal('fr' as const),
    defaultAccountId: signal<string | null>(options.defaultAccountId ?? null),
  };

  const data: EditTemplateLineDialogData = {
    line: options.line,
    templateName: options.templateName ?? 'Mon modèle',
  };

  TestBed.configureTestingModule({
    imports: [EditTemplateLineDialog],
    providers: [
      provideZonelessChangeDetection(),
      ...provideTranslocoForTest(),
      { provide: MatDialogRef, useValue: dialogRef },
      { provide: MAT_DIALOG_DATA, useValue: data },
      { provide: UserSettingsStore, useValue: mockUserSettings },
      { provide: CurrencyConverterService, useValue: converter },
      ...(options.providers ?? []),
    ],
  });

  const fixture = TestBed.createComponent(EditTemplateLineDialog);
  return {
    fixture,
    component: fixture.componentInstance,
    dialogRef,
    converter,
  };
}

describe('EditTemplateLineDialog', () => {
  describe('Create mode (no line)', () => {
    let component: EditTemplateLineDialog;

    beforeEach(() => {
      ({ component } = setup({ templateName: 'Mon modèle' }));
    });

    it('should create the component', () => {
      expect(component).toBeTruthy();
    });

    it('should not be in edit mode', () => {
      expect(component['isEditMode']()).toBe(false);
    });

    it('should initialize form with default values', () => {
      expect(component['model']().name).toBe('');
      expect(component['model']().money.amount).toBeNull();
      expect(component['model']().kind).toBe('expense');
    });

    it('should mark form invalid when empty', () => {
      expect(component['addForm']().valid()).toBe(false);
    });

    it('should validate name required', () => {
      component['model'].update((m) => ({ ...m, name: '' }));
      const errors = component['addForm'].name().errors();
      expect(errors.some((e: { kind: string }) => e.kind === 'required')).toBe(
        true,
      );
    });

    it('should validate amount min 0.01', () => {
      component['model'].update((m) => ({
        ...m,
        money: { ...m.money, amount: 0 },
      }));
      const errors = component['addForm'].money.amount().errors();
      expect(errors.some((e: { kind: string }) => e.kind === 'min')).toBe(true);
    });

    it('should become valid with correct inputs', () => {
      component['model'].update((m) => ({
        ...m,
        name: 'Salaire',
        money: { ...m.money, amount: 5000 },
        kind: 'income' as const,
      }));
      expect(component['addForm']().valid()).toBe(true);
    });
  });

  describe('Edit mode (line provided)', () => {
    let component: EditTemplateLineDialog;

    beforeEach(() => {
      ({ component } = setup({ line: baseLine }));
    });

    it('should be in edit mode', () => {
      expect(component['isEditMode']()).toBe(true);
    });

    it('should pre-fill form with line values', () => {
      expect(component['model']().name).toBe('Loyer');
      expect(component['model']().money.amount).toBe(1500);
      expect(component['model']().kind).toBe('expense');
    });

    it('should be valid when form is pre-filled from existing line', () => {
      expect(component['addForm']().valid()).toBe(true);
    });
  });

  describe('Submit', () => {
    it('should close with form values when valid', async () => {
      const { component, dialogRef, converter } = setup({ line: baseLine });
      converter.convertWithMetadata.mockResolvedValue({
        convertedAmount: 1600,
        metadata: null,
      });
      component['model'].update((m) => ({
        ...m,
        name: '  Loyer Updated  ',
        money: { ...m.money, amount: 1600 },
      }));

      await component.handleSubmit();

      expect(dialogRef.close).toHaveBeenCalledOnce();
      const closeArg = dialogRef.close.mock
        .calls[0][0] as TemplateLineFormInput;
      expect(closeArg.name).toBe('Loyer Updated');
      expect(closeArg.amount).toBe(1600);
      expect(closeArg.kind).toBe('expense');
    });

    it('should NOT close when form is invalid', async () => {
      const { component, dialogRef } = setup();
      component['model'].update((m) => ({
        ...m,
        name: '',
        money: { ...m.money, amount: 0 },
      }));

      await component.handleSubmit();

      expect(dialogRef.close).not.toHaveBeenCalled();
    });
  });

  describe('Cancel', () => {
    it('should close the dialog with no value', () => {
      const { component, dialogRef } = setup({ line: baseLine });

      component.handleCancel();

      expect(dialogRef.close).toHaveBeenCalledWith();
    });
  });
});

interface CurrencySetupOptions {
  line?: TemplateLine;
  userCurrency: 'CHF' | 'EUR';
}

function setupWithCurrency(options: CurrencySetupOptions): {
  fixture: ComponentFixture<EditTemplateLineDialog>;
  component: EditTemplateLineDialog;
  dialogRef: { close: Mock };
  converter: { convertWithMetadata: Mock };
  settings: {
    currency: ReturnType<typeof signal<'CHF' | 'EUR'>>;
  };
} {
  const dialogRef = { close: vi.fn() };
  const converter = {
    convertWithMetadata: vi
      .fn()
      .mockResolvedValue({ convertedAmount: 0, metadata: null }),
  };
  const settings = {
    currency: signal<'CHF' | 'EUR'>(options.userCurrency),
  };

  const data: EditTemplateLineDialogData = {
    line: options.line,
    templateName: 'Mon modèle',
  };

  TestBed.configureTestingModule({
    imports: [EditTemplateLineDialog],
    providers: [
      provideZonelessChangeDetection(),
      ...provideTranslocoForTest(),
      { provide: MatDialogRef, useValue: dialogRef },
      { provide: MAT_DIALOG_DATA, useValue: data },
      { provide: UserSettingsStore, useValue: settings },
      { provide: CurrencyConverterService, useValue: converter },
    ],
  });

  const fixture = TestBed.createComponent(EditTemplateLineDialog);
  return {
    fixture,
    component: fixture.componentInstance,
    dialogRef,
    converter,
    settings,
  };
}

describe('EditTemplateLineDialog — Create mode currency rules', () => {
  beforeEach(() => TestBed.resetTestingModule());

  it('B4: should initialize inputCurrency to user currency', () => {
    const { component } = setupWithCurrency({
      userCurrency: 'EUR',
    });

    expect(component['model']().money.inputCurrency).toBe('EUR');
  });

  it('B6: should call convertWithMetadata and include metadata in result when currencies differ', async () => {
    const { component, dialogRef, converter } = setupWithCurrency({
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
      name: 'Charges',
      money: { ...m.money, amount: 150, inputCurrency: 'EUR' as const },
      kind: 'expense' as const,
    }));

    await component.handleSubmit();

    expect(converter.convertWithMetadata).toHaveBeenCalledWith(
      150,
      'EUR',
      'CHF',
    );
    expect(dialogRef.close).toHaveBeenCalledTimes(1);
    const result = dialogRef.close.mock.calls[0][0];
    expect(result.amount).toBe(180);
    expect(result.originalAmount).toBe(150);
    expect(result.originalCurrency).toBe('EUR');
  });

  it('B7: should block submit and set conversionError when convertWithMetadata throws', async () => {
    const { component, dialogRef, converter } = setupWithCurrency({
      userCurrency: 'CHF',
    });

    converter.convertWithMetadata.mockRejectedValue(new Error('rate down'));
    component['model'].update((m) => ({
      ...m,
      name: 'Charges',
      money: { ...m.money, amount: 100, inputCurrency: 'EUR' as const },
      kind: 'expense' as const,
    }));

    await component.handleSubmit();

    expect(dialogRef.close).not.toHaveBeenCalled();
    expect(component['conversionError']()).toBe(true);
  });

  it('B8: should omit metadata fields from result when inputCurrency equals userCurrency', async () => {
    const { component, dialogRef, converter } = setupWithCurrency({
      userCurrency: 'CHF',
    });

    converter.convertWithMetadata.mockResolvedValue({
      convertedAmount: 50,
      metadata: null,
    });

    component['model'].update((m) => ({
      ...m,
      name: 'Charges',
      money: { ...m.money, amount: 50 },
      kind: 'expense' as const,
    }));

    await component.handleSubmit();

    expect(dialogRef.close).toHaveBeenCalledTimes(1);
    const result = dialogRef.close.mock.calls[0][0];
    expect(result.amount).toBe(50);
    expect(result).not.toHaveProperty('originalAmount');
    expect(result).not.toHaveProperty('originalCurrency');
  });

  it('B18: with no data.line, should resolve to create-mode behavior (isEditMode false)', () => {
    const { component } = setupWithCurrency({
      userCurrency: 'CHF',
    });

    expect(component['isEditMode']()).toBe(false);
    expect(component['model']().money.inputCurrency).toBe('CHF');
  });
});

describe('EditTemplateLineDialog — Edit mode currency rules', () => {
  beforeEach(() => TestBed.resetTestingModule());

  const altLine: TemplateLine = {
    ...baseLine,
    amount: 1800,
    originalAmount: 1500,
    originalCurrency: 'EUR',
    targetCurrency: 'CHF',
    exchangeRate: 1.2,
  } as TemplateLine;

  it('B13: should initialize inputCurrency to originalCurrency when present, else user currency', () => {
    const { component: c1 } = setupWithCurrency({
      line: altLine,
      userCurrency: 'CHF',
    });
    expect(c1['model']().money.inputCurrency).toBe('EUR');

    TestBed.resetTestingModule();

    const { component: c2 } = setupWithCurrency({
      line: baseLine,
      userCurrency: 'CHF',
    });
    expect(c2['model']().money.inputCurrency).toBe('CHF');
  });

  it('B14: should include metadata in result when picker is visible (alternate-currency edit)', async () => {
    const { component, dialogRef, converter } = setupWithCurrency({
      line: altLine,
      userCurrency: 'CHF',
    });

    converter.convertWithMetadata.mockResolvedValue({
      convertedAmount: 1900,
      metadata: {
        originalAmount: 1600,
        originalCurrency: 'EUR',
        targetCurrency: 'CHF',
        exchangeRate: 1.1875,
      },
    });

    component['model'].update((m) => ({
      ...m,
      money: { ...m.money, amount: 1600 },
    }));

    await component.handleSubmit();

    expect(converter.convertWithMetadata).toHaveBeenCalledWith(
      1600,
      'EUR',
      'CHF',
    );
    expect(dialogRef.close).toHaveBeenCalledTimes(1);
    const result = dialogRef.close.mock.calls[0][0];
    expect(result.amount).toBe(1900);
    expect(result.originalAmount).toBe(1600);
    expect(result.originalCurrency).toBe('EUR');
    expect(result.targetCurrency).toBe('CHF');
    expect(result.exchangeRate).toBe(1.1875);
  });

  it('B15: should omit metadata from result when picker is hidden (mono-currency edit, converter short-circuits)', async () => {
    const { component, dialogRef, converter } = setupWithCurrency({
      line: baseLine,
      userCurrency: 'CHF',
    });

    converter.convertWithMetadata.mockResolvedValue({
      convertedAmount: 1800,
      metadata: null,
    });

    component['model'].update((m) => ({
      ...m,
      money: { ...m.money, amount: 1800 },
    }));

    await component.handleSubmit();

    expect(converter.convertWithMetadata).toHaveBeenCalledWith(
      1800,
      'CHF',
      'CHF',
    );
    expect(dialogRef.close).toHaveBeenCalledTimes(1);
    const result = dialogRef.close.mock.calls[0][0];
    expect(result.amount).toBe(1800);
    expect(result).not.toHaveProperty('originalAmount');
    expect(result).not.toHaveProperty('originalCurrency');
  });

  it('B16: should block submit and set conversionError on alternate-currency edit when converter throws', async () => {
    const { component, dialogRef, converter } = setupWithCurrency({
      line: altLine,
      userCurrency: 'CHF',
    });

    converter.convertWithMetadata.mockRejectedValue(new Error('rate down'));
    component['model'].update((m) => ({
      ...m,
      money: { ...m.money, amount: 1600 },
    }));

    await component.handleSubmit();

    expect(dialogRef.close).not.toHaveBeenCalled();
    expect(component['conversionError']()).toBe(true);
  });

  it('B19: with data.line provided, should resolve to edit-mode behavior (isEditMode true)', () => {
    const { component } = setupWithCurrency({
      line: baseLine,
      userCurrency: 'CHF',
    });

    expect(component['isEditMode']()).toBe(true);
    expect(component['model']().name).toBe('Loyer');
  });
});

describe('EditTemplateLineDialog — asset link', () => {
  beforeEach(() => TestBed.resetTestingModule());

  const withNetWorthFlag = (isEnabled: boolean): Provider[] => {
    const postHog = createMockPostHogService();
    postHog.isFeatureEnabled.mockReturnValue(isEnabled);
    return [
      { provide: PostHogService, useValue: postHog },
      {
        provide: AssetApi,
        useValue: {
          cache: createMockDataCache(),
          getNetWorth$: () => new Subject(),
        },
      },
    ];
  };
  const savingLine: TemplateLine = {
    ...baseLine,
    kind: 'saving',
    assetId: ASSET_ID,
  };
  const setupWithFlag = (isEnabled: boolean) => {
    const dialog = setup({
      line: savingLine,
      providers: withNetWorthFlag(isEnabled),
    });
    dialog.converter.convertWithMetadata.mockResolvedValue({
      convertedAmount: savingLine.amount,
      metadata: null,
    });
    return dialog;
  };

  it('should offer no asset field and add no assetId key with the flag off', async () => {
    const { fixture, component, dialogRef } = setupWithFlag(false);
    fixture.detectChanges();

    await component.handleSubmit();

    expect(
      fixture.nativeElement.querySelector('[list="counterpart"] mat-select'),
    ).toBeNull();
    expect(dialogRef.close.mock.calls[0][0]).not.toHaveProperty('assetId');
  });

  it('should keep the linked asset in the result when nothing changes', async () => {
    const { component, dialogRef } = setupWithFlag(true);

    await component.handleSubmit();

    expect(dialogRef.close.mock.calls[0][0].assetId).toBe(ASSET_ID);
  });

  it('should clear the asset when the kind changes', async () => {
    const { component, dialogRef } = setupWithFlag(true);

    component['setKind']('expense');
    await component.handleSubmit();

    expect(dialogRef.close.mock.calls[0][0].assetId).toBeNull();
  });
});

describe('EditTemplateLineDialog — account field (PUL-378)', () => {
  beforeEach(() => TestBed.resetTestingModule());

  const withTicketAssets = (isEnabled: boolean): Provider[] => {
    const postHog = createMockPostHogService();
    postHog.isFeatureEnabled.mockReturnValue(isEnabled);
    return [
      { provide: PostHogService, useValue: postHog },
      {
        provide: AssetApi,
        useValue: {
          cache: createMockDataCache(),
          getNetWorth$: () => of(netWorthResponse(TICKET_ASSETS)),
        },
      },
    ];
  };
  const open = async (options: SetupOptions, isEnabled = true) => {
    const context = setup({
      ...options,
      providers: withTicketAssets(isEnabled),
    });
    context.converter.convertWithMetadata.mockResolvedValue({
      convertedAmount: 1500,
      metadata: null,
    });
    context.fixture.detectChanges();
    await context.fixture.whenStable();
    context.fixture.detectChanges();
    return context;
  };
  const fillAndSubmit = async (
    context: Awaited<ReturnType<typeof open>>,
  ): Promise<TemplateLineFormInput> => {
    context.component['model'].update((m) => ({
      ...m,
      name: 'Loyer',
      money: { amount: 1500, inputCurrency: 'CHF' },
    }));
    await context.component.handleSubmit();
    return context.dialogRef.close.mock.calls.at(-1)![0];
  };

  it('CA2: flag off, a new line sends no accountId', async () => {
    const context = await open({ defaultAccountId: COMPTE_COURANT.id }, false);

    expect(await fillAndSubmit(context)).not.toHaveProperty('accountId');
  });

  it('CA1, CA3: a new line shows « Compte » on « Aucun » and sends the null', async () => {
    const context = await open({});

    expect(
      context.fixture.nativeElement.querySelector(
        'pulpe-account-picker-field mat-select',
      ),
    ).not.toBeNull();
    expect((await fillAndSubmit(context)).accountId).toBeNull();
  });

  it('CA29: a new line starts on the default account', async () => {
    const context = await open({ defaultAccountId: COMPTE_COURANT.id });

    expect((await fillAndSubmit(context)).accountId).toBe(COMPTE_COURANT.id);
  });

  it('CA30: an existing line keeps its own account, never the default', async () => {
    const context = await open({
      line: { ...baseLine, accountId: REVOLUT.id },
      defaultAccountId: COMPTE_COURANT.id,
    });

    expect(context.component['model']().accountId).toBe(REVOLUT.id);
    expect((await fillAndSubmit(context)).accountId).toBe(REVOLUT.id);
  });

  it('CA2, CA26: flag off, an edit sends no accountId and the field is absent', async () => {
    const context = await open(
      { line: { ...baseLine, accountId: REVOLUT.id } },
      false,
    );

    expect(
      context.fixture.nativeElement.querySelector(
        'pulpe-account-picker-field mat-select',
      ),
    ).toBeNull();
    expect(await fillAndSubmit(context)).not.toHaveProperty('accountId');
  });

  it('CA25: blocks saving when « Compte » and « Versée sur » are the same item', async () => {
    const context = await open({
      line: {
        ...baseLine,
        kind: 'saving',
        assetId: LIVRET.id,
        accountId: LIVRET.id,
      },
    });

    expect(context.component['accountErrorKey']()).toBe(
      'netWorth.account.sameAsLink',
    );
    expect(context.component['canSubmit']()).toBe(false);
  });

  it('CA25: on a new line, an account picked by hand stays when the link takes it', async () => {
    const context = await open({});
    context.component['model'].update((m) => ({
      ...m,
      kind: 'saving',
      accountId: LIVRET.id,
    }));

    context.component['setAssetLink'](LIVRET.id);

    expect(context.component['model']().accountId).toBe(LIVRET.id);
    expect(context.component['accountErrorKey']()).toBe(
      'netWorth.account.sameAsLink',
    );
  });

  it('CA45: on a new line, choosing the prefilled account as the link frees « Compte »', async () => {
    const context = await open({ defaultAccountId: LIVRET.id });
    context.component['model'].update((m) => ({ ...m, kind: 'saving' }));

    context.component['setAssetLink'](LIVRET.id);

    expect(context.component['model']().accountId).toBeNull();
  });
});

describe('EditTemplateLineDialog — counterpart account (PUL-392)', () => {
  beforeEach(() => TestBed.resetTestingModule());

  const open = async (
    line: TemplateLine | undefined,
    assets = [
      COMPTE_COURANT,
      LIVRET,
      CREDIT_AUTO,
      CHANTIER_DUPONT,
      COMPTE_COMMUN,
    ],
  ) => {
    const postHog = createMockPostHogService();
    postHog.isFeatureEnabled.mockReturnValue(true);
    const dialog = setup({
      line,
      defaultAccountId: COMPTE_COURANT.id,
      providers: [
        { provide: PostHogService, useValue: postHog },
        {
          provide: AssetApi,
          useValue: {
            cache: createMockDataCache(),
            getNetWorth$: () => of(netWorthResponse(assets)),
          },
        },
      ],
    });
    dialog.converter.convertWithMetadata.mockImplementation(
      async (amount: number) => ({ convertedAmount: amount, metadata: null }),
    );
    dialog.fixture.detectChanges();
    await dialog.fixture.whenStable();
    dialog.fixture.detectChanges();
    return dialog;
  };

  it('CA5: a new Dépense line is paid into Compte commun and sends it', async () => {
    const { fixture, component, dialogRef } = await open(undefined);
    component['model'].update((m) => ({
      ...m,
      name: 'Ma part du compte commun',
      kind: 'expense',
      assetId: COMPTE_COMMUN.id,
      accountId: COMPTE_COURANT.id,
      money: { amount: 1500, inputCurrency: 'CHF' },
    }));
    fixture.detectChanges();

    expect(
      fixture.nativeElement
        .querySelector('[list="counterpart"] mat-label')
        .textContent.trim(),
    ).toBe('Versée sur');
    await component.handleSubmit();

    expect(dialogRef.close.mock.calls[0][0]).toEqual(
      expect.objectContaining({
        assetId: COMPTE_COMMUN.id,
        accountId: COMPTE_COURANT.id,
      }),
    );
  });

  it('CA5: a Revenu line has no counterpart field', async () => {
    const { fixture, component } = await open(undefined);

    component['setKind']('income');
    fixture.detectChanges();

    expect(
      fixture.nativeElement.querySelector('[list="counterpart"]'),
    ).toBeNull();
  });

  it('CA9: the account follows between Dépense and Épargne, and goes across a Revenu', async () => {
    const { component } = await open({
      ...baseLine,
      kind: 'expense',
      assetId: COMPTE_COMMUN.id,
      accountId: COMPTE_COURANT.id,
    });

    component['setKind']('saving');
    expect(component['model']().assetId).toBe(COMPTE_COMMUN.id);
    component['setKind']('income');
    expect(component['model']().assetId).toBeNull();
  });

  it('CA14: a stored counterpart the list no longer offers survives a nature round trip', async () => {
    const { component } = await open(
      {
        ...baseLine,
        kind: 'expense',
        assetId: COMPTE_COMMUN.id,
        accountId: COMPTE_COURANT.id,
      },
      [
        COMPTE_COURANT,
        CREDIT_AUTO,
        { ...COMPTE_COMMUN, separatedFromBudget: false },
      ],
    );

    component['setKind']('income');
    expect(component['model']().assetId).toBeNull();
    component['setKind']('expense');
    expect(component['model']().assetId).toBe(COMPTE_COMMUN.id);
  });

  it('CA3: moving « Compte » to a separated account clears the counterpart it no longer offers', async () => {
    const { component } = await open({
      ...baseLine,
      kind: 'saving',
      assetId: LIVRET.id,
      accountId: COMPTE_COURANT.id,
    });

    component['setAccount'](CHANTIER_DUPONT.id);

    expect(component['model']().assetId).toBeNull();
  });
});

describe('EditTemplateLineDialog — movement effect (PUL-389)', () => {
  beforeEach(() => TestBed.resetTestingModule());

  const open = async (options: SetupOptions) => {
    const postHog = createMockPostHogService();
    postHog.isFeatureEnabled.mockReturnValue(true);
    const context = setup({
      ...options,
      providers: [
        { provide: PostHogService, useValue: postHog },
        {
          provide: AssetApi,
          useValue: {
            cache: createMockDataCache(),
            getNetWorth$: () =>
              of(netWorthResponse([...TICKET_ASSETS, CHANTIER_DUPONT])),
          },
        },
        {
          provide: TemplateDetailsStore,
          useValue: {
            allLines: () => [baseLine],
            separatedAccounts: () => [],
          },
        },
      ],
    });
    context.fixture.detectChanges();
    await context.fixture.whenStable();
    context.fixture.detectChanges();
    return context;
  };
  const lines = (
    { fixture }: Awaited<ReturnType<typeof open>>,
    testId: string,
  ) =>
    Array.from<HTMLElement>(
      fixture.nativeElement.querySelectorAll(`[data-testid="${testId}"]`),
    ).map((node) =>
      (node.textContent ?? '').replace(/[\u202f\u00a0\s]+/g, ' ').trim(),
    );

  it('CA28: a separated line leaves the starting disponible still and shows no account line', async () => {
    const context = await open({});
    expect(lines(context, 'movement-effect-verdict')).toEqual([]);

    context.component['model'].update((m) => ({
      ...m,
      money: { amount: 200, inputCurrency: 'CHF' },
      accountId: CHANTIER_DUPONT.id,
    }));
    context.fixture.detectChanges();

    expect(lines(context, 'movement-effect-verdict')).toEqual([
      'Le disponible de départ du modèle ne bouge pas',
    ]);
    expect(lines(context, 'movement-effect-account')).toEqual([]);
  });

  it('CA27: editing shows nothing until the account changes, then only that change', async () => {
    const context = await open({ line: baseLine });
    expect(lines(context, 'movement-effect-verdict')).toEqual([]);

    context.component['model'].update((m) => ({
      ...m,
      accountId: CHANTIER_DUPONT.id,
    }));
    context.fixture.detectChanges();

    expect(lines(context, 'movement-effect-verdict')).toEqual([
      'Le disponible de départ du modèle monte de 1’500',
    ]);
  });
});
