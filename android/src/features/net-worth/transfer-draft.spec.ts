import type { AssetTransfer } from "pulpe-shared";

import {
  COMPTE_COURANT,
  DUPONT,
  LYON,
  MARTIN,
  REVOLUT,
  transferAccounts,
} from "@/core/testing/net-worth-accounts";

import {
  canSubmitTransfer,
  changeTransferFrom,
  newTransferDraft,
  storedTransferDraft,
  transferCreateBody,
  transferInstant,
  transferItems,
  transferUpdateBody,
} from "./transfer-draft";

// Dates are read in the zone of the ticket's jeu d'essai.
process.env.TZ = "Europe/Zurich";

const accounts = transferAccounts();
const now = new Date("2026-11-12T09:00:00.000Z");
const stored: AssetTransfer = {
  id: "00000000-0000-4000-8000-0000000000f1",
  fromAssetId: COMPTE_COURANT,
  toAssetId: REVOLUT,
  amount: 600,
  transferredAt: "2026-11-12T09:00:00.000Z",
  isCreation: false,
};

describe("a new transfer (PUL-393 CA2)", () => {
  it("starts on the account it was noted from, Vers prefilled, today", () => {
    const draft = newTransferDraft(accounts, COMPTE_COURANT, now);

    expect(draft).toEqual({
      amount: null,
      day: now,
      fromId: COMPTE_COURANT,
      toId: REVOLUT,
    });
  });

  it("sends the accounts and the amount, no instant for today", () => {
    const draft = {
      ...newTransferDraft(accounts, COMPTE_COURANT, now),
      amount: 600,
    };

    expect(transferCreateBody(draft, now)).toEqual({
      fromAssetId: COMPTE_COURANT,
      toAssetId: REVOLUT,
      amount: 600,
    });
  });

  it("CA10 sends the start of a past day in local time", () => {
    const draft = {
      ...newTransferDraft(accounts, COMPTE_COURANT, now),
      amount: 600,
      day: new Date(2026, 10, 10, 15, 30),
    };

    expect(transferCreateBody(draft, now).transferredAt).toBe(
      "2026-11-09T23:00:00.000Z",
    );
  });
});

describe("the instant of a day (CA10)", () => {
  it("is nothing for today, whatever the hour", () => {
    expect(transferInstant(new Date(2026, 10, 12, 0, 5), now)).toBeNull();
  });

  it("is the start of the 11 November in Zurich", () => {
    expect(transferInstant(new Date(2026, 10, 11, 18), now)).toBe(
      "2026-11-10T23:00:00.000Z",
    );
  });
});

describe("changing « De » (CA4, CA7)", () => {
  it("swaps the two accounts when De takes the Vers", () => {
    const draft = newTransferDraft(accounts, COMPTE_COURANT, now);

    expect(changeTransferFrom(draft, accounts, REVOLUT)).toMatchObject({
      fromId: REVOLUT,
      toId: COMPTE_COURANT,
    });
  });

  it("falls back to the only account of the new side", () => {
    const draft = newTransferDraft(accounts, COMPTE_COURANT, now);

    expect(changeTransferFrom(draft, accounts, DUPONT)).toMatchObject({
      fromId: DUPONT,
      toId: MARTIN,
    });
  });

  it("leaves Vers empty when no account shares the currency", () => {
    const draft = newTransferDraft(accounts, COMPTE_COURANT, now);

    expect(changeTransferFrom(draft, accounts, LYON).toId).toBeNull();
  });

  it("keeps a stored Vers that moved to the other side while De is unchanged", () => {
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

  it("drops a stored Vers that would cross the sides once De changes", () => {
    const draft = storedTransferDraft(stored);

    expect(changeTransferFrom(draft, accounts, DUPONT, stored).toId).toBe(
      MARTIN,
    );
  });
});

describe("what can be saved", () => {
  const draft = newTransferDraft(accounts, COMPTE_COURANT, now);

  it("needs a Vers and an amount above zero", () => {
    expect(canSubmitTransfer({ ...draft, amount: 600 })).toBe(true);
    expect(canSubmitTransfer({ ...draft, amount: 0 })).toBe(false);
    expect(canSubmitTransfer(draft)).toBe(false);
    expect(canSubmitTransfer({ ...draft, amount: 600, toId: null })).toBe(
      false,
    );
  });

  it("needs only an amount when the accounts are fixed", () => {
    const fixed = { ...draft, amount: 650, toId: null };
    expect(canSubmitTransfer(fixed, true)).toBe(true);
    expect(canSubmitTransfer({ ...fixed, amount: 0 }, true)).toBe(false);
  });
});

describe("editing a transfer (CA8)", () => {
  const draft = storedTransferDraft(stored);

  it("sends the amount alone when only it changed", () => {
    expect(transferUpdateBody({ ...draft, amount: 700 }, stored, now)).toEqual({
      amount: 700,
    });
  });

  it("sends nothing when nothing changed", () => {
    expect(transferUpdateBody(draft, stored, now)).toEqual({});
  });

  it("sends the changed accounts and the new day, null for today", () => {
    const past = new Date(2026, 10, 10);
    expect(
      transferUpdateBody({ ...draft, day: past, toId: LYON }, stored, now),
    ).toEqual({ toAssetId: LYON, transferredAt: "2026-11-09T23:00:00.000Z" });
    const earlier = { ...stored, transferredAt: "2026-11-09T23:00:00.000Z" };
    expect(
      transferUpdateBody(
        { ...storedTransferDraft(earlier), day: now },
        earlier,
        now,
      ),
    ).toEqual({ transferredAt: null });
  });

  it("CA14 sends only the amount of a creation line", () => {
    const line = { ...stored, isCreation: true };

    expect(
      transferUpdateBody(
        { ...storedTransferDraft(line), amount: 3500, fromId: DUPONT },
        line,
        now,
      ),
    ).toEqual({ amount: 3500 });
  });

  it("announces the edit against the stored instant when the day did not move", () => {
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

  it("announces a creation against nothing", () => {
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
