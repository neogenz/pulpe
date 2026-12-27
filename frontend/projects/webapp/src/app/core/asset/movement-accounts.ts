import { linkedSignal, type WritableSignal } from '@angular/core';
import { keptCounterpart, type TransactionKind } from 'pulpe-shared';
import { injectNetWorthResource } from './net-worth';

interface MovementAccounts {
  kind: TransactionKind;
  accountId?: string | null;
  assetId?: string | null;
}

interface MovementAccountsOptions<T> {
  model: WritableSignal<T>;
  /** The movement being edited; none for a new one. */
  stored?: () => MovementAccounts | null | undefined;
  /** While false, the form leaves the counterpart alone. */
  hasCounterpart?: () => boolean;
  /** What else a change of nature resets in this form. */
  afterKindChange?: (kind: TransactionKind) => void;
}

/**
 * Keeps the counterpart (`assetId`) of a movement form in step with its nature and its
 * « Compte ». Call it from an injection context.
 */
export function injectMovementAccounts<T extends Required<MovementAccounts>>(
  options: MovementAccountsOptions<T>,
) {
  const { model, stored, hasCounterpart, afterKindChange } = options;
  const netWorth = injectNetWorthResource();
  // The select writes the new nature in the model before it says it changed.
  const previousKind = linkedSignal<TransactionKind>(
    () => stored?.()?.kind ?? 'expense',
  );

  const follow = (from: TransactionKind, to: TransactionKind) => {
    if (hasCounterpart?.() === false) return;
    const saved = stored?.();
    model.update((m) => ({
      ...m,
      assetId: keptCounterpart(netWorth.value()?.assets ?? [], {
        from: { kind: from, counterpartId: m.assetId },
        to: { kind: to, accountId: m.accountId },
        stored: saved
          ? {
              kind: saved.kind,
              accountId: saved.accountId ?? null,
              counterpartId: saved.assetId ?? null,
            }
          : null,
      }),
    }));
  };

  const onKindChange = (kind: TransactionKind = model().kind) => {
    follow(previousKind(), kind);
    previousKind.set(kind);
    afterKindChange?.(kind);
  };

  return {
    onKindChange,
    setKind: (kind: TransactionKind) => {
      model.update((m) => ({ ...m, kind }));
      onKindChange(kind);
    },
    setAccount: (accountId: string | null) => {
      model.update((m) => ({ ...m, accountId }));
      follow(model().kind, model().kind);
    },
  };
}
