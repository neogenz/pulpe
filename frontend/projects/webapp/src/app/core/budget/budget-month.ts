import { computed, inject, InjectionToken, signal } from '@angular/core';
import {
  API_ERROR_CODES,
  type BudgetLine,
  type Transaction,
} from 'pulpe-shared';
import { firstValueFrom, type Observable } from 'rxjs';
import { isApiError } from '@core/api/api-error';
import { injectNetWorthResource } from '@core/asset/net-worth';
import { MoneyCache } from '@core/cache/money-cache';
import { TransactionApi } from '@core/transaction/transaction-api';
import { BudgetApi, type BudgetDetailsViewModel } from './budget-api';
import {
  budgetDetailsKey,
  injectBudgetDetailsResource,
} from './budget-resources';
import { flattenSections, placeBySide } from './budget-sections';

/** Works on both sides of the month in one list. Applying it twice must change nothing more. */
export type MonthEdit = (
  month: BudgetDetailsViewModel,
) => BudgetDetailsViewModel;

export interface MonthWrite<T> {
  /** The month written to, when it may not be the one on screen. */
  readonly budgetId?: string;
  readonly request: Observable<T>;
  /** Shown while the request is out; a refusal drops it. */
  readonly edit?: MonthEdit;
  /** What the accepted answer changes: `edit` itself when left out. */
  readonly saved?: (response: T) => MonthEdit;
  /** A check moves no amount, so it refreshes less than any other write. */
  readonly isCheck?: boolean;
}

/** An answer to read, never an exception: work done after an accepted write must not look like a refusal. */
export type MonthWriteResult<T> =
  | { readonly isAccepted: true; readonly response: T }
  | { readonly isAccepted: false; readonly error: unknown };

export interface CheckTarget {
  readonly source: 'budgetLine' | 'transaction';
  readonly id: string;
}

/** `skipped`: nothing to do, or the same row is already being written. */
export type CheckOutcome =
  | { readonly status: 'applied' }
  | { readonly status: 'skipped' }
  | { readonly status: 'failed'; readonly reason: string };

/** Refusals that make the goal balance shown in the form out of date. */
const WITHDRAWAL_ERROR_CODES = new Set<string>([
  API_ERROR_CODES.SAVINGS_GOAL_WITHDRAWAL_INSUFFICIENT_BALANCE,
  API_ERROR_CODES.SAVINGS_GOAL_WITHDRAWAL_CONFLICT,
]);

// Outlives the page: leaving a month and coming back while a request is out still shows its edit.
const PENDING_EDITS = new InjectionToken('PendingMonthEdits', {
  factory: () => signal<readonly { budgetId: string; edit: MonthEdit }[]>([]),
});

export function patchRow<T extends { id: string }>(
  rows: readonly T[],
  id: string,
  patch: Partial<T>,
): T[] {
  return rows.map((row) => (row.id === id ? { ...row, ...patch } : row));
}

/** Leaves the row a refetch already brought as it is. */
export function addRow<T extends { id: string }>(
  rows: readonly T[],
  row: T,
): T[] {
  return rows.some(({ id }) => id === row.id) ? [...rows] : [...rows, row];
}

/** Adds the row, or replaces the one already there. */
export function putRow<T extends { id: string }>(
  rows: readonly T[],
  row: T,
): T[] {
  return rows.some(({ id }) => id === row.id)
    ? rows.map((other) => (other.id === row.id ? row : other))
    : [...rows, row];
}

export const saveLine =
  ({ data }: { data: BudgetLine }): MonthEdit =>
  (month) => ({ ...month, budgetLines: putRow(month.budgetLines, data) });

export const saveTransaction =
  ({ data }: { data: Transaction }): MonthEdit =>
  (month) => ({ ...month, transactions: putRow(month.transactions, data) });

export const removeTransaction =
  (id: string): MonthEdit =>
  (month) => ({
    ...month,
    transactions: month.transactions.filter((tx) => tx.id !== id),
  });

