import {
  type AccountRow,
  type Asset,
  type BudgetLine,
  planAccountLinks,
} from "pulpe-shared";

import { element } from "@/core/testing/net-worth-accounts";

import {
  addableGroups,
  assetRow,
  freeAccountsToRemember,
  freeRow,
  nextRowId,
  restoreRows,
  seedRows,
} from "./reconcile-account-links";
import type { LinkedAccounts } from "./reconcile-linked-accounts";

const asset = (id: string, overrides: Partial<Asset> = {}) =>
  element(id, `Compte ${id}`, "own", 100, {
    categoryId: "type",
    ...overrides,
  });

function row(changes: Partial<AccountRow>): AccountRow {
  return { ...freeRow(0, "own"), ...changes };
}

const FOLLOWED = asset("a", { inPulpe: true });
const CARD = asset("card", { direction: "owe", inPulpe: true });
const IDLE = asset("b");

describe("seedRows", () => {
  it("opens on the followed accounts, then the remembered free rows", () => {
    const rows = seedRows(
      [FOLLOWED, IDLE, CARD],
      [{ name: "Revolut", side: "own" }],
    );
    expect(rows.map(({ id, label, side }) => [id, label, side])).toEqual([
      [0, "Compte a", "own"],
      [1, "Compte card", "owe"],
      [2, "Revolut", "own"],
    ]);
    expect(rows.every((r) => r.amountText === "")).toBe(true);
  });

  it("opens on one empty row when nothing is followed or remembered", () => {
    expect(seedRows([IDLE], [])).toEqual([freeRow(0, "own")]);
    expect(seedRows(null, [])).toEqual([freeRow(0, "own")]);
  });

  it("never reuses an id", () => {
    expect(nextRowId(seedRows([FOLLOWED, CARD], []))).toBe(2);
  });
});

it("remembers named free rows only, names cut to 100 and sides kept", () => {
  expect(
    freeAccountsToRemember([
      row({ label: ` ${"n".repeat(120)} `, amountText: "5", side: "owe" }),
      row({ id: 1, label: "  " }),
      assetRow(2, FOLLOWED),
    ]),
  ).toEqual([{ name: "n".repeat(100), side: "owe" }]);
});

describe("addableGroups", () => {
  const linked: LinkedAccounts = {
    categories: [
      { id: "type", name: "Comptes", total: 0 },
      { id: "empty", name: "Vide", total: 0 },
    ],
    assets: [FOLLOWED, IDLE, CARD, asset("fed")],
  };
  const feeding = {
    kind: "saving",
    assetId: "fed",
  } as BudgetLine;

  it("leaves out items already listed and items a saving line feeds", () => {
    const groups = addableGroups(linked, [assetRow(0, FOLLOWED)], [feeding]);
    expect(groups.map((g) => [g.name, g.assets.map((a) => a.id)])).toEqual([
      ["Comptes", ["b", "card"]],
    ]);
  });

  it("is empty when Mon patrimoine is off", () => {
    expect(addableGroups(null, [], [])).toEqual([]);
  });
});

describe("restoreRows", () => {
  const linked: LinkedAccounts = {
    categories: [],
    assets: [FOLLOWED],
  };
  const drafted = [
    { ...assetRow(0, FOLLOWED), amountText: "1000" },
    { ...assetRow(1, CARD), amountText: "800" },
  ];

  it("turns an item no longer offered into a free row, keeping what was typed", () => {
    const rows = restoreRows(drafted, linked);
    expect(rows[0]).toEqual(drafted[0]);
    expect(rows[1]).toEqual({
      ...drafted[1],
      account: { kind: "free" },
    });
    // Nothing is left to follow on the gone item.
    expect(planAccountLinks(rows, [FOLLOWED.id])).toEqual({
      links: [],
      unlinks: [],
    });
  });

  it("keeps every link while Mon patrimoine cannot be read", () => {
    expect(restoreRows(drafted, null)).toEqual(drafted);
  });
});
