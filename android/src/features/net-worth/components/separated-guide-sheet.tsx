import {
  ANALYTICS_EVENTS,
  CURRENCY_METADATA,
  type SupportedCurrency,
} from "pulpe-shared";
import { useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { Text, useTheme } from "react-native-paper";
import { useReducedMotion } from "react-native-reanimated";

import { useTranslation } from "@/core/i18n/locale-store";
import { ActionButton } from "@/core/ui/action-button";
import { captureEvent } from "@/core/observability/analytics";
import { Card } from "@/core/ui/card";
import { FormModal } from "@/core/ui/sheet";
import { StateChip } from "@/core/ui/state-chip";
import { StepDots } from "@/core/ui/step-dots";
import { RADIUS, SPACING, TOUCH_TARGET } from "@/core/ui/theme";

import { countAt } from "../net-worth-intro";
import {
  guideAction,
  SEPARATED_GUIDE_SAMPLE,
  SEPARATED_GUIDE_STEPS,
  separatedGuideFigures,
  type SeparatedGuideSource,
  type SeparatedGuideStep,
} from "../separated-guide";

interface SeparatedGuideSheetProps {
  source: SeparatedGuideSource;
  currency: SupportedCurrency;
  /** Fires once per opening, whatever the exit; the parent then unmounts the sheet. */
  onFinish: () => void;
}

const SAMPLE = SEPARATED_GUIDE_SAMPLE;
const FIGURES = separatedGuideFigures(SAMPLE);
const COUNT_MS = 900;
const BASE = "netWorth.separatedGuide";

/**
 * « Séparé du budget » explainer: three scenes, each an example card above one
 * sentence, the scene's title in the sheet's header. « Passer », the back
 * action and the scrim all end it as skipped.
 */
export function SeparatedGuideSheet({
  source,
  currency,
  onFinish,
}: SeparatedGuideSheetProps) {
  const { t } = useTranslation();
  const theme = useTheme();
  const [index, setIndex] = useState(0);
  const isFinished = useRef(false);
  const step = SEPARATED_GUIDE_STEPS[index];
  const action = guideAction(index);

  useEffect(() => {
    isFinished.current = false;
    captureEvent(ANALYTICS_EVENTS.SEPARATED_ACCOUNT_GUIDE_VIEWED, { source });
    // Unmounted with no exit taken (the vault locks): still skipped, once.
    return () => {
      if (isFinished.current) return;
      isFinished.current = true;
      captureEvent(ANALYTICS_EVENTS.SEPARATED_ACCOUNT_GUIDE_SKIPPED, {
        source,
      });
    };
  }, [source]);

  function finish(isCompleted: boolean) {
    if (isFinished.current) return;
    isFinished.current = true;
    captureEvent(
      isCompleted
        ? ANALYTICS_EVENTS.SEPARATED_ACCOUNT_GUIDE_COMPLETED
        : ANALYTICS_EVENTS.SEPARATED_ACCOUNT_GUIDE_SKIPPED,
      { source },
    );
    onFinish();
  }

  // The sample is not my money: whole numbers, never masked by « Masquer les montants ».
  const figure = (value: number) =>
    new Intl.NumberFormat(CURRENCY_METADATA[currency].numberLocale, {
      maximumFractionDigits: 0,
    }).format(value);

  return (
    <FormModal
      isVisible
      holdsHeight
      title={t(`${BASE}.scenes.${step}.title`)}
      onDismiss={() => finish(false)}
      showsCloseButton={false}
      headerAction={
        <ActionButton
          variant="text"
          onPress={() => finish(false)}
          contentStyle={styles.buttonContent}
          testID="separated-guide-skip"
        >
          {t(`${BASE}.skip`)}
        </ActionButton>
      }
      footer={
        <View style={styles.footer}>
          <StepDots
            count={SEPARATED_GUIDE_STEPS.length}
            current={index}
            label={t(`${BASE}.stepOf`, {
              current: index + 1,
              total: SEPARATED_GUIDE_STEPS.length,
            })}
          />
          <ActionButton
            onPress={() =>
              action === "next" ? setIndex(index + 1) : finish(true)
            }
            contentStyle={styles.buttonContent}
            testID="separated-guide-primary"
          >
            {t(`${BASE}.${action}`)}
          </ActionButton>
        </View>
      }
    >
      {/* Keyed by scene: a new scene mounts fresh and counts again. */}
      <Card
        key={step}
        mode="contained"
        style={styles.scene}
        accessible
        accessibilityLabel={sceneLabel(step, figure, t)}
      >
        <Card.Content style={styles.sceneContent}>
          <Scene step={step} figure={figure} />
        </Card.Content>
      </Card>
      <Text
        variant="bodyLarge"
        style={{ color: theme.colors.onSurfaceVariant }}
      >
        {t(`${BASE}.scenes.${step}.body`, {
          rent: figure(SAMPLE.rent),
          share: figure(SAMPLE.share),
        })}
      </Text>
    </FormModal>
  );
}

type Translate = ReturnType<typeof useTranslation>["t"];
type Figure = (value: number) => string;

/** One sentence per example, for a screen reader. */
function sceneLabel(step: SeparatedGuideStep, figure: Figure, t: Translate) {
  return t(`${BASE}.scenes.${step}.example`, {
    available: figure(SAMPLE.available),
    account: figure(SAMPLE.account),
    rent: figure(SAMPLE.rent),
    share: figure(SAMPLE.share),
    from: figure(SAMPLE.account),
    to: figure(FIGURES.accountAfterRent),
    availableFrom: figure(SAMPLE.available),
    availableTo: figure(FIGURES.availableAfterShare),
    accountFrom: figure(FIGURES.accountAfterRent),
    accountTo: figure(FIGURES.accountAfterShare),
  });
}

/** A number rolling from `from` to `to`; Reduce Motion shows `to` at once. */
function useCountUp(from: number, to: number) {
  const isReduced = useReducedMotion();
  const [value, setValue] = useState(isReduced ? to : from);
  useEffect(() => {
    if (isReduced) return;
    let frame = 0;
    let start: number | undefined;
    const tick = (now: number) => {
      start ??= now;
      const progress = (now - start) / COUNT_MS;
      setValue(countAt(from, to, progress));
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [from, to, isReduced]);
  return value;
}

/** A line of the example: its figure rolls from `from` to `to` when they differ. */
function Line({
  label,
  badge,
  from,
  to,
  figure,
}: {
  label: string;
  badge?: string;
  from: number;
  to: number;
  figure: Figure;
}) {
  const theme = useTheme();
  const value = useCountUp(from, to);
  return (
    <View style={styles.line}>
      <View style={styles.labels}>
        <Text variant="bodyLarge">{label}</Text>
        {badge !== undefined && (
          <StateChip tint={theme.colors.primary}>{badge}</StateChip>
        )}
      </View>
      {from !== to && (
        <Text
          variant="bodyMedium"
          style={[styles.figure, { color: theme.colors.onSurfaceVariant }]}
        >
          {`${figure(from)} →`}
        </Text>
      )}
      <Text variant="titleMedium" style={styles.figure}>
        {figure(value)}
      </Text>
    </View>
  );
}

function Scene({ step, figure }: { step: SeparatedGuideStep; figure: Figure }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const available = t("home.hero.eyebrow");
  const account = t(`${BASE}.sample.account`);
  const badge = t("netWorth.account.separatedBadge");
  const note = (text: string) => (
    <Text
      variant="labelMedium"
      style={{ color: theme.colors.onSurfaceVariant }}
    >
      {text}
    </Text>
  );

  if (step === "separate") {
    return (
      <>
        <Line
          label={available}
          from={SAMPLE.available}
          to={SAMPLE.available}
          figure={figure}
        />
        <Line
          label={account}
          badge={badge}
          from={SAMPLE.account}
          to={SAMPLE.account}
          figure={figure}
        />
      </>
    );
  }
  if (step === "spend") {
    return (
      <>
        <Line
          label={available}
          from={SAMPLE.available}
          to={SAMPLE.available}
          figure={figure}
        />
        {note(t("budgets.impact.neutral"))}
        <Line
          label={account}
          badge={badge}
          from={SAMPLE.account}
          to={FIGURES.accountAfterRent}
          figure={figure}
        />
        {note(`${t(`${BASE}.sample.rent`)} ${figure(SAMPLE.rent)}`)}
      </>
    );
  }
  return (
    <>
      {note(`${t(`${BASE}.sample.share`)} ${figure(SAMPLE.share)}`)}
      <Line
        label={available}
        from={SAMPLE.available}
        to={FIGURES.availableAfterShare}
        figure={figure}
      />
      <Line
        label={account}
        badge={badge}
        from={FIGURES.accountAfterRent}
        to={FIGURES.accountAfterShare}
        figure={figure}
      />
    </>
  );
}

const styles = StyleSheet.create({
  footer: { gap: SPACING.md },
  scene: { borderRadius: RADIUS.md },
  sceneContent: { gap: SPACING.sm },
  line: { flexDirection: "row", alignItems: "center", gap: SPACING.sm },
  labels: { flex: 1, gap: SPACING.xs },
  figure: { fontVariant: ["tabular-nums"] },
  buttonContent: { minHeight: TOUCH_TARGET },
});
