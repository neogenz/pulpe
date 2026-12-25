import { describe, expect, it } from 'vitest';
import type { Asset, AssetTransfer } from '../../schemas.js';
import {
  canSubmitTransfer,
  changeTransferFrom,
  changeTransferTo,
  crossSideDescription,
  crossSideTransactionCreate,
  effectiveCrossSideKind,
  isBudgetToSeparatedDraft,
  isCrossSideDraft,
  newTransferDraft,
  storedTransferDraft,
  transferCreateBody,
  transferInstant,
  transferItems,
  transferUpdateBody,
} from './transfer-form.js';

const COMPTE_COURANT = '00000000-0000-4000-8000-0000000000c1';
const REVOLUT = '00000000-0000-4000-8000-0000000000c2';
const DUPONT = '00000000-0000-4000-8000-0000000000e1';
const MARTIN = '00000000-0000-4000-8000-0000000000e3';
const LYON = '00000000-0000-4000-8000-0000000000e4';

const asset = (id: string, name: string, over: Partial<Asset> = {}): Asset => ({
  id,
  categoryId: '00000000-0000-4000-8000-0000000000aa',
  name,
  currency: 'CHF',
  direction: 'own',
  inPulpe: false,
  separatedFromBudget: false,
  archivedAt: null,
  latestValue: 5000,
  recordedValue: 5000,
  latestRecordedAt: '2026-11-01T10:00:00.000Z',
  convertedValue: 5000,
  suggestion: null,
  ...over,
});

/** Two accounts in the budget, three set apart from it (one in EUR), one owed and one archived. */
const accounts = [
  asset(COMPTE_COURANT, 'Compte courant'),
  asset(REVOLUT, 'Revolut'),
  asset(DUPONT, 'Chantier Dupont', { separatedFromBudget: true }),
  asset(MARTIN, 'Chantier Martin', { separatedFromBudget: true }),
  asset(LYON, 'Chantier Lyon', { currency: 'EUR', separatedFromBudget: true }),
  asset('00000000-0000-4000-8000-0000000000d3', 'Crédit auto', {
    direction: 'owe',
  }),
  asset('00000000-0000-4000-8000-0000000000c4', 'Ancien', {
    archivedAt: '2026-10-01T08:00:00.000Z',
  }),
];
const twoBudgetAccounts = accounts.filter(
  (a) => a.id === COMPTE_COURANT || a.id === REVOLUT,
);
const now = new Date(2026, 10, 12, 10);
const stored: AssetTransfer = {
  id: '00000000-0000-4000-8000-0000000000f1',
  fromAssetId: COMPTE_COURANT,
  toAssetId: REVOLUT,
  amount: 600,
  transferredAt: new Date(2026, 10, 12, 10).toISOString(),
  isCreation: false,
};

describe('a new transfer (PUL-393 CA2)', () => {
  it('starts on the account it was noted from, Vers prefilled when only one other account shares its currency', () => {
    const draft = newTransferDraft(twoBudgetAccounts, COMPTE_COURANT, now);

    expect(draft).toEqual({
      amount: null,
      day: now,
      fromId: COMPTE_COURANT,
      toId: REVOLUT,
      crossSideKind: 'saving',
      customDescription: null,
    });
  });

  it('sends the accounts and the amount, no instant for today', () => {
    const draft = {
      ...newTransferDraft(twoBudgetAccounts, COMPTE_COURANT, now),
      amount: 600,
    };

    expect(transferCreateBody(draft, now)).toEqual({
      fromAssetId: COMPTE_COURANT,
      toAssetId: REVOLUT,
      amount: 600,
    });
  });

  it('CA10 sends the start of a past day in local time', () => {
    const draft = {
      ...newTransferDraft(twoBudgetAccounts, COMPTE_COURANT, now),
      amount: 600,
      day: new Date(2026, 10, 10, 15, 30),
    };

    expect(transferCreateBody(draft, now).transferredAt).toBe(
      new Date(2026, 10, 10).toISOString(),
    );
  });
});

describe('the instant of a day (CA10)', () => {
  it('is nothing for today, whatever the hour', () => {
    expect(transferInstant(new Date(2026, 10, 12, 0, 5), now)).toBeNull();
  });

  it('is the start of the 11 November in local time', () => {
    expect(transferInstant(new Date(2026, 10, 11, 18), now)).toBe(
      new Date(2026, 10, 11).toISOString(),
    );
  });
});

