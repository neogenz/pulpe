import {
  type TransactionCreate,
  transactionCreateSchema,
  transactionExistsResponseSchema,
  transactionPostponeResponseSchema,
  transactionResponseSchema,
  type TransactionUpdate,
  transactionUpdateSchema,
} from "pulpe-shared";

import { api } from "@/core/api/api";
import { ENDPOINTS } from "@/core/api/endpoints";

/**
 * The create schema goes along as the request schema, so a payload the server
 * would refuse is refused here first — with the same message, and without a
 * round trip.
 */
export async function createTransaction(payload: TransactionCreate) {
  return (
    await api.post(
      ENDPOINTS.transactions,
      payload,
      transactionResponseSchema,
      transactionCreateSchema,
    )
  ).data;
}

/** Confirms the row behind a client-chosen id after an uncertain write. */
export async function fetchTransaction(transactionId: string) {
  return (
    await api.get(
      ENDPOINTS.transaction(transactionId),
      transactionResponseSchema,
    )
  ).data;
}

export async function updateTransaction(input: {
  id: string;
  changes: TransactionUpdate;
}) {
  return (
    await api.patch(
      ENDPOINTS.transaction(input.id),
      input.changes,
      transactionResponseSchema,
      transactionUpdateSchema,
    )
  ).data;
}

export function deleteTransaction(transactionId: string): Promise<void> {
  return api.deleteVoid(ENDPOINTS.transaction(transactionId));
}

/**
 * Moves a free, unpointed movement to the month after its own. The response
 * names both budgets, but the write refreshes every budget view anyway.
 */
export function postponeTransaction(transactionId: string): Promise<void> {
  return api
    .post(
      ENDPOINTS.transactionPostpone(transactionId),
      undefined,
      transactionPostponeResponseSchema,
    )
    .then(() => undefined);
}

/** Whether the account has recorded a movement in any budget (PUL-306). */
export async function fetchHasTransaction() {
  return (
    await api.get(ENDPOINTS.transactionsExists, transactionExistsResponseSchema)
  ).hasTransaction;
}
