import { beforeEach, describe, expect, it } from 'vitest';
import { LOCALE_ID, provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import {
  buildComparison,
  type Asset,
  type ComparisonInput,
  type SeparatedAccountMovements,
} from 'pulpe-shared';

import {
  createMockBudgetLine,
  createMockTransaction,
} from '@app/testing/mock-factories';
import { provideTranslocoForTest } from '@app/testing/transloco-testing';
import { money, ReconcileCompareStep } from './reconcile-compare-step';

const ASSURANCE = createMockBudgetLine({
  id: 'line-assurance',
  name: 'Assurance',
  amount: 100,
});
const ESSENCE = createMockTransaction({
  id: 'tx-essence',
  name: 'Essence',
  amount: 60,
  transactionDate: '2026-11-18T10:00:00+01:00',
});

// Pulpe holds 1 050 checked, the accounts 950: 100 to find.
function input(overrides: Partial<ComparisonInput> = {}): ComparisonInput {
  return {
    onAccountsCents: 95_000,
    chosen: [],
    offered: [],
    separatedAccounts: [],
    currency: 'CHF',
    realizedBalance: 1050,
    available: 900,
    budgetLines: [ASSURANCE],
    transactions: [ESSENCE],
    comparedBefore: null,
    realizedBefore: null,
    isDismissed: false,
    payDayOfMonth: null,
    today: new Date(2026, 10, 23),
    ...overrides,
  };
}

// PUL-391: the bank holds 25 000, Pulpe has 5 000 checked, and Chantier
// Dupont (20 000) sits on the same bank account.
const CHANTIER = {
  id: 'chantier',
  name: 'Chantier Dupont',
  currency: 'CHF',
  direction: 'own',
  inPulpe: false,
  separatedFromBudget: true,
  archivedAt: null,
  latestValue: 20_000,
  recordedValue: 20_000,
  latestRecordedAt: '2026-11-01T08:00:00.000Z',
} as Asset;
const COMMUN = {
  ...CHANTIER,
  id: 'commun',
  name: 'Compte commun',
  latestValue: 3_000,
  recordedValue: 3_000,
} as Asset;
const CARRELEUR = createMockTransaction({
  id: 'tx-carreleur',
  name: 'Carreleur',
  amount: 3_000,
  kind: 'expense',
  accountId: 'chantier',
  checkedAt: null,
  transactionDate: '2026-11-20T10:00:00+01:00',
});
const sections = (...transactions: (typeof CARRELEUR)[]) =>
  [CHANTIER, COMMUN].map((account) => ({
    accountId: account.id,
    accountName: account.name,
    budgetLines: [],
    transactions: transactions.filter((t) => t.accountId === account.id),
  }));
const SEPARATED = {
  budgetLines: [],
  transactions: [],
  realizedBalance: 5_000,
  available: 5_000,
} as const;

// Accounts 6 000 above Pulpe: no expense of the month can explain money that came in.
const SIX_THOUSAND_MORE = { onAccountsCents: 705_000 };

describe('ReconcileCompareStep', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        ...provideTranslocoForTest(),
        { provide: LOCALE_ID, useValue: 'fr-CH' },
      ],
    });
  });

  async function render(
    comparisonInput: ComparisonInput,
    inputs: Record<string, unknown> = {},
  ) {
    const fixture = TestBed.createComponent(ReconcileCompareStep);
    fixture.componentRef.setInput(
      'comparison',
      buildComparison(comparisonInput),
    );
    fixture.componentRef.setInput('currency', 'CHF');
    fixture.componentRef.setInput('hasOwe', false);
    for (const [name, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(name, value);
    }
    await fixture.whenStable();
    const host = fixture.nativeElement as HTMLElement;
    const text = (id: string) =>
      Array.from(host.querySelectorAll(`[data-testid="${id}"]`), (element) =>
        element.textContent?.replace(/[ \n\t]+/g, ' ').trim(),
      );
    return { host, text };
  }

  it('should title the gap and name where each suggestion comes from', async () => {
    const { host, text } = await render(input());

    expect(text('reconcile-step-heading')).toEqual([
      'Tes comptes ont 100 CHF de moins que Pulpe',
    ]);
    expect(text('reconcile-suggestion-detail')).toEqual([
      'Prévue ce mois',
      '18 nov.',
    ]);
    const amounts = host.querySelectorAll(
      '[data-testid="reconcile-suggestion-amount"]',
    );
    expect(amounts[0].classList).toContain('bg-primary-container');
    expect(amounts[1].classList).not.toContain('bg-primary-container');
    expect(host.querySelector('[data-testid="reconcile-found"]')).toBeNull();
    expect(host.textContent).toContain(
      "Pointe les dépenses que tu vois dans l'app de ta banque.",
    );
  });

  it('should ask for incomes when the accounts hold more, and turn the small gap example around', async () => {
    const salaire = createMockBudgetLine({
      id: 'line-salaire',
      name: 'Salaire',
      amount: 100,
      kind: 'income',
    });
    const more = await render(
      input({ onAccountsCents: 115_000, budgetLines: [salaire] }),
    );
    expect(more.host.textContent).toContain(
      "Pointe les revenus que tu vois dans l'app de ta banque.",
    );

    const small = await render(
      input({ onAccountsCents: 105_240, isDismissed: true }),
    );
    expect(small.text('reconcile-small-gap')[0]).toContain(
      'Café · payé 3 · noté 3.80',
    );
  });

  // « Masquer les montants » blurs every `.ph-no-capture`: the words must stay readable.
  it('should mask the amount of the heading, never its words', async () => {
    const gap = await render(input());
    const masked = (host: HTMLElement) =>
      Array.from(
        host.querySelectorAll(
          '[data-testid="reconcile-step-heading"] .ph-no-capture',
        ),
        (element) => element.textContent,
      );

    expect(masked(gap.host)).toEqual([money(100, 'CHF')]);
    expect(
      gap.host.querySelector('[data-testid="reconcile-step-heading"]')
        ?.classList,
    ).not.toContain('ph-no-capture');

    const matched = await render(input({ onAccountsCents: 105_000 }));
    expect(masked(matched.host)).toEqual([]);
  });

  // A keyboard user keeps their place: a touched row stays under the focus, checked or not.
  it('should keep the focus on a row after it is checked and unchecked', async () => {
    const fixture = TestBed.createComponent(ReconcileCompareStep);
    const checked: string[] = [];
    fixture.componentInstance.check.subscribe((row) => checked.push(row.id));
    fixture.componentInstance.uncheck.subscribe((row) =>
      checked.push(`un-${row.id}`),
    );
    const first = buildComparison(input());
    fixture.componentRef.setInput('comparison', first);
    fixture.componentRef.setInput('currency', 'CHF');
    fixture.componentRef.setInput('hasOwe', false);
    await fixture.whenStable();
    const host = fixture.nativeElement as HTMLElement;
    const rows = () =>
      Array.from(
        host.querySelectorAll<HTMLElement>(
          '[data-testid="reconcile-suggestion"]',
        ),
      );
    const essenceAt = rows().findIndex((row) =>
      row.textContent?.includes('Essence'),
    );
    rows()[essenceAt].focus();
    rows()[essenceAt].click();
    expect(checked).toEqual(['tx-essence']);

    const touched = [
      { row: first.suggestions[essenceAt], index: essenceAt, isChecked: true },
    ];
    fixture.componentRef.setInput(
      'comparison',
      buildComparison(
        input({
          realizedBalance: 1110,
          transactions: [{ ...ESSENCE, checkedAt: '2026-11-20T10:00:00Z' }],
          comparedBefore: 1050,
          onList: true,
          touched,
        }),
      ),
    );
    await fixture.whenStable();

    expect(rows()[essenceAt].getAttribute('aria-checked')).toBe('true');
    expect(document.activeElement).toBe(rows()[essenceAt]);

    rows()[essenceAt].click();
    expect(checked).toEqual(['tx-essence', 'un-tx-essence']);
    expect(document.activeElement).toBe(rows()[essenceAt]);
  });

  it('should keep a touched row out of the click while a write is out', async () => {
    const fixture = TestBed.createComponent(ReconcileCompareStep);
    let emitted = 0;
    fixture.componentInstance.check.subscribe(() => emitted++);
    fixture.componentRef.setInput('comparison', buildComparison(input()));
    fixture.componentRef.setInput('currency', 'CHF');
    fixture.componentRef.setInput('hasOwe', false);
    fixture.componentRef.setInput('isBusy', true);
    await fixture.whenStable();

    (
      fixture.nativeElement.querySelector(
        '[data-testid="reconcile-suggestion"]',
      ) as HTMLElement
    ).click();

    expect(emitted).toBe(0);
  });

  // posthog-privacy: wrap the amount, never the label or the sentence around it.
  it('should mask each amount of step 2, never its labels or sentences', async () => {
    const masked = (host: HTMLElement, scope: string) =>
      Array.from(
        host.querySelectorAll(`[data-testid="${scope}"] .ph-no-capture`),
        (element) => element.textContent?.trim(),
      );
    const unmasked = (host: HTMLElement, selector: string) =>
      Array.from(host.querySelectorAll(selector)).every(
        (element) => element.closest('.ph-no-capture') === null,
      );

    const figures = await render(
      input({
        realizedBalance: 990,
        transactions: [],
        comparedBefore: 1050,
        realizedBefore: 1050,
      }),
    );
    // The old figure twice: struck on screen, then read out after the new one.
    expect(masked(figures.host, 'reconcile-figures')).toEqual(
      [950, 1050, 990, 1050, 60].map((amount) => money(amount, 'CHF')),
    );
    expect(unmasked(figures.host, '[data-testid="reconcile-figures"] dt')).toBe(
      true,
    );
    expect(unmasked(figures.host, '[data-testid="reconcile-found"]')).toBe(
      true,
    );

    const matched = await render(input({ onAccountsCents: 105_000 }));
    expect(masked(matched.host, 'reconcile-matched')).toHaveLength(3);
    expect(unmasked(matched.host, '[data-testid="reconcile-matched"] dt')).toBe(
      true,
    );

    const large = await render(
      input({ onAccountsCents: 93_000, isDismissed: true }),
    );
    expect(masked(large.host, 'reconcile-large-gap')).toHaveLength(1);
    expect(masked(large.host, 'reconcile-large-gap')[0]).toContain('120');
    expect(unmasked(large.host, '[data-testid="reconcile-large-gap"]')).toBe(
      true,
    );
  });

  it('should strike the figure before the checks and show what they found', async () => {
    const { text } = await render(
      input({
        realizedBalance: 990,
        transactions: [],
        comparedBefore: 1050,
        realizedBefore: 1050,
      }),
    );

    expect(text('reconcile-compared-before')).toEqual(['1’050 CHF']);
    expect(text('reconcile-found')).toEqual(['60 CHF trouvés']);
    expect(text('reconcile-step-heading')[0]).toContain('40');
  });

  // A screen reader hears « 990 CHF au lieu de 1 050 CHF », never two bare amounts.
  it('should read the old figure after the new one, as « au lieu de »', async () => {
    const { host, text } = await render(
      input({
        realizedBalance: 990,
        transactions: [],
        comparedBefore: 1050,
        realizedBefore: 1050,
      }),
    );
    const instead = host.querySelector(
      '[data-testid="reconcile-compared-instead"]',
    );

    expect(
      host
        .querySelector('[data-testid="reconcile-compared-before"]')
        ?.getAttribute('aria-hidden'),
    ).toBe('true');
    expect(instead?.classList).toContain('sr-only');
    expect(text('reconcile-compared-instead')).toEqual([
      `au lieu de ${money(1050, 'CHF')}`,
    ]);
    expect(instead?.querySelector('.ph-no-capture')?.textContent).toBe(
      money(1050, 'CHF'),
    );
    expect(
      host
        .querySelector('[data-testid="reconcile-compared"]')
        ?.compareDocumentPosition(instead as Node),
    ).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect((await render(input())).text('reconcile-compared-instead')).toEqual(
      [],
    );
  });

  it('should speak of card purchases and offer to remove « Je dois » when one is listed', async () => {
    const { host, text } = await render(input(), {
      hasOwe: true,
      oweTotal: 800,
    });

    expect(text('reconcile-remove-owe-button')).toEqual([
      'Retirer « Je dois 800 CHF »',
    ]);
    // Only the amount is masked, inside one inline run: the button's flex
    // layout would otherwise drop the space before it.
    const masked = host.querySelector(
      '[data-testid="reconcile-remove-owe-button"] .ph-no-capture',
    );
    expect(masked?.textContent).toBe(money(800, 'CHF'));
    expect(masked?.parentElement?.textContent).toBe(
      text('reconcile-remove-owe-button')[0],
    );
  });

  it('should title matched alone, with no sentence under it', async () => {
    const { host, text } = await render(input({ onAccountsCents: 105_000 }));

    expect(text('reconcile-step-heading')).toEqual(['Pareil des deux côtés']);
    expect(host.querySelector('[data-testid="reconcile-figures"]')).toBeNull();
    expect(text('reconcile-matched')[0]).toContain('Encore prévu −150');
    expect(text('reconcile-matched')[0]).toContain('À dépenser ce mois 900');
  });

  // Accounts 1 020 = 1 020 checked; 700 left to spend.
  it('should start the matched card from the accounts figure, unsigned', async () => {
    const { host } = await render(
      input({
        onAccountsCents: 102_000,
        realizedBalance: 1020,
        available: 700,
      }),
    );

    expect(
      Array.from(
        host.querySelectorAll('[data-testid="reconcile-matched"] > div'),
        (row) => [
          row.querySelector('dt')?.textContent?.trim(),
          row
            .querySelector('dd.ph-no-capture, dd .ph-no-capture')
            ?.textContent?.trim(),
        ],
      ),
    ).toEqual([
      ['Sur tes comptes', money(1020, 'CHF')],
      ['Encore prévu', `−${money(320, 'CHF')}`],
      ['À dépenser ce mois', money(700, 'CHF')],
    ]);
  });

  it('should speak of savings in the lead when one is suggested, unless a « Je dois » row is listed', async () => {
    const withSaving = input({
      budgetLines: [
        createMockBudgetLine({
          id: 'line-epargne',
          name: 'Épargne',
          amount: 100,
          kind: 'saving',
        }),
      ],
    });

    expect((await render(withSaving)).host.textContent).toContain(
      "Pointe les dépenses et l'épargne que tu vois dans l'app de ta banque.",
    );
    const card = await render(withSaving, { hasOwe: true });
    expect(card.host.textContent).toContain(
      'Pointe les achats faits avec ta carte.',
    );
    expect(card.host.textContent).not.toContain("l'épargne");
  });

  it('should show what is left to spend in green only when it is not negative', async () => {
    const toSpend = async (available: number) =>
      (await render(input({ onAccountsCents: 105_000, available }))).host
        .querySelector('[data-testid="reconcile-to-spend"]')
        ?.classList.value.split(' ');

    expect(await toSpend(0)).toContain('text-primary');
    const overspent = await toSpend(-50);
    expect(overspent).toContain('text-on-surface');
    expect(overspent).not.toContain('text-primary');
  });

  it('should keep every amount on one line', async () => {
    const { host } = await render(input());

    for (const amount of host.querySelectorAll(
      '[data-testid="reconcile-suggestion-amount"], [data-testid="reconcile-figures"] dd > *, [data-testid="reconcile-figures"] dd',
    )) {
      expect(amount.className + amount.textContent).toMatch(
        /whitespace-nowrap|\u00a0/,
      );
    }
    expect(host.textContent).not.toMatch(/\d CHF/);
  });
  it('should tell when to come back on pay day', async () => {
    const { text } = await render(
      input({ ...SIX_THOUSAND_MORE, payDayOfMonth: 25 }),
    );

    expect(text('reconcile-salary-early')).toEqual([
      'Ton salaire est arrivé en avance ? Reviens comparer le 25, jour de ta paie.',
    ]);
  });

  it('should ask about a card only while no « Je dois » row is listed, and send back to step 1', async () => {
    const fixture = TestBed.createComponent(ReconcileCompareStep);
    fixture.componentRef.setInput(
      'comparison',
      buildComparison(input({ onAccountsCents: 185_000 })),
    );
    fixture.componentRef.setInput('currency', 'CHF');
    fixture.componentRef.setInput('hasOwe', false);
    let addOwe = 0;
    fixture.componentInstance.addOwe.subscribe(() => (addOwe += 1));
    await fixture.whenStable();
    const host = fixture.nativeElement as HTMLElement;
    const card = () =>
      host.querySelector('[data-testid="reconcile-card-question"]');

    expect(card()?.textContent).toContain(
      'Tu as payé par carte de crédit, PayPal ou Klarna ?',
    );
    expect(
      host.querySelector('[data-testid="reconcile-large-gap"]')?.textContent,
    ).toContain('Tu vois +800');
    host
      .querySelector<HTMLElement>('[data-testid="reconcile-card-owe-button"]')
      ?.click();
    expect(addOwe).toBe(1);

    fixture.componentRef.setInput('hasOwe', true);
    await fixture.whenStable();
    expect(card()).toBeNull();
  });

  it('should read « À la banque », one « Dont » line per chosen account and « Pour ton budget » (CA3)', async () => {
    const { text } = await render(
      input({
        ...SEPARATED,
        onAccountsCents: 2_200_000,
        chosen: [CHANTIER],
        separatedAccounts: sections(CARRELEUR),
      }),
    );

    expect(text('reconcile-at-bank')).toEqual([money(22_000, 'CHF')]);
    expect(text('reconcile-deduction')).toEqual([`−${money(20_000, 'CHF')}`]);
    expect(text('reconcile-for-budget')).toEqual([money(2_000, 'CHF')]);
    expect(text('reconcile-figures')[0]).not.toContain('Sur tes comptes');
    expect(text('reconcile-figures')[0]).toContain('Dont Chantier Dupont');
  });

  it('should show the same lines in « Pareil des deux côtés », an overdraft added back', async () => {
    const overdrawn = { ...CHANTIER, latestValue: -500 } as Asset;
    const { text } = await render(
      input({
        ...SEPARATED,
        onAccountsCents: 450_000,
        chosen: [overdrawn],
      }),
    );

    expect(text('reconcile-step-heading')).toEqual(['Pareil des deux côtés']);
    expect(text('reconcile-deduction')).toEqual([`+${money(500, 'CHF')}`]);
    expect(text('reconcile-for-budget')).toEqual([money(5_000, 'CHF')]);
  });

  it('should write a negative « Pour ton budget » with the minus of the « Dont » lines', async () => {
    const { text } = await render(
      input({
        ...SEPARATED,
        onAccountsCents: 500_000,
        chosen: [CHANTIER],
      }),
    );

    expect(text('reconcile-for-budget')).toEqual([`−${money(15_000, 'CHF')}`]);
  });

  it('should keep « Sur tes comptes » with no chosen account', async () => {
    const { host, text } = await render(input());

    expect(text('reconcile-figures')[0]).toContain('Sur tes comptes');
    expect(
      host.querySelector('[data-testid="reconcile-for-budget"]'),
    ).toBeNull();
  });
});

