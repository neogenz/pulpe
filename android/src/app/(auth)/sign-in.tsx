import { useIsFocused, useRouter } from "expo-router";
import { useState } from "react";
import { Keyboard, Linking, StyleSheet, Text, View } from "react-native";
import { IconButton, useTheme } from "react-native-paper";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { authLoginSchema } from "pulpe-shared";

import { isInvalidCredentials } from "@/core/auth/auth-error";
import {
  isGoogleSignInAvailable,
  signInWithGoogle,
} from "@/core/auth/google-sign-in";
import { supabase } from "@/core/auth/supabase";
import { useTranslation } from "@/core/i18n/locale-store";
import {
  captureLoginCompleted,
  captureLoginFailed,
} from "@/core/observability/product-events";
import {
  preferPitch,
  useLandingPreference,
} from "@/core/navigation/landing-preference";
import { usePushOnce } from "@/core/navigation/push-once";
import { ActionButton } from "@/core/ui/action-button";
import { APP_URLS } from "@/core/ui/app-urls";
import { DiscControl } from "@/core/ui/disc-control";
import { EntryError } from "@/core/ui/entry-error";
import { EntryForest, EntryLeaf } from "@/core/ui/entry-zone";
import { GoogleMark } from "@/core/ui/google-mark";
import { useKeyboardHeight } from "@/core/ui/keyboard-inset";
import { FieldBlock, KeyboardScrollView } from "@/core/ui/keyboard-scroll";
import { useV2Colors } from "@/core/ui/scheme-colors";
import { SheetLabel, SheetTextField } from "@/core/ui/sheet-parts";
import {
  BRAND_TYPE,
  ENTRY_COLORS,
  ICON_SIZE,
  RADIUS,
  SHEET,
  SPACING,
  TOUCH_BOX,
} from "@/core/ui/theme";

type Pending = "password" | "google" | null;
type Refusal = { field: "password" | "google"; message: string } | null;

/** How far the paper zone rises over the forest, as the boards' `.cz`. */
const ZONE_RISE = 28;

