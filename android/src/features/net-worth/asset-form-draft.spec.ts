import type { Asset, AssetCategory } from "pulpe-shared";

import {
  COMPTE_COURANT,
  DUPONT,
  REVOLUT,
  transferAccounts,
} from "@/core/testing/net-worth-accounts";

import {
  assetCreatePayload,
  assetDraftFrom,
  type AssetFormDraft,
  assetEdit,
  budgetShare,
  choiceForName,
  defaultChoice,
  emptyAssetDraft,
  fundingChoices,
  heldBy,
  holdingChoices,
  isAssetDraftValid,
  needsBudgetFundingAnswer,
  signedValue,
  typeOptions,
  withCountsInBudget,
  withFundingSource,
} from "./asset-form-draft";

const A = "00000000-0000-4000-8000-000000000001";
const B = "00000000-0000-4000-8000-000000000002";
const categories: AssetCategory[] = [
  { id: A, name: "Comptes", total: 0 },
  { id: B, name: "Épargne", total: 0 },
];

function asset(overrides: Partial<Asset>): Asset {
  return {
    id: "00000000-0000-4000-8000-0000000000aa",
    categoryId: A,
    name: "UBS",
    currency: "CHF",
    direction: "own",
    inPulpe: false,
    separatedFromBudget: false,
    archivedAt: null,
    latestValue: 100,
    recordedValue: 100,
    latestRecordedAt: "2026-11-01T10:00:00.000Z",
    convertedValue: 100,
    suggestion: null,
    ...overrides,
  };
}

describe("typeOptions", () => {
  it("lists used Types most used first and drops starters a Type already carries", () => {
    const options = typeOptions(
      "own",
      categories,
      [asset({ categoryId: B }), asset({ categoryId: B }), asset({})],
      ["comptes", "Cash"],
    );

    expect(options.used.map((c) => c.id)).toEqual([B, A]);
    expect(options.suggestions).toEqual(["Cash"]);
    expect(defaultChoice(options)).toEqual({ kind: "existing", id: B });
  });

  it("falls back to the first starter when no Type is used", () => {
    expect(
      defaultChoice(typeOptions("owe", categories, [], ["Crédit"])),
    ).toEqual({ kind: "starter", name: "Crédit" });
  });
});

describe("choiceForName", () => {
  it("resolves a typed name to the matching Type, ignoring case", () => {
    expect(choiceForName(" épargne ", categories)).toEqual({
      kind: "existing",
      id: B,
    });
    expect(choiceForName("Or", categories)).toEqual({
      kind: "starter",
      name: "Or",
    });
    expect(choiceForName("  ", categories)).toBeNull();
  });
});

describe("draft", () => {
  it("signs an overdraft on an account only", () => {
    const draft = { ...emptyAssetDraft("CHF"), amount: 40, isOverdraft: true };
    expect(signedValue(draft)).toBe(-40);
    expect(signedValue({ ...draft, direction: "owe" })).toBe(40);
  });

  it("needs a name, a Type and an amount", () => {
    const draft = emptyAssetDraft("CHF");
    expect(isAssetDraftValid(draft)).toBe(false);
    expect(
      isAssetDraftValid({
        ...draft,
        name: "UBS",
        amount: 0,
        category: { kind: "existing", id: A },
      }),
    ).toBe(true);
  });

  it("sends only what an edit changed, and nothing when untouched", () => {
    const original = asset({ latestValue: -30 });
    const draft = assetDraftFrom(original);

    expect(draft.isOverdraft).toBe(true);
    expect(assetEdit(draft, original)).toEqual({});
    expect(
      assetEdit(
        { ...draft, name: "Autre", amount: 10, isOverdraft: false },
        original,
      ),
    ).toEqual({ name: "Autre", value: 10 });
  });

  it("CA10 opens on the value today, and saves nothing until it changes", () => {
    // Livret entered at 10 000, 500 checked since.
    const original = asset({ recordedValue: 10_000, latestValue: 10_500 });
    const draft = assetDraftFrom(original);

    expect(draft.amount).toBe(10_500);
    expect(assetEdit(draft, original)).toEqual({});
    expect(assetEdit({ ...draft, amount: 12_000 }, original)).toEqual({
      value: 12_000,
    });
  });
});

