import { useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { AppState, BackHandler, StyleSheet, View } from "react-native";

import { useTranslation } from "@/core/i18n/locale-store";
import { SubmissionOverlay } from "@/features/onboarding/components/submission-overlay";
import { ConfirmAlert } from "@/core/ui/confirm-alert";
import { useKeyboardHeight } from "@/core/ui/keyboard-inset";
import { Notice } from "@/core/ui/notice";
import { ACTION_HEIGHT, SCREEN_PADDING, SPACING } from "@/core/ui/theme";
import {
  captureOnboardingAbandoned,
  isRunResumedFromDraft,
  captureOnboardingPaused,
  captureOnboardingResumedFromBackground,
} from "@/features/onboarding/onboarding-analytics";
import { wouldExitOnBack } from "@/features/onboarding/onboarding-selectors";
import {
  goToPreviousStep,
  resetOnboarding,
  useOnboardingStore,
} from "@/features/onboarding/onboarding-store";
import type { OnboardingStep } from "@/features/onboarding/onboarding-step";
import { useSubmissionStore } from "@/features/onboarding/onboarding-submission";
import { BudgetPreviewStep } from "@/features/onboarding/steps/budget-preview-step";
import { ChargesStep } from "@/features/onboarding/steps/charges-step";
import { FirstNameStep } from "@/features/onboarding/steps/first-name-step";
import { IncomeStep } from "@/features/onboarding/steps/income-step";
import { PinSetupStep } from "@/features/onboarding/steps/pin-setup-step";
import { RegistrationStep } from "@/features/onboarding/steps/registration-step";
import { SavingsStep } from "@/features/onboarding/steps/savings-step";
import { WelcomeStep } from "@/features/onboarding/steps/welcome-step";

/**
 * The whole flow on one route.
 *
 * Seven routes would put the step in two places at once — the router and
 * `currentStep` — and the two drift the moment the hardware back button moves
 * one without the other. One route also makes "no swipe back" a property of the
 * screen rather than a navigator option that has to hold on every step.
 */
export default function OnboardingRoute() {
  const router = useRouter();
  const keyboardHeight = useKeyboardHeight();
  const { t } = useTranslation();
  const currentStep = useOnboardingStore((state) => state.currentStep);
  const isSubmitting = useSubmissionStore((state) => state.status !== "idle");
  const [isExitConfirmed, setExitConfirmed] = useState(false);
  // Only the draft restore says the run was left; a fresh signup also mounts
  // this route past welcome while the vault status is still unknown.
  const [isResumeNoticeVisible, setResumeNoticeVisible] = useState(
    isRunResumedFromDraft,
  );

  // The app's own alert rather than `Alert.alert`, which is the platform's own
  // and came out in the platform's colours with shouted button labels.
  const confirmExit = useCallback(() => setExitConfirmed(true), []);

  function leaveFlow() {
    setExitConfirmed(false);
    // Before the reset, which is what wipes the step the run stopped on.
    captureOnboardingAbandoned(useOnboardingStore.getState());
    resetOnboarding();
    // Through the landing decision, never straight to sign-in: a device that
    // has never finished a run belongs back on the pitch, and a run abandoned
    // after a Google signup is authenticated — for which `(auth)` is not even
    // mounted, so the hardcoded route left a blank screen.
    router.replace("/");
  }

  // The hardware back button has to answer the same way the on-screen one
  // does; left to itself it would pop the flow off the stack mid-step.
  useEffect(() => {
    const subscription = BackHandler.addEventListener(
      "hardwareBackPress",
      () => {
        // The creation is under way and cannot be half-undone; the overlay's
        // own buttons are the way out of it.
        if (useSubmissionStore.getState().status !== "idle") return true;

        const state = useOnboardingStore.getState();
        if (state.currentStep === "welcome") return false;
        if (state.editReturnStep === null && wouldExitOnBack(state)) {
          confirmExit();
          return true;
        }
        goToPreviousStep();
        return true;
      },
    );
    return () => subscription.remove();
  }, [confirmExit]);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (next) => {
      const state = useOnboardingStore.getState();
      if (next === "background") {
        captureOnboardingPaused(
          state,
          useSubmissionStore.getState().status !== "idle",
        );
      } else if (next === "active") {
        captureOnboardingResumedFromBackground(state);
      }
    });
    return () => subscription.remove();
  }, []);

  return (
    <>
      <View
        style={styles.step}
        importantForAccessibility={
          isSubmitting ? "no-hide-descendants" : "auto"
        }
        accessibilityElementsHidden={isSubmitting}
      >
        <CurrentStep step={currentStep} onExit={confirmExit} />
      </View>
      {isSubmitting && <SubmissionOverlay />}

      <Notice
        visible={isResumeNoticeVisible}
        onDismiss={() => setResumeNoticeVisible(false)}
        // Above « Continuer », which the first step needs at once. The code step
        // has no such button, and there the lifted notice would cover the pad.
        wrapperStyle={
          currentStep === "pinSetup"
            ? undefined
            : {
                bottom:
                  ACTION_HEIGHT.pill +
                  SCREEN_PADDING +
                  SPACING.sm +
                  keyboardHeight,
              }
        }
      >
        {t("onboarding.resumed")}
      </Notice>

      <ConfirmAlert
        isVisible={isExitConfirmed}
        onDismiss={() => setExitConfirmed(false)}
        title={t("onboarding.exit.title")}
        message={t("onboarding.exit.body")}
        confirmLabel={t("onboarding.exit.leave")}
        onConfirm={leaveFlow}
        isDestructive
      />
    </>
  );
}

const styles = StyleSheet.create({ step: { flex: 1 } });

function CurrentStep({
  step,
  onExit,
}: {
  step: OnboardingStep;
  onExit: () => void;
}) {
  switch (step) {
    case "welcome":
      return <WelcomeStep />;
    case "firstName":
      return <FirstNameStep onExit={onExit} />;
    case "registration":
      return <RegistrationStep onExit={onExit} />;
    case "income":
      return <IncomeStep onExit={onExit} />;
    case "charges":
      return <ChargesStep onExit={onExit} />;
    case "savings":
      return <SavingsStep onExit={onExit} />;
    case "budgetPreview":
      return <BudgetPreviewStep onExit={onExit} />;
    case "pinSetup":
      return <PinSetupStep />;
  }
}
