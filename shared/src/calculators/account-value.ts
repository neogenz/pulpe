/**
 * @fileoverview The value rules of an account (« Mon patrimoine »): how a
 * checked movement moves it, what a prévision counts, which events came after
 * its last entry and what a debt retains. The server values accounts with them
 * and `movement-effect.ts` announces a movement's effect with them.
 *
 * MIROIR SWIFT : private helpers of `ios/Pulpe/Domain/Formulas/MovementEffect.swift`
 * (voir `.claude/rules/00-architecture/formula-mirrors-ts-swift.md`).
 */

import type { Asset, AssetTransfer, TransactionKind } from '../../schemas.js';

const CENTS_PER_UNIT = 100;

/** The part of an account its value rules read. */
export type ValueAccount = Pick<Asset, 'id' | 'direction'>;

/** A checked movement of a prévision: it counts through the prévision. */
export interface CheckedReal {
  amount: number;
  checkedAt: string;
}

/**
 * A prévision linked to an asset, as its account (`accountId`) or as the asset
 * it feeds, draws from or repays (`assetId`). `amount` is decrypted and in the
 * budget currency, the one the totals are converted into, like the amounts of
 * its checked movements. The movements of a prévision never carry an account
 * of their own: they follow the prévision's.
 */
export interface MovementLine {
  id: string;
  name: string;
  kind: TransactionKind;
  amount: number;
  checkedAt: string | null;
  accountId: string | null;
  assetId: string | null;
  checkedReals: CheckedReal[];
}

/** A checked movement outside any prévision, linked by its account, its counterpart, or both. */
export interface FreeMovement {
  id: string;
  name: string;
  accountId: string | null;
  assetId?: string | null;
  kind: TransactionKind;
  amount: number;
  checkedAt: string;
}

/**
 * What can move an asset after an instant: the linked prévisions checked after
 * it or holding a movement checked after it, with all their checked movements,
 * and the free movements checked after it.
 */
export interface AssetMovements {
  lines: MovementLine[];
  freeMovements: FreeMovement[];
}

export interface MoveEvent {
  at: number;
  /** Signed, in base-currency cents. */
  cents: number;
}

/** What one event of a source retained on an asset, in the asset's cents. */
export interface RetainedMove {
  sourceId: string;
  name: string;
  at: number;
  cents: number;
}

/**
 * How a checked movement moves the asset it is linked to by `assetId`: an
 * Épargne or a Dépense paid into what I own adds to it, a Revenu drawn from it
 * subtracts, a Dépense repays what I owe. Any other pairing (the database
 * refuses to link them) moves nothing.
 */
function linkedAssetSign(direction: Asset['direction'], kind: TransactionKind) {
  if (direction === 'own') {
    return kind === 'income' ? -1 : 1;
  }
  return kind === 'expense' ? -1 : 0;
}

/**
 * How a checked movement moves its account (`accountId`): a Revenu raises what
 * I own, a Dépense or an Épargne lowers it. A debt is the other way round.
 */
function accountSign(direction: Asset['direction'], kind: TransactionKind) {
  const inflow = kind === 'income' ? 1 : -1;
  return direction === 'own' ? inflow : -inflow;
}

/**
 * How a movement moves `asset`: by its account first, else by the asset it is
 * linked to. 0 when it is linked to neither.
 */
export function linkSign(
  asset: ValueAccount,
  movement: Pick<MovementLine, 'kind'> & {
    accountId?: string | null;
    assetId?: string | null;
  },
): number {
  if (movement.accountId === asset.id) {
    return accountSign(asset.direction, movement.kind);
  }
  if (movement.assetId === asset.id) {
    return linkedAssetSign(asset.direction, movement.kind);
  }
  return 0;
}

/**
 * What a prévision counts at `at`, in cents, by the rule of the checked
 * balance: checked by then, the larger of its amount and its movements
 * checked by then; otherwise those movements alone.
 */
export function countedCents(
  line: Pick<MovementLine, 'amount' | 'checkedAt' | 'checkedReals'>,
  at: number,
): number {
  const realsCents = line.checkedReals
    .filter((real) => Date.parse(real.checkedAt) <= at)
    .reduce((sum, real) => sum + toCents(real.amount), 0);
  const lineChecked =
    line.checkedAt !== null && Date.parse(line.checkedAt) <= at;
  return lineChecked ? Math.max(toCents(line.amount), realsCents) : realsCents;
}

