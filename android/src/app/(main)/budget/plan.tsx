import { router } from "expo-router";
import {
  getBudgetPeriodForDate,
  periodFromIndex,
  periodIndex,
  type BudgetPeriod,
  type BudgetTemplate,
} from "pulpe-shared";
import { type ReactElement, useEffect, useMemo, useState } from "react";
import { BackHandler, ScrollView, StyleSheet, Text, View } from "react-native";
import { ActivityIndicator, Divider, useTheme } from "react-native-paper";
import { SafeAreaView } from "react-native-safe-area-context";

import { useTranslation } from "@/core/i18n/locale-store";
import { ActionButton } from "@/core/ui/action-button";
import { formatAmount } from "@/core/ui/amount-format";
import {
  formatMonthName,
  formatMonthShort,
  formatMonthLabel,
} from "@/core/ui/date-format";
import { FieldError } from "@/core/ui/field-error";
import { Menu } from "@/core/ui/menu";
import { useV2Colors } from "@/core/ui/scheme-colors";
import { NavTitle } from "@/core/ui/nav-title";
import { FormCard, FormRow, SheetLabel } from "@/core/ui/sheet-parts";
import { LEGEND_LABEL, RADIUS, SHEET, SPACING } from "@/core/ui/theme";
import { useUserSettings } from "@/core/user-settings/user-settings-queries";
import { ImpactBlock } from "@/features/budget-details/components/impact-confirm-sheet";
import { elidesMonth } from "@/features/budget-details/month-period";
import { useBudgetList } from "@/features/budgets/budget-queries";
import { useGenerateBudgets } from "@/features/budgets/generate-budgets-mutation";
import {
  useTemplateSummaries,
  useTemplates,
} from "@/features/templates/template-queries";

const DEFAULT_PERIOD_COUNT = 12;
const MAXIMUM_PERIOD_COUNT = 36;
/** How far ahead of today a month can be asked for, in months. */
const PERIOD_OPTION_COUNT = 48;

