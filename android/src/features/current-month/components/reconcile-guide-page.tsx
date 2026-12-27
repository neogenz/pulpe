import {
  ANALYTICS_EVENTS,
  type GuideSource,
  RECONCILE_GUIDE_SAMPLE,
  RECONCILE_GUIDE_SCENES,
  reconcileGuideFigures,
  type ReconcileGuideOutcome,
  type SupportedCurrency,
} from "pulpe-shared";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import { Icon, useTheme } from "react-native-paper";

import type { Translate } from "@/core/i18n/i18n";
import { useTranslation } from "@/core/i18n/locale-store";
import { ActionButton } from "@/core/ui/action-button";
import { captureEvent } from "@/core/observability/analytics-client";
import { Amount } from "@/core/ui/amount";
import { HandTick } from "@/core/ui/hand-marks";
import { useFinancialColors, useV2Colors } from "@/core/ui/scheme-colors";
import {
  Beat,
  SAMPLE_MAX_FONT_SCALE,
  SampleText,
  sceneDuration,
  useReached,
  useStepGuide,
} from "@/core/ui/step-guide";
import {
  ACCESSIBLE_FONT_SCALE,
  ICON_SIZE,
  RADIUS,
  SPACING,
  TOUCH_TARGET,
} from "@/core/ui/theme";

import { markReconcileGuideSeen } from "../reconcile-guide-gate";
import { plain } from "../reconciliation";
import {
  GUIDE_BEATS,
  guideAction,
  guideFigures,
  type GuideScene,
} from "../reconcile-guide";

/** A row's ring and tick, a little smaller for the sample. */
const POINT_SIZE = 20;

interface ReconcileGuideOptions {
  /** `null` while the guide is not showing. */
  source: GuideSource | null;
  /** The budget's currency, for the sample figures. */
  currency: SupportedCurrency;
  /** Fires once per opening, whatever the exit; the parent then leaves the page. */
  onFinish: (outcome: ReconcileGuideOutcome) => void;
}

/**
 * The guide is a page of the comparison sheet, not a second dialog: the sheet
 * keeps its own frame and swaps its body and footer for these. `skip` is every
 * exit but « Comparer maintenant » (« Passer », close, back, scrim).
 */
export function useReconcileGuidePage({
  source,
  currency,
  onFinish,
}: ReconcileGuideOptions) {
  const { t } = useTranslation();
  const ground = useV2Colors().sunk;
  const [index, setIndex] = useState(0);
  const isFinished = useRef(false);

  useEffect(() => {
    if (source === null) return;
    isFinished.current = false;
    captureEvent(ANALYTICS_EVENTS.ACCOUNT_RECONCILIATION_GUIDE_VIEWED, {
      source,
    });
    // Unmounted or closed from outside (the vault locks) with no exit taken:
    // still counts as skipped, once, and the guide does not come back.
    return () => {
      if (isFinished.current) return;
      isFinished.current = true;
      captureEvent(ANALYTICS_EVENTS.ACCOUNT_RECONCILIATION_GUIDE_SKIPPED, {
        source,
      });
      markReconcileGuideSeen();
    };
  }, [source]);

  function finish(outcome: ReconcileGuideOutcome) {
    if (isFinished.current) return;
    isFinished.current = true;
    captureEvent(
      outcome === "completed"
        ? ANALYTICS_EVENTS.ACCOUNT_RECONCILIATION_GUIDE_COMPLETED
        : ANALYTICS_EVENTS.ACCOUNT_RECONCILIATION_GUIDE_SKIPPED,
      { source: source ?? "auto" },
    );
    setIndex(0);
    onFinish(outcome);
  }

  const base = "home.reconcile.guide";
  const frame = useStepGuide({
    step: index,
    onStepChange: setIndex,
    count: RECONCILE_GUIDE_SCENES.length,
    sceneDurationMs: (step) =>
      sceneDuration(GUIDE_BEATS[RECONCILE_GUIDE_SCENES[step]].matched),
    title: (step) => t(`${base}.scenes.${RECONCILE_GUIDE_SCENES[step]}.title`),
    message: (step) => t(`${base}.scenes.${RECONCILE_GUIDE_SCENES[step]}.body`),
    caption: (step) => caption(RECONCILE_GUIDE_SCENES[step], currency, t),
    stepLabel: (step) =>
      t(`${base}.stepOf`, {
        current: step + 1,
        total: RECONCILE_GUIDE_SCENES.length,
      }),
    primaryLabel: (step) =>
      t(`${base}.${guideAction(step) === "next" ? "next" : "start"}`),
    primaryTestID: "reconcile-guide-primary",
    onComplete: () => finish("completed"),
    // « Passer » on every scene, in the header like web and iOS.
    exit: (
      <ActionButton
        variant="text"
        onPress={() => finish("skipped")}
        contentStyle={styles.buttonContent}
        testID="reconcile-guide-skip"
      >
        {t(`${base}.skip`)}
      </ActionButton>
    ),
    scene: (step) => (
      <Example scene={RECONCILE_GUIDE_SCENES[step]} currency={currency} />
    ),
    sceneBackground: ground,
    isOpen: source !== null,
  });

  if (source === null) return null;
  return {
    step: index,
    skip: () => finish("skipped"),
    skipAction: frame.headerAction,
    body: frame.body,
    footer: frame.footer,
  };
}