describe('changing « De » (CA4, CA7)', () => {
  it('swaps the two accounts when De takes the Vers', () => {
    const draft = changeTransferTo(
      newTransferDraft(accounts, COMPTE_COURANT, now),
      REVOLUT,
    );

    expect(changeTransferFrom(draft, accounts, REVOLUT)).toMatchObject({
      fromId: REVOLUT,
      toId: COMPTE_COURANT,
    });
  });

  it('falls back to the only account of the new side when editing a stored transfer', () => {
    const draft = storedTransferDraft(stored);

    expect(changeTransferFrom(draft, accounts, DUPONT, stored)).toMatchObject({
      fromId: DUPONT,
      toId: MARTIN,
    });
  });

  it('leaves Vers empty when no account shares the currency', () => {
    const draft = newTransferDraft(accounts, COMPTE_COURANT, now);

    expect(changeTransferFrom(draft, accounts, LYON).toId).toBeNull();
  });

  it('keeps a stored Vers that moved to the other side while De is unchanged', () => {
    const moved = accounts.map((account) =>
      account.id === REVOLUT
        ? { ...account, separatedFromBudget: true }
        : account,
    );
    const draft = storedTransferDraft(stored);

    expect(changeTransferFrom(draft, moved, COMPTE_COURANT, stored).toId).toBe(
      REVOLUT,
    );
  });

  it('drops a stored Vers that would cross the sides once De changes', () => {
    const draft = storedTransferDraft(stored);

    expect(changeTransferFrom(draft, accounts, DUPONT, stored).toId).toBe(
      MARTIN,
    );
  });
});

describe('what can be saved', () => {
  const draft = newTransferDraft(twoBudgetAccounts, COMPTE_COURANT, now);

  it('needs a Vers and an amount above zero', () => {
    expect(canSubmitTransfer({ ...draft, amount: 600 })).toBe(true);
    expect(canSubmitTransfer({ ...draft, amount: 0 })).toBe(false);
    expect(canSubmitTransfer(draft)).toBe(false);
    expect(canSubmitTransfer({ ...draft, amount: 600, toId: null })).toBe(
      false,
    );
  });

  it('needs only an amount when the accounts are fixed', () => {
    const fixed = { ...draft, amount: 650, toId: null };
    expect(canSubmitTransfer(fixed, true)).toBe(true);
    expect(canSubmitTransfer({ ...fixed, amount: 0 }, true)).toBe(false);
  });
});

describe('editing a transfer (CA8)', () => {
  const draft = storedTransferDraft(stored);

  it('sends the amount alone when only it changed', () => {
    expect(transferUpdateBody({ ...draft, amount: 700 }, stored, now)).toEqual({
      amount: 700,
    });
  });

  it('sends nothing when nothing changed', () => {
    expect(transferUpdateBody(draft, stored, now)).toEqual({});
  });

  it('sends the changed accounts and the new day, null for today', () => {
    const past = new Date(2026, 10, 10);
    expect(
      transferUpdateBody({ ...draft, day: past, toId: LYON }, stored, now),
    ).toEqual({
      toAssetId: LYON,
      transferredAt: new Date(2026, 10, 10).toISOString(),
    });
    const earlier = {
      ...stored,
      transferredAt: new Date(2026, 10, 10).toISOString(),
    };
    expect(
      transferUpdateBody(
        { ...storedTransferDraft(earlier), day: now },
        earlier,
        now,
      ),
    ).toEqual({ transferredAt: null });
  });

  it('CA14 sends only the amount of a creation line', () => {
    const line = { ...stored, isCreation: true };

    expect(
      transferUpdateBody(
        { ...storedTransferDraft(line), amount: 3500, fromId: DUPONT },
        line,
        now,
      ),
    ).toEqual({ amount: 3500 });
  });

  it('announces the edit against the stored instant when the day did not move', () => {
    const { before, after } = transferItems(
      { ...draft, amount: 700 },
      stored,
      now,
    );

    expect(before).toMatchObject({ amount: 600, id: stored.id });
    expect(after).toMatchObject({
      amount: 700,
      transferredAt: stored.transferredAt,
    });
  });

  it('announces a creation against nothing', () => {
    const fresh = {
      ...newTransferDraft(accounts, COMPTE_COURANT, now),
      amount: 600,
    };

    expect(transferItems(fresh, null, now).before).toBeNull();
    expect(transferItems(fresh, null, now).after).toMatchObject({
      amount: 600,
      transferredAt: now.toISOString(),
      isCreation: false,
    });
  });
});