describe("the setting « Compter dans mon budget du mois » (CA1, CA2, CA6)", () => {
  it("starts on yes and creates an account in the budget", () => {
    const draft = emptyAssetDraft("CHF");

    expect(draft.countsInBudget).toBe(true);
    expect(assetCreatePayload(draft, A, [], "CHF").separatedFromBudget).toBe(
      false,
    );
  });

  it("creates a separated account once set to no", () => {
    const draft = { ...emptyAssetDraft("CHF"), countsInBudget: false };

    expect(assetCreatePayload(draft, A, [], "CHF").separatedFromBudget).toBe(
      true,
    );
  });

  it("reads the stored side, and sends it only when it changed", () => {
    const stored = asset({ separatedFromBudget: true });
    const draft = assetDraftFrom(stored);

    expect(draft.countsInBudget).toBe(false);
    expect(assetEdit(draft, stored)).toEqual({});
    expect(assetEdit({ ...draft, countsInBudget: true }, stored)).toEqual({
      separatedFromBudget: false,
    });
    expect(
      assetEdit(
        { ...assetDraftFrom(asset({})), countsInBudget: false },
        asset({}),
      ),
    ).toEqual({ separatedFromBudget: true });
  });
});

describe("the question « Cet argent est sur un de tes comptes ? » (PUL-393 CA11 to CA13)", () => {
  const accounts = transferAccounts();
  const martin = {
    ...emptyAssetDraft("CHF"),
    name: "Chantier Martin",
    amount: 3000,
    countsInBudget: false,
    fundedFromAssetId: COMPTE_COURANT,
  };
  const offered = (draft: typeof martin) =>
    fundingChoices(accounts, draft).own.map((a) => a.id);

  it("starts on « Non »", () => {
    expect(emptyAssetDraft("CHF").fundedFromAssetId).toBeNull();
    expect(assetDraftFrom(asset({})).fundedFromAssetId).toBeNull();
  });

  it("offers the budget accounts of a separated account worth more than zero", () => {
    expect(offered(martin)).toEqual([COMPTE_COURANT, REVOLUT]);
  });

  it.each([
    ["a value of zero", { amount: 0 }],
    ["an overdraft", { isOverdraft: true }],
    ["a debt", { direction: "owe" as const }],
    ["an account in the budget", { countsInBudget: true }],
    ["another currency", { currency: "EUR" as const }],
  ])("offers nothing for %s", (_, change) => {
    expect(offered({ ...martin, ...change })).toEqual([]);
  });

  it("sends the chosen account with the creation", () => {
    expect(
      assetCreatePayload(martin, A, accounts, "CHF").fundedFromAssetId,
    ).toBe(COMPTE_COURANT);
  });

  it("sends nothing for « Non »", () => {
    const payload = assetCreatePayload(
      { ...martin, fundedFromAssetId: null },
      A,
      accounts,
      "CHF",
    );

    expect(payload).not.toHaveProperty("fundedFromAssetId");
  });

  it.each([
    ["the value went back to zero", { amount: 0 }],
    ["the account went back into the budget", { countsInBudget: true }],
    ["the account became a debt", { direction: "owe" as const }],
    ["the currency changed", { currency: "EUR" as const }],
  ])("drops a choice the list no longer offers: %s", (_, change) => {
    const payload = assetCreatePayload(
      { ...martin, ...change },
      A,
      accounts,
      "CHF",
    );

    expect(payload).not.toHaveProperty("fundedFromAssetId");
  });
});

