import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import type { SupportedCurrency } from "pulpe-shared";
import { type ReactNode, useEffect, useRef, useState } from "react";
import {
  AccessibilityInfo,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import {
  ActivityIndicator,
  Icon,
  ProgressBar,
  Text,
  useTheme,
} from "react-native-paper";

import { useTranslation } from "@/core/i18n/locale-store";
import { ActionButton } from "@/core/ui/action-button";
import { Amount } from "@/core/ui/amount";
import { formatCurrency, formatSignedCurrency } from "@/core/ui/amount-format";
import { formatDayMonth, formatMonthName } from "@/core/ui/date-format";
import { HandTick } from "@/core/ui/hand-marks";
import { useRipple } from "@/core/ui/ripple";
import { useV2Colors } from "@/core/ui/scheme-colors";
import {
  ACCESSIBLE_FONT_SCALE,
  BRAND_TYPE,
  EMPHASIS,
  ICON_SIZE,
  RADIUS,
  SPACING,
  TABULAR_DIGITS,
  TOUCH_TARGET,
} from "@/core/ui/theme";

import { type Comparison, plain, type SuggestionRow } from "../reconciliation";

/** Above the app's 56dp rows: a suggestion carries a second line (spec.md §4.2). */
const SUGGESTION_MIN_HEIGHT = 64;
/** The ring of a row still to tick: `PointCircle`'s, on the same 28. */
const POINT_RING = 28;
/** The round mark over « Pareil des deux côtés », twice its check. */
const MARK_SIZE = 2 * ICON_SIZE.xl;

/** An amount and its currency never part across two lines; a true minus, as on web and iOS. */
export function money(value: number, currency: SupportedCurrency): string {
  return formatCurrency(value, currency).replace(/ /g, " ").replace("-", "−");
}

export function signed(value: number, currency: SupportedCurrency): string {
  return formatSignedCurrency(value, currency)
    .replace(/ /g, " ")
    .replace("-", "−");
}

interface ReconcileCompareStepProps {
  comparison: Comparison;
  currency: SupportedCurrency;
  hasOwe: boolean;
  /** What the « Je dois » rows total, when removing them is offered. */
  oweTotal: number | null;
  checkingId: string | null;
  isBusy: boolean;
  /** The chosen accounts' values could not be read again: the figures are stale. */
  isRereadFailed: boolean;
  onRetryReread: () => void;
  /** More than one balance line: the money may be on any of them. */
  hasSeveralBalances: boolean;
  /** « Oui, le retirer »: the separated account is one of the chosen ones now. */
  onTakeGapMatch: (accountId: string) => void;
  /** A tap on a row, with the place it holds: a checked row is unchecked by the same tap. */
  onCheck: (row: SuggestionRow, index: number) => void;
  onRemoveOwe: () => void;
  onViewOthers: () => void;
  /** « Voir les autres » listed every other row, of every kind. */
  isShowingOthers: boolean;
  /** [Ajouter ce que je dois]: back to step 1 with a new « Je dois » row. */
  onAddOwe: () => void;
}

/**
 * Step 2, the verdict, the two figures and the screen the numbers call for
 * (spec.md §4). `ReconcileCompareStepView` on iOS. The actions are the
 * sheet's footer, `ReconcileCompareActions`.
 */
export function ReconcileCompareStep({
  comparison,
  currency,
  hasOwe,
  oweTotal,
  checkingId,
  isBusy,
  isRereadFailed,
  onRetryReread,
  hasSeveralBalances,
  onTakeGapMatch,
  onCheck,
  onRemoveOwe,
  onViewOthers,
  isShowingOthers,
  onAddOwe,
}: ReconcileCompareStepProps) {
  const theme = useTheme();
  const v2 = useV2Colors();
  const ripple = useRipple();
  const { locale, t } = useTranslation();
  const stacks = useStacksAmounts();
  const heading = useRef<View>(null);
  const rows = useRef<(View | null)[]>([]);
  // Only a tap here draws its tick: a list shown again (back from the guide) has them already.
  const [tapped, setTapped] = useState<ReadonlySet<string>>(new Set());
  // Where TalkBack goes once the button that was pressed has left: the title, or the first row it added.
  const refocusOn = useRef<"title" | { rowId: string } | null>(null);
  const muted = { color: theme.colors.onSurfaceVariant };
  const link = isBusy ? theme.colors.onSurfaceDisabled : theme.colors.primary;
  const card = [
    styles.card,
    { backgroundColor: theme.colors.surface, borderColor: v2.line },
  ];
  const { gap, matched, screen } = comparison;

  // A new screen swaps the content under a button that stays put: the title takes the focus.
  useEffect(() => {
    if (heading.current) {
      AccessibilityInfo.sendAccessibilityEvent(heading.current, "focus");
    }
  }, [screen]);
  useEffect(() => {
    const wanted = refocusOn.current;
    if (checkingId !== null || wanted === null) return;
    const index =
      wanted === "title"
        ? -1
        : comparison.suggestions.findIndex(({ id }) => id === wanted.rowId);
    const target = rows.current[index] ?? heading.current;
    refocusOn.current = null;
    if (target) AccessibilityInfo.sendAccessibilityEvent(target, "focus");
  });

  const title =
    gap === 0
      ? t("home.reconcile.compare.matched")
      : t(
          gap < 0
            ? "home.reconcile.compare.less"
            : "home.reconcile.compare.more",
          { amount: money(Math.abs(gap), currency) },
        );
  const progress =
    comparison.comparedBefore === null
      ? 0
      : Math.min(
          1,
          comparison.found /
            Math.abs(comparison.onAccounts - comparison.comparedBefore),
        );

  return (
    <>
      <View style={styles.header}>
        {/* Live: a check moves the verdict while the focus stays on the list. */}
        <View
          ref={heading}
          accessible
          accessibilityRole="header"
          accessibilityLiveRegion="polite"
        >
          <Text
            textBreakStrategy="balanced"
            testID="reconcile-step-heading"
            style={[BRAND_TYPE.sheetHeading, { color: theme.colors.onSurface }]}
          >
            {title}
          </Text>
        </View>
      </View>

      {isRereadFailed && (
        <View
          style={styles.stale}
          testID="reconcile-stale"
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
        >
          <Text variant="bodyMedium" style={styles.grow}>
            {t("home.reconcile.compare.separatedStale")}
          </Text>
          <ActionButton
            variant="text"
            onPress={onRetryReread}
            disabled={isBusy}
          >
            {t("home.reconcile.compare.separatedRetry")}
          </ActionButton>
        </View>
      )}

      {screen === "matched" ? (
        <>
          <View
            style={[styles.mark, { backgroundColor: v2.accentWash }]}
            importantForAccessibility="no-hide-descendants"
          >
            <HandTick size={ICON_SIZE.xl} isTraced />
          </View>
          <View style={card} testID="reconcile-matched">
            {/* The figure the lines below start from, to redo the sum by eye. */}
            <BankFigures comparison={comparison} currency={currency} />
            {matched.stillPlanned !== 0 && (
              <Figure
                label={t(
                  matched.stillPlanned < 0
                    ? "home.reconcile.compare.stillPlanned"
                    : "home.reconcile.compare.stillToReceive",
                )}
                amount={signed(matched.stillPlanned, currency)}
              />
            )}
            <View style={stacks ? styles.stacked : styles.figure}>
              <Text variant="titleSmall" style={!stacks && styles.grow}>
                {t("home.reconcile.compare.toSpend")}
              </Text>
              {/* Green only when something is left: an overspent month is no good news. */}
              <Amount
                size="row"
                numberOfLines={1}
                style={
                  matched.remaining >= 0 && { color: theme.colors.primary }
                }
              >
                {money(matched.remaining, currency)}
              </Amount>
            </View>
          </View>
        </>
      ) : (
        <View style={card} testID="reconcile-figures">
          <BankFigures comparison={comparison} currency={currency} />
          {/* One stop for TalkBack, the new figure before the one it replaces. */}
          <View
            style={stacks ? styles.stacked : styles.figure}
            accessible
            accessibilityLabel={[
              t("home.reconcile.compare.inPulpe"),
              money(comparison.realized, currency),
              ...(comparison.realizedBefore === null
                ? []
                : [
                    t("home.reconcile.compare.instead", {
                      amount: money(comparison.realizedBefore, currency),
                    }),
                  ]),
            ].join(", ")}
            testID="reconcile-in-pulpe"
          >
            <Text variant="bodyMedium" style={[muted, !stacks && styles.grow]}>
              {t("home.reconcile.compare.inPulpe")}
            </Text>
            <View style={!stacks && styles.figures}>
              {comparison.realizedBefore !== null && (
                <View testID="reconcile-compared-before">
                  <Amount
                    size="meta"
                    numberOfLines={1}
                    style={[styles.struck, { color: v2.ink3 }]}
                  >
                    {money(comparison.realizedBefore, currency)}
                  </Amount>
                </View>
              )}
              <Amount size="row" numberOfLines={1}>
                {money(comparison.realized, currency)}
              </Amount>
            </View>
          </View>
          {/* As on web and iOS: nothing found, no line. */}
          {comparison.found > 0 && (
            <View style={styles.found} testID="reconcile-found">
              <View style={styles.grow} importantForAccessibility="no">
                <ProgressBar progress={progress} />
              </View>
              <Text
                variant="labelLarge"
                style={{ color: theme.colors.primary }}
              >
                {t("home.reconcile.compare.found", {
                  amount: money(comparison.found, currency),
                })}
              </Text>
            </View>
          )}
        </View>
      )}

      {comparison.gapMatches.map((account) => (
        <View key={account.id} style={card} testID="reconcile-gap-match">
          <Text variant="bodyMedium" textBreakStrategy="balanced">
            {t(
              hasSeveralBalances
                ? "home.reconcile.compare.gapMatchesMany"
                : "home.reconcile.compare.gapMatchesOne",
              {
                name: account.name,
                amount: money(account.latestValue, currency),
              },
            )}
          </Text>
          <ActionButton
            variant="secondary"
            size="small"
            onPress={() => onTakeGapMatch(account.id)}
            accessibilityLabel={`${t("home.reconcile.compare.gapMatchesTake")}, ${account.name}`}
            disabled={isBusy}
            style={styles.start}
            contentStyle={styles.target}
          >
            {t("home.reconcile.compare.gapMatchesTake")}
          </ActionButton>
        </View>
      ))}

      {screen === "suggestions" && (
        <>
          {/* At gap 0 the list only stays for unchecking, and once the others are listed every kind shows: no lead then. */}
          {gap !== 0 && !isShowingOthers && (
            <Text variant="bodyMedium" textBreakStrategy="balanced">
              {t(
                gap > 0
                  ? "home.reconcile.compare.leadIncome"
                  : hasOwe
                    ? "home.reconcile.compare.leadCard"
                    : comparison.hasSaving
                      ? "home.reconcile.compare.leadExpenseSaving"
                      : "home.reconcile.compare.leadExpense",
              )}
            </Text>
          )}
          <View style={[card, styles.list]}>
            {comparison.suggestions.map((row, index) => {
              const isChecked = row.isChecked;
              const amount = (
                <View
                  style={[
                    row.settles &&
                      !isChecked && [
                        styles.settles,
                        { backgroundColor: v2.accentWash },
                      ],
                    stacks && styles.start,
                  ]}
                >
                  <Amount size="row" numberOfLines={1}>
                    {money(row.amount, currency)}
                  </Amount>
                </View>
              );
              return (
                <Pressable
                  key={row.id}
                  ref={(node) => {
                    rows.current[index] = node;
                  }}
                  onPress={() => {
                    setTapped((current) => new Set(current).add(row.id));
                    onCheck(row, index);
                  }}
                  disabled={isBusy}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: isChecked, disabled: isBusy }}
                  android_ripple={ripple}
                  style={styles.suggestion}
                  testID="reconcile-suggestion"
                >
                  <View style={styles.suggestionMark}>
                    {isChecked ? (
                      <HandTick isTraced={tapped.has(row.id)} />
                    ) : (
                      <View
                        style={[styles.ring, { borderColor: v2.pointRing }]}
                      />
                    )}
                  </View>
                  <View style={styles.grow}>
                    <Text
                      variant="bodyLarge"
                      numberOfLines={stacks ? undefined : 2}
                    >
                      {row.earlier === null
                        ? row.name
                        : t("home.reconcile.compare.earlierRow", {
                            name: row.name,
                            month: [
                              formatMonthName(
                                row.earlier.month,
                                row.earlier.year,
                                locale,
                              ),
                              row.earlier.showsYear && row.earlier.year,
                            ]
                              .filter(Boolean)
                              .join(" "),
                          })}
                    </Text>
                    {(row.date !== null || row.earlier === null) && (
                      <Text variant="bodySmall" style={muted}>
                        {row.date !== null
                          ? formatDayMonth(new Date(row.date), locale)
                          : t("home.reconcile.compare.plannedThisMonth")}
                      </Text>
                    )}
                    {stacks && amount}
                  </View>
                  {!stacks && amount}
                </Pressable>
              );
            })}
          </View>
          {comparison.othersCount > 0 && (
            // Not Paper's text button: its label is one line, cut at a large font.
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: isBusy }}
              onPress={() => {
                refocusOn.current = {
                  rowId: comparison.others[0]?.id ?? "",
                };
                onViewOthers();
              }}
              disabled={isBusy}
              android_ripple={ripple}
              style={[styles.tappable, styles.start, styles.link]}
            >
              <Icon source="arrow-right" size={ICON_SIZE.md} color={link} />
              <Text
                variant="labelLarge"
                style={[styles.shrink, { color: link }]}
              >
                {t(
                  comparison.othersCount === 1
                    ? "home.reconcile.compare.othersOne"
                    : "home.reconcile.compare.othersMany",
                  { count: comparison.othersCount },
                )}
              </Text>
            </Pressable>
          )}
          {oweTotal !== null && (
            <View style={card} testID="reconcile-owe-box">
              <Text variant="bodyMedium" textBreakStrategy="balanced">
                {t("home.reconcile.compare.oweQuestion")}
              </Text>
              <ActionButton
                variant="secondary"
                size="small"
                onPress={() => {
                  refocusOn.current = "title";
                  onRemoveOwe();
                }}
                disabled={isBusy}
                style={styles.start}
              >
                {t("home.reconcile.compare.removeOwe", {
                  amount: money(oweTotal, currency),
                })}
              </ActionButton>
            </View>
          )}
        </>
      )}

      {screen === "smallGap" && (
        <View style={card} testID="reconcile-small-gap">
          <Text variant="titleMedium" textBreakStrategy="balanced">
            {t("home.reconcile.compare.smallGapQuestion")}
          </Text>
          {/* A café paid 3.80 and noted 3, or the reverse: a sample, never masked. */}
          <Text variant="bodyMedium" style={muted}>
            {t("home.reconcile.compare.smallGapSample", {
              paid: plain(gap < 0 ? 3.8 : 3, currency),
              noted: plain(gap < 0 ? 3 : 3.8, currency),
            })}
          </Text>
        </View>
      )}

      {screen === "salaryEarly" && (
        <View style={card} testID="reconcile-salary-early">
          <Text variant="titleMedium" textBreakStrategy="balanced">
            {t("home.reconcile.compare.salaryQuestion")}
          </Text>
          <Text variant="bodyMedium" style={muted}>
            {t("home.reconcile.compare.salaryComeBack", {
              day: comparison.nextPayDay,
            })}
          </Text>
        </View>
      )}

      {/* A card left out of step 1 holds money the accounts do not show yet. */}
      {screen === "moreOnAccounts" && !hasOwe && (
        <View style={card} testID="reconcile-card-question">
          <Text variant="bodyMedium" textBreakStrategy="balanced">
            {t("home.reconcile.compare.cardQuestion")}
          </Text>
          <ActionButton
            variant="secondary"
            size="small"
            onPress={onAddOwe}
            disabled={isBusy}
            style={styles.start}
            contentStyle={styles.target}
          >
            {t("home.reconcile.accounts.addOwe")}
          </ActionButton>
        </View>
      )}

      {(screen === "largeGap" || screen === "moreOnAccounts") && (
        <View style={card} testID="reconcile-large-gap">
          <Text variant="titleMedium" textBreakStrategy="balanced">
            {t("home.reconcile.compare.largeGapQuestion", {
              amount: signed(gap, currency),
            })}
          </Text>
        </View>
      )}
    </>
  );
}

