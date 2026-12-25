import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import type { BudgetTemplate, SupportedCurrency } from "pulpe-shared";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useTheme } from "react-native-paper";

import { useTranslation } from "@/core/i18n/locale-store";
import { formatAmount } from "@/core/ui/amount-format";
import { useRipple } from "@/core/ui/ripple";
import { useV2Colors } from "@/core/ui/scheme-colors";
import {
  BRAND_TYPE,
  ICON_SIZE,
  LEGEND_LABEL,
  SHEET,
  SPACING,
} from "@/core/ui/theme";
import type { TemplateSummary } from "@/features/templates/template-queries";

interface TemplateChoiceRowProps {
  template: BudgetTemplate;
  summary: TemplateSummary | undefined;
  currency: SupportedCurrency;
  isSelected: boolean;
  onPress: () => void;
}

/**
 * One model of the choice on `Mois-nouveau`: its name, what it is (« Par
 * défaut · 11 lignes »), what it leaves to spend, and a check on the one chosen.
 */
export function TemplateChoiceRow({
  template,
  summary,
  currency,
  isSelected,
  onPress,
}: TemplateChoiceRowProps) {
  const theme = useTheme();
  const v2 = useV2Colors();
  const ripple = useRipple();
  const { t } = useTranslation();
  const facts = [
    template.isDefault === true
      ? t("budgets.create.default")
      : (template.description ?? ""),
    summary === undefined
      ? ""
      : t("templates.list.lineCount", { count: summary.lineCount }),
  ].filter((fact) => fact.length > 0);

  return (
    <Pressable
      testID={`template-choice-${template.id}`}
      onPress={onPress}
      android_ripple={ripple}
      accessibilityRole="radio"
      accessibilityState={{ selected: isSelected }}
      style={styles.row}
    >
      <View style={styles.text}>
        <Text style={[styles.name, { color: theme.colors.onSurface }]}>
          {template.name}
        </Text>
        {facts.length > 0 && (
          <Text
            numberOfLines={1}
            style={[LEGEND_LABEL, { color: theme.colors.onSurfaceVariant }]}
          >
            {facts.join(" · ")}
          </Text>
        )}
      </View>
      {summary !== undefined && (
        <View style={styles.figure}>
          <Text
            style={[BRAND_TYPE.choiceAmount, { color: theme.colors.onSurface }]}
          >
            {formatAmount(summary.available, currency)}
          </Text>
          <Text
            style={[LEGEND_LABEL, { color: theme.colors.onSurfaceVariant }]}
          >
            {t("budgets.create.available")}
          </Text>
        </View>
      )}
      <View style={styles.check}>
        {isSelected && (
          <MaterialCommunityIcons
            name="check"
            size={ICON_SIZE.md}
            color={v2.accentInk}
            importantForAccessibility="no"
          />
        )}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.sm + SPACING.xs,
    minHeight: SHEET.rowHeight,
    paddingVertical: SPACING.sm + 2,
  },
  text: { flex: 1, gap: 3 },
  name: { fontSize: 16, lineHeight: 22, fontWeight: "600" },
  figure: { alignItems: "flex-end", gap: 3 },
  check: { width: ICON_SIZE.md },
});
