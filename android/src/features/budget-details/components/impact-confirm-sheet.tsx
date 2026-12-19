import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import type { SupportedCurrency, TransactionKind } from "pulpe-shared";
import { StyleSheet, Text as NativeText, View } from "react-native";
import { Text, useTheme } from "react-native-paper";

import { useTranslation } from "@/core/i18n/locale-store";
import { formatAmount, formatCurrency } from "@/core/ui/amount-format";
import { ConfirmAlert } from "@/core/ui/confirm-alert";
import { useFinancialColors, useV2Colors } from "@/core/ui/scheme-colors";
import { formatEntryDate } from "@/features/net-worth/net-worth-sections";
import {
  BRAND_TYPE,
  ICON_SIZE,
  LEGEND_LABEL,
  RADIUS,
  SPACING,
  TABULAR_DIGITS,
} from "@/core/ui/theme";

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
  tone: ImpactTone;
  before?: number;
  after?: number;
  note?: string;
  /** Explicit « hors budget » explanation when the primary account is separated. */
  separatedNote?: string;
  /** « Une fois pointée : », above the account lines of a change not checked yet. */
  pendingLabel?: string;
  accounts?: ImpactAccountLine[];
}

interface ImpactBlockProps extends ImpactBlockContent {
  currency: SupportedCurrency;
}

/**
 * What an action does to a figure, shown before the user validates —
 * `ImpactBlock.swift`: a caption, the « before » struck through, an arrow, the
 * « after ». A neutral block repeats no figure: its caption says nothing moves.
 */
export function ImpactBlock({
  eyebrow,
  title,
  tone,
  before,
  after,
  note,
  separatedNote,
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
  const accountText = (account: ImpactAccountLine) =>
    account.includedIn === undefined
      ? `${account.label} : ${figure(account.before, account.currency)} → ${figure(account.after, account.currency)}`
      : t("budgets.impact.included", {
          name: account.label,
          date: formatEntryDate(account.includedIn, locale),
        });
  return (
    <View
      accessible
      accessibilityLabel={[
        [
          eyebrow ?? null,
          title,
          before === undefined ? null : formatAmount(before, currency),
          after === undefined ? null : formatAmount(after, currency),
          note ?? null,
          separatedNote ?? null,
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
            : `${accountText(account)}.`,
        ),
      ].join(accounts.length > 0 ? ". " : "")}
      style={[styles.block, { backgroundColor: v2.sunk }]}
    >
      {eyebrow !== undefined && (
        <Text
          variant="bodySmall"
          style={{ color: theme.colors.onSurfaceVariant }}
        >
          {eyebrow}
        </Text>
      )}
      {/* Paper's Text would set its own weight over the 600. */}
      <NativeText
        style={[
          LEGEND_LABEL,
          styles.title,
          { color: theme.colors.onSurfaceVariant },
        ]}
      >
        {title}
      </NativeText>
      {after !== undefined && (
        <View style={styles.figures}>
          {before !== undefined && (
            <>
              <Text
                style={[
                  BRAND_TYPE.impactFigure,
                  TABULAR_DIGITS,
                  styles.before,
                  { color: v2.ink3, textDecorationColor: v2.ink3 },
                ]}
              >
                {formatAmount(before, currency)}
              </Text>
              <MaterialCommunityIcons
                name="arrow-right"
                size={ICON_SIZE.sm + 2}
                color={theme.colors.onSurface}
                importantForAccessibility="no"
                style={styles.arrow}
              />
            </>
          )}
          <Text
            style={[
              BRAND_TYPE.impactFigure,
              TABULAR_DIGITS,
              { color: theme.colors.onSurface },
            ]}
          >
            {formatAmount(after, currency)}
          </Text>
          {before === undefined && (
            <Text
              style={[
                styles.currency,
                { color: theme.colors.onSurfaceVariant },
              ]}
            >
              {currency}
            </Text>
          )}
        </View>
      )}
      {accounts.length > 0 && pendingLabel !== undefined && (
        <Text variant="labelMedium" style={{ color: v2.ink3 }}>
          {pendingLabel}
        </Text>
      )}
      {accounts.map((account) => (
        <Text
          key={account.accountId}
          variant="bodyMedium"
          style={[
            TABULAR_DIGITS,
            { color: account.after < 0 ? financial.overBudget : undefined },
          ]}
        >
          {accountText(account)}
        </Text>
      ))}
      {note !== undefined && (
        <Text style={[LEGEND_LABEL, { color: theme.colors.onSurfaceVariant }]}>
          {note}
        </Text>
      )}
      {separatedNote !== undefined && (
        <Text style={[LEGEND_LABEL, { color: theme.colors.onSurfaceVariant }]}>
          {separatedNote}
        </Text>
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
 * does to the disponible, then the choices — `ImpactConfirmSheet.swift`, drawn
 * as the boards draw it, a centred alert. Postponing, deleting a prévision or a
 * month all ask through it. It never closes itself: the caller owns what
 * happens once the act succeeds.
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
  return (
    <ConfirmAlert
      isVisible={isVisible}
      onDismiss={onDismiss}
      title={title}
      message={isLoading ? loadingLabel : message}
      note={isLoading ? undefined : note}
      isDestructive={isDestructive}
      confirmLabel={confirmLabel}
      onConfirm={onConfirm}
      confirmDisabled={confirmDisabled || isLoading}
      isBusy={isBusy}
      error={error}
      secondaryLabel={secondaryLabel}
      onSecondary={onSecondary}
    >
      {!isLoading && impact !== undefined && (
        <ImpactBlock {...impact} currency={currency} />
      )}
    </ConfirmAlert>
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
    paddingVertical: SPACING.sm + SPACING.xs,
    paddingHorizontal: SPACING.md - 2,
    borderRadius: RADIUS.tile,
  },
  title: { fontWeight: "600" },
  figures: { flexDirection: "row", alignItems: "baseline", gap: SPACING.sm },
  before: { textDecorationLine: "line-through" },
  arrow: { alignSelf: "center" },
  currency: { ...BRAND_TYPE.heroCurrency, fontSize: 13, lineHeight: 18 },
});