/** One month as the server has it, plus the edits still waiting for its answer. */
export function injectBudgetMonth(budgetId: () => string | null | undefined) {
  const cache = inject(MoneyCache);
  const budgetApi = inject(BudgetApi);
  const transactionApi = inject(TransactionApi);
  const netWorth = injectNetWorthResource();
  const resource = injectBudgetDetailsResource(budgetId);
  const pendingEdits = inject(PENDING_EDITS);
  const busyRows = new Set<string>();

  function apply(
    month: BudgetDetailsViewModel,
    edits: readonly MonthEdit[],
  ): BudgetDetailsViewModel {
    const accountNames = new Map(
      (netWorth.value()?.assets ?? [])
        .filter((asset) => asset.separatedFromBudget)
        .map((asset) => [asset.id, asset.name]),
    );
    for (const section of month.separatedAccounts) {
      accountNames.set(section.accountId, section.accountName);
    }
    return placeBySide(
      edits.reduce((edited, edit) => edit(edited), flattenSections(month)),
      accountNames,
    );
  }

  const details = computed(() => {
    const loaded = resource.value();
    if (!loaded) return null;
    const edits = pendingEdits()
      .filter((pending) => pending.budgetId === loaded.id)
      .map(({ edit }) => edit);
    return edits.length > 0 ? apply(loaded, edits) : loaded;
  });

  /** Both sides in one list, for a write that has to find a row wherever it sits. */
  const ledger = computed(() => {
    const month = details();
    return month ? flattenSections(month) : null;
  });

  /** The month as the effect of a movement reads it: both sides, with the section accounts. */
  const movementEffectMonth = computed(() => {
    const month = details();
    const rows = ledger();
    if (!month || !rows) return null;
    return {
      ledger: {
        budgetLines: rows.budgetLines,
        transactions: rows.transactions,
        rollover: month.rollover ?? 0,
      },
      sectionAccountIds: month.separatedAccounts.map(
        (section) => section.accountId,
      ),
    };
  });

  async function write<T>({
    budgetId: id = budgetId() ?? undefined,
    request,
    edit,
    saved,
    isCheck = false,
  }: MonthWrite<T>): Promise<MonthWriteResult<T>> {
    const pending = id && edit ? { budgetId: id, edit } : null;
    if (pending) pendingEdits.update((edits) => [...edits, pending]);
    let response: T;
    try {
      response = await firstValueFrom(request);
    } catch (error) {
      if (isApiError(error) && WITHDRAWAL_ERROR_CODES.has(error.code ?? '')) {
        cache.invalidate(['savings-goals']);
      }
      return { isAccepted: false, error };
    } finally {
      if (pending) {
        pendingEdits.update((edits) => edits.filter((e) => e !== pending));
      }
    }

    const settled = saved ? saved(response) : edit;
    if (id && settled) keep(id, settled);
    if (isCheck) cache.checked();
    else cache.written();
    return { isAccepted: true, response };
  }

  // Into the month written to, not the one on screen: the user may have moved on.
  function keep(id: string, edit: MonthEdit): void {
    const entry = cache.get<BudgetDetailsViewModel>(budgetDetailsKey(id));
    if (entry) cache.set(budgetDetailsKey(id), apply(entry.data, [edit]));
  }

  /** `undefined` when another write on the same row is still out. */
  async function once<T>(
    rowId: string,
    run: () => Promise<T>,
  ): Promise<T | undefined> {
    if (busyRows.has(rowId)) return undefined;
    busyRows.add(rowId);
    try {
      return await run();
    } finally {
      busyRows.delete(rowId);
    }
  }

  function findRow({
    source,
    id,
  }: CheckTarget): BudgetLine | Transaction | undefined {
    const month = ledger();
    const rows =
      source === 'budgetLine' ? month?.budgetLines : month?.transactions;
    return rows?.find((row) => row.id === id);
  }

  function toggle(
    { source, id }: CheckTarget,
    isChecked: boolean,
  ): Promise<MonthWriteResult<unknown>> {
    const now = new Date().toISOString();
    const patch = { checkedAt: isChecked ? now : null, updatedAt: now };
    return source === 'budgetLine'
      ? write({
          request: budgetApi.toggleBudgetLineCheck$(id),
          edit: (month) => ({
            ...month,
            budgetLines: patchRow(month.budgetLines, id, patch),
          }),
          saved: saveLine,
          isCheck: true,
        })
      : write({
          request: transactionApi.toggleCheck$(id),
          edit: (month) => ({
            ...month,
            transactions: patchRow(month.transactions, id, patch),
          }),
          saved: saveTransaction,
          isCheck: true,
        });
  }

  /** The server route flips the state, so a row already in the wanted state sends nothing. */
  async function setChecked(
    target: CheckTarget,
    isChecked: boolean,
    toReason: (error: unknown) => string,
  ): Promise<CheckOutcome> {
    const row = findRow(target);
    if (!row || (row.checkedAt !== null) === isChecked) {
      return { status: 'skipped' };
    }
    const result = await once(row.id, () => toggle(target, isChecked));
    if (!result) return { status: 'skipped' };
    return result.isAccepted
      ? { status: 'applied' }
      : { status: 'failed', reason: toReason(result.error) };
  }

  return {
    details,
    ledger,
    movementEffectMonth,
    write,
    once,
    findRow,
    setChecked,
    isInitialLoading: resource.isInitialLoading,
    isLoading: resource.isLoading,
    isStale: resource.isStale,
    error: resource.error,
    reload: resource.reload,
  };
}