/** A large font puts an amount under its label, as iOS does at accessibility sizes. */
function useStacksAmounts(): boolean {
  return useWindowDimensions().fontScale >= ACCESSIBLE_FONT_SCALE;
}

/**
 * What the bank shows: « Sur tes comptes », or, with separated accounts chosen,
 * « À la banque », what each holds and « Pour ton budget ».
 */
function BankFigures({
  comparison,
  currency,
}: {
  comparison: Comparison;
  currency: SupportedCurrency;
}) {
  const { t } = useTranslation();
  const { deductions } = comparison;
  if (deductions.length === 0) {
    return (
      <Figure
        label={t("home.reconcile.compare.onAccounts")}
        amount={money(comparison.onAccounts, currency)}
      />
    );
  }
  return (
    <>
      <Figure
        label={t("home.reconcile.compare.atBank")}
        amount={money(comparison.onAccounts, currency)}
      />
      {deductions.map(({ accountId, name, value }) => (
        <Figure
          key={accountId}
          label={t("home.reconcile.compare.deduction", { name })}
          amount={signed(0 - value, currency)}
        />
      ))}
      <Figure
        label={t("home.reconcile.compare.forBudget")}
        amount={money(comparison.forBudget, currency)}
      />
    </>
  );
}

function Figure({ label, amount }: { label: string; amount: string }) {
  const theme = useTheme();
  const stacks = useStacksAmounts();
  return (
    <View style={stacks ? styles.stacked : styles.figure}>
      <Text
        variant="bodyMedium"
        style={[
          { color: theme.colors.onSurfaceVariant },
          !stacks && styles.grow,
        ]}
      >
        {label}
      </Text>
      <Amount size="row" numberOfLines={1}>
        {amount}
      </Amount>
    </View>
  );
}