describe("« Son argent est sur » (PUL-388 A)", () => {
  const accounts = transferAccounts().map((account) =>
    account.id === DUPONT
      ? { ...account, holdingAccountId: COMPTE_COURANT }
      : account,
  );
  const dupont = accounts.find(({ id }) => id === DUPONT) as Asset;
  const courant = accounts.find(({ id }) => id === COMPTE_COURANT) as Asset;

  it("reads the stored link, and sends it only when it changed", () => {
    const draft = assetDraftFrom(dupont);

    expect(draft.holdingAccountId).toBe(COMPTE_COURANT);
    expect(assetEdit(draft, dupont)).toEqual({});
    expect(assetEdit({ ...draft, holdingAccountId: REVOLUT }, dupont)).toEqual({
      holdingAccountId: REVOLUT,
    });
    expect(assetEdit({ ...draft, holdingAccountId: null }, dupont)).toEqual({
      holdingAccountId: null,
    });
  });

  it("sends nothing for an account that has none and keeps none", () => {
    const bare = asset({ separatedFromBudget: true });

    expect(assetDraftFrom(bare).holdingAccountId).toBeNull();
    expect(assetEdit(assetDraftFrom(bare), bare)).toEqual({});
  });

  it("never sends it with the setting back on yes: the database clears the link", () => {
    const draft = {
      ...assetDraftFrom(dupont),
      countsInBudget: true,
      holdingAccountId: REVOLUT,
    };

    expect(assetEdit(draft, dupont)).toEqual({ separatedFromBudget: false });
  });

  it("lists the other budget accounts, the account itself never", () => {
    const own = (id: string) =>
      holdingChoices(accounts, assetDraftFrom(dupont), dupont).own.some(
        (a) => a.id === id,
      );

    expect(own(COMPTE_COURANT)).toBe(true);
    expect(own(REVOLUT)).toBe(true);
    expect(own(DUPONT)).toBe(false);
    expect(
      holdingChoices(accounts, assetDraftFrom(courant), courant).own.map(
        ({ id }) => id,
      ),
    ).toEqual([REVOLUT]);
  });

  describe("« Modifier » an account that holds separated money", () => {
    const held = heldBy(accounts, courant);

    it("finds the separated accounts whose money is on it", () => {
      expect(held.map(({ id }) => id)).toEqual([DUPONT]);
      expect(heldBy(accounts, dupont)).toEqual([]);
    });

    it("opens on what the bank shows and saves nothing while it is intact", () => {
      const draft = assetDraftFrom(courant, held);

      expect(draft.amount).toBe(25_000);
      expect(budgetShare(draft, held)).toBe(5000);
      expect(assetEdit(draft, courant, held)).toEqual({});
    });

    it("saves the bank figure minus what they hold: 26 000 gives 6 000, 15 000 gives -5 000", () => {
      const draft = assetDraftFrom(courant, held);

      expect(assetEdit({ ...draft, amount: 26_000 }, courant, held)).toEqual({
        value: 6000,
      });
      expect(assetEdit({ ...draft, amount: 15_000 }, courant, held)).toEqual({
        value: -5000,
      });
    });

    it("saves the figure typed whole once the account leaves the budget in the same edit", () => {
      const draft = {
        ...assetDraftFrom(courant, held),
        amount: 26_000,
        countsInBudget: false,
      };

      expect(assetEdit(draft, courant, held)).toEqual({
        value: 26_000,
        separatedFromBudget: true,
      });
    });

    it("records no value when it leaves the budget with the bank figure untouched", () => {
      const draft = { ...assetDraftFrom(courant, held), countsInBudget: false };

      expect(assetEdit(draft, courant, held)).toEqual({
        separatedFromBudget: true,
      });
    });

    it("follows the setting while the field holds the untouched prefill, and never replaces a typed value", () => {
      const draft = assetDraftFrom(courant, held);
      const off = withCountsInBudget(draft, false, courant, held);

      expect(off).toMatchObject({ amount: 5000, countsInBudget: false });
      expect(assetEdit(off, courant, held)).toEqual({
        separatedFromBudget: true,
      });
      const on = withCountsInBudget(off, true, courant, held);
      expect(on).toEqual(draft);
      expect(assetEdit(on, courant, held)).toEqual({});

      const typed = { ...draft, amount: 26_000 };
      expect(withCountsInBudget(typed, false, courant, held).amount).toBe(
        26_000,
      );
      expect(
        withCountsInBudget(
          withCountsInBudget(typed, false, courant, held),
          true,
          courant,
          held,
        ).amount,
      ).toBe(26_000);
    });

    it("keeps the plain value without separated money on it", () => {
      const draft = assetDraftFrom(courant);

      expect(draft.amount).toBe(5000);
      expect(assetEdit({ ...draft, amount: 4000 }, courant)).toEqual({
        value: 4000,
      });
    });
  });
});