describe('the gap equals a separated account (PUL-391)', () => {
  const MORE_BY_CHANTIER = {
    ...SEPARATED,
    onAccountsCents: 2_500_000,
    offered: [CHANTIER, COMMUN],
  };

  describe('on screen', () => {
    beforeEach(() => {
      TestBed.configureTestingModule({
        providers: [
          provideZonelessChangeDetection(),
          ...provideTranslocoForTest(),
          { provide: LOCALE_ID, useValue: 'fr-CH' },
        ],
      });
    });

    async function show(balanceRows: number) {
      const fixture = TestBed.createComponent(ReconcileCompareStep);
      fixture.componentRef.setInput(
        'comparison',
        buildComparison(input(MORE_BY_CHANTIER)),
      );
      fixture.componentRef.setInput('currency', 'CHF');
      fixture.componentRef.setInput('hasOwe', false);
      fixture.componentRef.setInput('balanceRows', balanceRows);
      const taken: string[] = [];
      fixture.componentInstance.takeGapMatch.subscribe((id) => taken.push(id));
      await fixture.whenStable();
      const host = fixture.nativeElement as HTMLElement;
      document.body.append(host);
      return {
        host,
        taken,
        line: host
          .querySelector('[data-testid="reconcile-gap-match"]')
          ?.textContent?.replace(/[\s\u202f\u00a0]+/g, ' ')
          .trim(),
        button: host.querySelector<HTMLElement>(
          '[data-testid="reconcile-gap-match-button"]',
        ),
      };
    }

    it('should ask « sur ce compte ? » with one balance and offer to take it out', async () => {
      const view = await show(1);

      expect(view.line).toContain(
        'Chantier Dupont vaut 20’000 CHF : son argent est sur ce compte ? Oui, le retirer',
      );
      view.button?.click();
      expect(view.taken).toEqual(['chantier']);
    });

    it('should name its account to a screen reader and hand the focus to the heading once taken', async () => {
      const view = await show(1);
      const describedBy = view.button?.getAttribute('aria-describedby');

      expect(view.host.querySelector(`#${describedBy}`)?.textContent).toContain(
        'Chantier Dupont',
      );
      view.button?.click();
      expect(document.activeElement).toBe(
        view.host.querySelector('.step-heading'),
      );
      view.host.remove();
    });

    it('should ask « sur un de ces comptes ? » with several balances', async () => {
      const view = await show(2);

      expect(view.line).toContain('son argent est sur un de ces comptes ?');
    });
  });
});

