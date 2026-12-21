import { type ReactNode, useEffect, useState } from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import {
  Gesture,
  GestureDetector,
  GestureHandlerRootView,
} from "react-native-gesture-handler";
import { IconButton, Text, type TextProps, useTheme } from "react-native-paper";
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

import { ActionButton } from "./action-button";
import { StepDots } from "./step-dots";
import {
  ACCESSIBLE_FONT_SCALE,
  BRAND_TYPE,
  RADIUS,
  SPACING,
  TOUCH_BOX,
  TOUCH_TARGET,
} from "./theme";

/** Horizontal pull, in dp, below which a pan is a wobble and not a page turn. */
export const SWIPE_THRESHOLD = 60;

/**
 * The sample texts of an illustration stop growing here: past it, their cards
 * split words and cut amounts, while the title, the sentence and the buttons
 * keep scaling.
 */
export const SAMPLE_MAX_FONT_SCALE = ACCESSIBLE_FONT_SCALE;

/** A sample text of an illustration: it stops scaling at `SAMPLE_MAX_FONT_SCALE`. */
export function SampleText(props: TextProps<never>) {
  return <Text maxFontSizeMultiplier={SAMPLE_MAX_FONT_SCALE} {...props} />;
}

/** Gap between two beats of a scene's animation. */
export const BEAT_MS = 150;
const SETTLE_MS = 800;

/** How long a scene plays when its last element enters on `lastBeat`, the spring included. */
export function sceneDuration(lastBeat: number): number {
  return lastBeat * BEAT_MS + SETTLE_MS;
}

/** A pull to the left turns to the next step, a pull to the right to the previous one; nothing before the first or after the last. */
export function swipeTarget(
  step: number,
  count: number,
  translationX: number,
): number | null {
  if (translationX <= -SWIPE_THRESHOLD)
    return step + 1 < count ? step + 1 : null;
  if (translationX >= SWIPE_THRESHOLD) return step > 0 ? step - 1 : null;
  return null;
}

/** Only once the scene has finished, and never under reduced motion, where the scene is already at its end. */
export function showsReplay(
  sceneHasFinished: boolean,
  isReducedMotion: boolean,
): boolean {
  return sceneHasFinished && !isReducedMotion;
}

const MOVE_MS = 450;
const EASE_OUT = Easing.out(Easing.cubic);

export type BeatKind = "in" | "pop";

/**
 * One thing of a scene, on its beat: `in` grows in from below, `pop` springs
 * in. Reduce Motion starts every beat at its end.
 */
export function Beat({
  at,
  kind = "in",
  style,
  children,
}: {
  at: number;
  kind?: BeatKind;
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
}) {
  const isReduced = useReducedMotion();
  const progress = useSharedValue(isReduced ? 1 : 0);
  useEffect(() => {
    if (isReduced) return;
    progress.value = withDelay(
      at * BEAT_MS,
      kind === "pop"
        ? withSpring(1, { damping: 12 })
        : withTiming(1, { duration: MOVE_MS, easing: EASE_OUT }),
    );
  }, [at, kind, isReduced, progress]);
  // Transforms only: a thing is scale 0 until its beat.
  const animated = useAnimatedStyle(() => ({
    transform: [
      { translateY: SPACING.sm * (1 - progress.value) },
      { scale: progress.value },
    ],
  }));
  return <Animated.View style={[style, animated]}>{children}</Animated.View>;
}

/** Whether the scene has reached `beat`; reduced motion is always past it. */
export function useReached(beat: number): boolean {
  const isReduced = useReducedMotion();
  const [isReached, setReached] = useState(isReduced);
  useEffect(() => {
    if (isReduced) return;
    const timer = setTimeout(() => setReached(true), beat * BEAT_MS);
    return () => clearTimeout(timer);
  }, [beat, isReduced]);
  return isReached;
}

interface StepGuideOptions {
  step: number;
  onStepChange: (step: number) => void;
  count: number;
  /** How long the scene of a step plays, in ms: « Rejouer » waits for its end. */
  sceneDurationMs: (step: number) => number;
  title: (step: number) => string;
  message: (step: number) => string;
  /** What TalkBack reads for the drawing, which is hidden otherwise. */
  caption: (step: number) => string;
  stepLabel: (step: number) => string;
  primaryLabel: (step: number) => string;
  primaryTestID: string;
  onComplete: () => void;
  /** « Passer » or « Plus tard », shown in the header beside « Rejouer ». */
  exit?: ReactNode;
  scene: (step: number) => ReactNode;
  sceneBackground: string;
  /** False for a guide kept mounted while hidden: its scene only starts playing once it opens. */
  isOpen?: boolean;
}

/**
 * The frame of the short animated guides: scene, title and sentence per step,
 * then dots, the primary button and « Retour ». A swipe turns the page,
 * « Rejouer » restarts the scene once it has finished. The scene is rebuilt on
 * each step and each replay, so its animation starts from scratch.
 *
 * Returned in three parts because the guides live in a sheet's slots.
 */
