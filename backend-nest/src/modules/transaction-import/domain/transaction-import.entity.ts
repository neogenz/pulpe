import type { TransactionImportOperation, TransactionKind } from 'pulpe-shared';

/** A validated `new` operation of the file, before the user's decisions. */
export type ImportCandidate = Omit<
  TransactionImportOperation,
  'status' | 'suggestion'
> & { fingerprint: string };

/**
 * What the confirmation writes for one candidate: a free Réel, or one the user
 * explicitly attached to a Prévision — which then takes the Prévision's kind
 * and is checked.
 */
export interface PlannedImport extends Omit<ImportCandidate, 'kind'> {
  kind: TransactionKind;
  budgetLineId: string | null;
  /** ISO timestamp when attached (CA6: only accepted attachments are checked). */
  checkedAt: string | null;
}
