import { captureTransactionCreated } from "@/core/observability/product-events";
import {
  type MutationFunctionContext,
  type QueryClient,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import {
  flattenSections,
  type NetWorth,
  placeBySide,
  type Transaction,
  type TransactionCreate,
} from "pulpe-shared";

import {
  type ApiError,
  isApiError,
  isTransientError,
} from "@/core/api/api-error";
import type { BudgetDetails } from "@/features/budgets/budget-api";
import { budgetKeys } from "@/features/budgets/budget-queries";
import { refreshMonth } from "@/features/budgets/refresh-after-write";
import { netWorthKeys } from "@/features/net-worth/net-worth-keys";

import {
  type FirstMovementSource,
  recordMovementCreated,
} from "./first-movement-tracker";
import { recordMovementForStoreReview } from "./store-review-prompt";
import {
  createTransaction,
  deleteTransaction,
  fetchTransaction,
  postponeTransaction,
  updateTransaction,
} from "./transaction-api";

/**
 * Also for a create abandoned after a failure: its write may have landed, and
 * a budget still showing the old rows invites the user to enter it again.
 */
export function useRefreshAfterTransactionWrite(): () => void {
  const queryClient = useQueryClient();

  return () => void refreshMonth(queryClient);
}

/**
 * Failures marked rather than wrapped: the session and vault watchers read
 * the original error off the mutation cache.
 */
const unsavedCreates = new WeakSet<object>();

/**
 * A failed response may still have committed the write, so the chosen id is
 * read back. An id is only ever retried with the values first sent: the forms
 * hold them until the server is known to hold nothing. A row without the tags
 * asked for is no success: the server failed to link them, then to delete it.
 */
export async function createOnce(
  payload: TransactionCreate,
): Promise<Transaction> {
  try {
    return await createTransaction(payload);
  } catch (error) {
    if (payload.id !== undefined) {
      try {
        const written = await fetchTransaction(payload.id);
        const isTagged = (payload.tagIds ?? []).every((id) =>
          written.tagIds?.includes(id),
        );
        if (isTagged) return written;
      } catch (readError) {
        // A read that also failed cannot confirm the write. Preserve the
        // original failure so the unchanged request remains retryable —
        // unless the server refused it and holds nothing under its id.
        if (
          isRefusal(error) &&
          isApiError(readError) &&
          readError.status === 404
        ) {
          unsavedCreates.add(error);
        }
      }
    }
    throw error;
  }
}

/**
 * Whether a failed create is known to have written nothing: the server
 * answered it with a refusal, and confirmed it holds no row under its id.
 * Anything else — a lost answer, a 5xx, a read-back that could not answer —
 * may still have landed.
 */
export function isUnsavedCreate(error: unknown): boolean {
  return (
    typeof error === "object" && error !== null && unsavedCreates.has(error)
  );
}

/** An answer from the server that turns the request down, not a breakdown. */
function isRefusal(error: unknown): error is ApiError {
  return (
    isApiError(error) &&
    error.status >= 400 &&
    error.status < 500 &&
    !isTransientError(error)
  );
}

/**
 * The row the server answered with goes into its month at once, ahead of the
 * refetch: the home screen's realized balance and activity read that cache,
 * and a refetch that lags or fails would otherwise leave a write that happened
 * looking as if it had not — the surest way to have it written twice.
 */
export function addToBudgetDetails(
  queryClient: QueryClient,
  created: Transaction,
) {
  queryClient.setQueryData<BudgetDetails>(
    budgetKeys.detail(created.budgetId),
    (details) => {
      if (details === undefined) return details;
      const month = flattenSections(details);
      if (month.transactions.some((row) => row.id === created.id)) {
        return details;
      }
      // A separated movement never joins the budget's list, which would move
      // the disponible until the refetch: it goes to its section.
      const accounts =
        queryClient.getQueryData<NetWorth>(netWorthKeys.all)?.assets ?? [];
      const separatedNames = new Map([
        ...accounts
          .filter((account) => account.separatedFromBudget)
          .map((account) => [account.id, account.name] as const),
        ...details.separatedAccounts.map(
          (section) => [section.accountId, section.accountName] as const,
        ),
      ]);
      return placeBySide(
        { ...month, transactions: [...month.transactions, created] },
        separatedNames,
      );
    },
  );
}

/**
 * No optimistic write, unlike the toggle: each of these happens behind a form
 * or a confirmation the user is already waiting on, so there is no tap latency
 * to hide.
 */
function onSuccess(
  _data: unknown,
  _input: unknown,
  _none: unknown,
  { client }: MutationFunctionContext,
) {
  void refreshMonth(client);
}

export function useCreateTransaction(
  source: FirstMovementSource = "budget_details",
) {
  return useMutation({
    mutationFn: createOnce,
    onSuccess: (transaction, _payload, _none, { client }) => {
      addToBudgetDetails(client, transaction);
      // Here and not in `createOnce`: restoring a deleted row is not a new entry.
      captureTransactionCreated(transaction.kind);
      recordMovementCreated(transaction.kind, source);
      void recordMovementForStoreReview();
      void refreshMonth(client);
    },
  });
}

export function useUpdateTransaction() {
  return useMutation({ mutationFn: updateTransaction, onSuccess });
}

export function usePostponeTransaction() {
  return useMutation({ mutationFn: postponeTransaction, onSuccess });
}

/** Takes the whole row rather than its id, as the undo restores it whole. */
export function useDeleteTransaction() {
  return useMutation({
    mutationFn: (transaction: Transaction) => deleteTransaction(transaction.id),
    onSuccess,
  });
}

/**
 * Undo, which is a create carrying the id the deleted row had. Separate from
 * `useCreateTransaction` only so a screen can show the two states apart — a
 * restore in flight is not a new entry in flight.
 */
export function useRestoreTransaction() {
  return useMutation({ mutationFn: createOnce, onSuccess });
}
