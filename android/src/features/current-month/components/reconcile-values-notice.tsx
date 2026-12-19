import { Text, useTheme } from "react-native-paper";

import { useTranslation } from "@/core/i18n/locale-store";
import { ActionButton } from "@/core/ui/action-button";
import { TOUCH_TARGET } from "@/core/ui/theme";

export type ValuesNotice = {
  /** The second sentence differs when no account is the default one. */
  text: "withDefault" | "withoutDefault";
  /** How the comparison ended: what the sheet does once « Compris » is pressed. */
  after: "recorded" | "dismissed";
};

/**
 * The message is the last page of the comparison sheet, like the guide: the
 * sheet keeps its frame and swaps its body and footer for these.
 */
export function useReconcileValuesNoticePage({
  notice,
  onDone,
}: {
  /** `null` while the message is not showing. */
  notice: ValuesNotice | null;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  if (notice === null) return null;
  return {
    done: onDone,
    body: (
      <Text
        variant="bodyLarge"
        style={{ color: theme.colors.onSurfaceVariant }}
      >
        {t(`home.reconcile.valuesNotice.${notice.text}`)}
      </Text>
    ),
    footer: (
      <ActionButton
        onPress={onDone}
        contentStyle={{ minHeight: TOUCH_TARGET }}
        testID="reconcile-values-notice-done"
      >
        {t("home.reconcile.valuesNotice.done")}
      </ActionButton>
    ),
  };
}
