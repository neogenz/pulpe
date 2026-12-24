import type { MovementEffectMonth } from '@app/pattern/movement-effect/movement-effect-block';
import type { TransactionFormData } from './add-transaction-form';

/**
 * What a shell receives from whoever opens it: `persist` returns the reason of
 * a refusal or `null`, `confirmDiscard` is true when the user agrees to lose
 * the entry. Kept out of the service that opens the shells: it imports them,
 * and `deps:check` refuses the cycle.
 */
export interface AddTransactionShellData {
  readonly persist: (
    transaction: TransactionFormData,
  ) => Promise<string | null>;
  /** The month the movement lands in, read live by the effect block. */
  readonly effectMonth: () => MovementEffectMonth | null;
  readonly confirmDiscard: () => Promise<boolean>;
}
