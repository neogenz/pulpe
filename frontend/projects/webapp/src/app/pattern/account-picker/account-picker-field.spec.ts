import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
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
  TICKET_ASSETS,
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

    it('CA2: an Épargne offers what I have, then the accounts set apart', async () => {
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
        'Compte courant',
        'Livret',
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

  it('CA25: shows the error message under the field', async () => {
    getNetWorth$.mockReturnValue(of(netWorthResponse([LIVRET, LEASING])));
    const fixture = await render(LIVRET.id, {
      errorKey: 'netWorth.account.sameAsLink',
    });

    expect(
      fixture.debugElement
        .query(By.css('[data-testid="account-picker-error"]'))
        .nativeElement.textContent.trim(),
    ).toBe("Choisis un autre compte : « Livret » est déjà l'élément lié.");
    expect(
      fixture.debugElement.query(By.directive(MatSelect)).componentInstance
        .errorState,
    ).toBe(true);
  });

  it('CA25: keeps the outline neutral without a message', async () => {
    getNetWorth$.mockReturnValue(of(netWorthResponse([LIVRET, LEASING])));
    const fixture = await render(LIVRET.id);

    expect(
      fixture.debugElement.query(By.directive(MatSelect)).componentInstance
        .errorState,
    ).toBe(false);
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
