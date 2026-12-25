import { type SupportedCurrency } from "pulpe-shared";
import { StyleSheet, View } from "react-native";

import { useTranslation } from "@/core/i18n/locale-store";
import { formatAmount, formatCurrency } from "@/core/ui/amount-format";
import { ChoiceChip } from "@/core/ui/choice-chip";
import { hapticSelection } from "@/core/ui/haptics";
import { SPACING } from "@/core/ui/theme";

import {
  isSuggestionSelected,
  toggleSuggestion,
  useOnboardingStore,
} from "../onboarding-store";
import type { OnboardingTransaction } from "../onboarding-transaction";
import { GroupLabel } from "./group-label";

/**
 * The common answers, one tap each. A chip carries a stable identity, so
 * toggling it off removes the line it added rather than the first line that
 * happens to share its name. Its amount shows until it is chosen: from then on
 * the line it added says it.
 */
export function SuggestionGrid({
  suggestions,
  currency,
}: {
  suggestions: readonly OnboardingTransaction[];
  currency: SupportedCurrency;
}) {
  const { t } = useTranslation();
  const state = useOnboardingStore();

  return (
    <View style={styles.section}>
      <GroupLabel>{t("onboarding.suggestions.title")}</GroupLabel>
      <View style={styles.grid}>
        {suggestions.map((suggestion) => {
          const isSelected = isSuggestionSelected(state, suggestion);
          return (
            <ChoiceChip
              key={suggestion.id}
              label={suggestion.name}
              detail={
                isSelected
                  ? undefined
                  : formatAmount(suggestion.amount, currency)
              }
              isSelected={isSelected}
              onPress={() => {
                hapticSelection();
                toggleSuggestion(suggestion);
              }}
              accessibilityLabel={`${suggestion.name}, ${formatCurrency(suggestion.amount, currency)}`}
            />
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: SPACING.sm },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: SPACING.sm },
});
