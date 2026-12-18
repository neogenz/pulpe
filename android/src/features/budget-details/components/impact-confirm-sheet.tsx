import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import {
  moneyDifference,
  type SupportedCurrency,
  type TransactionKind,
} from "pulpe-shared";
import { useState } from "react";
import { type LayoutChangeEvent, StyleSheet, View } from "react-native";
import { Button, Divider, Text, useTheme } from "react-native-paper";

import { useTranslation } from "@/core/i18n/locale-store";
import { formatAmount, formatCurrency } from "@/core/ui/amount-format";
import { FieldError } from "@/core/ui/field-error";
import { useFinancialColors, useV2Colors } from "@/core/ui/scheme-colors";
import { formatEntryDate } from "@/features/net-worth/net-worth-sections";
import { FormModal } from "@/core/ui/sheet";
import { ICON_SIZE, RADIUS, SPACING, TABULAR_DIGITS } from "@/core/ui/theme";

import type {
  DisponibleImpact,
  ImpactTone,
  MonthEffect,
} from "../month-impact";
import { elidesMonth } from "../month-period";

/** The base currency reads bare, as the disponible does; another keeps its code. */
export function accountFigure(
  value: number,
  accountCurrency: SupportedCurrency,
  baseCurrency: SupportedCurrency,
): string {
  return accountCurrency === baseCurrency
    ? formatAmount(value, baseCurrency)
    : formatCurrency(value, accountCurrency);
}

/** One account the change moves, in its own currency. */
export interface ImpactAccountLine {
  accountId: string;
  /** « Chantier Dupont », or « Reste dû sur Carte pro ». */
  label: string;
  before: number;
  after: number;
  currency: SupportedCurrency;
  /** The entry that already holds a transfer: the line says so instead of a figure. */
  includedIn?: string;
}

/** What the block says: its caption, and the figure it moves, when it moves. */
export interface ImpactBlockContent {
  /** Optional month context shown above the title (e.g. « Budget · novembre 2026 »). */
  eyebrow?: string;
  title: string;
  /**
   * The title names the figure (« Ton disponible de décembre ») instead of stating its move
   * (« Ton disponible baisse de 600 »): the figure keeps the title's size instead of shrinking under it.
   */
  hasLabelTitle?: boolean;
  tone: ImpactTone;
  before?: number;
  after?: number;
  note?: string;
  /** Explicit « hors budget » explanation when the primary account is separated. */
  separatedNote?: string;
  /** « Compté dans … »: which side of the month a transfer to a separated account lands on. */
  countedAs?: string;
  /** « Une fois pointée : », above the account lines of a change not checked yet. */
  pendingLabel?: string;
  accounts?: ImpactAccountLine[];
}

interface ImpactBlockProps extends ImpactBlockContent {
  currency: SupportedCurrency;
}

/** The web's trend icon before the verdict: the way the disponible goes. */
export const TREND_ICONS = {
  over: "trending-down",
  ok: "trending-up",
  neutral: "trending-neutral",
} as const satisfies Record<ImpactTone, string>;

/**
 * What an action does to a figure, shown before the user validates, laid out like
 * the web's `movement-effect-block`: a grey trend icon before the sentence, then
 * under it the « before » in grey, an arrow, the « after » in bold. A neutral
 * block repeats no figure: its caption says nothing moves.
 */
