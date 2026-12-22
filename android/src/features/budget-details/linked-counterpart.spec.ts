import { linkedCounterpart } from "./linked-counterpart";

const assets = [
  { id: "own", name: "Pilier 3a", direction: "own" as const },
  { id: "owe", name: "Crédit auto", direction: "owe" as const },
];

it.each([
  ["expense", "own", "netWorth.link.ownLabel", "Pilier 3a"],
  ["saving", "own", "netWorth.link.ownLabel", "Pilier 3a"],
  ["expense", "owe", "netWorth.link.oweLabel", "Crédit auto"],
  ["income", "own", "netWorth.link.drawnFrom", "Pilier 3a"],
] as const)(
  "%s linked to %s names the account",
  (kind, assetId, labelKey, name) => {
    expect(linkedCounterpart({ kind, assetId }, assets)).toEqual({
      labelKey,
      name,
    });
  },
);

it("names nothing when the account is missing or unlinked", () => {
  expect(
    linkedCounterpart({ kind: "expense", assetId: "gone" }, assets),
  ).toBeNull();
  expect(
    linkedCounterpart({ kind: "expense", assetId: null }, assets),
  ).toBeNull();
});