interface ReconcileCompareActionsProps {
  comparison: Comparison;
  currency: SupportedCurrency;
  isBusy: boolean;
  /** Stale accounts' values: « Noter l'écart » would count a pointed movement twice. */
  isRecordBlocked: boolean;
  isRecording: boolean;
  /** [Terminer], « Laisser comme ça » and « Non, laisser comme ça »: completed, nothing written. */
  onLeave: () => void;
  /** « Continuer », « C'est bon, pareil des deux côtés », or « Aucune … ne correspond »: leaves the list. */
  onDismiss: () => void;
  /** A row was checked or unchecked in this comparison. */
  hasTouched: boolean;
  onRecord: () => void;
  /** « Voir les autres raisons ». */
  onShowReasons: () => void;
}

/** Step 2's footer: one main action per screen, then the way to leave it as is. */
export function ReconcileCompareActions({
  comparison,
  currency,
  isBusy,
  isRecordBlocked,
  isRecording,
  onLeave,
  onDismiss,
  hasTouched,
  onRecord,
  onShowReasons,
}: ReconcileCompareActionsProps) {
  const theme = useTheme();
  const { t } = useTranslation();
  const { gap, screen, note } = comparison;

  if (screen === "matched") {
    return (
      <ActionButton onPress={onLeave} disabled={isBusy}>
        {t("home.reconcile.compare.finish")}
      </ActionButton>
    );
  }
  const leave = (
    <ActionButton variant="text" onPress={onLeave} disabled={isBusy}>
      {t(
        screen === "largeGap" || screen === "moreOnAccounts"
          ? "home.reconcile.compare.noLeaveAsIs"
          : "home.reconcile.compare.leaveAsIs",
      )}
    </ActionButton>
  );
  if (screen === "salaryEarly") {
    // Coming back on pay day is the answer: leaving is the main action, as on web and iOS.
    return (
      <View style={styles.actions}>
        <ActionButton
          onPress={onLeave}
          disabled={isBusy}
          contentStyle={styles.target}
        >
          {t("home.reconcile.compare.leaveAsIs")}
        </ActionButton>
        <ActionButton
          variant="secondary"
          size="small"
          onPress={onShowReasons}
          disabled={isBusy}
          contentStyle={styles.target}
        >
          {t("home.reconcile.compare.seeOtherReasons")}
        </ActionButton>
      </View>
    );
  }
  if (screen === "suggestions") {
    const dismiss = t(
      gap > 0
        ? "home.reconcile.compare.noIncomeMatches"
        : comparison.hasSaving
          ? "home.reconcile.compare.nothingMatches"
          : "home.reconcile.compare.noExpenseMatches",
    );
    // Once a row was tapped, the one filled button leaves the list: « Continuer » while a gap remains.
    if (!hasTouched) {
      return (
        <View style={styles.actions}>
          <ActionButton
            variant="secondary"
            onPress={onDismiss}
            disabled={isBusy}
          >
            {dismiss}
          </ActionButton>
          {leave}
        </View>
      );
    }
    return (
      <View style={styles.actions}>
        <ActionButton onPress={onDismiss} disabled={isBusy}>
          {t(
            gap === 0
              ? "home.reconcile.compare.matchedContinue"
              : "home.reconcile.compare.continue",
          )}
        </ActionButton>
        {gap !== 0 && (
          <ActionButton variant="text" onPress={onDismiss} disabled={isBusy}>
            {dismiss}
          </ActionButton>
        )}
        {leave}
      </View>
    );
  }
  const kind = gap < 0 ? "Expense" : "Income";
  const availableNote = t("home.reconcile.compare.availableNote", {
    before: money(note.before, currency),
    after: money(note.after, currency),
  });
  return (
    <View style={styles.actions}>
      <AmountButton
        label={t(
          screen === "smallGap"
            ? `home.reconcile.compare.note${kind}`
            : `home.reconcile.compare.yesNote${kind}`,
          { amount: money(Math.abs(gap), currency) },
        )}
        onPress={onRecord}
        isDisabled={isBusy || isRecordBlocked}
        isLoading={isRecording}
      />
      <Text
        variant="bodySmall"
        style={[styles.note, { color: theme.colors.onSurfaceVariant }]}
        accessibilityLabel={availableNote}
        testID="reconcile-available-note"
      >
        {arrowed(availableNote, theme.fonts.bodySmall.fontSize)}
      </Text>
      {leave}
    </View>
  );
}