export function ImpactBlock({
  eyebrow,
  title,
  hasLabelTitle = false,
  tone,
  before,
  after,
  note,
  separatedNote,
  countedAs,
  pendingLabel,
  accounts = [],
  currency,
}: ImpactBlockProps) {
  const theme = useTheme();
  const financial = useFinancialColors();
  const v2 = useV2Colors();
  const { locale, t } = useTranslation();
  const figure = (value: number, accountCurrency: SupportedCurrency) =>
    accountFigure(value, accountCurrency, currency);
  const includedText = (label: string, includedIn: string) =>
    t("budgets.impact.included", {
      name: label,
      date: formatEntryDate(includedIn, locale),
    });
  const variation = (account: ImpactAccountLine) => {
    const delta = moneyDifference(account.after, account.before);
    if (delta === 0) return null;
    return `${delta > 0 ? "+" : "−"}${figure(Math.abs(delta), account.currency)}`;
  };
  // The old and new balances line up in columns: each column takes its widest
  // figure. Measured, since a row is laid out alone; any figure that changes
  // remounts the rows (`signature` in their key) so every cell measures again.
  const signature = accounts
    .map((a) => `${a.before}|${a.after}|${a.currency}`)
    .join(",");
  const [columns, setColumns] = useState({ signature, before: 0, after: 0 });
  if (columns.signature !== signature) {
    setColumns({ signature, before: 0, after: 0 });
  }
  const widen = (column: "before" | "after") => (event: LayoutChangeEvent) => {
    const { width } = event.nativeEvent.layout;
    setColumns((current) =>
      width > current[column] ? { ...current, [column]: width } : current,
    );
  };
  const fill =
    tone === "over" ? v2.overWash : tone === "ok" ? v2.accentWash : v2.sunk;
  const figureVariant = hasLabelTitle ? "titleMedium" : "bodyMedium";

  return (
    <View
      accessible
      accessibilityLabel={[
        [
          eyebrow ?? null,
          title,
          after === undefined
            ? null
            : before === undefined
              ? formatAmount(after, currency)
              : t("budgets.impact.figuresReading", {
                  before: formatAmount(before, currency),
                  after: formatAmount(after, currency),
                }),
          note ?? null,
          separatedNote ?? null,
          countedAs ?? null,
        ]
          .filter((part) => part !== null)
          .join(", "),
        // One reading, as the epic asks: the verdict, then each account.
        ...(accounts.length > 0 && pendingLabel !== undefined
          ? [pendingLabel]
          : []),
        ...accounts.map((account) =>
          account.includedIn === undefined
            ? t("budgets.impact.accountReading", {
                name: account.label,
                before: figure(account.before, account.currency),
                after: figure(account.after, account.currency),
              })
            : `${includedText(account.label, account.includedIn)}.`,
        ),
      ].join(accounts.length > 0 ? ". " : "")}
      style={[styles.block, { backgroundColor: fill }]}
    >
      {eyebrow !== undefined && (
        <Text
          variant="bodySmall"
          style={{ color: theme.colors.onSurfaceVariant }}
        >
          {eyebrow}
        </Text>
      )}
      <View style={styles.verdict}>
        <MaterialCommunityIcons
          name={TREND_ICONS[tone]}
          size={ICON_SIZE.md}
          color={theme.colors.onSurfaceVariant}
        />
        <Text variant="titleMedium" style={styles.verdictText}>
          {title}
        </Text>
      </View>
      {after !== undefined && (
        <View style={[styles.figures, styles.underVerdict]}>
          {before !== undefined && (
            <>
              <Text
                variant={figureVariant}
                style={[
                  TABULAR_DIGITS,
                  { color: theme.colors.onSurfaceVariant },
                ]}
              >
                {formatAmount(before, currency)}
              </Text>
              <Text
                variant={figureVariant}
                style={{ color: theme.colors.onSurfaceVariant }}
              >
                →
              </Text>
            </>
          )}
          <Text
            variant={figureVariant}
            style={[TABULAR_DIGITS, styles.accountAfter]}
          >
            {formatAmount(after, currency)}
          </Text>
        </View>
      )}
      {note !== undefined && (
        <Text
          variant="bodySmall"
          style={{ color: theme.colors.onSurfaceVariant }}
        >
          {note}
        </Text>
      )}
      {separatedNote !== undefined && (
        <Text
          variant="bodySmall"
          style={{ color: theme.colors.onSurfaceVariant }}
        >
          {separatedNote}
        </Text>
      )}
      {countedAs !== undefined && (
        <Text
          variant="bodySmall"
          style={{ color: theme.colors.onSurfaceVariant }}
        >
          {countedAs}
        </Text>
      )}
      {accounts.length > 0 && (
        <Divider
          testID="impact-divider"
          // The block sits on a tinted fill, where the default line color disappears.
          style={[styles.divider, { backgroundColor: v2.line2 }]}
        />
      )}
      {accounts.length > 0 && pendingLabel !== undefined && (
        <Text
          variant="labelMedium"
          style={{ color: theme.colors.onSurfaceVariant }}
        >
          {pendingLabel}
        </Text>
      )}
      {accounts.map((account) =>
        account.includedIn !== undefined ? (
          <Text key={account.accountId} variant="bodyMedium">
            {includedText(account.label, account.includedIn)}
          </Text>
        ) : (
          <View
            key={`${account.accountId}-${signature}`}
            testID={`impact-account-${account.accountId}`}
            style={styles.accountRow}
          >
            <View style={styles.accountName}>
              <Text variant="bodyMedium">{account.label}</Text>
              {variation(account) !== null && (
                <Text
                  variant="bodySmall"
                  style={[
                    TABULAR_DIGITS,
                    { color: theme.colors.onSurfaceVariant },
                  ]}
                >
                  {variation(account)}
                </Text>
              )}
            </View>
            <View style={styles.accountFigures}>
              <Text
                variant="bodyMedium"
                onLayout={widen("before")}
                style={[
                  TABULAR_DIGITS,
                  styles.accountColumn,
                  { minWidth: columns.before },
                  { color: theme.colors.onSurfaceVariant },
                ]}
              >
                {figure(account.before, account.currency)}
              </Text>
              <Text
                variant="bodyMedium"
                style={{ color: theme.colors.onSurfaceVariant }}
              >
                →
              </Text>
              <Text
                variant="bodyMedium"
                onLayout={widen("after")}
                style={[
                  TABULAR_DIGITS,
                  styles.accountAfter,
                  styles.accountColumn,
                  { minWidth: columns.after },
                  {
                    // Never `undefined`: in a style array it erases the theme's ink, and
                    // the figure falls back to black on the dark fill.
                    color:
                      account.after < 0
                        ? financial.overBudget
                        : theme.colors.onSurface,
                  },
                ]}
              >
                {figure(account.after, account.currency)}
              </Text>
            </View>
          </View>
        ),
      )}
    </View>
  );
}

