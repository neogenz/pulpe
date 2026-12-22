import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import type { Asset } from 'pulpe-shared';
import { MatSelect, type MatSelectChange } from '@angular/material/select';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import { of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AssetApi } from '@core/asset/asset-api';
import { PostHogService } from '@core/analytics/posthog';
import { UserSettingsStore } from '@core/user-settings';
import { createMockDataCache } from '@core/testing';
import { provideTranslocoForTest } from '@app/testing/transloco-testing';
import { createMockPostHogService } from '@app/testing/mock-posthog';
import {
  CHANTIER_DUPONT,
  COMPTE_COMMUN,
  COMPTE_COURANT,
  CREDIT_AUTO,
  LEASING,
  LIVRET,
  OLD_ACCOUNT,
  REVOLUT,
  CHANTIER_LYON_TRANSFER,
  CHANTIER_MARTIN,
  REVOLUT_TRANSFER,
  TICKET_ASSETS,
  TRANSFER_ASSETS,
  netWorthResponse,
} from '@app/testing/net-worth-fixtures';
import {
  AccountPickerField,
  injectInitialAccountId,
} from './account-picker-field';

const settle = () => new Promise((resolve) => setTimeout(resolve, 50));

describe('AccountPickerField', () => {
  const getNetWorth$ = vi.fn();
  const postHog = createMockPostHogService();

  beforeEach(async () => {
    getNetWorth$.mockReset();
    postHog.isFeatureEnabled.mockReturnValue(true);
    await TestBed.configureTestingModule({
      imports: [AccountPickerField],
      providers: [
        provideZonelessChangeDetection(),
        provideAnimationsAsync(),
        ...provideTranslocoForTest(),
        { provide: PostHogService, useValue: postHog },
        {
          provide: AssetApi,
          useValue: { cache: createMockDataCache(), getNetWorth$ },
        },
      ],
    }).compileComponents();
  });

  const render = async (
    value: string | null = null,
    inputs: Record<string, unknown> = {},
  ): Promise<ComponentFixture<AccountPickerField>> => {
    const fixture = TestBed.createComponent(AccountPickerField);
    fixture.componentRef.setInput('value', value);
    for (const [name, input] of Object.entries(inputs)) {
      fixture.componentRef.setInput(name, input);
    }
    fixture.detectChanges();
    await settle();
    fixture.detectChanges();
    return fixture;
  };

  const readOptions = async (
    fixture: ComponentFixture<AccountPickerField>,
  ): Promise<string[]> => {
    fixture.nativeElement
      .querySelector('.mat-mdc-select-trigger')
      .dispatchEvent(new Event('click'));
    fixture.detectChanges();
    await settle();
    return Array.from(
      document.querySelectorAll(
        '.cdk-overlay-container mat-option, .cdk-overlay-container mat-optgroup .mat-mdc-optgroup-label',
      ),
    ).map((node) => (node.textContent ?? '').replace(/\s+/g, ' ').trim());
  };

  it('CA1: offers « Aucun », then what I have, then what I owe', async () => {
    getNetWorth$.mockReturnValue(of(netWorthResponse(TICKET_ASSETS)));
    const fixture = await render();

    expect(
      fixture.nativeElement.querySelector('mat-label').textContent.trim(),
    ).toBe('Compte');
    const options = await readOptions(fixture);
    expect(options.filter((text) => text !== '')).toEqual([
      'Aucun',
      "Ce que j'ai",
      'Compte courant',
      'Revolut',
      'Livret',
      'Ce que je dois',
      'Leasing',
    ]);
  });

  it.each([
    ['expense', 'Payé depuis'],
    ['saving', 'Pris sur'],
    ['income', 'Reçu sur'],
  ] as const)(
    'uses directional account label « %s » → « %s » when kind is provided',
    async (kind, expected) => {
      getNetWorth$.mockReturnValue(of(netWorthResponse(TICKET_ASSETS)));
      const fixture = await render(null, { kind });

      expect(
        fixture.nativeElement.querySelector('mat-label').textContent.trim(),
      ).toBe(expected);
    },
  );

  it('CA7: lists the accounts set apart in their own group, with the badge', async () => {
    getNetWorth$.mockReturnValue(
      of(netWorthResponse([...TICKET_ASSETS, CHANTIER_DUPONT])),
    );
    const fixture = await render();
    const options = await readOptions(fixture);
    expect(options.slice(-2)).toEqual([
      'Séparés du budget',
      'Chantier DupontSéparé du budget',
    ]);
  });

  it('CA5: the default-account list never offers an account set apart', async () => {
    getNetWorth$.mockReturnValue(
      of(netWorthResponse([...TICKET_ASSETS, CHANTIER_DUPONT])),
    );
    const fixture = await render(null, { list: 'defaultAccount' });
    const options = await readOptions(fixture);
    expect(options.join('|')).not.toContain('Chantier Dupont');
  });

  it('should mark the budget accounts « Dans le budget » when accounts set apart are listed too', async () => {
    getNetWorth$.mockReturnValue(
      of(netWorthResponse([...TICKET_ASSETS, CHANTIER_DUPONT])),
    );
    const options = await readOptions(await render(null, { kind: 'saving' }));
    expect(options.some((text) => text.endsWith('Dans le budget'))).toBe(true);
  });

  it('should not mark the budget accounts when no account set apart is listed', async () => {
    getNetWorth$.mockReturnValue(
      of(netWorthResponse([...TICKET_ASSETS, CHANTIER_DUPONT])),
    );
    const options = await readOptions(
      await render(null, { list: 'defaultAccount' }),
    );
    expect(options.join('|')).not.toContain('Dans le budget');
  });

  it('CA5: with every account set apart, the default account reads « Aucun »', async () => {
    getNetWorth$.mockReturnValue(
      of(netWorthResponse([{ ...CHANTIER_DUPONT }])),
    );
    const fixture = await render(null, { list: 'defaultAccount' });

    expect(
      fixture.nativeElement
        .querySelector('.mat-mdc-select-trigger')
        .textContent.trim(),
    ).toBe('Aucun');
  });

  it('CA3: the closed field reads « Aucun » when no account is chosen', async () => {
    getNetWorth$.mockReturnValue(of(netWorthResponse(TICKET_ASSETS)));
    const fixture = await render();

    expect(
      fixture.nativeElement
        .querySelector('.mat-mdc-select-trigger')
        .textContent.trim(),
    ).toBe('Aucun');
  });

  it('keeps an archived account the movement already carries, and no other', async () => {
    getNetWorth$.mockReturnValue(
      of(netWorthResponse([COMPTE_COURANT, OLD_ACCOUNT])),
    );
    const fixture = await render(OLD_ACCOUNT.id);

    expect(await readOptions(fixture)).toContain('Ancien compte');
  });

  it('hides archived accounts the movement does not carry', async () => {
    getNetWorth$.mockReturnValue(
      of(netWorthResponse([COMPTE_COURANT, OLD_ACCOUNT])),
    );
    const fixture = await render();

    expect(await readOptions(fixture)).not.toContain('Ancien compte');
  });

  it('emits the picked account id, and null for « Aucun »', async () => {
    getNetWorth$.mockReturnValue(of(netWorthResponse(TICKET_ASSETS)));
    const fixture = await render();
    const emitted = vi.spyOn(fixture.componentInstance.valueChanged, 'emit');
    const select = fixture.debugElement.query(By.directive(MatSelect));

    select.componentInstance.selectionChange.emit({
      value: REVOLUT.id,
    } as MatSelectChange);
    select.componentInstance.selectionChange.emit({
      value: null,
    } as MatSelectChange);

    expect(emitted).toHaveBeenNthCalledWith(1, REVOLUT.id);
    expect(emitted).toHaveBeenNthCalledWith(2, null);
  });

  describe('counterpart list (PUL-392)', () => {
    const ticket = [
      COMPTE_COURANT,
      LIVRET,
      CREDIT_AUTO,
      CHANTIER_DUPONT,
      COMPTE_COMMUN,
    ];
    const open = async (
      inputs: Record<string, unknown>,
      assets = ticket,
      value: string | null = null,
    ) => {
      getNetWorth$.mockReturnValue(of(netWorthResponse(assets)));
      const fixture = await render(value, { list: 'counterpart', ...inputs });
      return {
        fixture,
        label: () =>
          fixture.nativeElement.querySelector('mat-label')?.textContent.trim(),
      };
    };

    it('CA1: a Dépense on Compte courant offers « Aucun », my debts, then the accounts set apart', async () => {
      const { fixture, label } = await open({
        kind: 'expense',
        accountId: COMPTE_COURANT.id,
      });

      expect(label()).toBe('Versée sur');
      expect(
        (await readOptions(fixture)).filter((text) => text !== ''),
      ).toEqual([
        'Aucun',
        'Ce que je dois',
        'Crédit auto',
        'Séparés du budget',
        'Chantier DupontSéparé du budget',
        'Compte communSéparé du budget',
      ]);
    });

    it('CA1: on « Aucun », the Dépense list is the same', async () => {
      const { fixture } = await open({ kind: 'expense', accountId: null });

      expect(await readOptions(fixture)).toContain('Crédit auto');
    });

    it('CA2: an Épargne offers what I have but its « Compte », then the accounts set apart', async () => {
      const saving = await open({
        kind: 'saving',
        accountId: COMPTE_COURANT.id,
      });
      expect(saving.label()).toBe('Versée sur');
      expect(
        (await readOptions(saving.fixture)).filter((text) => text !== ''),
      ).toEqual([
        'Aucun',
        "Ce que j'ai",
        'LivretDans le budget',
        'Séparés du budget',
        'Chantier DupontSéparé du budget',
        'Compte communSéparé du budget',
      ]);
    });

    it('CA2: a Revenu is named « Tiré de »', async () => {
      const { label } = await open({ kind: 'income', accountId: null });

      expect(label()).toBe('Tiré de');
    });

    it('CA1: with no account set apart, the Dépense list is named « Dette remboursée »', async () => {
      const { label } = await open({ kind: 'expense', accountId: null }, [
        COMPTE_COURANT,
        CREDIT_AUTO,
      ]);

      expect(label()).toBe('Dette remboursée');
    });

    it('CA3: on an account set apart, an Épargne has nothing to offer and the field is not rendered', async () => {
      const { fixture } = await open({
        kind: 'saving',
        accountId: CHANTIER_DUPONT.id,
      });

      expect(fixture.debugElement.query(By.directive(MatSelect))).toBeNull();
    });

    it('CA3: on an account set apart, a Dépense offers only my debts', async () => {
      const { fixture, label } = await open({
        kind: 'expense',
        accountId: CHANTIER_DUPONT.id,
      });

      expect(label()).toBe('Dette remboursée');
      expect(
        (await readOptions(fixture)).filter((text) => text !== ''),
      ).toEqual(['Aucun', 'Ce que je dois', 'Crédit auto']);
    });

    it('CA14: a stored counterpart the list no longer offers stays shown', async () => {
      const { fixture } = await open(
        { kind: 'expense', accountId: COMPTE_COURANT.id },
        [
          COMPTE_COURANT,
          CREDIT_AUTO,
          { ...COMPTE_COMMUN, separatedFromBudget: false },
        ],
        COMPTE_COMMUN.id,
      );

      expect(await readOptions(fixture)).toContain('Compte commun');
    });

    it('names its test ids after `testId`', async () => {
      const { fixture } = await open({
        kind: 'saving',
        accountId: null,
        testId: 'counterpart-picker',
      });

      expect(
        fixture.nativeElement.querySelector(
          '[data-testid="counterpart-picker-select"]',
        ),
      ).not.toBeNull();
    });
  });

  it("a Revenu 's frozen origin keeps the accounts set apart out of « Compte »", async () => {
    getNetWorth$.mockReturnValue(
      of(netWorthResponse([COMPTE_COURANT, LIVRET, CHANTIER_DUPONT])),
    );
    const fixture = await render(null, { counterpartId: LIVRET.id });

    expect((await readOptions(fixture)).join('|')).not.toContain(
      'Chantier Dupont',
    );
  });

  it('CA2: renders nothing with the flag off, and reads nothing', async () => {
    postHog.isFeatureEnabled.mockReturnValue(false);
    getNetWorth$.mockReturnValue(of(netWorthResponse(TICKET_ASSETS)));
    const fixture = await render();

    expect(fixture.debugElement.query(By.directive(MatSelect))).toBeNull();
    expect(getNetWorth$).not.toHaveBeenCalled();
  });

  it('CA2: renders nothing without an active item', async () => {
    getNetWorth$.mockReturnValue(of(netWorthResponse([OLD_ACCOUNT])));
    const fixture = await render();

    expect(fixture.debugElement.query(By.directive(MatSelect))).toBeNull();
  });

  it('renders nothing when the read fails', async () => {
    getNetWorth$.mockReturnValue(throwError(() => new Error('network')));
    const fixture = await render();

    expect(fixture.debugElement.query(By.directive(MatSelect))).toBeNull();
  });

  it('does not offer the linked account as « Compte »', async () => {
    getNetWorth$.mockReturnValue(of(netWorthResponse([LIVRET, LEASING])));
    const fixture = await render(null, { linkedId: LIVRET.id });

    const offered = await readOptions(fixture);

    expect(offered.join(' ')).not.toContain(LIVRET.name);
    expect(offered.join(' ')).toContain(LEASING.name);
  });

  it('takes another label, for the « Compte par défaut » setting', async () => {
    getNetWorth$.mockReturnValue(of(netWorthResponse(TICKET_ASSETS)));
    const fixture = await render(null, {
      labelKey: 'netWorth.account.defaultLabel',
    });

    expect(
      fixture.nativeElement.querySelector('mat-label').textContent.trim(),
    ).toBe('Compte par défaut');
  });
});