describe("« Cet argent compte-t-il déjà dans ton budget ? » and the holder at creation (PUL-393)", () => {
  const accounts = transferAccounts();
  const martin: AssetFormDraft = {
    ...emptyAssetDraft("CHF"),
    name: "Chantier Martin",
    amount: 3000,
    countsInBudget: false,
    fundedFromAssetId: COMPTE_COURANT,
  };
  const payload = (
    draft: AssetFormDraft,
    list = accounts,
    base = "CHF" as const,
  ) => assetCreatePayload(draft, A, list, base);

  it("has no answer to start with", () => {
    expect(emptyAssetDraft("CHF").fundedFromBudget).toBeNull();
    expect(assetDraftFrom(asset({})).fundedFromBudget).toBeNull();
  });

  it("asks for an answer once a source is named in the budget's currency", () => {
    expect(needsBudgetFundingAnswer(accounts, martin, "CHF")).toBe(true);
    expect(
      needsBudgetFundingAnswer(
        accounts,
        { ...martin, fundedFromBudget: false },
        "CHF",
      ),
    ).toBe(false);
  });

  it.each([
    ["no source", { fundedFromAssetId: null }],
    ["another currency", { currency: "EUR" as const }],
    ["a value of zero", { amount: 0 }],
    ["an account in the budget", { countsInBudget: true }],
  ])("asks nothing with %s", (_, change) => {
    expect(
      needsBudgetFundingAnswer(accounts, { ...martin, ...change }, "CHF"),
    ).toBe(false);
  });

  it("sends the answer, « Oui » and « Non », only when the question is asked", () => {
    expect(payload({ ...martin, fundedFromBudget: true })).toMatchObject({
      fundedFromAssetId: COMPTE_COURANT,
      fundedFromBudget: true,
    });
    expect(payload({ ...martin, fundedFromBudget: false })).toMatchObject({
      fundedFromBudget: false,
    });
    expect(
      payload({ ...martin, fundedFromBudget: true, fundedFromAssetId: null }),
    ).not.toHaveProperty("fundedFromBudget");
    expect(
      payload({ ...martin, fundedFromBudget: true, amount: 0 }),
    ).not.toHaveProperty("fundedFromBudget");
  });

  it("choosing a source names it as the holder and clears the answer", () => {
    const answered = { ...martin, fundedFromBudget: true };

    expect(withFundingSource(answered, REVOLUT)).toMatchObject({
      fundedFromAssetId: REVOLUT,
      holdingAccountId: REVOLUT,
      fundedFromBudget: null,
    });
  });

  it("leaves the holder as it is when the source is cleared", () => {
    const filled = withFundingSource(martin, REVOLUT);

    expect(withFundingSource(filled, null)).toMatchObject({
      fundedFromAssetId: null,
      holdingAccountId: REVOLUT,
      fundedFromBudget: null,
    });
  });

  it("sends the holder of a separated account the list offers", () => {
    const draft = {
      ...martin,
      fundedFromAssetId: null,
      holdingAccountId: REVOLUT,
    };

    expect(payload(draft)).toMatchObject({ holdingAccountId: REVOLUT });
  });

  it.each([
    ["an account in the budget", { countsInBudget: true }],
    ["a debt", { direction: "owe" as const }],
    ["another currency", { currency: "EUR" as const }],
    ["no holder", { holdingAccountId: null }],
  ])("sends no holder for %s", (_, change) => {
    const draft = {
      ...martin,
      fundedFromAssetId: null,
      holdingAccountId: REVOLUT,
      ...change,
    };

    expect(payload(draft)).not.toHaveProperty("holdingAccountId");
  });
});