export default function PlanBudgetsScreen() {
  const theme = useTheme();
  const v2 = useV2Colors();
  const { locale, t } = useTranslation();
  const settings = useUserSettings();
  const templates = useTemplates();
  const budgets = useBudgetList();
  const generate = useGenerateBudgets();
  const now = useMemo(() => new Date(), []);
  const [chosenStart, setChosenStart] = useState<BudgetPeriod | null>(null);
  const [chosenEnd, setChosenEnd] = useState<BudgetPeriod | null>(null);
  const [chosenTemplateId, setChosenTemplateId] = useState<string | null>(null);

  const defaultStart = getBudgetPeriodForDate(
    now,
    settings.data?.payDayOfMonth,
  );
  const existing = new Set(
    (budgets.data ?? []).flatMap((budget) =>
      budget.month === undefined || budget.year === undefined
        ? []
        : [periodIndex({ month: budget.month, year: budget.year })],
    ),
  );
  const startOptions = periodOptions(defaultStart, PERIOD_OPTION_COUNT);
  // The first month without a budget: from the current one, a year already
  // planned opened on « Créer 0 mois ».
  const start =
    chosenStart ??
    startOptions.find((period) => !existing.has(periodIndex(period))) ??
    defaultStart;
  const end =
    chosenEnd ?? periodFromIndex(periodIndex(start) + DEFAULT_PERIOD_COUNT - 1);
  const count = periodIndex(end) - periodIndex(start) + 1;
  const selectedTemplateId =
    chosenTemplateId ?? defaultTemplateId(templates.data ?? []);
  const selectedTemplate = (templates.data ?? []).find(
    (template) => template.id === selectedTemplateId,
  );
  const summaries = useTemplateSummaries(
    (templates.data ?? []).map((template) => template.id),
  );
  const currency = settings.data?.currency ?? "CHF";
  const months = Array.from({ length: Math.max(count, 0) }, (_, offset) =>
    periodFromIndex(periodIndex(start) + offset),
  );
  const alreadyThere = months.filter((month) =>
    existing.has(periodIndex(month)),
  );
  const created = months.length - alreadyThere.length;
  const isLoading =
    settings.isPending || templates.isPending || budgets.isPending;
  const hasLoadError =
    (templates.isError && templates.data === undefined) ||
    (budgets.isError && budgets.data === undefined) ||
    settings.data === undefined;
  const hasNoTemplates =
    !isLoading && !hasLoadError && templates.data?.length === 0;
  const liveMonthName = formatMonthName(
    defaultStart.month,
    defaultStart.year,
    locale,
  );
  const available =
    selectedTemplateId === null
      ? undefined
      : summaries.get(selectedTemplateId)?.available;
  const newMonthNote =
    available === undefined
      ? undefined
      : t("budgets.plan.impactNote", {
          amount: formatAmount(available, currency),
        });
  // Creating the month being lived, or one before it, changes its report.
  const createsLiveMonth = months.some(
    (month) =>
      !existing.has(periodIndex(month)) &&
      periodIndex(month) <= periodIndex(defaultStart),
  );
  const impactTitle = createsLiveMonth
    ? newMonthNote
    : t(
        elidesMonth(liveMonthName)
          ? "budgets.plan.impactTitleElided"
          : "budgets.plan.impactTitle",
        { month: liveMonthName },
      );

  useEffect(() => {
    if (!generate.isPending) return;
    const subscription = BackHandler.addEventListener(
      "hardwareBackPress",
      () => true,
    );
    return () => subscription.remove();
  }, [generate.isPending]);

  function changeStart(period: BudgetPeriod) {
    setChosenStart(period);
    // An end the new start cannot reach goes back to the default span.
    if (
      chosenEnd !== null &&
      (periodIndex(chosenEnd) < periodIndex(period) ||
        periodIndex(chosenEnd) >= periodIndex(period) + MAXIMUM_PERIOD_COUNT)
    ) {
      setChosenEnd(null);
    }
  }

  function submit() {
    if (selectedTemplateId === null || created < 1) return;
    // The months it creates would move the default range while the screen closes.
    setChosenStart(start);
    setChosenEnd(end);
    generate.mutate(
      {
        templateId: selectedTemplateId,
        startMonth: start.month,
        startYear: start.year,
        count,
      },
      {
        // Pops back to the tabs this screen was pushed over and hands the
        // counts to the Budgets tab already there. `replace` targets the
        // (main) stack, so it would mint a second tabs navigator on top of
        // the first, and back would walk through both.
        onSuccess: (response) =>
          router.dismissTo({
            pathname: "/budgets",
            params: {
              createdCount: String(response.data.budgets.length),
              skippedCount: String(response.data.skippedMonths.length),
            },
          }),
      },
    );
  }

  return (
    <SafeAreaView
      edges={["bottom"]}
      style={[styles.screen, { backgroundColor: theme.colors.background }]}
    >
      <NavTitle
        title={t("budgets.plan.title")}
        onBack={() => {
          if (!generate.isPending) router.back();
        }}
      />

      {isLoading ? (
        <View style={styles.centered}>
          <ActivityIndicator accessibilityLabel={t("common.loading")} />
        </View>
      ) : hasLoadError ? (
        <View style={styles.centered}>
          <Text
            style={[styles.centeredTitle, { color: theme.colors.onSurface }]}
          >
            {t("budgets.plan.loadErrorTitle")}
          </Text>
          <Text
            style={[
              styles.centeredHint,
              { color: theme.colors.onSurfaceVariant },
            ]}
          >
            {t("budgets.plan.loadErrorHint")}
          </Text>
          <ActionButton
            onPress={() =>
              void Promise.all([
                settings.refetch(),
                templates.refetch(),
                budgets.refetch(),
              ])
            }
          >
            {t("common.retry")}
          </ActionButton>
        </View>
      ) : hasNoTemplates ? (
        <View style={styles.centered}>
          <Text
            style={[styles.centeredTitle, { color: theme.colors.onSurface }]}
          >
            {t("budgets.plan.noTemplatesTitle")}
          </Text>
          <Text
            style={[
              styles.centeredHint,
              { color: theme.colors.onSurfaceVariant },
            ]}
          >
            {t("budgets.plan.noTemplatesHint")}
          </Text>
          <ActionButton onPress={() => router.dismissTo("/templates")}>
            {t("budgets.plan.viewTemplates")}
          </ActionButton>
        </View>
      ) : (
        <>
          <ScrollView contentContainerStyle={styles.content}>
            <FormCard>
              <MonthChoice
                label={t("budgets.plan.from")}
                period={start}
                options={startOptions}
                locale={locale}
                onChange={changeStart}
              />
              <MonthChoice
                label={t("budgets.plan.to")}
                period={end}
                options={periodOptions(start, MAXIMUM_PERIOD_COUNT)}
                locale={locale}
                onChange={setChosenEnd}
              />
            </FormCard>

            <View style={styles.block}>
              <SheetLabel>{t("budgets.plan.template")}</SheetLabel>
              <FormCard>
                <TemplateChoice
                  templates={templates.data ?? []}
                  selected={selectedTemplate}
                  onChange={setChosenTemplateId}
                />
              </FormCard>
            </View>

            <View style={styles.block}>
              <View style={styles.between}>
                <Text
                  accessibilityRole="header"
                  style={[
                    LEGEND_LABEL,
                    styles.chosen,
                    { color: theme.colors.onSurfaceVariant },
                  ]}
                >
                  {t("budgets.plan.chosen", { count })}
                </Text>
                <Text
                  style={[
                    LEGEND_LABEL,
                    { color: theme.colors.onSurfaceVariant },
                  ]}
                >
                  {t("budgets.plan.maximum", { count: MAXIMUM_PERIOD_COUNT })}
                </Text>
              </View>
              <View style={styles.grid}>
                {months.map((month) => {
                  const isThere = existing.has(periodIndex(month));
                  return (
                    <View
                      key={periodIndex(month)}
                      accessible
                      style={[
                        styles.cell,
                        isThere
                          ? { backgroundColor: theme.colors.surface }
                          : {
                              backgroundColor: v2.accentWash,
                              borderColor: theme.colors.primary,
                            },
                      ]}
                    >
                      <Text
                        style={[
                          styles.cellMonth,
                          {
                            color: isThere
                              ? theme.colors.onSurfaceVariant
                              : v2.accentInk,
                          },
                        ]}
                      >
                        {`${formatMonthShort(month.month, month.year, locale)} ${String(month.year).slice(-2)}`}
                      </Text>
                      <Text
                        style={[
                          styles.cellState,
                          {
                            color: isThere
                              ? theme.colors.onSurfaceVariant
                              : v2.accentInk,
                          },
                        ]}
                      >
                        {isThere
                          ? t("budgets.plan.alreadyThere")
                          : t("budgets.plan.new")}
                      </Text>
                    </View>
                  );
                })}
              </View>
              {alreadyThere.length > 0 && (
                <Text
                  style={[
                    LEGEND_LABEL,
                    styles.caption,
                    { color: theme.colors.onSurfaceVariant },
                  ]}
                >
                  {existingSentence(t, alreadyThere, created, locale)}
                </Text>
              )}
            </View>

            {impactTitle !== undefined && (
              <ImpactBlock
                tone="neutral"
                title={impactTitle}
                note={createsLiveMonth ? undefined : newMonthNote}
                currency={currency}
              />
            )}
          </ScrollView>

          <Divider />
          <View style={styles.footer}>
            {generate.isError && (
              <FieldError visible>{t("budgets.plan.error")}</FieldError>
            )}
            <ActionButton
              onPress={submit}
              disabled={
                selectedTemplateId === null || created < 1 || generate.isPending
              }
              loading={generate.isPending}
              accessibilityLabel={t("budgets.plan.submit", { count: created })}
            >
              {t("budgets.plan.submit", { count: created })}
            </ActionButton>
          </View>
        </>
      )}
    </SafeAreaView>
  );
}