/** What TalkBack reads for the drawing, which is hidden otherwise. */
function caption(
  scene: GuideScene,
  currency: SupportedCurrency,
  t: Translate,
): string {
  const { afterEssence, afterRestaurant } = reconcileGuideFigures(
    RECONCILE_GUIDE_SAMPLE,
  );
  return t(`home.reconcile.guide.scenes.${scene}.example`, {
    start: plain(RECONCILE_GUIDE_SAMPLE.start, currency),
    afterEssence: plain(afterEssence, currency),
    afterRestaurant: plain(afterRestaurant, currency),
    essence: plain(RECONCILE_GUIDE_SAMPLE.essence, currency),
    restaurant: plain(RECONCILE_GUIDE_SAMPLE.restaurant, currency),
  });
}

// MARK: Scene

/**
 * The bank and Pulpe side by side with a sign between them, then « Pareil des
 * deux côtés ». Every scene shares this layout; what differs is the rows, the
 * figures and the beat each element enters on.
 */
function Example({
  scene,
  currency,
}: {
  scene: GuideScene;
  currency: SupportedCurrency;
}) {
  const beats = GUIDE_BEATS[scene];
  const v2 = useV2Colors();
  const financial = useFinancialColors();
  const theme = useTheme();
  // Side by side would cut the amounts at a large font.
  const stacks = useWindowDimensions().fontScale >= ACCESSIBLE_FONT_SCALE;
  const isSwapped = useReached(beats.swap);
  const isTicked = useReached(beats.tick);
  const figures = guideFigures(scene, isSwapped);
  // As on the web, « = » comes one beat after the two totals meet.
  const isEqual = useReached(beats.equal);
  const { t } = useTranslation();

  return (
    <>
      <View style={stacks ? styles.stack : styles.pair}>
        <Beat at={0} style={styles.card}>
          <SampleScreen isBank>
            <SampleText
              variant="labelMedium"
              style={{ color: theme.colors.onSurfaceVariant }}
            >
              {t("home.reconcile.guide.sample.onAccounts")}
            </SampleText>
            <Amount
              size="row"
              numberOfLines={1}
              maxFontSizeMultiplier={SAMPLE_MAX_FONT_SCALE}
            >
              {plain(figures.bank, currency)}
            </Amount>
            {scene === "card" && (
              <CardLine beat={beats.swap - 1} currency={currency} />
            )}
          </SampleScreen>
        </Beat>
        <Beat at={2} kind="pop" style={styles.sign}>
          <View
            style={[
              styles.badge,
              { backgroundColor: isEqual ? v2.accentWash : v2.overWash },
            ]}
          >
            <SampleText
              variant="titleMedium"
              style={{ color: isEqual ? v2.accentInk : financial.overBudget }}
            >
              {isEqual ? "=" : "≠"}
            </SampleText>
          </View>
        </Beat>
        <Beat at={1} style={styles.card}>
          <SampleScreen isBank={false}>
            <SampleText
              variant="labelMedium"
              style={{ color: theme.colors.onSurfaceVariant }}
            >
              {t("home.reconcile.guide.sample.checked")}
            </SampleText>
            <Amount
              size="row"
              numberOfLines={1}
              maxFontSizeMultiplier={SAMPLE_MAX_FONT_SCALE}
            >
              {plain(figures.pulpe, currency)}
            </Amount>
            {scene === "gap" && (
              <Beat at={beats.row}>
                <SampleRow
                  name={t("home.reconcile.guide.sample.essence")}
                  amount={plain(RECONCILE_GUIDE_SAMPLE.essence, currency)}
                  isChecked={isTicked}
                />
              </Beat>
            )}
            {scene === "card" && (
              <Beat at={beats.row}>
                <SampleRow
                  name={t("home.reconcile.guide.sample.restaurant")}
                  amount={plain(RECONCILE_GUIDE_SAMPLE.restaurant, currency)}
                  isChecked
                  icon="credit-card-outline"
                />
              </Beat>
            )}
          </SampleScreen>
        </Beat>
      </View>
      <Beat at={beats.matched} style={styles.center}>
        <View style={[styles.matched, { backgroundColor: v2.accentWash }]}>
          <Icon source="check" size={ICON_SIZE.sm} color={v2.accentInk} />
          <SampleText variant="labelLarge" style={{ color: v2.accentInk }}>
            {t("home.reconcile.guide.sample.matched")}
          </SampleText>
        </View>
      </Beat>
    </>
  );
}