describe('earlier months of a chosen account (PUL-391)', () => {
  const october = (
    separatedAccounts: SeparatedAccountMovements[],
    year = 2026,
  ) => ({
    months: [
      { budgetId: 'budget-october', month: 10, year, separatedAccounts },
    ],
    period: { month: 11, year: 2026 },
  });
  const earlierInput = (overrides: Partial<ComparisonInput> = {}) =>
    input({
      ...SEPARATED,
      onAccountsCents: 2_200_000,
      chosen: [CHANTIER],
      offered: [CHANTIER, COMMUN],
      earlier: october(sections(CARRELEUR)),
      ...overrides,
    });

  describe('on screen', () => {
    beforeEach(() => {
      TestBed.configureTestingModule({
        providers: [
          provideZonelessChangeDetection(),
          ...provideTranslocoForTest(),
          { provide: LOCALE_ID, useValue: 'fr-CH' },
        ],
      });
    });

    async function rows(comparisonInput: ComparisonInput) {
      const fixture = TestBed.createComponent(ReconcileCompareStep);
      fixture.componentRef.setInput(
        'comparison',
        buildComparison(comparisonInput),
      );
      fixture.componentRef.setInput('currency', 'CHF');
      fixture.componentRef.setInput('hasOwe', false);
      await fixture.whenStable();
      const host = fixture.nativeElement as HTMLElement;
      return Array.from(
        host.querySelectorAll('[data-testid="reconcile-suggestion"]'),
        (row) => ({
          name: row
            .querySelector('.ph-no-capture')
            ?.textContent?.replace(/\s+/g, ' ')
            .trim(),
          detail: row
            .querySelector('[data-testid="reconcile-suggestion-detail"]')
            ?.textContent?.trim(),
        }),
      );
    }

    it('should name the month, keep the movement date, and add the year only when it is not the compared one', async () => {
      expect(await rows(earlierInput())).toEqual([
        { name: 'Carreleur, octobre', detail: '20 nov.' },
      ]);
      expect(
        await rows(
          earlierInput({
            earlier: october(sections(CARRELEUR), 2025),
          }),
        ),
      ).toEqual([{ name: 'Carreleur, octobre 2025', detail: '20 nov.' }]);
    });

    it('should never call an earlier prévision « prévue ce mois »', async () => {
      const assurance = createMockBudgetLine({
        id: 'line-peinture',
        name: 'Peinture',
        amount: 3_000,
        kind: 'expense',
        accountId: 'chantier',
        checkedAt: null,
      });
      const [row] = await rows(
        earlierInput({
          earlier: october([
            {
              accountId: 'chantier',
              accountName: 'Chantier Dupont',
              budgetLines: [assurance],
              transactions: [],
            },
          ]),
        }),
      );

      expect(row).toEqual({ name: 'Peinture, octobre', detail: '' });
    });
  });
});