describe('AccountPickerField transfer lists (PUL-393)', () => {
  const getNetWorth$ = vi.fn();
  const postHog = createMockPostHogService();

  beforeEach(async () => {
    getNetWorth$.mockReset();
    postHog.isFeatureEnabled.mockReturnValue(true);
    await TestBed.configureTestingModule({
      imports: [AccountPickerField],
      providers: [
        provideZonelessChangeDetection(),
        provideAnimationsAsync(),
        ...provideTranslocoForTest(),
        { provide: PostHogService, useValue: postHog },
        {
          provide: AssetApi,
          useValue: { cache: createMockDataCache(), getNetWorth$ },
        },
      ],
    }).compileComponents();
  });

  const render = async (
    assets: Asset[],
    inputs: Record<string, unknown>,
  ): Promise<ComponentFixture<AccountPickerField>> => {
    getNetWorth$.mockReturnValue(of(netWorthResponse(assets)));
    const fixture = TestBed.createComponent(AccountPickerField);
    for (const [name, input] of Object.entries(inputs)) {
      fixture.componentRef.setInput(name, input);
    }
    fixture.detectChanges();
    await settle();
    fixture.detectChanges();
    return fixture;
  };

  const options = async (
    fixture: ComponentFixture<AccountPickerField>,
  ): Promise<string[]> => {
    fixture.nativeElement
      .querySelector('.mat-mdc-select-trigger')
      .dispatchEvent(new Event('click'));
    fixture.detectChanges();
    await settle();
    return Array.from(
      document.querySelectorAll(
        '.cdk-overlay-container mat-option, .cdk-overlay-container mat-optgroup .mat-mdc-optgroup-label',
      ),
    )
      .map((node) => (node.textContent ?? '').replace(/\s+/g, ' ').trim())
      .filter((text) => text !== '');
  };

  it('« De » offers every active account I have, both sides, with no empty choice', async () => {
    const fixture = await render(TRANSFER_ASSETS, {
      request: { list: 'transferFrom' },
      noneKey: null,
    });

    expect(await options(fixture)).toEqual([
      "Ce que j'ai",
      'Compte courantDans le budget',
      'RevolutDans le budget',
      'Séparés du budget',
      'Chantier DupontSéparé du budget',
      'Chantier MartinSéparé du budget',
      'Chantier LyonSéparé du budget',
    ]);
  });

  it('« Vers » from Compte courant offers Revolut only', async () => {
    const fixture = await render(TRANSFER_ASSETS, {
      request: { list: 'transferTo', fromId: COMPTE_COURANT.id },
      noneKey: null,
    });

    expect(await options(fixture)).toEqual([
      "Ce que j'ai",
      REVOLUT_TRANSFER.name,
    ]);
  });

  it('CA5: an empty « Vers » stays shown, disabled, with its own text', async () => {
    const fixture = await render(
      [COMPTE_COURANT, CHANTIER_DUPONT, CHANTIER_LYON_TRANSFER],
      {
        request: { list: 'transferTo', fromId: COMPTE_COURANT.id },
        noneKey: null,
        emptyKey: 'netWorth.transfer.empty',
      },
    );
    const select = fixture.debugElement.query(By.directive(MatSelect));

    expect(select.componentInstance.disabled).toBe(true);
    expect(
      fixture.nativeElement
        .querySelector('.mat-mdc-select-trigger')
        .textContent.trim(),
    ).toBe('Aucun compte possible');
  });

  it('hides an empty field when no `emptyKey` is given', async () => {
    const fixture = await render([COMPTE_COURANT], {
      request: { list: 'transferTo', fromId: COMPTE_COURANT.id },
    });

    expect(fixture.debugElement.query(By.directive(MatSelect))).toBeNull();
  });

  it('CA11: the creation source offers my budget accounts of that currency, with « Non »', async () => {
    const fixture = await render(TRANSFER_ASSETS, {
      request: {
        list: 'creationSource',
        currency: 'CHF',
        direction: 'own',
        separatedFromBudget: true,
        value: 3000,
      },
      noneKey: 'netWorth.form.fundedFromNone',
      labelKey: 'netWorth.form.fundedFromLabel',
    });

    expect(
      fixture.nativeElement.querySelector('mat-label').textContent.trim(),
    ).toBe('Cet argent est sur un de tes comptes ?');
    expect(await options(fixture)).toEqual([
      'Non',
      "Ce que j'ai",
      'Compte courant',
      'Revolut',
    ]);
  });

  it('CA13: a creation source for a value of 0 renders nothing', async () => {
    const fixture = await render([COMPTE_COURANT, CHANTIER_MARTIN], {
      request: {
        list: 'creationSource',
        currency: 'CHF',
        direction: 'own',
        separatedFromBudget: true,
        value: 0,
      },
    });

    expect(fixture.debugElement.query(By.directive(MatSelect))).toBeNull();
  });
});

describe('injectInitialAccountId', () => {
  const postHog = createMockPostHogService();

  const initialAccountId = (isEnabled: boolean, defaultId: string | null) => {
    postHog.isFeatureEnabled.mockReturnValue(isEnabled);
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        { provide: PostHogService, useValue: postHog },
        {
          provide: UserSettingsStore,
          useValue: { defaultAccountId: () => defaultId },
        },
      ],
    });
    return TestBed.runInInjectionContext(injectInitialAccountId)();
  };

  it('CA3: starts on « Aucun » without a default account', () => {
    expect(initialAccountId(true, null)).toBeNull();
  });

  it('CA29: starts on the default account', () => {
    expect(initialAccountId(true, COMPTE_COURANT.id)).toBe(COMPTE_COURANT.id);
  });

  it('CA2: starts on « Aucun » with the flag off, whatever the default', () => {
    expect(initialAccountId(false, COMPTE_COURANT.id)).toBeNull();
  });
});
