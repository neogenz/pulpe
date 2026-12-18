import { ANALYTICS_EVENTS, type SupportedCurrency } from "pulpe-shared";
import { useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { Icon, useTheme } from "react-native-paper";
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from "react-native-reanimated";

import { useTranslation } from "@/core/i18n/locale-store";
import { captureEvent } from "@/core/observability/analytics";
import { Amount } from "@/core/ui/amount";
import { formatSampleCurrency } from "@/core/ui/amount-format";
import { useFinancialColors, useV2Colors } from "@/core/ui/scheme-colors";
import { FormModal } from "@/core/ui/sheet";
import {
  Beat,
  BEAT_MS,
  SAMPLE_MAX_FONT_SCALE,
  SampleText,
  sceneDuration,
  useReached,
  useStepGuide,
} from "@/core/ui/step-guide";
import { ICON_SIZE, RADIUS, SPACING } from "@/core/ui/theme";
import { plain } from "@/features/current-month/reconciliation";

import {
  countAt,
  INTRO_LAST_BEATS,
  INTRO_SAMPLE,
  INTRO_STEPS,
  introTotals,
  primaryAction,
  type IntroAction,
  type IntroSource,
  type IntroStep,
} from "../net-worth-intro";

export type IntroOutcome =
  | { kind: "completed"; action: Exclude<IntroAction, "next"> }
  | { kind: "skipped"; step: number };

interface NetWorthIntroSheetProps {
  source: IntroSource;
  isEmpty: boolean;
  currency: SupportedCurrency;
  /** Fires once per opening; the parent unmounts the sheet. */
  onFinish: (outcome: IntroOutcome) => void;
}

const TOTALS = introTotals(INTRO_SAMPLE);
const MOVE_MS = 600;
const EASE_OUT = Easing.out(Easing.cubic);

/**
 * « Mon patrimoine » explainer: three steps on the shared guide frame, each an
 * animated example above a title and a short text. The close button, the back
 * action and the scrim all end it as skipped.
 */
export function NetWorthIntroSheet({
  source,
  isEmpty,
  currency,
  onFinish,
}: NetWorthIntroSheetProps) {
  const { t } = useTranslation();
  const ground = useV2Colors().sunk;
  const [step, setStep] = useState(0);
  const isFinished = useRef(false);

  useEffect(() => {
    captureEvent(ANALYTICS_EVENTS.NET_WORTH_INTRO_VIEWED, { source });
  }, [source]);

  function finish(outcome: IntroOutcome) {
    if (isFinished.current) return;
    isFinished.current = true;
    if (outcome.kind === "completed") {
      captureEvent(ANALYTICS_EVENTS.NET_WORTH_INTRO_COMPLETED, {
        source,
        action: outcome.action === "add" ? "add_asset" : "close",
      });
    } else {
      captureEvent(ANALYTICS_EVENTS.NET_WORTH_INTRO_SKIPPED, {
        source,
        step: outcome.step,
      });
    }
    onFinish(outcome);
  }

  const guide = useStepGuide({
    step,
    onStepChange: setStep,
    count: INTRO_STEPS.length,
    sceneDurationMs: (index) => sceneDuration(INTRO_LAST_BEATS[index]),
    title: (index) => t(`netWorth.intro.steps.${INTRO_STEPS[index]}.title`),
    message: (index) =>
      t(`netWorth.intro.steps.${INTRO_STEPS[index]}.body`, {
        line: formatSampleCurrency(INTRO_SAMPLE.savingsLine, currency),
      }),
    caption: (index) => sceneLabel(INTRO_STEPS[index], currency, t),
    stepLabel: (index) =>
      t("netWorth.intro.stepOf", {
        current: index + 1,
        total: INTRO_STEPS.length,
      }),
    primaryLabel: (index) =>
      t(`netWorth.intro.actions.${primaryAction(index, isEmpty)}`),
    primaryTestID: "net-worth-intro-primary",
    onComplete: () => {
      const action = primaryAction(step, isEmpty);
      if (action !== "next") finish({ kind: "completed", action });
    },
    scene: (index) => <Scene step={INTRO_STEPS[index]} currency={currency} />,
    sceneBackground: ground,
  });

  return (
    <FormModal
      isVisible
      holdsHeight
      hasBodyHeading
      onDismiss={() => finish({ kind: "skipped", step })}
      page={step}
      headerAction={guide.headerAction}
      footer={<View style={styles.footer}>{guide.footer}</View>}
    >
      {guide.body}
    </FormModal>
  );
}

function sceneLabel(
  step: IntroStep,
  currency: SupportedCurrency,
  t: ReturnType<typeof useTranslation>["t"],
): string {
  const money = (value: number) => formatSampleCurrency(value, currency);
  return t(`netWorth.intro.steps.${step}.scene`, {
    checking: money(TOTALS.checking),
    savings: money(TOTALS.savings),
    car: money(INTRO_SAMPLE.assets[2].value),
    gross: money(TOTALS.gross),
    debt: money(INTRO_SAMPLE.debt),
    net: money(TOTALS.net),
    line: money(INTRO_SAMPLE.savingsLine),
    checkingAfter: money(TOTALS.checkingAfter),
    savingsAfter: money(TOTALS.savingsAfter),
  });
}

function Scene({
  step,
  currency,
}: {
  step: IntroStep;
  currency: SupportedCurrency;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const heading =
    step === "overview"
      ? t("netWorth.intro.sample.everything")
      : step === "netWorth"
        ? t("netWorth.net")
        : t("netWorth.intro.sample.budgetMonth");
  return (
    <>
      <View style={styles.sceneHeader}>
        <SampleText
          variant="labelLarge"
          style={[styles.shrink, { color: theme.colors.onSurfaceVariant }]}
        >
          {heading}
        </SampleText>
        <ExampleChip />
      </View>
      {step === "overview" && <OverviewScene currency={currency} />}
      {step === "netWorth" && <NetWorthScene currency={currency} />}
      {step === "update" && <UpdateScene currency={currency} />}
    </>
  );
}

// MARK: Motion

/**
 * 0 → 1 once, after `delayMs`. Reduce Motion (`useReducedMotion`) starts at 1:
 * everything shows its end state at once, nothing moves.
 */
function useProgress(delayMs: number, spring = false) {
  const isReduced = useReducedMotion();
  const progress = useSharedValue(isReduced ? 1 : 0);
  useEffect(() => {
    if (isReduced) return;
    progress.value = withDelay(
      delayMs,
      spring
        ? withSpring(1, { damping: 12 })
        : withTiming(1, { duration: MOVE_MS, easing: EASE_OUT }),
    );
  }, [delayMs, isReduced, progress, spring]);
  return progress;
}

/** Slides in from an offset; transforms only, so the layout never moves and no opacity dims the text. */
function useSlideIn(
  delayMs: number,
  dx = 0,
  dy: number = SPACING.md,
  tilt = 0,
) {
  const progress = useProgress(delayMs);
  return useAnimatedStyle(() => {
    const rest = 1 - progress.value;
    return {
      transform: [
        { translateX: dx * rest },
        { translateY: dy * rest },
        { rotate: `${tilt * rest}deg` },
      ],
    };
  });
}

/** A number rolling from `from` to `to`, starting after `delayMs`. */
function useCountUp(
  from: number,
  to: number,
  delayMs: number,
  durationMs = 900,
) {
  const isReduced = useReducedMotion();
  const [value, setValue] = useState(isReduced ? to : from);
  useEffect(() => {
    if (isReduced) return;
    let frame = 0;
    let start: number | undefined;
    const tick = (now: number) => {
      start ??= now + delayMs;
      const progress = (now - start) / durationMs;
      setValue(countAt(from, to, progress));
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [from, to, delayMs, durationMs, isReduced]);
  return value;
}

// MARK: Scenes

/** Four scattered things slide into one card, and the total rolls up to their sum. */
function OverviewScene({ currency }: { currency: SupportedCurrency }) {
  const total = useCountUp(0, TOTALS.gross, BEAT_MS * 4);
  return (
    <>
      <Amount maxFontSizeMultiplier={SAMPLE_MAX_FONT_SCALE} size="hero">
        {formatSampleCurrency(total, currency)}
      </Amount>
      {INTRO_SAMPLE.assets.map((line, index) => (
        <ScatteredRow
          key={line.labelKey}
          index={index}
          {...line}
          currency={currency}
        />
      ))}
    </>
  );
}

function ScatteredRow({
  index,
  labelKey,
  icon,
  value,
  currency,
}: (typeof INTRO_SAMPLE.assets)[number] & {
  index: number;
  currency: SupportedCurrency;
}) {
  const { t } = useTranslation();
  const side = index % 2 === 0 ? -1 : 1;
  const style = useSlideIn(
    index * BEAT_MS,
    side * SPACING.xxl,
    (index < 2 ? -1 : 1) * SPACING.xxl,
    side * 8,
  );
  return (
    <Animated.View style={[styles.row, style]}>
      <SampleIcon icon={icon} />
      <SampleText variant="bodyLarge" style={styles.grow} numberOfLines={1}>
        {t(labelKey)}
      </SampleText>
      <Amount maxFontSizeMultiplier={SAMPLE_MAX_FONT_SCALE} size="row">
        {formatSampleCurrency(value, currency)}
      </Amount>
    </Animated.View>
  );
}

/** What I have, what I owe eating into the bar, then the one figure left. */
function NetWorthScene({ currency }: { currency: SupportedCurrency }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const financial = useFinancialColors();
  const have = useSlideIn(0);
  const owe = useSlideIn(BEAT_MS);
  const bar = useProgress(BEAT_MS * 3);
  const debtShare = INTRO_SAMPLE.debt / TOTALS.gross;
  const debtStyle = useAnimatedStyle(() => ({
    width: `${bar.value * debtShare * 100}%`,
  }));
  const pop = useProgress(BEAT_MS * 6, true);
  const popStyle = useAnimatedStyle(() => ({
    transform: [{ scale: 0.85 + 0.15 * pop.value }],
  }));
  const net = useCountUp(TOTALS.gross, TOTALS.net, BEAT_MS * 6);

  return (
    <>
      <Animated.View style={[styles.row, have]}>
        <View style={[styles.dot, { backgroundColor: theme.colors.primary }]} />
        <SampleText variant="bodyLarge" style={styles.grow}>
          {t("netWorth.have")}
        </SampleText>
        <Amount maxFontSizeMultiplier={SAMPLE_MAX_FONT_SCALE} size="row">
          {formatSampleCurrency(TOTALS.gross, currency)}
        </Amount>
      </Animated.View>
      <Animated.View style={[styles.row, owe]}>
        <View style={[styles.dot, { backgroundColor: financial.overBudget }]} />
        <SampleText variant="bodyLarge" style={styles.grow} numberOfLines={1}>
          {t("netWorth.owe")}
          <SampleText style={{ color: theme.colors.onSurfaceVariant }}>
            {` · ${t("netWorth.intro.sample.loan")}`}
          </SampleText>
        </SampleText>
        <Amount
          maxFontSizeMultiplier={SAMPLE_MAX_FONT_SCALE}
          size="row"
          tone="overBudget"
        >
          {`−${formatSampleCurrency(INTRO_SAMPLE.debt, currency)}`}
        </Amount>
      </Animated.View>
      <View style={[styles.bar, { backgroundColor: theme.colors.primary }]}>
        <Animated.View
          style={[
            styles.barDebt,
            { backgroundColor: financial.overBudget },
            debtStyle,
          ]}
        />
      </View>
      <Animated.View
        style={[
          styles.net,
          { backgroundColor: theme.colors.primary },
          popStyle,
        ]}
      >
        <SampleText
          variant="titleSmall"
          style={{ color: theme.colors.onPrimary }}
        >
          {t("netWorth.net")}
        </SampleText>
        <SampleText
          variant="headlineMedium"
          style={[styles.netAmount, { color: theme.colors.onPrimary }]}
        >
          {formatSampleCurrency(net, currency)}
        </SampleText>
      </Animated.View>
    </>
  );
}

/** Beats of the last step, one at a time: the line is pointed, the stem then the fork light up, the signs then the tags appear, and the balances change together. */
const UPDATE_BEATS = {
  check: 4,
  stem: 5,
  fork: 6,
  signs: 8,
  tags: 9,
  balances: 11,
} as const;

/** The savings line is pointed, a wire runs from it to the two accounts of « Mon patrimoine », and their balances change together with what each loses or gains under it. */
function UpdateScene({ currency }: { currency: SupportedCurrency }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const isChecked = useReached(UPDATE_BEATS.check);
  const haveBalancesMoved = useReached(UPDATE_BEATS.balances);
  const isStemLit = useReached(UPDATE_BEATS.stem);
  const isForkLit = useReached(UPDATE_BEATS.fork);
  const line = (isLit: boolean) =>
    isLit ? theme.colors.primary : theme.colors.outlineVariant;

  return (
    <>
      <SavingsLine isChecked={isChecked} currency={currency} />
      <View style={styles.hub}>
        <View style={[styles.stem, { backgroundColor: line(isStemLit) }]} />
        <SampleText
          variant="labelLarge"
          style={[
            styles.hubTitle,
            {
              color: isStemLit
                ? theme.colors.primary
                : theme.colors.onSurfaceVariant,
            },
          ]}
        >
          {t("netWorth.title")}
        </SampleText>
        <SampleText
          variant="labelSmall"
          style={[styles.hubTitle, { color: theme.colors.onSurfaceVariant }]}
        >
          {t(
            haveBalancesMoved
              ? "netWorth.intro.sample.balancesAfter"
              : "netWorth.intro.sample.balancesBefore",
          )}
        </SampleText>
        <View style={styles.fork}>
          <View
            style={[styles.forkBar, { backgroundColor: line(isForkLit) }]}
          />
          <View
            style={[
              styles.forkLeg,
              styles.legLeft,
              { backgroundColor: line(isForkLit) },
            ]}
          />
          <View
            style={[
              styles.forkLeg,
              styles.legRight,
              { backgroundColor: line(isForkLit) },
            ]}
          />
        </View>
      </View>
      <View style={styles.accounts}>
        <AccountCard isGain={false} currency={currency} />
        <AccountCard isGain currency={currency} />
      </View>
    </>
  );
}

function SavingsLine({
  isChecked,
  currency,
}: {
  isChecked: boolean;
  currency: SupportedCurrency;
}) {
  const theme = useTheme();
  const v2 = useV2Colors();
  const { t } = useTranslation();
  return (
    <View
      style={[
        styles.savingsLine,
        {
          backgroundColor: theme.colors.surface,
          borderColor: isChecked
            ? theme.colors.primary
            : theme.colors.outlineVariant,
        },
      ]}
    >
      <View
        style={[
          styles.square,
          {
            borderColor: isChecked ? theme.colors.primary : v2.pointRing,
            backgroundColor: isChecked ? theme.colors.primary : undefined,
          },
        ]}
      >
        {isChecked && (
          <Icon
            source="check"
            size={ICON_SIZE.sm}
            color={theme.colors.onPrimary}
          />
        )}
      </View>
      <View style={styles.grow}>
        <SampleText variant="bodyLarge">
          {t("netWorth.intro.sample.savings")}
        </SampleText>
        <SampleText
          variant="bodySmall"
          style={{
            color: isChecked ? v2.accentInk : theme.colors.onSurfaceVariant,
          }}
        >
          {t(
            isChecked
              ? "budgets.detail.filters.checked"
              : "budgets.detail.filters.unchecked",
          )}
        </SampleText>
      </View>
      <Amount size="row" maxFontSizeMultiplier={SAMPLE_MAX_FONT_SCALE}>
        {formatSampleCurrency(INTRO_SAMPLE.savingsLine, currency)}
      </Amount>
    </View>
  );
}

/** What one account of « Mon patrimoine » loses or gains: its role, its balance, and the move under it. */
function AccountCard({
  isGain,
  currency,
}: {
  isGain: boolean;
  currency: SupportedCurrency;
}) {
  const theme = useTheme();
  const v2 = useV2Colors();
  const { t } = useTranslation();
  const hasSign = useReached(UPDATE_BEATS.signs);
  const hasTag = useReached(UPDATE_BEATS.tags);
  const hasMoved = useReached(UPDATE_BEATS.balances);
  const line = INTRO_SAMPLE.assets[isGain ? 1 : 0];
  const sign = isGain ? "+" : "−";
  const balance = isGain
    ? hasMoved
      ? TOTALS.savingsAfter
      : TOTALS.savings
    : hasMoved
      ? TOTALS.checkingAfter
      : TOTALS.checking;
  return (
    <View style={[styles.account, { backgroundColor: theme.colors.surface }]}>
      <View
        style={[
          styles.badge,
          {
            backgroundColor: hasSign
              ? v2.accentWash
              : theme.colors.surfaceVariant,
          },
        ]}
      >
        <Icon
          source={line.icon}
          size={ICON_SIZE.sm}
          color={hasSign ? v2.accentInk : theme.colors.onSurfaceVariant}
        />
        {hasSign && (
          <Beat
            at={0}
            kind="pop"
            style={[
              styles.sign,
              {
                backgroundColor: isGain
                  ? theme.colors.primary
                  : theme.colors.onSurfaceVariant,
                borderColor: theme.colors.surface,
              },
            ]}
          >
            <SampleText
              variant="labelMedium"
              style={{
                color: isGain ? theme.colors.onPrimary : theme.colors.surface,
              }}
            >
              {sign}
            </SampleText>
          </Beat>
        )}
      </View>
      <SampleText
        variant="labelSmall"
        style={{ color: theme.colors.onSurfaceVariant }}
      >
        {t(isGain ? "netWorth.link.ownLabel" : "netWorth.account.labelSaving")}
      </SampleText>
      <SampleText variant="labelLarge" style={styles.center}>
        {t(line.labelKey)}
      </SampleText>
      <Amount size="row" maxFontSizeMultiplier={SAMPLE_MAX_FONT_SCALE}>
        {formatSampleCurrency(balance, currency)}
      </Amount>
      {hasTag && (
        <Beat
          at={0}
          kind="pop"
          style={[
            styles.tag,
            isGain
              ? { backgroundColor: v2.accentWash }
              : { borderColor: theme.colors.onSurfaceVariant, borderWidth: 1 },
          ]}
        >
          <SampleText
            variant="labelLarge"
            numberOfLines={1}
            style={{ color: isGain ? v2.accentInk : theme.colors.onSurface }}
          >
            {`${sign}${plain(INTRO_SAMPLE.savingsLine, currency)}`}
          </SampleText>
        </Beat>
      )}
    </View>
  );
}

// MARK: Pieces

function SampleIcon({ icon }: { icon: string }) {
  const v2 = useV2Colors();
  return (
    <View style={[styles.icon, { backgroundColor: v2.accentWash }]}>
      <Icon source={icon} size={ICON_SIZE.sm} color={v2.accentInk} />
    </View>
  );
}

function ExampleChip() {
  const { t } = useTranslation();
  const v2 = useV2Colors();
  return (
    <SampleText
      variant="labelMedium"
      style={[
        styles.chip,
        { backgroundColor: v2.accentWash, color: v2.accentInk },
      ]}
    >
      {t("netWorth.intro.example")}
    </SampleText>
  );
}

const styles = StyleSheet.create({
  footer: { gap: SPACING.md },
  sceneHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: SPACING.sm,
  },
  shrink: { flexShrink: 1 },
  chip: {
    borderRadius: RADIUS.sm,
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.xxs,
    overflow: "hidden",
  },
  row: { flexDirection: "row", alignItems: "center", gap: SPACING.sm },
  grow: { flex: 1 },
  center: { textAlign: "center" },
  icon: {
    width: 36,
    height: 36,
    borderRadius: RADIUS.sm,
    alignItems: "center",
    justifyContent: "center",
  },
  dot: { width: 10, height: 10, borderRadius: RADIUS.full },
  bar: {
    height: 12,
    borderRadius: RADIUS.full,
    overflow: "hidden",
    marginVertical: SPACING.xs,
  },
  barDebt: { position: "absolute", top: 0, bottom: 0, right: 0 },
  net: { borderRadius: RADIUS.card, padding: SPACING.md, alignItems: "center" },
  netAmount: { fontVariant: ["tabular-nums"], fontWeight: "800" },
  savingsLine: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.md,
    borderWidth: 2,
    borderRadius: RADIUS.card,
    padding: SPACING.md,
  },
  square: {
    width: 24,
    height: 24,
    borderWidth: 2,
    borderRadius: RADIUS.xs,
    alignItems: "center",
    justifyContent: "center",
  },
  hub: { alignItems: "center" },
  hubTitle: { textAlign: "center" },
  stem: { width: 2, height: SPACING.lg },
  fork: { alignSelf: "stretch", height: SPACING.xl },
  forkBar: {
    position: "absolute",
    top: 0,
    left: "25%",
    right: "25%",
    height: 2,
  },
  forkLeg: { position: "absolute", top: 0, bottom: 0, width: 2 },
  legLeft: { left: "25%" },
  legRight: { right: "25%" },
  accounts: { flexDirection: "row", gap: SPACING.md, alignItems: "flex-start" },
  account: {
    flex: 1,
    alignItems: "center",
    gap: SPACING.xxs,
    borderRadius: RADIUS.card,
    paddingHorizontal: SPACING.xs,
    paddingVertical: SPACING.md,
  },
  badge: {
    width: 36,
    height: 36,
    borderRadius: RADIUS.sm,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: SPACING.xxs,
  },
  sign: {
    position: "absolute",
    right: -SPACING.sm,
    bottom: -SPACING.xs,
    width: 22,
    height: 22,
    borderRadius: RADIUS.full,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  tag: {
    borderRadius: RADIUS.full,
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.xxs,
  },
});