/** « Octobre 2027 existe déjà : je n'y touche pas. Les 5 autres sont créés. » */
function existingSentence(
  t: (key: string, options?: Record<string, unknown>) => string,
  alreadyThere: BudgetPeriod[],
  created: number,
  locale: string,
): string {
  const [first] = alreadyThere;
  const single = alreadyThere.length === 1 && first !== undefined;
  if (created === 0) {
    return t("budgets.plan.existingAll", {
      count: alreadyThere.length,
      month: single ? formatMonthLabel(first.month, first.year, locale) : "",
    });
  }
  return single
    ? t("budgets.plan.existingOne", {
        count: created,
        month: formatMonthLabel(first.month, first.year, locale),
      })
    : t("budgets.plan.existingMany", {
        count: created,
        existing: alreadyThere.length,
      });
}

function periodOptions(from: BudgetPeriod, length: number): BudgetPeriod[] {
  return Array.from({ length }, (_, offset) =>
    periodFromIndex(periodIndex(from) + offset),
  );
}

/** « Du | octobre 2027 › »: the row opens the months it can be set to. */
function MonthChoice({
  label,
  period,
  options,
  locale,
  onChange,
}: {
  label: string;
  period: BudgetPeriod;
  options: BudgetPeriod[];
  locale: string;
  onChange: (period: BudgetPeriod) => void;
}): ReactElement {
  const [isOpen, setOpen] = useState(false);
  return (
    <Menu
      visible={isOpen}
      onDismiss={() => setOpen(false)}
      anchor={
        <FormRow
          label={label}
          value={`${formatMonthName(period.month, period.year, locale)} ${period.year}`}
          isValueBold
          hasChevron
          onPress={() => setOpen(true)}
        />
      }
    >
      {options.map((option) => (
        <Menu.Item
          key={periodIndex(option)}
          title={formatMonthLabel(option.month, option.year, locale)}
          onPress={() => {
            onChange(option);
            setOpen(false);
          }}
        />
      ))}
    </Menu>
  );
}

