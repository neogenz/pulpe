import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { IconButton, useTheme } from "react-native-paper";

import { AUTH_ISSUE_CODES, AuthIssueError } from "@/core/auth/auth-error";
import {
  isAcceptablePassword,
  PASSWORD_CRITERIA,
  PASSWORD_MIN_LENGTH,
} from "@/core/auth/password-rules";
import { signUpWithEmail } from "@/core/auth/sign-up";
import { useTranslation } from "@/core/i18n/locale-store";
import { preferSignIn } from "@/core/navigation/landing-preference";
import { captureSignupFailed } from "@/core/observability/product-events";
import { useFinancialColors, useV2Colors } from "@/core/ui/scheme-colors";
import { SheetLabel, SheetTextField } from "@/core/ui/sheet-parts";
import {
  ICON_SIZE,
  LEGEND_LABEL,
  RADIUS,
  SPACING,
  TOUCH_BOX,
  TOUCH_TARGET,
} from "@/core/ui/theme";

import { LegalConsent } from "../components/legal-consent";
import { StepScaffold } from "../components/step-scaffold";
import {
  captureEmailSignupStarted,
  captureOnboardingAbandoned,
  captureSignupCompleted,
} from "../onboarding-analytics";
import { hasAccount } from "../onboarding-selectors";
import {
  configureEmailUser,
  goToNextStep,
  resetOnboarding,
  setEmail,
  useOnboardingStore,
} from "../onboarding-store";

type Refusal = "exists" | "other" | null;

/**
 * Where the account is created. Everything answered before this point lives in
 * the draft; everything after it needs a session, which is why the flow can
 * neither start here nor skip it.
 */