const ARROW = "→";

/**
 * « avant → après » in a note. Roboto has no arrow: the fallback font draws it
 * small and on the baseline, where the icon font's sits on the digits' middle.
 * The note keeps the text itself as its TalkBack label.
 */
export function arrowed(text: string, fontSize: number): ReactNode {
  const [before, ...after] = text.split(ARROW);
  if (after.length === 0) return text;
  return (
    <>
      {before}
      <MaterialCommunityIcons
        name="arrow-right"
        size={fontSize}
        allowFontScaling
      />
      {after.join(ARROW)}
    </>
  );
}

/** Not Paper's Button: its label is one line, and an amount comes last in it. */
export function AmountButton({
  label,
  onPress,
  isDisabled,
  isLoading = false,
  isOutlined = false,
}: {
  label: string;
  onPress: () => void;
  isDisabled: boolean;
  isLoading?: boolean;
  isOutlined?: boolean;
}) {
  const theme = useTheme();
  const v2 = useV2Colors();
  const ripple = useRipple();
  // The same pill as `ActionButton`, which cannot hold an amount on two lines.
  const ink = isOutlined ? v2.accentInk : theme.colors.onPrimary;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: isDisabled, busy: isLoading }}
      disabled={isDisabled}
      onPress={onPress}
      android_ripple={ripple}
      style={[
        styles.record,
        {
          backgroundColor: isOutlined ? v2.accentWash : theme.colors.primary,
          opacity: isDisabled ? EMPHASIS.faded : 1,
        },
      ]}
    >
      {isLoading && <ActivityIndicator size={ICON_SIZE.sm} color={ink} />}
      <Text
        textBreakStrategy="balanced"
        style={[styles.recordLabel, TABULAR_DIGITS, { color: ink }]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  header: { gap: SPACING.sm },
  // Paper insets a text button's label by 12: pulled back by as much, it starts on the text's edge.
  start: { alignSelf: "flex-start" },
  link: { paddingHorizontal: SPACING.md },
  shrink: { flexShrink: 1 },
  card: {
    borderRadius: RADIUS.card,
    borderWidth: StyleSheet.hairlineWidth,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  list: { paddingVertical: 0, paddingHorizontal: 0, overflow: "hidden" },
  figure: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.sm,
  },
  figures: { alignItems: "flex-end" },
  stacked: { alignItems: "flex-start" },
  grow: { flex: 1 },
  stale: { flexDirection: "row", alignItems: "center", gap: SPACING.sm },
  struck: { textDecorationLine: "line-through" },
  found: { flexDirection: "row", alignItems: "center", gap: SPACING.sm },
  mark: {
    alignSelf: "center",
    width: MARK_SIZE,
    height: MARK_SIZE,
    borderRadius: RADIUS.full,
    alignItems: "center",
    justifyContent: "center",
  },
  suggestion: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.md,
    minHeight: SUGGESTION_MIN_HEIGHT,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
  },
  suggestionMark: {
    width: POINT_RING,
    height: POINT_RING,
    alignItems: "center",
    justifyContent: "center",
  },
  ring: {
    width: POINT_RING,
    height: POINT_RING,
    borderRadius: RADIUS.full,
    borderWidth: 2,
  },
  settles: {
    borderRadius: RADIUS.sm,
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.xxs,
  },
  actions: { gap: SPACING.xs },
  // Paper's button, with room for a second line.
  record: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: SPACING.sm,
    minHeight: TOUCH_TARGET,
    borderRadius: RADIUS.full,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.sm,
    overflow: "hidden",
  },
  recordLabel: {
    flexShrink: 1,
    textAlign: "center",
    fontSize: 17,
    lineHeight: 22,
    fontWeight: "600",
  },
  tappable: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.sm,
    minHeight: TOUCH_TARGET,
  },
  target: { minHeight: TOUCH_TARGET },
  note: { textAlign: "center" },
});