/** « Mois standard | Par défaut › »: the row opens the models. */
function TemplateChoice({
  templates,
  selected,
  onChange,
}: {
  templates: BudgetTemplate[];
  selected: BudgetTemplate | undefined;
  onChange: (templateId: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  const [isOpen, setOpen] = useState(false);
  return (
    <Menu
      visible={isOpen}
      onDismiss={() => setOpen(false)}
      anchor={
        <FormRow
          label={selected?.name ?? ""}
          value={
            selected?.isDefault === true ? t("budgets.plan.default") : undefined
          }
          hasChevron
          onPress={() => setOpen(true)}
        />
      }
    >
      {templates.map((template) => (
        <Menu.Item
          key={template.id}
          title={template.name}
          onPress={() => {
            onChange(template.id);
            setOpen(false);
          }}
        />
      ))}
    </Menu>
  );
}

function defaultTemplateId(templates: BudgetTemplate[]): string | null {
  const preferred =
    templates.find((template) => template.isDefault === true) ?? templates[0];
  return preferred?.id ?? null;
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  centered: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: SPACING.lg,
    gap: SPACING.sm,
  },
  centeredTitle: { fontSize: 16, fontWeight: "600", textAlign: "center" },
  centeredHint: { textAlign: "center" },
  content: {
    paddingHorizontal: SHEET.gutter,
    paddingTop: SPACING.sm + SPACING.xs,
    paddingBottom: SPACING.lg,
    gap: SHEET.gap,
  },
  block: { gap: SPACING.sm },
  between: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    columnGap: SPACING.sm,
    paddingHorizontal: SPACING.xs,
  },
  chosen: { fontWeight: "600" },
  caption: { paddingHorizontal: SPACING.xs },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: SPACING.sm },
  cell: {
    width: "31.5%",
    flexGrow: 1,
    alignItems: "center",
    paddingVertical: SPACING.sm + SPACING.xs,
    borderRadius: RADIUS.field,
    borderWidth: 1.5,
    borderColor: "transparent",
    gap: 1,
  },
  // As wide as the cell: Android drops the last word of a centred text it
  // measured a hair too narrow, and « janv. 28 » lost its year.
  cellMonth: {
    alignSelf: "stretch",
    textAlign: "center",
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "600",
  },
  cellState: {
    alignSelf: "stretch",
    textAlign: "center",
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "500",
  },
  footer: { padding: SHEET.gutter, gap: SPACING.sm },
});
