import type { SupportedCurrency } from "pulpe-shared";
import { StyleSheet, View } from "react-native";
import { useTheme } from "react-native-paper";

import { useTranslation } from "@/core/i18n/locale-store";
import { useTipsStore } from "@/core/tips/tips-store";
import { formatAmount, formatCurrency } from "@/core/ui/amount-format";
import { areAmountsHidden } from "@/core/ui/amount-visibility";
import { capitalizeFirst, formatRelativeDay } from "@/core/ui/date-format";
import { IconDisc } from "@/core/ui/icon-disc";
import { HandNote } from "@/core/ui/hand-marks";
import { LedgerCard, LedgerRow } from "@/core/ui/ledger";
import { SectionHeader } from "@/core/ui/section-header";
import { useFinancialColors } from "@/core/ui/scheme-colors";
import { SPACING } from "@/core/ui/theme";
import { recurrenceLabel } from "@/core/ui/vocabulary";

import type { CheckableItem, DriftLine } from "../current-month-view-model";
import {
  driftNames,
  driftTitle,
  type LineFact,
  lineFact,
  movementPlace,
} from "../home-presentation";
import { PointRow } from "./point-row";

/** The likeliest few pointable right here; the rest wait on « À pointer ». */
const SUGGESTION_COUNT = 3;

interface HomeTodoCardProps {
  /** In the view model's order: learned pointing days first. */
  items: CheckableItem[];
  uncheckedCount: number;
  uncheckedMovementCount: number;
  drifts: DriftLine[];
  currency: SupportedCurrency;
  isPending: (item: CheckableItem) => boolean;
  onPoint: () => void;
  onPointItem: (item: CheckableItem) => void;
  onOpenItem: (item: CheckableItem) => void;
  onCatchUp: () => void;
  /** The month that just closed, until its recap is acknowledged. */
  recap?: { title: string; subtitle: string };
  onOpenRecap?: () => void;
}

/**
 * « À faire »: what asks for a gesture — what is left to point, with the
 * likeliest few pointable in place, then the forecasts that ran past their
 * plan. Nothing when there is nothing to do. `HomeTodoCard` on iOS, the month-recap
 * row included.
 */
export function HomeTodoCard({
  items,
  uncheckedCount,
  uncheckedMovementCount,
  drifts,
  currency,
  isPending,
  onPoint,
  onPointItem,
  onOpenItem,
  onCatchUp,
  recap,
  onOpenRecap,
}: HomeTodoCardProps) {
  const { locale, t } = useTranslation();
  const theme = useTheme();
  const financial = useFinancialColors();
  // The « Pointage » tip says the same thing, and pushes the note under the « + ».
  const isTipOpen =
    useTipsStore((state) => !state.dismissedIds.includes("checking")) &&
    uncheckedCount > 0;

  if (uncheckedCount === 0 && drifts.length === 0 && recap === undefined)
    return null;

  const now = new Date();
  const rows = [];

  function suggestionFact(item: CheckableItem): LineFact {
    if (item.subtitle.kind === "recurrence" && item.consumption !== null) {
      const line = {
        kind: item.kind,
        recurrence: item.subtitle.value,
        spreadGroupId: item.subtitle.spreadGroupId,
      };
      return lineFact(t, line, item.consumption, currency);
    }
    const place = movementPlace(t, item.kind, item.envelopeName ?? undefined);
    const day =
      item.subtitle.kind === "date"
        ? capitalizeFirst(
            formatRelativeDay(new Date(item.subtitle.value), now, locale),
            locale,
          )
        : recurrenceLabel(t, item.subtitle.value);
    return { text: `${place} · ${day}`, isOverrun: false, hasAmount: false };
  }

  if (drifts.length > 0) {
    rows.push(
      <LedgerRow
        key="drift"
        testID="home-todo-drift"
        leading={<IconDisc name="trending-up" tint={financial.overBudget} />}
        title={driftTitle(t, drifts.length)}
        subtitle={driftNames(drifts.map((drift) => drift.line.name))}
        hasChevron
        onPress={onCatchUp}
      />,
    );
  }

  if (uncheckedCount > 0) {
    rows.push(
      <LedgerRow
        key="to-point"
        testID="home-todo-to-point"
        leading={
          <IconDisc name="check-circle-outline" tint={theme.colors.primary} />
        }
        title={
          uncheckedCount > uncheckedMovementCount
            ? t("home.todo.toPoint", { count: uncheckedCount })
            : t("home.todo.toPointMovements", { count: uncheckedCount })
        }
        hasChevron
        onPress={onPoint}
      />,
      ...items.slice(0, SUGGESTION_COUNT).map((item) => {
        const fact = suggestionFact(item);
        return (
          <PointRow
            key={item.id}
            title={item.name}
            subtitle={
              fact.hasAmount && areAmountsHidden() ? undefined : fact.text
            }
            isOverrun={fact.isOverrun}
            amount={formatAmount(item.amount, currency)}
            amountLabel={formatCurrency(item.amount, currency)}
            isIncome={item.kind === "income"}
            isPointed={false}
            isSyncing={isPending(item)}
            onToggle={() => onPointItem(item)}
            onOpen={() => onOpenItem(item)}
          />
        );
      }),
    );
  }

  if (recap !== undefined) {
    rows.push(
      <LedgerRow
        key="recap"
        testID="home-todo-recap"
        leading={
          <IconDisc name="calendar-check-outline" tint={theme.colors.primary} />
        }
        title={recap.title}
        subtitle={areAmountsHidden() ? undefined : recap.subtitle}
        hasChevron
        onPress={onOpenRecap}
      />,
    );
  }

  return (
    <View style={styles.section}>
      <SectionHeader title={t("home.todo.title")} />
      <LedgerCard testID="home-todo-card" dividerInset={SPACING.md}>
        {rows}
      </LedgerCard>
      {/* After the card, so the arrow is drawn over its top edge. */}
      {!isTipOpen && (uncheckedCount > 0 || drifts.length > 0) && (
        <HandNoteSlot>{t("home.todo.hint")}</HandNoteSlot>
      )}
    </View>
  );
}

/**
 * « commence par là »: a note in the margin of the section title whose arrow
 * drops onto the first row. Hidden from TalkBack, which reads the rows.
 */
export function HandNoteSlot({ children }: { children: string }) {
  return (
    <View
      pointerEvents="none"
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={styles.note}
    >
      <HandNote hasArrow>{children}</HandNote>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: SPACING.sm + SPACING.xs },
  // High enough that the arrow ends in the card above the row's words.
  note: { position: "absolute", top: -10, right: 4 },
});
