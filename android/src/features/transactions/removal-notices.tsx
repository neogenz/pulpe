import type { Translate } from "@/core/i18n/i18n";
import { Notice } from "@/core/ui/notice";

import type { useTransactionRemoval } from "./use-transaction-removal";

type Removal = ReturnType<typeof useTransactionRemoval>;

// Plain functions, not components: every branch of a screen's slot stays a
// `Notice`, so one snackbar runs from a message to the next and fades out once.

export function removalFailureNotice(removal: Removal, t: Translate) {
  return (
    <Notice clearsFab visible onDismiss={removal.dismissFailure}>
      {t(`budgets.mutations.removal.${removal.failure}Error`)}
    </Notice>
  );
}

export function removalUndoNotice(removal: Removal, t: Translate) {
  return (
    <Notice
      clearsFab
      visible={removal.last !== null}
      onDismiss={removal.forget}
      action={{ label: t("budgets.mutations.undo"), onPress: removal.undo }}
    >
      {removal.undoable.length === 1
        ? t("budgets.mutations.removal.removedOne", {
            name: removal.last?.name,
          })
        : t("budgets.mutations.removal.removedMany", {
            count: removal.undoable.length,
          })}
    </Notice>
  );
}