export function useStepGuide({
  step,
  onStepChange,
  count,
  sceneDurationMs,
  title,
  message,
  caption,
  stepLabel,
  primaryLabel,
  primaryTestID,
  onComplete,
  exit,
  scene,
  sceneBackground,
  isOpen = true,
}: StepGuideOptions) {
  const { t } = useTranslation();
  const theme = useTheme();
  const isReduced = useReducedMotion();
  const [replayCount, setReplayCount] = useState(0);
  const sceneKey = `${step}-${replayCount}-${isOpen}`;
  // The scene that has played out, by key: a timer left from an earlier scene can never mark this one finished.
  const [finishedKey, setFinishedKey] = useState<string | null>(null);
  // Coming back to a step remounts its scene: one it had finished plays again, without « Rejouer » meanwhile.
  const [playingKey, setPlayingKey] = useState(sceneKey);
  if (playingKey !== sceneKey) {
    setPlayingKey(sceneKey);
    setFinishedKey(null);
  }
  const sceneHasFinished = finishedKey === sceneKey;

  useEffect(() => {
    if (!isOpen) return;
    const timer = setTimeout(
      () => setFinishedKey(`${step}-${replayCount}-${isOpen}`),
      sceneDurationMs(step),
    );
    return () => clearTimeout(timer);
    // The duration is read once per scene: a new function each render must not restart the timer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, replayCount, isOpen]);

  function move(target: number | null) {
    if (target !== null) onStepChange(target);
  }

  const swipe = Gesture.Pan()
    .activeOffsetX([-20, 20])
    .failOffsetY([-20, 20])
    .runOnJS(true)
    .withTestId("step-guide-swipe")
    .onEnd((event) => move(swipeTarget(step, count, event.translationX)));

  const showsBack = step > 0;
  const hasReplay = showsReplay(sceneHasFinished, isReduced);

  return {
    headerAction:
      hasReplay || exit ? (
        <View style={styles.headerAction}>
          {hasReplay && (
            <IconButton
              icon="replay"
              onPress={() => setReplayCount((count) => count + 1)}
              accessibilityLabel={t("common.replayAnimation")}
              testID="step-guide-replay"
              style={[styles.replay, TOUCH_BOX]}
            />
          )}
          {exit}
        </View>
      ) : undefined,
    body: (
      <GestureHandlerRootView style={styles.root}>
        <GestureDetector gesture={swipe}>
          <View style={styles.page} collapsable={false}>
            <View
              key={sceneKey}
              testID="step-guide-scene"
              style={[styles.scene, { backgroundColor: sceneBackground }]}
              accessible
              accessibilityLabel={caption(step)}
              importantForAccessibility="yes"
            >
              <View
                importantForAccessibility="no-hide-descendants"
                accessibilityElementsHidden
                style={styles.sceneContent}
              >
                {scene(step)}
              </View>
            </View>
            {/* Live: the new step is read out while the focus stays on the primary button. */}
            <View accessibilityLiveRegion="polite" style={styles.text}>
              <Text
                accessibilityRole="header"
                textBreakStrategy="balanced"
                style={[
                  BRAND_TYPE.sheetHeading,
                  { color: theme.colors.onSurface },
                ]}
              >
                {title(step)}
              </Text>
              <Text
                variant="bodyLarge"
                style={{ color: theme.colors.onSurfaceVariant }}
                textBreakStrategy="balanced"
              >
                {message(step)}
              </Text>
            </View>
          </View>
        </GestureDetector>
      </GestureHandlerRootView>
    ),
    footer: (
      <>
        <StepDots count={count} current={step} label={stepLabel(step)} />
        <ActionButton
          onPress={() => (step + 1 < count ? move(step + 1) : onComplete())}
          contentStyle={styles.buttonContent}
          testID={primaryTestID}
        >
          {primaryLabel(step)}
        </ActionButton>
        {/* A spacer on step 1, so the footer keeps its height when « Retour » appears. */}
        {showsBack ? (
          <ActionButton
            variant="text"
            icon="arrow-left"
            onPress={() => move(step - 1)}
            style={styles.back}
            contentStyle={styles.buttonContent}
            testID="step-guide-back"
          >
            {t("common.stepGuideBack")}
          </ActionButton>
        ) : (
          <View style={styles.buttonContent} />
        )}
      </>
    ),
  };
}

const styles = StyleSheet.create({
  root: { gap: SPACING.md },
  page: { gap: SPACING.xl },
  scene: {
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    justifyContent: "center",
  },
  sceneContent: { gap: SPACING.sm },
  text: { gap: SPACING.md },
  headerAction: { flexDirection: "row", alignItems: "center" },
  replay: { margin: 0 },
  buttonContent: { minHeight: TOUCH_TARGET },
  back: { alignSelf: "flex-start" },
});