/** The card's debt in the bank card, tied to the restaurant pointed on the Pulpe side. */
function CardLine({
  beat,
  currency,
}: {
  beat: number;
  currency: SupportedCurrency;
}) {
  const { t } = useTranslation();
  const v2 = useV2Colors();
  const theme = useTheme();
  return (
    <Beat at={4} style={styles.cardLine}>
      <View style={[styles.rule, { backgroundColor: theme.colors.outline }]} />
      <View style={styles.inline}>
        <Icon
          source="credit-card-outline"
          size={ICON_SIZE.sm}
          color={theme.colors.onSurfaceVariant}
        />
        <SampleText variant="labelMedium" style={styles.shrink}>
          {t("home.reconcile.guide.sample.card")}
        </SampleText>
      </View>
      <Beat at={beat}>
        <View style={[styles.chip, { backgroundColor: v2.overWash }]}>
          <SampleText variant="labelMedium">
            {t("home.reconcile.guide.sample.owe", {
              amount: plain(RECONCILE_GUIDE_SAMPLE.restaurant, currency),
            })}
          </SampleText>
        </View>
        <SampleText
          variant="labelSmall"
          style={{ color: theme.colors.onSurfaceVariant }}
        >
          {t("home.reconcile.guide.sample.notYetOut")}
        </SampleText>
      </Beat>
    </Beat>
  );
}

/** A line of the Pulpe card: its pointing circle and name, the amount under it. */
function SampleRow({
  name,
  amount,
  isChecked,
  icon,
}: {
  name: string;
  amount: string;
  isChecked: boolean;
  icon?: string;
}) {
  const theme = useTheme();
  const v2 = useV2Colors();
  return (
    <View style={styles.cardLine}>
      <View style={[styles.rule, { backgroundColor: theme.colors.outline }]} />
      <View style={styles.inline}>
        {isChecked ? (
          <HandTick size={POINT_SIZE} />
        ) : (
          <View style={[styles.ring, { borderColor: v2.pointRing }]} />
        )}
        <SampleText variant="labelMedium" style={styles.shrink}>
          {name}
        </SampleText>
      </View>
      <View
        style={[styles.chip, { backgroundColor: theme.colors.surfaceVariant }]}
      >
        {icon !== undefined && (
          <Icon
            source={icon}
            size={ICON_SIZE.sm}
            color={theme.colors.onSurface}
          />
        )}
        <SampleText variant="labelMedium" style={styles.digits}>
          {amount}
        </SampleText>
      </View>
    </View>
  );
}

/** A mini app screen: a header naming whose screen it is, then its content. */
function SampleScreen({
  isBank,
  children,
}: {
  isBank: boolean;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  return (
    <View style={[styles.screen, { backgroundColor: theme.colors.surface }]}>
      <View style={styles.screenHeader}>
        {isBank ? (
          <Icon
            source="bank-outline"
            size={ICON_SIZE.sm}
            color={theme.colors.onSurfaceVariant}
          />
        ) : (
          <View
            style={[styles.mark, { backgroundColor: theme.colors.primary }]}
          />
        )}
        <SampleText
          variant="labelLarge"
          numberOfLines={1}
          style={[
            styles.shrink,
            { color: isBank ? theme.colors.onSurface : theme.colors.primary },
          ]}
        >
          {isBank ? t("home.reconcile.guide.sample.bank") : "Pulpe"}
        </SampleText>
      </View>
      <View style={[styles.rule, { backgroundColor: theme.colors.outline }]} />
      <View style={styles.screenBody}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  pair: { flexDirection: "row", alignItems: "stretch", gap: SPACING.sm },
  stack: { gap: SPACING.sm },
  card: { flex: 1 },
  sign: { alignSelf: "center" },
  center: { alignItems: "center" },
  screen: { flex: 1, borderRadius: RADIUS.card, overflow: "hidden" },
  screenHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.xs,
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.xs,
  },
  screenBody: { padding: SPACING.sm, gap: SPACING.xs },
  rule: { height: StyleSheet.hairlineWidth },
  mark: { width: 14, height: 14, borderRadius: RADIUS.xs },

  badge: {
    width: 32,
    height: 32,
    borderRadius: RADIUS.full,
    alignItems: "center",
    justifyContent: "center",
  },
  matched: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.xs,
    borderRadius: RADIUS.full,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs,
  },
  cardLine: { gap: SPACING.xs },
  inline: { flexDirection: "row", alignItems: "center", gap: SPACING.xs },
  shrink: { flexShrink: 1 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: SPACING.xs,
    borderRadius: RADIUS.full,
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.xxs,
  },
  digits: { fontVariant: ["tabular-nums"] },
  ring: {
    width: POINT_SIZE,
    height: POINT_SIZE,
    borderRadius: RADIUS.full,
    borderWidth: 2,
  },
  buttonContent: { minHeight: TOUCH_TARGET },
});