/**
 * What a prévision added after `since`, one event per instant it counted more:
 * its own check and each of its checked movements. The sum is what it counts
 * now minus what it counted at `since`, both from the current amounts.
 */
function lineEvents(line: MovementLine, since: number): MoveEvent[] {
  const instants = [
    ...new Set(
      [line.checkedAt, ...line.checkedReals.map((real) => real.checkedAt)]
        .filter((checkedAt) => checkedAt !== null)
        .map((checkedAt) => Date.parse(checkedAt))
        .filter((at) => at > since),
    ),
  ].sort((a, b) => a - b);

  let previous = countedCents(line, since);
  return instants.flatMap((at) => {
    const counted = countedCents(line, at);
    const cents = counted - previous;
    previous = counted;
    return cents > 0 ? [{ at, cents }] : [];
  });
}

/**
 * What each event in `(since, until]` retained on an asset worth `startCents`
 * at `since`, in its own currency: each amount converted from base currency at
 * `rate`, in the order they were checked. A debt never goes below zero: an
 * event only retains what remains due at that moment.
 */
export function retainedMoves(
  asset: ValueAccount,
  startCents: number,
  movements: AssetMovements,
  rate: number,
  since: number,
  until = Infinity,
): RetainedMove[] {
  const lineMoves = movements.lines.flatMap((line) => {
    const sign = linkSign(asset, line);
    if (sign === 0) return [];
    return lineEvents(line, since)
      .filter(({ at }) => at <= until)
      .map(({ at, cents }) => ({
        sourceId: line.id,
        name: line.name,
        at,
        cents: sign * cents,
      }));
  });
  const freeMoves = movements.freeMovements.flatMap((movement) => {
    const at = Date.parse(movement.checkedAt);
    const sign = linkSign(asset, movement);
    if (sign === 0 || at <= since || at > until) return [];
    return [
      {
        sourceId: movement.id,
        name: movement.name,
        at,
        cents: sign * toCents(movement.amount),
      },
    ];
  });

  let valueCents = startCents;
  return [...lineMoves, ...freeMoves]
    .sort((a, b) => a.at - b.at)
    .map((move) => {
      const next = valueCents + Math.round(move.cents / rate);
      const retained =
        (asset.direction === 'owe' ? Math.max(0, next) : next) - valueCents;
      valueCents += retained;
      return { ...move, cents: retained };
    });
}

/** A transfer as the value rules read it. */
export type TransferMove = Pick<
  AssetTransfer,
  'fromAssetId' | 'toAssetId' | 'amount' | 'transferredAt' | 'isCreation'
>;

/** −1 on its « De », +1 on its « Vers », 0 elsewhere. */
export function transferSign(
  accountId: string,
  transfer: TransferMove,
): -1 | 0 | 1 {
  if (transfer.fromAssetId === accountId) return -1;
  return transfer.toAssetId === accountId ? 1 : 0;
}

/**
 * Counts after an entry at `since`: strictly after it, or at it for the
 * account a creation line opens, whose starting entry falls at the same instant.
 */
export function transferCounts(
  transfer: TransferMove,
  accountId: string,
  since: number,
): boolean {
  const at = Date.parse(transfer.transferredAt);
  return (
    at > since ||
    (at === since && transfer.isCreation && transfer.toAssetId === accountId)
  );
}

/** Signed cents in the account's own currency of the transfers that count after `since`. */
export function transferredSince(
  accountId: string,
  transfers: readonly TransferMove[],
  since: number,
): number {
  return transfers.reduce(
    (sum, transfer) =>
      transferCounts(transfer, accountId, since)
        ? sum + transferSign(accountId, transfer) * toCents(transfer.amount)
        : sum,
    0,
  );
}

export function toCents(amount: number): number {
  return Math.round(amount * CENTS_PER_UNIT);
}

export function toUnits(cents: number): number {
  return cents === 0 ? 0 : cents / CENTS_PER_UNIT;
}