/** The block for a computed impact: a figure that does not move is not repeated. */
export function impactBlockFor(
  impact: DisponibleImpact,
  title: string,
  note?: string,
): ImpactBlockContent {
  return impact.tone === "neutral"
    ? { title, tone: "neutral", note }
    : {
        title,
        tone: impact.tone,
        before: impact.before,
        after: impact.after,
        note,
      };
}

/**
 * The block of a computed effect: the verdict on the disponible, then, flag on,
 * the account lines. Every announcement reads the same effect.
 */
export function effectBlockFor(
  t: Translate,
  effect: MonthEffect,
  currency: SupportedCurrency,
  kind: TransactionKind,
  note?: string,
): ImpactBlockContent {
  return {
    ...impactBlockFor(effect, impactTitle(t, effect, currency), note),
    accounts: effect.accounts.map((account) => ({
      accountId: account.accountId,
      includedIn: account.includedIn,
      label:
        account.direction === "owe"
          ? t("budgets.impact.owedOn", { name: account.name })
          : account.name,
      before: account.before,
      after: account.after,
      currency: account.currency,
    })),
    pendingLabel: effect.onceChecked
      ? t(
          kind === "income"
            ? "budgets.impact.onceCheckedMasculine"
            : "budgets.impact.onceCheckedFeminine",
        )
      : undefined,
  };
}

interface ImpactConfirmSheetProps {
  isVisible: boolean;
  onDismiss: () => void;
  title: string;
  /** One line break = one paragraph. */
  message?: string;
  impact?: ImpactBlockContent;
  /** One line under the message, e.g. « Tu auras quelques secondes pour annuler. » */
  note?: string;
  currency: SupportedCurrency;
  /** Red primary: the action removes something. */
  isDestructive?: boolean;
  confirmLabel: string;
  onConfirm: () => void;
  /** Why the act cannot be taken right now, when it cannot. */
  confirmDisabled?: boolean;
  isBusy?: boolean;
  /** The failure of the last attempt, shown above the choices. */
  error?: string | null;
  /** Shown instead of the body while what it states is still being read. */
  isLoading?: boolean;
  loadingLabel?: string;
  /** A milder choice beside the confirmation, e.g. « Archiver plutôt ». */
  secondaryLabel?: string;
  onSecondary?: () => void;
}

/**
 * The one confirmation of a money action: a question, what it touches, what it
 * does to the disponible, then the choices — `ImpactConfirmSheet.swift`.
 * Postponing, deleting a prévision or a month all ask through it. It never
 * closes itself: the caller owns what happens once the act succeeds.
 */
