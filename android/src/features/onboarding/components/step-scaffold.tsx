import type { ReactNode } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { IconButton, useTheme } from "react-native-paper";
import { SafeAreaView } from "react-native-safe-area-context";

import { useTranslation } from "@/core/i18n/locale-store";
import { ActionButton } from "@/core/ui/action-button";
import { hapticCommit } from "@/core/ui/haptics";
import { useKeyboardHeight } from "@/core/ui/keyboard-inset";
import { useV2Colors } from "@/core/ui/scheme-colors";
import {
  BRAND_TYPE,
  RADIUS,
  SCREEN_PADDING,
  SHEET,
  SPACING,
  TOUCH_TARGET,
  TOUCH_SLOP,
} from "@/core/ui/theme";

import {
  isStepInProgressBar,
  progressBarSteps,
  wouldExitOnBack,
} from "../onboarding-selectors";
import {
  goToPreviousStep,
  selectCurrency,
  useOnboardingStore,
} from "../onboarding-store";
import type { OnboardingStep } from "../onboarding-step";
import { CurrencyChip } from "./currency-picker";
import { ProgressDots } from "./progress-dots";

/** The steps that handle money show the currency pill: every one after the income. */
const STEPS_WITH_CURRENCY: ReadonlySet<OnboardingStep> = new Set([
  "income",
  "charges",
  "savings",
  "budgetPreview",
]);

/**
 * The frame every step is drawn in: where the user is, the month so far when
 * the step handles money, what the step asks, and the one control that moves
 * the flow on. Navigation is by button only, with no swipe, so a half-answered
 * step can never be skipped by a stray gesture.
 */
export function StepScaffold({
  children,
  ctaLabel,
  title,
  subtitle,
  hero,
  isCtaEnabled,
  isCtaBusy = false,
  onContinue,
  onExit,
  footer,
}: {
  children: ReactNode;
  ctaLabel?: string;
  title: string;
  /** The one line under the question; a step whose question says it all has none. */
  subtitle?: string;
  /** The top of the month, held above the scroll so it stays in view while typing. */
  hero?: ReactNode;
  isCtaEnabled: boolean;
  isCtaBusy?: boolean;
  onContinue: () => void;
  /** Called instead of stepping back when back would leave the flow. */
  onExit?: () => void;
  footer?: ReactNode;
}) {
  const theme = useTheme();
  const v2 = useV2Colors();
  const { t } = useTranslation();
  const state = useOnboardingStore();
  const keyboardHeight = useKeyboardHeight();

  const step = state.currentStep;
  const bar = progressBarSteps(state);

  function handleBack() {
    if (state.editReturnStep === null && wouldExitOnBack(state)) {
      onExit?.();
      return;
    }
    goToPreviousStep();
  }

  function handleContinue() {
    hapticCommit();
    onContinue();
  }

  return (
    <SafeAreaView
      style={[styles.screen, { backgroundColor: theme.colors.background }]}
    >
      <View style={styles.header}>
        <IconButton
          hitSlop={TOUCH_SLOP}
          icon="arrow-left"
          mode="contained"
          containerColor={theme.colors.surface}
          iconColor={theme.colors.onSurface}
          onPress={handleBack}
          accessibilityLabel={t("onboarding.back")}
          style={[styles.back, { borderColor: v2.line }]}
        />
        <View style={styles.progress}>
          {isStepInProgressBar(state, step) && (
            <ProgressDots total={bar.length} currentIndex={bar.indexOf(step)} />
          )}
        </View>
        {STEPS_WITH_CURRENCY.has(step) && (
          <CurrencyChip selected={state.currency} onSelect={selectCurrency} />
        )}
      </View>

      {hero}

      {/* A plain view, deliberately. Wrapping this in an entering
          `Animated.View` — a step sliding in from the side to say which way the
          flow moved — left it absolutely positioned over the whole safe area,
          so every step drew its title across the back arrow and its last field
          behind the CTA. Moving the animation inside the scroll instead
          collapsed the content height and the steps stopped scrolling at all.
          The frame is worth more than the flourish. */}
      <View style={styles.body}>
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.titles}>
            <Text
              accessibilityRole="header"
              textBreakStrategy="balanced"
              style={[
                BRAND_TYPE.stepQuestion,
                { color: theme.colors.onSurface },
              ]}
            >
              {title}
            </Text>
            {subtitle !== undefined && (
              <Text
                style={[
                  styles.subtitle,
                  { color: theme.colors.onSurfaceVariant },
                ]}
              >
                {subtitle}
              </Text>
            )}
          </View>

          <View style={styles.fields}>{children}</View>
        </ScrollView>
      </View>

      {/* The window does not shrink when the keyboard opens — the app is
          edge-to-edge, so the IME arrives as an inset the layout never sees
          (`keyboard-inset.ts`). Padding the pinned actions by it lifts the CTA
          above the keys, and shortens the scroll above so the field being
          typed in can still be brought into view. */}
      <View
        style={[
          styles.actions,
          { paddingBottom: SCREEN_PADDING + keyboardHeight },
        ]}
      >
        {footer}
        <ActionButton
          disabled={!isCtaEnabled || isCtaBusy}
          loading={isCtaBusy}
          onPress={handleContinue}
        >
          {ctaLabel ?? t("common.continue")}
        </ActionButton>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.sm + SPACING.xs,
    // The disc is 48 to touch and 44 on the boards, with 16 from the edge.
    paddingLeft: SCREEN_PADDING - 2,
    paddingRight: SCREEN_PADDING,
    minHeight: TOUCH_TARGET + SPACING.xs,
  },
  back: {
    width: TOUCH_TARGET,
    height: TOUCH_TARGET,
    margin: 0,
    borderRadius: RADIUS.full,
    borderWidth: StyleSheet.hairlineWidth,
  },
  progress: { flex: 1 },
  body: { flex: 1 },
  content: { flexGrow: 1, paddingTop: SPACING.md, gap: SPACING.lg },
  titles: { gap: SPACING.xs + SPACING.xxs, paddingHorizontal: SPACING.lg },
  subtitle: { fontSize: 16, lineHeight: 22 },
  fields: { gap: SHEET.gap + SPACING.xs, paddingHorizontal: SHEET.gutter },
  actions: {
    paddingHorizontal: SHEET.gutter,
    paddingTop: SPACING.sm,
    gap: SPACING.sm,
  },
});
