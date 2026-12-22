import { accountChoices, isAccountOffered } from "pulpe-shared";

import {
  CARTE,
  COMPTE_COMMUN,
  COMPTE_COURANT,
  contractAssets,
  LIVRET,
  REVOLUT,
} from "@/core/testing/net-worth-accounts";

import {
  accountChange,
  assetChange,
  defaultAfterConfirm,
  isAccountFieldShown,
  isDefaultAccount,
  startAccount,
} from "./account-link";

const assets = contractAssets();
const list = { list: "account" } as const;
const choices = accountChoices(assets, list);
const separated = contractAssets([{}, { separatedFromBudget: true }]);

describe("the « Compte » list comes from the shared function (CA7, CA18)", () => {
  it("lists what I have, then what I owe, then the separated ones", () => {
    const grouped = accountChoices(separated, list);
    expect(grouped.own.map((asset) => asset.name)).toEqual([
      "Compte courant",
      "Livret",
    ]);
    expect(grouped.owe.map((asset) => asset.name)).toEqual([
      "Leasing",
      "Carte de crédit",
    ]);
    expect(grouped.separated.map((asset) => asset.name)).toEqual(["Revolut"]);
  });

  it("keeps the archived account a movement already has, in its own group (CA18)", () => {
    const archived = contractAssets([
      {},
      { separatedFromBudget: true, archivedAt: "2026-11-02T00:00:00.000Z" },
    ]);
    expect(accountChoices(archived, list).separated.map((a) => a.id)).toEqual(
      [],
    );
    expect(
      accountChoices(archived, {
        list: "account",
        selectedId: REVOLUT,
      }).separated.map((a) => a.id),
    ).toEqual([REVOLUT]);
  });
});

describe("the default account is never separated (CA5)", () => {
  it("leaves a separated account out of the setting and its menu entry", () => {
    const request = { list: "defaultAccount" } as const;
    const offered = accountChoices(separated, request);
    expect(offered.separated).toEqual([]);
    expect([...offered.own, ...offered.owe].map((a) => a.id)).not.toContain(
      REVOLUT,
    );
    expect(isAccountOffered(separated, request, REVOLUT)).toBe(false);
    expect(isAccountOffered(separated, request, LIVRET)).toBe(true);
  });

  it("does not start a movement on a separated default", () => {
    expect(startAccount(REVOLUT, accountChoices(separated, list))).toBeNull();
  });
});

describe("isAccountFieldShown (CA4)", () => {
  it("is absent with the flag off or with no account to choose from", () => {
    expect(isAccountFieldShown(true, choices)).toBe(true);
    expect(isAccountFieldShown(false, choices)).toBe(false);
    expect(isAccountFieldShown(true, accountChoices([], list))).toBe(false);
  });

  it("is present when only separated accounts remain", () => {
    const onlySeparated = contractAssets([
      { separatedFromBudget: true },
      { separatedFromBudget: true },
      { separatedFromBudget: true },
      { separatedFromBudget: true },
      { separatedFromBudget: true },
    ]);
    expect(isAccountFieldShown(true, accountChoices(onlySeparated, list))).toBe(
      true,
    );
  });
});

describe("startAccount (CA3, CA29, CA33)", () => {
  it("starts on « Aucun » without a default", () => {
    expect(startAccount(null, choices)).toBeNull();
  });

  it("starts on the default account, a debt included", () => {
    expect(startAccount(COMPTE_COURANT, choices)).toBe(COMPTE_COURANT);
    expect(startAccount(CARTE, choices)).toBe(CARTE);
    expect(startAccount(REVOLUT, choices)).toBe(REVOLUT);
  });

  it("ignores a default that is no longer active (CA35)", () => {
    const withoutRevolut = accountChoices(
      contractAssets([{}, { archivedAt: "2026-11-02T00:00:00.000Z" }]),
      list,
    );
    expect(startAccount(REVOLUT, withoutRevolut)).toBeNull();
  });

  it("never starts on the element the line already feeds (CA45)", () => {
    const withoutLivret = accountChoices(assets, {
      ...list,
      linkedId: LIVRET,
    });
    expect(startAccount(LIVRET, withoutLivret)).toBeNull();
    expect(startAccount(COMPTE_COURANT, withoutLivret)).toBe(COMPTE_COURANT);
  });
});

describe("accountChange (CA26)", () => {
  it("omits the account while the field is untouched", () => {
    expect(accountChange(COMPTE_COURANT, COMPTE_COURANT)).toEqual({});
    expect(accountChange(null, null)).toEqual({});
  });

  it("sends the new account, and null for « Aucun »", () => {
    expect(accountChange(COMPTE_COURANT, REVOLUT)).toEqual({
      accountId: REVOLUT,
    });
    expect(accountChange(COMPTE_COURANT, null)).toEqual({ accountId: null });
  });
});

describe("assetChange (CA9, CA13, CA14)", () => {
  const expense = { kind: "expense", assetId: COMPTE_COMMUN } as const;

  it("sends nothing while the counterpart and the nature are untouched", () => {
    expect(assetChange(expense, expense)).toEqual({});
  });

  it("states the counterpart on a change of nature, kept or cleared", () => {
    expect(assetChange(expense, { ...expense, kind: "saving" })).toEqual({
      assetId: COMPTE_COMMUN,
    });
    expect(assetChange(expense, { kind: "income", assetId: null })).toEqual({
      assetId: null,
    });
  });

  it("sends a counterpart that moved", () => {
    expect(assetChange(expense, { ...expense, assetId: null })).toEqual({
      assetId: null,
    });
  });

  it("never sends the frozen origin of a Revenu that stays one", () => {
    const income = { kind: "income", assetId: LIVRET } as const;
    expect(assetChange(income, { ...income, assetId: null })).toEqual({});
  });
});

describe("default account in « Mon patrimoine » (CA47, CA34)", () => {
  const [compteCourant, revolut] = assets;

  it("badges the default and takes it from the menu", () => {
    expect(isDefaultAccount(compteCourant, COMPTE_COURANT)).toBe(true);
    expect(isDefaultAccount(revolut, COMPTE_COURANT)).toBe(false);
    expect(defaultAfterConfirm(revolut, "set")).toBe(REVOLUT);
  });

  it("offers « Ne plus utiliser » on the default one, which resets to « Aucun »", () => {
    expect(defaultAfterConfirm(compteCourant, "unset")).toBeNull();
  });

  it("writes the mode the dialog opened in, even once the setting already says it", () => {
    expect(defaultAfterConfirm(compteCourant, "set")).toBe(COMPTE_COURANT);
  });

  it("never badges an archived element (CA35)", () => {
    expect(
      isDefaultAccount(
        { ...compteCourant, archivedAt: "2026-11-02T00:00:00.000Z" },
        COMPTE_COURANT,
      ),
    ).toBe(false);
  });
});