export function ImpactConfirmSheet({
  isVisible,
  onDismiss,
  title,
  message,
  impact,
  note,
  currency,
  isDestructive = false,
  confirmLabel,
  onConfirm,
  confirmDisabled = false,
  isBusy = false,
  error = null,
  isLoading = false,
  loadingLabel,
  secondaryLabel,
  onSecondary,
}: ImpactConfirmSheetProps) {
  const theme = useTheme();
  const financial = useFinancialColors();
  const { t } = useTranslation();

  return (
    <FormModal
      isVisible={isVisible}
      onDismiss={onDismiss}
      isBusy={isBusy}
      title={title}
      footer={
        <>
          {error !== null && <FieldError visible>{error}</FieldError>}
          <Button
            mode="contained"
            buttonColor={isDestructive ? financial.destructive : undefined}
            onPress={onConfirm}
            disabled={confirmDisabled || isLoading || isBusy}
            loading={isBusy}
          >
            {confirmLabel}
          </Button>
          {secondaryLabel !== undefined && (
            <Button
              mode="outlined"
              onPress={onSecondary}
              disabled={isLoading || isBusy}
            >
              {secondaryLabel}
            </Button>
          )}
          <Button onPress={onDismiss} disabled={isBusy}>
            {t("common.cancel")}
          </Button>
        </>
      }
    >
      {isLoading ? (
        <Text
          variant="bodyMedium"
          style={{ color: theme.colors.onSurfaceVariant }}
        >
          {loadingLabel}
        </Text>
      ) : (
        <>
          {message?.split("\n").map((paragraph, index) => (
            <Text
              key={index}
              variant="bodyMedium"
              style={[TABULAR_DIGITS, { color: theme.colors.onSurfaceVariant }]}
            >
              {paragraph}
            </Text>
          ))}
          {note !== undefined && (
            <Text
              variant="bodySmall"
              style={{ color: theme.colors.onSurfaceVariant }}
            >
              {note}
            </Text>
          )}
          {impact !== undefined && (
            <ImpactBlock {...impact} currency={currency} />
          )}
        </>
      )}
    </FormModal>
  );
}

type Translate = ReturnType<typeof useTranslation>["t"];

/** « Ton disponible de novembre » / « Ton disponible d'avril »: the block's caption when it names the month. */
export function availableOfTitle(t: Translate, monthName: string): string {
  return t(
    elidesMonth(monthName)
      ? "budgets.impact.availableOfElided"
      : "budgets.impact.availableOf",
    { month: monthName },
  );
}

/** Explicit « hors budget » note when a movement's primary account is separated (PUL-396). */
export function separatedAccountNote(
  t: Translate,
  accountName: string | undefined,
  kind: TransactionKind,
): string | undefined {
  if (accountName === undefined) return undefined;
  return t(
    kind === "income"
      ? "budgets.impact.separatedNoteIncome"
      : "budgets.impact.separatedNoteOther",
    { name: accountName },
  );
}

/** « Ton disponible baisse de 80 », in the language of the caller. */
export function impactTitle(
  t: Translate,
  impact: DisponibleImpact,
  currency: SupportedCurrency,
): string {
  return t(`budgets.impact.${impact.tone}`, {
    amount: formatAmount(Math.abs(impact.delta), currency),
  });
}

const styles = StyleSheet.create({
  block: {
    gap: SPACING.xs,
    padding: SPACING.md,
    borderRadius: RADIUS.card,
  },
  verdict: { flexDirection: "row", alignItems: "center", gap: SPACING.sm },
  verdictText: { flex: 1 },
  figures: { flexDirection: "row", alignItems: "baseline", gap: SPACING.xs },
  // Lined up under the sentence, past the trend icon.
  underVerdict: { marginStart: ICON_SIZE.md + SPACING.sm },
  divider: { marginVertical: SPACING.xs },
  accountRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: SPACING.sm,
  },
  // Shrinks first: a long name wraps instead of pushing the figures off screen.
  accountName: { flex: 1, flexShrink: 1 },
  accountFigures: {
    flexDirection: "row",
    alignItems: "baseline",
    flexShrink: 0,
    gap: SPACING.xs,
  },
  accountAfter: { fontWeight: "700" },
  accountColumn: { textAlign: "right" },
});