export function RegistrationStep({ onExit }: { onExit: () => void }) {
  const theme = useTheme();
  const router = useRouter();
  const { t } = useTranslation();
  const email = useOnboardingStore((state) => state.email);
  const firstName = useOnboardingStore((state) => state.firstName);
  const isAlreadyRegistered = useOnboardingStore(hasAccount);
  const [password, setPassword] = useState("");
  const [isPasswordVisible, setIsPasswordVisible] = useState(false);
  const [refusal, setRefusal] = useState<Refusal>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => captureEmailSignupStarted(), []);

  const isEmailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());

  async function submit() {
    // A cold start can land back here on an account that already exists, and
    // signing up again on the same address would fail on a user who is in fact
    // already registered.
    if (isAlreadyRegistered) {
      goToNextStep();
      return;
    }

    setIsSubmitting(true);
    setRefusal(null);
    try {
      await signUpWithEmail(email.trim(), password, firstName);
      captureSignupCompleted("email");
      configureEmailUser();
      goToNextStep();
    } catch (error) {
      captureSignupFailed("email", error);
      setRefusal(
        error instanceof AuthIssueError &&
          error.code === AUTH_ISSUE_CODES.ACCOUNT_EXISTS
          ? "exists"
          : "other",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  function signInInstead() {
    // Sign-in is not mounted while a run is active: the run ends first, and the
    // landing decision opens it. A direct route to it does nothing at all.
    captureOnboardingAbandoned(useOnboardingStore.getState());
    resetOnboarding();
    preferSignIn(email.trim());
    router.replace("/");
  }

  return (
    <StepScaffold
      ctaLabel={t("onboarding.registration.submit")}
      title={t("onboarding.registration.title")}
      subtitle={t("onboarding.registration.subtitle")}
      isCtaEnabled={isEmailValid && isAcceptablePassword(password)}
      isCtaBusy={isSubmitting}
      onContinue={() => void submit()}
      onExit={onExit}
    >
      {refusal !== null && (
        <RefusalBanner
          message={t(
            refusal === "exists"
              ? "onboarding.registration.exists"
              : "onboarding.registration.error",
          )}
          actionLabel={
            refusal === "exists"
              ? t("onboarding.registration.signInInstead")
              : undefined
          }
          onAction={signInInstead}
        />
      )}

      <View style={styles.field}>
        <SheetLabel>{t("onboarding.registration.email")}</SheetLabel>
        <SheetTextField
          label={t("common.email")}
          placeholder={t("common.emailExample")}
          value={email}
          onChangeText={(next) => {
            setEmail(next);
            setRefusal(null);
          }}
          autoCapitalize="none"
          autoComplete="email"
          keyboardType="email-address"
          editable={!isSubmitting}
          leadingIcon="email-outline"
          isInvalid={refusal === "exists"}
          trailing={
            isEmailValid ? (
              <MaterialCommunityIcons
                name="check"
                size={ICON_SIZE.md - 2}
                color={theme.colors.primary}
                importantForAccessibility="no"
              />
            ) : undefined
          }
        />
      </View>

      <View style={styles.field}>
        <SheetLabel>{t("common.password")}</SheetLabel>
        <SheetTextField
          testID="registration-password"
          label={t("common.password")}
          value={password}
          onChangeText={setPassword}
          autoCapitalize="none"
          autoComplete="new-password"
          secureTextEntry={!isPasswordVisible}
          editable={!isSubmitting}
          leadingIcon="lock-outline"
          trailing={
            <IconButton
              icon={isPasswordVisible ? "eye-off-outline" : "eye-outline"}
              size={ICON_SIZE.md - 2}
              iconColor={theme.colors.onSurfaceVariant}
              style={[styles.eye, TOUCH_BOX]}
              onPress={() => setIsPasswordVisible(!isPasswordVisible)}
              accessibilityLabel={
                isPasswordVisible
                  ? t("auth.signIn.hidePassword")
                  : t("auth.signIn.showPassword")
              }
            />
          }
        />

        <View style={styles.criteria}>
          {PASSWORD_CRITERIA.map((criterion) => {
            const isMet = criterion.isMet(password);
            const key = criterion.key;
            const label = t(`onboarding.registration.criteria.${key}`, {
              count: PASSWORD_MIN_LENGTH,
            });
            const status = t(
              `onboarding.registration.${isMet ? "met" : "missing"}`,
            );
            const accessibilityLabel = t("onboarding.registration.criterion", {
              label,
              status,
            });
            return (
              <View key={key} style={styles.criterion}>
                <MaterialCommunityIcons
                  name={isMet ? "check-circle" : "circle-outline"}
                  size={ICON_SIZE.md - 2}
                  color={
                    isMet ? theme.colors.primary : theme.colors.onSurfaceVariant
                  }
                />
                <Text
                  style={[
                    styles.criterionText,
                    { color: theme.colors.onSurfaceVariant },
                  ]}
                  accessibilityLabel={accessibilityLabel}
                >
                  {label}
                </Text>
              </View>
            );
          })}
        </View>
      </View>

      <View style={styles.encrypted}>
        <MaterialCommunityIcons
          name="lock-outline"
          size={ICON_SIZE.xs + 2}
          color={theme.colors.onSurfaceVariant}
          importantForAccessibility="no"
          style={styles.lock}
        />
        <Text
          style={[
            LEGEND_LABEL,
            styles.encryptedText,
            { color: theme.colors.onSurfaceVariant },
          ]}
        >
          {t("onboarding.registration.encrypted")}
        </Text>
      </View>

      <LegalConsent text={t("onboarding.registration.legal")} />
    </StepScaffold>
  );
}

/** What went wrong with the sign-up, in the destructive wash, with the way on when there is one. */
function RefusalBanner({
  message,
  actionLabel,
  onAction,
}: {
  message: string;
  actionLabel?: string;
  onAction: () => void;
}) {
  const theme = useTheme();
  const financial = useFinancialColors();
  const v2 = useV2Colors();

  return (
    <View
      accessibilityLiveRegion="polite"
      style={[
        styles.banner,
        { backgroundColor: financial.destructiveContainer },
      ]}
    >
      <MaterialCommunityIcons
        name="alert-circle-outline"
        size={ICON_SIZE.md - 2}
        color={financial.destructive}
        importantForAccessibility="no"
      />
      <View style={styles.bannerText}>
        <Text style={[styles.bannerMessage, { color: theme.colors.onSurface }]}>
          {message}
        </Text>
        {actionLabel !== undefined && (
          <Pressable
            onPress={onAction}
            android_ripple={{ color: v2.accentWash }}
            accessibilityRole="link"
            style={styles.bannerAction}
          >
            <Text style={[styles.bannerLink, { color: theme.colors.primary }]}>
              {actionLabel}
            </Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: SPACING.xs + SPACING.xxs },
  eye: { margin: 0 },
  criteria: {
    gap: SPACING.sm,
    paddingHorizontal: SPACING.xs,
    paddingTop: SPACING.xs,
  },
  criterion: { flexDirection: "row", alignItems: "center", gap: SPACING.sm },
  criterionText: { fontSize: 14, lineHeight: 19 },
  encrypted: {
    flexDirection: "row",
    gap: SPACING.sm - 2,
    paddingHorizontal: SPACING.xs,
  },
  lock: { marginTop: SPACING.xs - 1 },
  encryptedText: { flex: 1 },
  banner: {
    flexDirection: "row",
    gap: SPACING.sm + SPACING.xs,
    padding: SPACING.md - 3,
    borderRadius: RADIUS.tile,
  },
  bannerText: { flex: 1, gap: SPACING.xs },
  bannerMessage: { fontSize: 15, lineHeight: 21 },
  bannerAction: {
    minHeight: TOUCH_TARGET,
    justifyContent: "center",
    alignSelf: "flex-start",
  },
  bannerLink: { fontSize: 15, lineHeight: 21, fontWeight: "600" },
});
