import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import type { ComponentProps } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useTheme } from "react-native-paper";

import { useTranslation } from "@/core/i18n/locale-store";
import { ActionButton } from "@/core/ui/action-button";
import { Amount } from "@/core/ui/amount";
import { formatAmount, formatCurrency } from "@/core/ui/amount-format";
import { IconDisc } from "@/core/ui/icon-disc";
import { LedgerCard, LedgerRow } from "@/core/ui/ledger";
import { useFinancialColors, useV2Colors } from "@/core/ui/scheme-colors";
import { ICON_SIZE, LEGEND_LABEL, RADIUS, SPACING } from "@/core/ui/theme";

import { OnboardingMonthHero } from "../components/onboarding-month-hero";
import { StepScaffold } from "../components/step-scaffold";
import {
  availableToSpend,
  blockToFix,
  emotionState,
  previewBlockNames,
  totalCharges,
  totalIncome,
  totalSavings,
} from "../onboarding-selectors";
import {
  goToNextStep,
  jumpToStepForEdit,
  useOnboardingStore,
} from "../onboarding-store";
import { submitOnboarding } from "../onboarding-submission";
import type { OnboardingStep } from "../onboarding-step";

type BlockKind = "income" | "expense" | "saving";

/**
 * What the six previous steps add up to: the month's top first, the verdict in
 * one line, then one row per block, each a way back into the step that
 * produced it. A month that does not hold says where to look instead.
 */
export function BudgetPreviewStep({ onExit }: { onExit: () => void }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const state = useOnboardingStore();

  const available = availableToSpend(state);
  const emotion = emotionState(state);
  const toFix = blockToFix(state);
  const income = totalIncome(state);
  const charges = totalCharges(state);
  const savings = totalSavings(state);
  const currency = state.currency;
  const isShort = emotion === "deficit";

  const name = state.firstName.trim();
  const headline = t(`onboarding.preview.headline.${emotion}`);

  // The PIN ceremony is the next step until it has been done; after that the
  // CTA is the submission itself.
  function handleContinue() {
    if (goToNextStep()) return;
    void submitOnboarding();
  }

  return (
    <StepScaffold
      isCtaEnabled
      ctaLabel={t(
        isShort ? "onboarding.preview.refine" : "onboarding.preview.start",
      )}
      hero={
        <OnboardingMonthHero
          income={income}
          charges={charges}
          savings={savings}
          currency={currency}
          note={isShort ? undefined : t("onboarding.preview.note")}
        />
      }
      title={name === "" ? `${headline}.` : `${headline}, ${name}.`}
      onContinue={handleContinue}
      onExit={onExit}
    >
      {isShort && toFix !== null && (
        <ShortBanner
          message={
            toFix === "charges"
              ? t("onboarding.preview.deficit.charges")
              : t("onboarding.preview.deficit.savings", {
                  amount: formatCurrency(Math.abs(available), currency),
                })
          }
          actionLabel={t(
            toFix === "charges"
              ? "onboarding.preview.reviewCharges"
              : "onboarding.preview.reviewSavings",
          )}
          onAction={() => jumpToStepForEdit(toFix)}
        />
      )}

      <LedgerCard>
        <BlockRow
          step="income"
          kind="income"
          title={t("onboarding.preview.income")}
          names={[
            t("onboarding.preview.salary"),
            ...previewBlockNames(state, "income"),
          ]}
          amount={`+${formatAmount(income, currency)}`}
        />
        {charges > 0 && (
          <BlockRow
            step="charges"
            kind="expense"
            title={t("onboarding.preview.fixedCharges")}
            names={previewBlockNames(state, "expense")}
            amount={formatAmount(charges, currency)}
          />
        )}
        {savings > 0 && (
          <BlockRow
            step="savings"
            kind="saving"
            title={t("onboarding.preview.plannedSavings")}
            names={previewBlockNames(state, "saving")}
            amount={formatAmount(savings, currency)}
          />
        )}
      </LedgerCard>

      {!isShort && (
        <Text
          style={[
            LEGEND_LABEL,
            styles.template,
            { color: theme.colors.onSurfaceVariant },
          ]}
        >
          {t("onboarding.preview.template")}
        </Text>
      )}
    </StepScaffold>
  );
}

/** The month does not hold yet: which block to look at, and the way back to it. */
function ShortBanner({
  message,
  actionLabel,
  onAction,
}: {
  message: string;
  actionLabel: string;
  onAction: () => void;
}) {
  const theme = useTheme();
  const financial = useFinancialColors();
  const v2 = useV2Colors();

  return (
    <View style={[styles.banner, { backgroundColor: v2.overWash }]}>
      <MaterialCommunityIcons
        name="alert-circle-outline"
        size={ICON_SIZE.md - 2}
        color={financial.overBudget}
        importantForAccessibility="no"
      />
      <View style={styles.bannerText}>
        <Text style={[styles.bannerMessage, { color: theme.colors.onSurface }]}>
          {message}
        </Text>
        <ActionButton
          variant="secondary"
          size="small"
          onPress={onAction}
          style={styles.bannerButton}
        >
          {actionLabel}
        </ActionButton>
      </View>
    </View>
  );
}

const ICONS: Record<
  BlockKind,
  ComponentProps<typeof MaterialCommunityIcons>["name"]
> = {
  income: "briefcase-outline",
  expense: "home-outline",
  saving: "piggy-bank-outline",
};

/** Two names are listed; more are summed up as « Loyer et 4 autres ». */
function summaryOf(
  t: ReturnType<typeof useTranslation>["t"],
  names: string[],
): string | undefined {
  const [first, ...others] = names;
  if (first === undefined) return undefined;
  if (names.length <= 2) return names.join(", ");
  return t("onboarding.preview.summaryMany", {
    first,
    count: others.length,
  });
}

function BlockRow({
  step,
  kind,
  title,
  names,
  amount,
}: {
  step: OnboardingStep;
  kind: BlockKind;
  title: string;
  names: string[];
  amount: string;
}) {
  const { t } = useTranslation();
  const financial = useFinancialColors();
  const tint =
    kind === "income"
      ? financial.income
      : kind === "expense"
        ? financial.expense
        : financial.savings;

  return (
    <LedgerRow
      leading={<IconDisc name={ICONS[kind]} tint={tint} />}
      title={title}
      subtitle={summaryOf(t, names)}
      trailing={<Amount size="row">{amount}</Amount>}
      hasChevron
      onPress={() => jumpToStepForEdit(step)}
      accessibilityLabel={t("onboarding.preview.edit", { label: title })}
    />
  );
}

const styles = StyleSheet.create({
  template: { paddingHorizontal: SPACING.xs },
  banner: {
    flexDirection: "row",
    gap: SPACING.sm + SPACING.xs,
    padding: SPACING.md - 3,
    borderRadius: RADIUS.tile,
  },
  bannerText: { flex: 1, gap: SPACING.sm + SPACING.xs },
  bannerMessage: { fontSize: 15, lineHeight: 21 },
  bannerButton: { alignSelf: "flex-start" },
});