describe('cross-side transfers (Budget ↔ Separated, PUL-396)', () => {
  const LABELS: Record<string, string> = {
    'netWorth.transfer.label.to': 'Virement vers ',
    'netWorth.transfer.label.from': 'Virement de ',
    'netWorth.transfer.label.fromElided': "Virement d'",
  };
  const t = (key: string, options?: Record<string, unknown>) =>
    `${LABELS[key]}${options?.['name']}`;

  it('Budget → Separated defaults to saving, prefills description, and builds a checked TransactionCreate', () => {
    const draft = {
      ...changeTransferTo(
        newTransferDraft(accounts, COMPTE_COURANT, now),
        DUPONT,
      ),
      amount: 4500,
    };

    expect(isCrossSideDraft(accounts, draft, false)).toBe(true);
    expect(isBudgetToSeparatedDraft(accounts, draft, false)).toBe(true);
    expect(effectiveCrossSideKind(accounts, draft, false)).toBe('saving');
    expect(crossSideDescription(t, accounts, draft, false)).toBe(
      'Virement vers Chantier Dupont',
    );
    expect(
      canSubmitTransfer(draft, false, {
        hasTargetBudget: false,
        description: 'Virement vers Chantier Dupont',
        isFxReady: true,
      }),
    ).toBe(false);

    const payload = crossSideTransactionCreate({
      accounts,
      draft: { ...draft, crossSideKind: 'expense' },
      budgetId: 'budget-nov',
      name: 'Versement travaux',
      now,
      conversion: null,
    });
    expect(payload).toEqual({
      budgetId: 'budget-nov',
      name: 'Versement travaux',
      amount: 4500,
      kind: 'expense',
      accountId: COMPTE_COURANT,
      assetId: DUPONT,
      transactionDate: now.toISOString(),
      checkedAt: now.toISOString(),
    });
  });

  it('Separated → Budget creates an income with elided description and aligns past date on startOfDay', () => {
    const epargneAccounts = accounts.map((a) =>
      a.id === DUPONT ? { ...a, name: 'Épargne projet' } : a,
    );
    const past = new Date(2026, 10, 10, 15);
    const draft = {
      ...changeTransferTo(
        newTransferDraft(epargneAccounts, DUPONT, now),
        COMPTE_COURANT,
      ),
      amount: 2000,
      day: past,
    };

    expect(effectiveCrossSideKind(epargneAccounts, draft, false)).toBe(
      'income',
    );
    expect(crossSideDescription(t, epargneAccounts, draft, false)).toBe(
      "Virement d'Épargne projet",
    );
    const payload = crossSideTransactionCreate({
      accounts: epargneAccounts,
      draft,
      budgetId: 'budget-nov',
      name: "Virement d'Épargne projet",
      now,
      conversion: null,
    });
    expect(payload).toMatchObject({
      kind: 'income',
      accountId: COMPTE_COURANT,
      assetId: DUPONT,
      transactionDate: new Date(2026, 10, 10).toISOString(),
      checkedAt: new Date(2026, 10, 10).toISOString(),
    });
  });

  it('books the converted amount with its foreign leg', () => {
    const draft = {
      ...changeTransferTo(newTransferDraft(accounts, LYON, now), REVOLUT),
      amount: 100,
    };

    expect(
      crossSideTransactionCreate({
        accounts,
        draft,
        budgetId: 'budget-nov',
        name: 'Virement de Chantier Lyon',
        now,
        conversion: {
          amount: 94,
          originalAmount: 100,
          originalCurrency: 'EUR',
          targetCurrency: 'CHF',
          exchangeRate: 0.94,
        },
      }),
    ).toMatchObject({
      amount: 94,
      originalAmount: 100,
      originalCurrency: 'EUR',
      targetCurrency: 'CHF',
      exchangeRate: 0.94,
    });
  });

  // An account name takes up to 100 characters, the movement name too: the
  // sentence around it used to push the prefill past what the server takes.
  it('keeps the description within the 100 characters of a movement name', () => {
    const longName = 'N'.repeat(100);
    const longAccounts = accounts.map((a) =>
      a.id === DUPONT ? { ...a, name: longName } : a,
    );
    const draft = {
      ...changeTransferTo(
        newTransferDraft(longAccounts, COMPTE_COURANT, now),
        DUPONT,
      ),
      amount: 4500,
    };
    const crossSide = (description: string) => ({
      hasTargetBudget: true,
      description,
      isFxReady: true,
    });

    const prefilled = crossSideDescription(t, longAccounts, draft, false);
    expect(prefilled).toBe(`Virement vers ${longName}`.slice(0, 100));
    expect(canSubmitTransfer(draft, false, crossSide(prefilled))).toBe(true);
    expect(canSubmitTransfer(draft, false, crossSide('x'.repeat(101)))).toBe(
      false,
    );
    expect(
      canSubmitTransfer(draft, false, crossSide(` ${'x'.repeat(100)} `)),
    ).toBe(true);
  });
});
