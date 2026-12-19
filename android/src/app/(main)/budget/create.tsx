import { router, useLocalSearchParams } from "expo-router";
import { type BudgetTemplate, getBudgetPeriodDates } from "pulpe-shared";
import { useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { ActivityIndicator, Divider, useTheme } from "react-native-paper";
import { SafeAreaView } from "react-native-safe-area-context";

import { NavTitle } from "@/core/ui/nav-title";

import { ActionButton } from "@/core/ui/action-button";
import { useAmountMasking } from "@/core/ui/amount-visibility";
import {
  formatDayMonthShort,
  formatMonthLabel,
  formatMonthName,
} from "@/core/ui/date-format";
import { Menu } from "@/core/ui/menu";
import { PlaceholderScreen } from "@/core/ui/placeholder-screen";
import {
  FormCard,
  FormRow,
  SheetCaption,
  SheetLabel,
} from "@/core/ui/sheet-parts";
import { SHEET, SPACING } from "@/core/ui/theme";
import { FieldError } from "@/core/ui/field-error";
import { useTranslation } from "@/core/i18n/locale-store";
import { useUserSettings } from "@/core/user-settings/user-settings-queries";
import { elidesMonth } from "@/features/budget-details/month-period";
import { ImpactBlock } from "@/features/budget-details/components/impact-confirm-sheet";
import {
  availableMonths,
  type BudgetPeriod,
} from "@/features/budgets/available-months";
import { useCreateBudget } from "@/features/budgets/create-budget-mutation";
import { useOpenMonthInOpeningTab } from "@/features/budgets/month-navigation";
import { useBudgetList } from "@/features/budgets/budget-queries";
import { TemplateChoiceRow } from "@/features/budgets/template-choice-row";
import {
  useTemplateSummaries,
  useTemplates,
} from "@/features/templates/template-queries";

/**
 * How many free months the picker offers. Beyond a quarter ahead the choice
 * stops being a choice and becomes a list to scroll — and a budget built that
 * far out is built from a template that will have changed by then anyway.
 */
const PERIODS_OFFERED = 3;

export default function CreateBudgetScreen() {
  // Repaints this screen when amounts are hidden or shown; the masking
  // itself lives in the formatters.
  useAmountMasking();
  const theme = useTheme();
  const { locale, t } = useTranslation();
  const budgets = useBudgetList();
  const templates = useTemplates();
  const settings = useUserSettings();
  const create = useCreateBudget();
  const openMonth = useOpenMonthInOpeningTab();
  // The month a list row asked for — "Créer le budget" on a missing month — so
  // the form opens on it rather than on the soonest free one.
  const requested = useLocalSearchParams<{ month?: string; year?: string }>();
  const [chosenPeriodKey, setChosenPeriodKey] = useState<string | null>(() =>
    requested.month === undefined || requested.year === undefined
      ? null
      : periodKey({
          month: Number(requested.month),
          year: Number(requested.year),
        }),
  );
  const [chosenTemplateId, setChosenTemplateId] = useState<string | null>(null);
  const [isMonthMenuOpen, setMonthMenuOpen] = useState(false);

  const freePeriods = availableMonths(
    budgets.data ?? [],
    new Date(),
    Number.POSITIVE_INFINITY,
    settings.data?.payDayOfMonth,
  );
  const offered = freePeriods.slice(0, PERIODS_OFFERED);
  // A month asked for from the list may sit past the first few on offer; it
  // joins them rather than being silently swapped for the soonest one.
  const requestedPeriod = freePeriods.find(
    (candidate) => periodKey(candidate) === chosenPeriodKey,
  );
  const periods =
    requestedPeriod === undefined || offered.includes(requestedPeriod)
      ? offered
      : [...offered, requestedPeriod];
  // Derived rather than synced from an effect: both lists arrive after the
  // first render, and a default written into state then would overwrite a
  // choice the user had already made in between.
  const period =
    periods.find((candidate) => periodKey(candidate) === chosenPeriodKey) ??
    periods[0] ??
    null;
  const selectedTemplateId =
    chosenTemplateId ?? defaultTemplateId(templates.data ?? []);
  const summaries = useTemplateSummaries(
    (templates.data ?? []).map((template) => template.id),
  );
  const currency = settings.data?.currency ?? "CHF";

  if (budgets.isPending || templates.isPending || settings.isPending) {
    return (
      <SafeAreaView
        edges={["bottom"]}
        style={[styles.centered, { backgroundColor: theme.colors.background }]}
      >
        <ActivityIndicator accessibilityLabel={t("common.loading")} />
      </SafeAreaView>
    );
  }

  if (
    (budgets.isError && budgets.data === undefined) ||
    (templates.isError && templates.data === undefined) ||
    (settings.isError && settings.data === undefined)
  ) {
    return (
      <PlaceholderScreen
        icon="cloud-off-outline"
        title={t("budgets.create.loadErrorTitle")}
        hint={t("budgets.create.loadErrorHint")}
        action={{
          label: t("common.retry"),
          onPress: () =>
            void Promise.all([
              budgets.refetch(),
              templates.refetch(),
              settings.refetch(),
            ]),
        }}
      />
    );
  }

  if (period === null) {
    return (
      <PlaceholderScreen
        icon="calendar-check-outline"
        title={t("budgets.create.noMonthsTitle")}
        hint={t("budgets.create.noMonthsHint")}
        action={{ label: t("common.back"), onPress: () => router.back() }}
      />
    );
  }

  if ((templates.data ?? []).length === 0) {
    return (
      <PlaceholderScreen
        icon="file-document-outline"
        title={t("budgets.create.noTemplatesTitle")}
        hint={t("budgets.create.noTemplatesHint")}
        action={{
          label: t("budgets.create.viewTemplates"),
          // Back to the tabs this screen was pushed over, on the Templates
          // tab. `replace` would swap this screen for a second tabs
          // navigator, and back would then walk through both.
          onPress: () => router.dismissTo("/templates"),
        }}
      />
    );
  }

  function submit() {
    if (selectedTemplateId === null || period === null) return;
    create.mutate(
      {
        month: period.month,
        year: period.year,
        description: formatMonthName(period.month, period.year, locale),
        templateId: selectedTemplateId,
      },
      { onSuccess: (budget) => openMonth(budget.id) },
    );
  }

  const monthName = formatMonthName(period.month, period.year, locale);
  const monthInSentence = `${monthName} ${period.year}`;
  const dates = getBudgetPeriodDates(
    period.month,
    period.year,
    settings.data?.payDayOfMonth ?? null,
  );
  const previous = new Date(period.year, period.month - 2, 1);
  const previousName = formatMonthName(
    previous.getMonth() + 1,
    previous.getFullYear(),
    locale,
  );
  const available =
    selectedTemplateId === null
      ? undefined
      : summaries.get(selectedTemplateId)?.available;

  return (
    <SafeAreaView
      edges={["bottom"]}
      style={[styles.screen, { backgroundColor: theme.colors.background }]}
    >
      <NavTitle
        title={t("budgets.create.title")}
        onBack={() => router.back()}
      />

      <ScrollView contentContainerStyle={styles.content}>
        <FormCard>
          <Menu
            visible={isMonthMenuOpen}
            onDismiss={() => setMonthMenuOpen(false)}
            anchor={
              <FormRow
                label={t("budgets.create.month")}
                value={monthInSentence}
                isValueBold
                hasChevron
                onPress={() => setMonthMenuOpen(true)}
              />
            }
          >
            {periods.map((candidate) => (
              <Menu.Item
                key={periodKey(candidate)}
                // Year included: an account already booked to January is offered
                // February, March and April of the *next* year, and three bare
                // month names give no hint of that.
                title={periodLabel(candidate, locale)}
                onPress={() => {
                  setChosenPeriodKey(periodKey(candidate));
                  setMonthMenuOpen(false);
                }}
              />
            ))}
          </Menu>
          <FormRow
            label={t("budgets.create.period")}
            value={t("budgets.detail.period.range", {
              start: formatDayMonthShort(dates.startDate, locale),
              end: `${formatDayMonthShort(dates.endDate, locale)} ${dates.endDate.getFullYear()}`,
            })}
          />
        </FormCard>

        <View style={styles.block}>
          <SheetLabel>{t("budgets.create.template")}</SheetLabel>
          <FormCard>
            {defaultFirst(templates.data ?? []).map((template) => (
              <TemplateChoiceRow
                key={template.id}
                template={template}
                summary={summaries.get(template.id)}
                currency={currency}
                isSelected={template.id === selectedTemplateId}
                onPress={() => setChosenTemplateId(template.id)}
              />
            ))}
          </FormCard>
          <SheetCaption>{t("budgets.create.description")}</SheetCaption>
        </View>

        {available !== undefined && (
          <ImpactBlock
            tone="neutral"
            title={t("budgets.create.impactTitle", { month: monthInSentence })}
            after={available}
            note={t(
              elidesMonth(previousName)
                ? "budgets.create.impactNoteElided"
                : "budgets.create.impactNote",
              { month: `${previousName} ${previous.getFullYear()}` },
            )}
            currency={currency}
          />
        )}
      </ScrollView>

      {/* Pinned, not scrolled: an account with half a dozen models pushes its
          own create button below the fold, on the one screen whose whole
          purpose is to press it. */}
      <Divider />
      <View style={styles.footer}>
        {create.isError && (
          <FieldError visible>{t("budgets.create.error")}</FieldError>
        )}

        <ActionButton
          onPress={submit}
          disabled={selectedTemplateId === null || create.isPending}
          loading={create.isPending}
        >
          {t("budgets.create.submit", { month: monthInSentence })}
        </ActionButton>
      </View>
    </SafeAreaView>
  );
}

function periodLabel(candidate: BudgetPeriod, locale: string): string {
  return formatMonthLabel(candidate.month, candidate.year, locale);
}

function periodKey(period: BudgetPeriod): string {
  return `${period.year}-${period.month}`;
}

/** The template the account marked default, or simply the first one it has. */
/** The model new months start from leads the choice, as on the board. */
function defaultFirst(templates: BudgetTemplate[]): BudgetTemplate[] {
  return [...templates].sort(
    (a, b) => Number(b.isDefault === true) - Number(a.isDefault === true),
  );
}

function defaultTemplateId(templates: BudgetTemplate[]): string | null {
  const preferred =
    templates.find((template) => template.isDefault === true) ?? templates[0];
  return preferred?.id ?? null;
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  centered: { flex: 1, alignItems: "center", justifyContent: "center" },
  content: {
    paddingHorizontal: SHEET.gutter,
    paddingTop: SPACING.sm + SPACING.xs,
    paddingBottom: SPACING.lg,
    gap: SHEET.gap,
  },
  block: { gap: SPACING.sm },
  footer: { padding: SHEET.gutter, gap: SPACING.sm },
});
