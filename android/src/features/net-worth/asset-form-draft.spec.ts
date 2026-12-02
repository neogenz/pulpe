import type { Asset, AssetCategory } from "pulpe-shared";

import {
  COMPTE_COURANT,
  REVOLUT,
  transferAccounts,
} from "@/core/testing/net-worth-accounts";

import {
  assetCreatePayload,
  assetDraftFrom,
  assetEdit,
  choiceForName,
  defaultChoice,
  emptyAssetDraft,
  fundingChoices,
  isAssetDraftValid,
  signedValue,
  typeOptions,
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
    expect(assetCreatePayload(draft, A).separatedFromBudget).toBe(false);
  });

  it("creates a separated account once set to no", () => {
    const draft = { ...emptyAssetDraft("CHF"), countsInBudget: false };

    expect(assetCreatePayload(draft, A).separatedFromBudget).toBe(true);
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
    expect(assetCreatePayload(martin, A, accounts).fundedFromAssetId).toBe(
      COMPTE_COURANT,
    );
  });

  it("sends nothing for « Non »", () => {
    const payload = assetCreatePayload(
      { ...martin, fundedFromAssetId: null },
      A,
      accounts,
    );

    expect(payload).not.toHaveProperty("fundedFromAssetId");
  });

  it.each([
    ["the value went back to zero", { amount: 0 }],
    ["the account went back into the budget", { countsInBudget: true }],
    ["the account became a debt", { direction: "owe" as const }],
    ["the currency changed", { currency: "EUR" as const }],
  ])("drops a choice the list no longer offers: %s", (_, change) => {
    const payload = assetCreatePayload({ ...martin, ...change }, A, accounts);

    expect(payload).not.toHaveProperty("fundedFromAssetId");
  });
});