export default function SignInScreen() {
  const theme = useTheme();
  const v2 = useV2Colors();
  const router = useRouter();
  const push = usePushOnce();
  const insets = useSafeAreaInsets();
  const keyboardHeight = useKeyboardHeight();
  const { t } = useTranslation();
  // Set when the sign-up refused an address that already has an account.
  const [email, setEmail] = useState(
    () => useLandingPreference.getState().signInEmail,
  );
  const [password, setPassword] = useState("");
  const [isPasswordVisible, setIsPasswordVisible] = useState(false);
  const [refusal, setRefusal] = useState<Refusal>(null);
  const [pending, setPending] = useState<Pending>(null);
  const [hasTakenFocus, setHasTakenFocus] = useState(false);

  // The shared contract, not a second hand-rolled rule: a password the server
  // would accept must never be refused by the button in front of it.
  const isFormValid = authLoginSchema.safeParse({
    email: email.trim(),
    password,
  }).success;

  async function run(
    action: Exclude<Pending, null>,
    work: () => Promise<unknown>,
  ) {
    const method = action === "google" ? "google" : "email";
    setPending(action);
    setRefusal(null);
    try {
      const result = await work();
      // A cancelled Google chooser resolves to null: not a login.
      if (result !== null) captureLoginCompleted(method);
    } catch (error) {
      captureLoginFailed(method, error);
      setRefusal({
        field: action,
        message: t(
          action === "google"
            ? "auth.signIn.googleError"
            : isInvalidCredentials(error)
              ? "auth.signIn.invalidCredentials"
              : "auth.signIn.error",
        ),
      });
    } finally {
      setPending(null);
    }
  }

  async function submitPassword() {
    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (error) throw error;
  }

  function openForgotPassword() {
    // A field that keeps the caret announces no focus when it is tapped again.
    Keyboard.dismiss();
    setHasTakenFocus(false);
    push("/forgot-password");
  }

  const isBusy = pending !== null;
  // « Mot de passe oublié » opens over this page, with a keyboard of its own
  // that is still up when it closes: only a field of this page folds it.
  const isTyping = useIsFocused() && hasTakenFocus && keyboardHeight > 0;

  return (
    <View style={[styles.screen, { backgroundColor: theme.colors.background }]}>
      <KeyboardScrollView
        contentContainerStyle={styles.content}
        lift={isTyping ? keyboardHeight + insets.bottom : 0}
      >
        <EntryForest
          style={[styles.header, { paddingTop: insets.top + SPACING.sm }]}
        >
          <View style={styles.back}>
            <DiscControl
              tone="forest"
              icon="arrow-left"
              label={t("common.back")}
              onPress={() => {
                preferPitch();
                router.replace("/(onboarding)");
              }}
            />
          </View>
          {/* While typing the header keeps its title alone, or an error under
              the password would push « Se connecter » below the keys. */}
          {!isTyping && <EntryLeaf size={40} />}
          <Text accessibilityRole="header" style={styles.title}>
            {t("auth.signIn.title")}
          </Text>
          {!isTyping && (
            <Text style={styles.subtitle}>{t("auth.signIn.subtitle")}</Text>
          )}
        </EntryForest>

        <View
          style={[
            styles.zone,
            {
              backgroundColor: theme.colors.background,
              paddingBottom: insets.bottom + SPACING.md,
            },
          ]}
        >
          {/* testIDs, here and on the submit below, exist for the Maestro
              journeys: "Mot de passe" matches both this field and its label,
              and a login test that taps the wrong one is worse than no login
              test. */}
          {/* Both blocks end on the button: it stays in sight with the field
              being typed in, and the error between them. */}
          <FieldBlock style={styles.form}>
            <View style={styles.field}>
              <SheetLabel>{t("auth.signIn.email")}</SheetLabel>
              <SheetTextField
                testID="sign-in-email"
                label={t("auth.signIn.email")}
                placeholder={t("common.emailExample")}
                value={email}
                onChangeText={setEmail}
                onFocus={() => setHasTakenFocus(true)}
                autoCapitalize="none"
                autoComplete="email"
                keyboardType="email-address"
                editable={!isBusy}
              />
            </View>

            <FieldBlock style={styles.form}>
              <View style={styles.field}>
                <SheetLabel>{t("common.password")}</SheetLabel>
                <SheetTextField
                  testID="sign-in-password"
                  label={t("common.password")}
                  placeholder={t("auth.signIn.passwordPlaceholder")}
                  value={password}
                  onChangeText={setPassword}
                  onFocus={() => setHasTakenFocus(true)}
                  autoCapitalize="none"
                  autoComplete="current-password"
                  secureTextEntry={!isPasswordVisible}
                  editable={!isBusy}
                  isInvalid={refusal?.field === "password"}
                  trailing={
                    <IconButton
                      icon={
                        isPasswordVisible ? "eye-off-outline" : "eye-outline"
                      }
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
                {refusal?.field === "password" && (
                  <EntryError>{refusal.message}</EntryError>
                )}
                <View style={styles.forgot}>
                  <ActionButton
                    variant="text"
                    size="small"
                    disabled={isBusy}
                    onPress={openForgotPassword}
                  >
                    {t("auth.signIn.forgotPassword")}
                  </ActionButton>
                </View>
              </View>

              <ActionButton
                testID="sign-in-submit"
                loading={pending === "password"}
                disabled={isBusy || !isFormValid}
                onPress={() => void run("password", submitPassword)}
                accessibilityLabel={
                  pending === "password"
                    ? t("auth.signIn.submitting")
                    : t("auth.signIn.submit")
                }
              >
                {t("auth.signIn.submit")}
              </ActionButton>
            </FieldBlock>
          </FieldBlock>

          {isGoogleSignInAvailable && (
            <>
              <View style={styles.or}>
                <View style={[styles.rule, { backgroundColor: v2.line2 }]} />
                <Text style={{ color: theme.colors.onSurfaceVariant }}>
                  {t("common.or")}
                </Text>
                <View style={[styles.rule, { backgroundColor: v2.line2 }]} />
              </View>

              <ActionButton
                style={[
                  styles.google,
                  {
                    backgroundColor: theme.colors.surface,
                    borderColor: v2.line2,
                  },
                ]}
                textColor={theme.colors.onSurface}
                loading={pending === "google"}
                disabled={isBusy}
                icon={() => <GoogleMark />}
                onPress={() => void run("google", signInWithGoogle)}
              >
                {pending === "google"
                  ? t("auth.signIn.googlePending")
                  : t("auth.signIn.google")}
              </ActionButton>
              {refusal?.field === "google" && (
                <EntryError>{refusal.message}</EntryError>
              )}
            </>
          )}

          {/* The way back to the pitch. Without it this screen was a one-way
              door: a device that had already been through the flow could only
              ever sign in again, never create a second account. `replace` both
              ways keeps the two screens a single slot rather than a stack that
              grows on every toggle. */}
          <View style={styles.signUp}>
            <Text
              style={[
                styles.signUpText,
                { color: theme.colors.onSurfaceVariant },
              ]}
            >
              {t("auth.signIn.newUser")}
            </Text>
            <ActionButton
              variant="text"
              size="small"
              disabled={isBusy}
              onPress={() => {
                preferPitch();
                router.replace("/(onboarding)");
              }}
            >
              {t("auth.signIn.createAccount")}
            </ActionButton>
          </View>

          <View style={styles.legal}>
            <Text
              accessibilityRole="link"
              style={[
                styles.legalText,
                styles.legalHit,
                { color: theme.colors.onSurfaceVariant },
              ]}
              onPress={() => void Linking.openURL(APP_URLS.terms)}
            >
              {t("auth.signIn.terms")}
            </Text>
            <Text
              style={[
                styles.legalText,
                { color: theme.colors.onSurfaceVariant },
              ]}
            >
              {t("common.and")}
            </Text>
            <Text
              accessibilityRole="link"
              style={[
                styles.legalText,
                styles.legalHit,
                { color: theme.colors.onSurfaceVariant },
              ]}
              onPress={() => void Linking.openURL(APP_URLS.privacy)}
            >
              {t("auth.signIn.privacy")}
            </Text>
          </View>
        </View>
      </KeyboardScrollView>
      {/* The bar's icons are light: at a large text size the form scrolls the
          forest away and would leave them on the paper. */}
      {isTyping && (
        <View style={[styles.statusStrip, { height: insets.top }]} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { flexGrow: 1 },
  statusStrip: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    backgroundColor: ENTRY_COLORS.top,
  },
  header: {
    paddingHorizontal: SPACING.lg,
    paddingBottom: SPACING.md + ZONE_RISE,
    gap: SPACING.sm,
  },
  // The boards keep the disc 16 from the edge: the header's 24, less 8.
  back: { marginLeft: -SPACING.sm, marginBottom: SPACING.sm },
  title: { ...BRAND_TYPE.signInTitle, color: ENTRY_COLORS.ink },
  subtitle: {
    fontSize: 16,
    lineHeight: 22,
    color: ENTRY_COLORS.soft,
    marginTop: -SPACING.xs,
  },
  zone: {
    flexGrow: 1,
    marginTop: -ZONE_RISE,
    paddingTop: SPACING.lg + 2,
    paddingHorizontal: SHEET.gutter,
    borderTopLeftRadius: RADIUS.zone,
    borderTopRightRadius: RADIUS.zone,
    gap: SHEET.gap - 4,
    elevation: 8,
  },
  form: { gap: SHEET.gap - 4 },
  field: { gap: SPACING.xs + SPACING.xxs },
  eye: { margin: 0 },
  // The text button keeps its own 12 of side padding: pull it back so the label
  // ends where the field does.
  forgot: { alignItems: "flex-end", marginRight: -(SPACING.sm + SPACING.xs) },
  or: { flexDirection: "row", alignItems: "center", gap: SPACING.md - 4 },
  rule: { flex: 1, height: 1 },
  google: { borderWidth: 1 },
  signUp: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "center",
    gap: SPACING.xs,
  },
  signUpText: { fontSize: 15, lineHeight: 20 },
  legal: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    gap: SPACING.xs + 1,
  },
  legalText: { fontSize: 13, lineHeight: 18 },
  // 48 to touch while the row keeps the boards' height: the padding is
  // taken back by the margin.
  legalHit: {
    paddingVertical: 15,
    marginVertical: -15,
    textDecorationLine: "underline",
  },
});
