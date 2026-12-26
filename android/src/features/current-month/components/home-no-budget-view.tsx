import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { router } from "expo-router";
import type { SupportedCurrency } from "pulpe-shared";
import {
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import { Text, useTheme } from "react-native-paper";

import { useTranslation } from "@/core/i18n/locale-store";
import { ActionButton } from "@/core/ui/action-button";
import { formatAmount, formatCurrency } from "@/core/ui/amount-format";
import { elidedKey } from "@/core/ui/date-format";
import { FieldError } from "@/core/ui/field-error";
import { InlineQueryError } from "@/core/ui/inline-query-error";
import { useCardSurface, useV2Colors } from "@/core/ui/scheme-colors";
import { StateChip } from "@/core/ui/state-chip";
import {
  ACCESSIBLE_FONT_SCALE,
  BRAND_TYPE,
  ICON_SIZE,
  RADIUS,
  SPACING,
  TABULAR_DIGITS,
} from "@/core/ui/theme";
import { useCreateBudget } from "@/features/budgets/create-budget-mutation";
import {
  useTemplateLines,
  useTemplates,
} from "@/features/templates/template-queries";

import { noBudgetSummary } from "../home-no-budget-summary";

interface HomeNoBudgetViewProps {
  month: number;
  year: number;
  /** The lowercase name the button says: « Créer le budget de novembre ». */
  monthName: string;
  currency: SupportedCurrency;
}

/**
 * The home of a month that has no budget yet: what the default template would
 * plan, then « Créer le budget de … » in one tap. Another template is one link
 * away. `HomeNoBudgetView` on iOS.
 */
export function HomeNoBudgetView({
  month,
  year,
  monthName,
  currency,
}: HomeNoBudgetViewProps) {
  const theme = useTheme();
  const cardSurface = useCardSurface();
  const v2 = useV2Colors();
  // The room of a text not read yet. Android draws `transparent` text in black.
  const unread = {
    backgroundColor: theme.colors.surfaceVariant,
    color: theme.colors.surfaceVariant,
    borderRadius: RADIUS.sm,
  };
  const { t } = useTranslation();
  const templates = useTemplates();
  const create = useCreateBudget();
  const template =
    templates.data?.find((candidate) => candidate.isDefault === true) ??
    templates.data?.[0];
  const lines = useTemplateLines(template?.id);
  const items = template === undefined ? undefined : lines.data?.lines;
  const summary = noBudgetSummary(items ?? []);
  // A second read that fails keeps what the first one showed.
  const hasFailed =
    (templates.isError && templates.data === undefined) ||
    (lines.isError && lines.data === undefined);
  const hasNoTemplate = templates.data?.length === 0;
  const isLoading = items === undefined;
  const stacksLines = useWindowDimensions().fontScale >= ACCESSIBLE_FONT_SCALE;

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <View style={[styles.card, cardSurface]}>
        <View style={[styles.disc, { backgroundColor: v2.accentWash }]}>
          <MaterialCommunityIcons
            name="calendar-blank-outline"
            size={ICON_SIZE.xl}
            color={v2.accentInk}
          />
        </View>
        <Text
          accessibilityRole="header"
          style={[
            BRAND_TYPE.sectionTitle,
            styles.centered,
            { color: theme.colors.onSurface },
          ]}
        >
          {t("home.states.emptyTitle")}
        </Text>

        {hasFailed ? (
          <InlineQueryError
            onRetry={() => {
              void templates.refetch();
              if (template !== undefined) void lines.refetch();
            }}
          />
        ) : hasNoTemplate ? null : (
          // Loading draws the same rows, so the button below never moves.
          <View
            // A new view once read: Android keeps the old label when it is only
            // unset, and TalkBack would still say « Chargement… » on the figures.
            key={isLoading ? "loading" : "read"}
            testID={
              isLoading ? "home-no-budget-skeleton" : "home-no-budget-summary"
            }
            accessible={isLoading}
            accessibilityRole={isLoading ? "progressbar" : undefined}
            accessibilityLabel={isLoading ? t("common.loading") : undefined}
          >
            <View style={[styles.row, stacksLines && styles.stacked]}>
              <Text
                variant="titleMedium"
                style={[styles.label, template === undefined && unread]}
              >
                {template?.name ?? "0000000000"}
              </Text>
              {(template === undefined || template.isDefault === true) && (
                // The chip holds to the top of its parent: this one is its own height.
                <View>
                  <StateChip tint={theme.colors.onSurfaceVariant}>
                    {t("home.noBudget.default")}
                  </StateChip>
                </View>
              )}
            </View>
            {(
              [
                ["income", summary.income],
                ["expenses", summary.expenses],
                ["savings", summary.savings],
                ["available", summary.available],
              ] as const
            ).map(([key, amount]) => (
              <View
                key={key}
                style={[
                  styles.row,
                  stacksLines && styles.stacked,
                  { borderTopColor: theme.colors.outlineVariant },
                  styles.ruled,
                ]}
              >
                <Text
                  variant={key === "available" ? "titleMedium" : "bodyLarge"}
                  style={styles.label}
                >
                  {t(`home.noBudget.${key}`)}
                </Text>
                <Text
                  accessibilityLabel={formatCurrency(amount, currency)}
                  style={[
                    key === "available"
                      ? BRAND_TYPE.totalFigure
                      : BRAND_TYPE.rowAmount,
                    TABULAR_DIGITS,
                    { color: theme.colors.onSurface },
                    isLoading && unread,
                  ]}
                >
                  {isLoading ? "0000" : formatAmount(amount, currency)}
                </Text>
              </View>
            ))}
          </View>
        )}
      </View>

      <View style={styles.actions}>
        {!hasNoTemplate && (
          <ActionButton
            testID="home-create-budget"
            loading={create.isPending}
            disabled={template === undefined || create.isPending}
            onPress={() => {
              if (template === undefined) return;
              create.mutate({
                month,
                year,
                description: monthName,
                templateId: template.id,
              });
            }}
          >
            {t(elidedKey("home.states.createBudget", monthName), {
              month: monthName,
            })}
          </ActionButton>
        )}
        <ActionButton
          variant="text"
          testID="home-other-template"
          disabled={create.isPending}
          onPress={() =>
            router.push({
              pathname: "/budget/create",
              params: { month: String(month), year: String(year) },
            })
          }
        >
          {t("home.noBudget.otherTemplate")}
        </ActionButton>
        {create.isError && <FieldError>{t("budgets.create.error")}</FieldError>}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: SPACING.md, gap: SPACING.lg, paddingBottom: SPACING.xl },
  card: { borderRadius: RADIUS.zone, padding: SPACING.lg, gap: SPACING.md },
  disc: {
    alignSelf: "center",
    width: 72,
    height: 72,
    borderRadius: RADIUS.full,
    alignItems: "center",
    justifyContent: "center",
  },
  centered: { textAlign: "center" },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: SPACING.sm,
    minHeight: 48,
  },
  stacked: {
    flexDirection: "column",
    alignItems: "flex-start",
    gap: SPACING.xs,
    paddingVertical: SPACING.sm,
  },
  ruled: { borderTopWidth: StyleSheet.hairlineWidth },
  label: { flexShrink: 1 },
  actions: { gap: SPACING.sm },
});
