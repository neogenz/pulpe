import type { Asset } from "pulpe-shared";

/** The data set of the account-link specs: the elements a movement can be attached to. */
export const COMPTE_COURANT = "00000000-0000-4000-8000-0000000000c1";
export const REVOLUT = "00000000-0000-4000-8000-0000000000c2";
export const LIVRET = "00000000-0000-4000-8000-0000000000c3";
export const LEASING = "00000000-0000-4000-8000-0000000000d1";
export const CARTE = "00000000-0000-4000-8000-0000000000d2";

const CATEGORY = "00000000-0000-4000-8000-0000000000aa";

export function element(
  id: string,
  name: string,
  direction: Asset["direction"],
  value: number,
  overrides: Partial<Asset> = {},
): Asset {
  return {
    id,
    categoryId: CATEGORY,
    name,
    currency: "CHF",
    direction,
    inPulpe: false,
    separatedFromBudget: false,
    archivedAt: null,
    latestValue: value,
    recordedValue: value,
    latestRecordedAt: "2026-11-01T10:00:00.000Z",
    convertedValue: value,
    ...overrides,
  };
}

/** Compte courant 5 000, Revolut 400, Livret 10 000, Leasing 8 000, Carte 200. */
export function contractAssets(overrides: Partial<Asset>[] = []): Asset[] {
  return [
    element(COMPTE_COURANT, "Compte courant", "own", 5000),
    element(REVOLUT, "Revolut", "own", 400),
    element(LIVRET, "Livret", "own", 10_000),
    element(LEASING, "Leasing", "owe", 8000),
    element(CARTE, "Carte de crédit", "owe", 200),
  ].map((asset, index) => ({ ...asset, ...overrides[index] }));
}

export const DUPONT = "00000000-0000-4000-8000-0000000000e1";

/**
 * Accounts on both sides of the budget: « Compte courant » 5 000 in the budget and
 * « Chantier Dupont » 20 000 set apart from it; the month's disponible is 6 000.
 */
export function separatedAccounts(overrides: Partial<Asset>[] = []): Asset[] {
  const [courant] = contractAssets();
  return [
    { ...courant, ...overrides[0] },
    {
      ...courant,
      id: DUPONT,
      name: "Chantier Dupont",
      separatedFromBudget: true,
      latestValue: 20_000,
      recordedValue: 20_000,
      convertedValue: 20_000,
      ...overrides[1],
    },
  ];
}

export const COMPTE_COMMUN = "00000000-0000-4000-8000-0000000000e2";
export const CREDIT_AUTO = "00000000-0000-4000-8000-0000000000d3";

/**
 * The accounts a movement can be paid to or drawn from: Compte courant 5 000 and Livret 10 000 and
 * Crédit auto 12 000 in the budget, Chantier Dupont 20 000 and Compte commun
 * 4 000 set apart from it.
 */
export function counterpartAccounts(): Asset[] {
  const [courant, , livret] = contractAssets();
  const [, dupont] = separatedAccounts();
  return [
    courant,
    livret,
    {
      ...courant,
      id: CREDIT_AUTO,
      name: "Crédit auto",
      direction: "owe",
      latestValue: 12_000,
      recordedValue: 12_000,
      convertedValue: 12_000,
    },
    dupont,
    {
      ...dupont,
      id: COMPTE_COMMUN,
      name: "Compte commun",
      latestValue: 4000,
      recordedValue: 4000,
      convertedValue: 4000,
    },
  ];
}

export const MARTIN = "00000000-0000-4000-8000-0000000000e3";
export const LYON = "00000000-0000-4000-8000-0000000000e4";
export const ANCIEN = "00000000-0000-4000-8000-0000000000c4";

/**
 * The data set of the transfer specs, base CHF and rate EUR 0.94: Compte courant
 * 5 000 and Revolut 200 in the budget, Chantier Dupont 20 000, Chantier
 * Martin 3 000 and Chantier Lyon 1 000 EUR set apart, Crédit auto owed and
 * Ancien archived.
 */
export function transferAccounts(): Asset[] {
  return [
    element(COMPTE_COURANT, "Compte courant", "own", 5000, {
      latestRecordedAt: "2026-11-01T08:00:00.000Z",
    }),
    element(REVOLUT, "Revolut", "own", 200, {
      latestRecordedAt: new Date(2026, 10, 11, 10).toISOString(),
    }),
    element(DUPONT, "Chantier Dupont", "own", 20_000, {
      separatedFromBudget: true,
      latestRecordedAt: "2026-11-01T08:00:00.000Z",
    }),
    element(MARTIN, "Chantier Martin", "own", 3000, {
      separatedFromBudget: true,
      latestRecordedAt: new Date(2026, 10, 12, 9, 30).toISOString(),
    }),
    element(LYON, "Chantier Lyon", "own", 1000, {
      currency: "EUR",
      separatedFromBudget: true,
      latestRecordedAt: "2026-11-05T08:00:00.000Z",
      convertedValue: 940,
    }),
    element(CREDIT_AUTO, "Crédit auto", "owe", 12_000),
    element(ANCIEN, "Ancien", "own", 300, {
      archivedAt: "2026-10-01T08:00:00.000Z",
    }),
  ];
}
