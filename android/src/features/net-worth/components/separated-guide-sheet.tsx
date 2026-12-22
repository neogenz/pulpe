import {
  ANALYTICS_EVENTS,
  CURRENCY_METADATA,
  type SupportedCurrency,
} from "pulpe-shared";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { Icon, useTheme } from "react-native-paper";

import { useTranslation } from "@/core/i18n/locale-store";
import { ActionButton } from "@/core/ui/action-button";
import { captureEvent } from "@/core/observability/analytics";
import { Amount } from "@/core/ui/amount";
import { useCardSurface, useV2Colors } from "@/core/ui/scheme-colors";
import { FormModal } from "@/core/ui/sheet";
import { StateChip } from "@/core/ui/state-chip";
import {
  Beat,
  SAMPLE_MAX_FONT_SCALE,
  SampleText,
  sceneDuration,
  useReached,
  useStepGuide,
} from "@/core/ui/step-guide";
import { ICON_SIZE, RADIUS, SPACING, TOUCH_TARGET } from "@/core/ui/theme";

import {
  guideAction,
  SEPARATED_GUIDE_LAST_BEATS,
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
const BASE = "netWorth.separatedGuide";

/**
 * « Séparé du budget » explainer: three scenes on the shared guide frame, each
 * an example above a title and one sentence. « Passer », the back action and
 * the scrim all end it as skipped.
 */
export function SeparatedGuideSheet({
  source,
  currency,
  onFinish,
}: SeparatedGuideSheetProps) {
  const { t } = useTranslation();
  const ground = useV2Colors().sunk;
  const [index, setIndex] = useState(0);
  const isFinished = useRef(false);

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

  const guide = useStepGuide({
    step: index,
    onStepChange: setIndex,
    count: SEPARATED_GUIDE_STEPS.length,
    sceneDurationMs: (step) => sceneDuration(SEPARATED_GUIDE_LAST_BEATS[step]),
    title: (step) => t(`${BASE}.scenes.${SEPARATED_GUIDE_STEPS[step]}.title`),
    message: (step) =>
      t(`${BASE}.scenes.${SEPARATED_GUIDE_STEPS[step]}.body`, {
        rent: figure(SAMPLE.rent),
        share: figure(SAMPLE.share),
      }),
    caption: (step) => sceneLabel(SEPARATED_GUIDE_STEPS[step], figure, t),
    stepLabel: (step) =>
      t(`${BASE}.stepOf`, {
        current: step + 1,
        total: SEPARATED_GUIDE_STEPS.length,
      }),
    primaryLabel: (step) => t(`${BASE}.${guideAction(step)}`),
    primaryTestID: "separated-guide-primary",
    onComplete: () => finish(true),
    exit: (
      <ActionButton
        variant="text"
        onPress={() => finish(false)}
        contentStyle={styles.buttonContent}
        testID="separated-guide-skip"
      >
        {t(`${BASE}.skip`)}
      </ActionButton>
    ),
    scene: (step) => (
      <Scene step={SEPARATED_GUIDE_STEPS[step]} figure={figure} />
    ),
    sceneBackground: ground,
  });

  return (
    <FormModal
      isVisible
      holdsHeight
      onDismiss={() => finish(false)}
      showsCloseButton={false}
      page={index}
      headerAction={guide.headerAction}
      footer={<View style={styles.footer}>{guide.footer}</View>}
    >
      {guide.body}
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

/** A labelled figure card; once its beat is reached it shows `to`, replacing `from` in place. */
function FigureCard({
  label,
  from,
  to,
  beat,
  figure,
  isSeparated = false,
  children,
}: {
  label: string;
  from: number;
  to: number;
  beat: number;
  figure: Figure;
  isSeparated?: boolean;
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const cardSurface = useCardSurface();
  const value = useReached(beat) ? to : from;
  return (
    <View style={[styles.figureCard, cardSurface]}>
      <View style={styles.labels}>
        <SampleText
          variant="bodySmall"
          style={[styles.shrink, { color: theme.colors.onSurfaceVariant }]}
        >
          {label}
        </SampleText>
        {isSeparated && (
          <StateChip tint={theme.colors.primary}>
            {t("netWorth.account.separatedBadge")}
          </StateChip>
        )}
      </View>
      <Amount size="row" maxFontSizeMultiplier={SAMPLE_MAX_FONT_SCALE}>
        {figure(value)}
      </Amount>
      {children}
    </View>
  );
}

function Scene({ step, figure }: { step: SeparatedGuideStep; figure: Figure }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const v2 = useV2Colors();
  const available = t("home.hero.eyebrow");
  const account = t(`${BASE}.sample.account`);

  if (step === "separate") {
    return (
      <>
        <FigureCard
          label={available}
          from={SAMPLE.available}
          to={SAMPLE.available}
          beat={0}
          figure={figure}
        />
        <Beat at={1}>
          <FigureCard
            label={account}
            from={SAMPLE.account}
            to={SAMPLE.account}
            beat={1}
            figure={figure}
            isSeparated
          />
        </Beat>
      </>
    );
  }
  if (step === "spend") {
    return (
      <>
        <FigureCard
          label={available}
          from={SAMPLE.available}
          to={SAMPLE.available}
          beat={0}
          figure={figure}
        >
          <Beat at={6}>
            <SampleText variant="bodyLarge" style={{ color: v2.accentInk }}>
              {t("budgets.impact.neutral")}
            </SampleText>
          </Beat>
        </FigureCard>
        <FigureCard
          label={account}
          from={SAMPLE.account}
          to={FIGURES.accountAfterRent}
          beat={4}
          figure={figure}
          isSeparated
        >
          <Beat at={2}>
            <View
              style={[
                styles.rent,
                { borderTopColor: theme.colors.outlineVariant },
              ]}
            >
              <Icon
                source="home-outline"
                size={ICON_SIZE.sm}
                color={theme.colors.onSurfaceVariant}
              />
              <SampleText variant="bodyLarge" style={styles.shrink}>
                {t(`${BASE}.sample.rent`)}
              </SampleText>
              <SampleText variant="bodyLarge" style={styles.digits}>
                {`−${figure(SAMPLE.rent)}`}
              </SampleText>
            </View>
          </Beat>
        </FigureCard>
      </>
    );
  }
  return (
    <>
      <FigureCard
        label={available}
        from={SAMPLE.available}
        to={FIGURES.availableAfterShare}
        beat={3}
        figure={figure}
      />
      <Beat at={1} style={styles.center}>
        <View style={[styles.pill, { backgroundColor: v2.accentWash }]}>
          <SampleText variant="labelLarge" style={{ color: v2.accentInk }}>
            {`${t(`${BASE}.sample.share`)} ${figure(SAMPLE.share)}`}
          </SampleText>
          <Icon source="arrow-down" size={ICON_SIZE.sm} color={v2.accentInk} />
        </View>
      </Beat>
      <FigureCard
        label={account}
        from={FIGURES.accountAfterRent}
        to={FIGURES.accountAfterShare}
        beat={5}
        figure={figure}
        isSeparated
      />
    </>
  );
}

const styles = StyleSheet.create({
  footer: { gap: SPACING.md },
  figureCard: {
    borderRadius: RADIUS.card,
    padding: SPACING.md,
    gap: SPACING.xs,
  },
  labels: { flexDirection: "row", alignItems: "center", gap: SPACING.sm },
  shrink: { flexShrink: 1 },
  digits: { fontVariant: ["tabular-nums"] },
  rent: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: SPACING.sm,
  },
  center: { alignItems: "center" },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.xs,
    borderRadius: RADIUS.full,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
  },
  buttonContent: { minHeight: TOUCH_TARGET },
});
