import { useLinkingURL } from "expo-linking";
import { Redirect, useRouter } from "expo-router";
import { PASSWORD_MIN_LENGTH } from "pulpe-shared";
import {
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { BackHandler, ScrollView, StyleSheet, Text, View } from "react-native";
import { ActivityIndicator, IconButton, useTheme } from "react-native-paper";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
  beginPasswordRecovery,
  parseRecoveryTokens,
} from "@/core/auth/password-recovery";
import { updatePassword } from "@/core/auth/supabase";
import {
  isAcceptablePassword,
  PASSWORD_CRITERIA,
} from "@/core/auth/password-rules";
import { preferSignIn } from "@/core/navigation/landing-preference";
import { endRecoverySession, useSessionStore } from "@/core/auth/session-store";
import { useTranslation } from "@/core/i18n/locale-store";
import { RouteStatusBar } from "@/core/system/route-status-bar";
import { ActionButton } from "@/core/ui/action-button";
import { EntryDisc } from "@/core/ui/entry-disc";
import { EntryError } from "@/core/ui/entry-error";
import { useKeyboardHeight } from "@/core/ui/keyboard-inset";
import { FieldBlock, KeyboardScrollView } from "@/core/ui/keyboard-scroll";
import { useV2Colors } from "@/core/ui/scheme-colors";
import { SheetPageHeader } from "@/core/ui/sheet-page-header";
import { SheetLabel, SheetTextField } from "@/core/ui/sheet-parts";
import { splitTagged, stripTags } from "@/core/ui/tagged-text";
import {
  BRAND_TYPE,
  ICON_SIZE,
  SHEET,
  SPACING,
  TOUCH_BOX,
} from "@/core/ui/theme";

type Phase =
  | { kind: "preparing" }
  | { kind: "dropped" }
  | { kind: "invalid" }
  | { kind: "form" }
  | { kind: "securityError" }
  | { kind: "done" };

/**
 * The reset link, `https://app.pulpe.app/reset-password`, opens here.
 *
 * Deliberately a root route rather than a member of `(auth)`: opening the link
 * establishes a recovery session, which flips the session status to
 * authenticated and would drop a guarded `(auth)` screen out of the navigator
 * mid-flow. Mirrors `ResetPasswordFlowView` on iOS, whose sheet lives above the
 * navigation state for the same reason.
 *
 * The routing decision itself mirrors `DeepLinkHandler` on iOS: defer
 * while the session is still loading, run the flow when signed out, ignore the
 * link when a real session is already open — consuming it would swap the
 * signed-in user out from under them.
 */
export default function ResetPasswordScreen() {
  const theme = useTheme();
  const router = useRouter();
  const url = useLinkingURL();
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();
  const status = useSessionStore((state) => state.status);
  const [phase, setPhase] = useState<Phase>({ kind: "preparing" });

  // The flow authenticates the user on purpose, so `status` stops being a
  // usable signal the moment it starts. Only the arrival state decides, once.
  const hasDecided = useRef(false);
  const isMounted = useRef(true);
  const hasRecoverySession = useRef(false);
  const isLeaving = useRef(false);
  const hasChangedPassword = useRef(false);
  const endingRecovery = useRef<ReturnType<typeof endRecoverySession> | null>(
    null,
  );

  const endRecovery = useCallback(async () => {
    if (!hasRecoverySession.current) return null;

    const ending = (endingRecovery.current ??= endRecoverySession());
    try {
      const { providerError } = await ending;
      hasRecoverySession.current = false;
      return providerError;
    } finally {
      if (endingRecovery.current === ending) endingRecovery.current = null;
    }
  }, []);

  const leave = useCallback(async () => {
    if (isLeaving.current) return;
    isLeaving.current = true;
    try {
      await endRecovery();
      router.replace("/");
    } catch {
      isLeaving.current = false;
      setPhase({ kind: "securityError" });
    }
  }, [endRecovery, router]);

  useEffect(() => {
    const subscription = BackHandler.addEventListener(
      "hardwareBackPress",
      () => {
        void leave();
        return true;
      },
    );
    return () => subscription.remove();
  }, [leave]);

  // Only leaving the page calls the check off. Opening the recovery session
  // changes `status`, and a cancellation tied to it closed that session at once.
  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
    };
  }, []);

  useEffect(() => {
    if (hasDecided.current) return;
    if (status === "loading" || url === null) return;
    hasDecided.current = true;
    const wasSignedIn = status === "authenticated";

    void (async () => {
      if (wasSignedIn) {
        setPhase({ kind: "dropped" });
        return;
      }

      const tokens = parseRecoveryTokens(url);
      if (tokens === null) {
        setPhase({ kind: "invalid" });
        return;
      }

      try {
        await beginPasswordRecovery(tokens);
        hasRecoverySession.current = true;
        if (!isMounted.current || isLeaving.current) {
          await endRecovery();
          return;
        }
        setPhase({ kind: "form" });
      } catch {
        if (isMounted.current && !isLeaving.current) {
          setPhase({ kind: "invalid" });
        }
      }
    })();
  }, [endRecovery, status, url]);

  if (phase.kind === "dropped") return <Redirect href="/" />;

  const complete = async (password: string) => {
    if (hasChangedPassword.current) return;
    await updatePassword(password);
    hasChangedPassword.current = true;
    if (isLeaving.current) return;
    try {
      const providerError = await endRecovery();
      setPhase({ kind: providerError === null ? "done" : "securityError" });
    } catch {
      setPhase({ kind: "securityError" });
    }
  };

  // A link that is no good sends the user back where they can ask for another.
  const requestNewLink = () => {
    preferSignIn();
    router.replace("/forgot-password", { withAnchor: true });
  };

  return (
    <View style={[styles.screen, { backgroundColor: theme.colors.background }]}>
      {/* The page may open over the forest of the entry screens, whose light icons would stay on the paper. */}
      <RouteStatusBar />
      <SheetPageHeader
        title={t("auth.reset.title")}
        closeLabel={t("common.close")}
        onClose={() => void leave()}
      />

      {phase.kind === "form" ? (
        <PasswordForm onSubmit={complete} />
      ) : (
        <ScrollView
          contentContainerStyle={[
            styles.content,
            { paddingBottom: Math.max(insets.bottom, SPACING.md) },
          ]}
        >
          {phase.kind === "preparing" && <PreparingState />}
          {phase.kind === "invalid" && (
            <InvalidState
              onRequest={requestNewLink}
              onLeave={() => void leave()}
            />
          )}
          {phase.kind === "securityError" && (
            <SecurityErrorState onLeave={() => void leave()} />
          )}
          {phase.kind === "done" && <DoneState onLeave={() => void leave()} />}
        </ScrollView>
      )}
    </View>
  );
}

/** The disc, the title and the sentence the states of this screen share; its actions follow. */
function StateLayout({
  disc,
  title,
  body,
  children,
}: {
  disc: ReactNode;
  title: string;
  body?: string;
  children?: ReactNode;
}) {
  const theme = useTheme();
  return (
    <View style={styles.state}>
      <View style={styles.stateBody}>
        {disc}
        <Text
          accessibilityRole="header"
          style={[
            BRAND_TYPE.noticeTitle,
            styles.centred,
            { color: theme.colors.onSurface },
          ]}
        >
          {title}
        </Text>
        {body !== undefined && (
          <Text
            style={[styles.stateText, { color: theme.colors.onSurfaceVariant }]}
          >
            {body}
          </Text>
        )}
      </View>
      <View style={styles.actions}>{children}</View>
    </View>
  );
}

function SecurityErrorState({ onLeave }: { onLeave: () => void }) {
  const { t } = useTranslation();
  return (
    <StateLayout
      disc={<EntryDisc icon="alert-outline" tone="ochre" size={64} />}
      title={t("auth.reset.securityTitle")}
      body={t("auth.reset.securityBody")}
    >
      <ActionButton onPress={onLeave}>{t("common.backToSignIn")}</ActionButton>
    </StateLayout>
  );
}

function PreparingState() {
  const { t } = useTranslation();
  return (
    <StateLayout
      disc={
        <EntryDisc size={64}>
          <ActivityIndicator accessibilityLabel={t("auth.reset.verifying")} />
        </EntryDisc>
      }
      title={t("auth.reset.verifying")}
    />
  );
}

function InvalidState({
  onRequest,
  onLeave,
}: {
  onRequest: () => void;
  onLeave: () => void;
}) {
  const { t } = useTranslation();
  return (
    <StateLayout
      disc={<EntryDisc icon="link-variant" tone="ochre" size={64} />}
      title={t("auth.reset.invalidTitle")}
      body={t("auth.reset.invalidBody")}
    >
      <ActionButton onPress={onRequest}>
        {t("auth.reset.requestNewLink")}
      </ActionButton>
      <ActionButton variant="text" onPress={onLeave}>
        {t("common.backToSignIn")}
      </ActionButton>
    </StateLayout>
  );
}

function DoneState({ onLeave }: { onLeave: () => void }) {
  const { t } = useTranslation();
  return (
    <StateLayout
      disc={<EntryDisc icon="check" size={64} />}
      title={t("auth.reset.doneTitle")}
      body={t("auth.reset.doneBody")}
    >
      <ActionButton onPress={onLeave}>{t("common.backToSignIn")}</ActionButton>
    </StateLayout>
  );
}

function PasswordForm({
  onSubmit,
}: {
  onSubmit: (password: string) => Promise<void>;
}) {
  const theme = useTheme();
  const v2 = useV2Colors();
  const { t } = useTranslation();
  const keyboardHeight = useKeyboardHeight();
  const insets = useSafeAreaInsets();
  const email = useSessionStore((state) => state.user?.email);
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [isPasswordVisible, setIsPasswordVisible] = useState(false);
  const [hasFailed, setHasFailed] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Said once the second field is as long as the first, not at its first
  // letter: a half-typed confirmation is not a mismatch yet.
  const isMismatch =
    confirmation.length >= password.length &&
    confirmation.length > 0 &&
    confirmation !== password;
  const canSubmit = isAcceptablePassword(password) && confirmation === password;
  const intro = t(
    email === undefined ? "auth.reset.introAnonymous" : "auth.reset.intro",
    { email },
  );

  async function submit() {
    setIsSubmitting(true);
    setHasFailed(false);
    try {
      await onSubmit(password);
    } catch {
      setHasFailed(true);
      setIsSubmitting(false);
    }
  }

  return (
    <>
      <KeyboardScrollView contentContainerStyle={[styles.content, styles.form]}>
        <Text
          accessibilityLabel={stripTags(intro)}
          style={[
            styles.stateText,
            styles.left,
            { color: theme.colors.onSurfaceVariant },
          ]}
        >
          {splitTagged(intro).map((part, index) =>
            part.tag === "b" ? (
              <Text
                key={index}
                style={[styles.strong, { color: theme.colors.onSurface }]}
              >
                {part.text}
              </Text>
            ) : (
              part.text
            ),
          )}{" "}
          {t("auth.reset.reassurance")}
        </Text>

        <FieldBlock>
          <SheetLabel>{t("auth.reset.newPassword")}</SheetLabel>
          <SheetTextField
            testID="reset-password"
            label={t("auth.reset.newPassword")}
            value={password}
            onChangeText={setPassword}
            autoCapitalize="none"
            autoComplete="new-password"
            secureTextEntry={!isPasswordVisible}
            editable={!isSubmitting}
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
              const label = t(
                `onboarding.registration.criteria.${criterion.key}`,
                {
                  count: PASSWORD_MIN_LENGTH,
                },
              );
              const status = t(
                `onboarding.registration.${isMet ? "met" : "missing"}`,
              );
              return (
                <View
                  key={criterion.key}
                  accessible
                  accessibilityLabel={t("onboarding.registration.criterion", {
                    label,
                    status,
                  })}
                  style={styles.criterion}
                >
                  <MaterialCommunityIcons
                    name={isMet ? "check" : "circle-small"}
                    size={ICON_SIZE.sm}
                    color={isMet ? v2.accentInk : v2.ink3}
                  />
                  <Text
                    style={[
                      styles.criterionText,
                      {
                        color: isMet
                          ? v2.accentInk
                          : theme.colors.onSurfaceVariant,
                      },
                    ]}
                  >
                    {label}
                  </Text>
                </View>
              );
            })}
          </View>
        </FieldBlock>

        <FieldBlock>
          <SheetLabel>{t("auth.reset.confirmPassword")}</SheetLabel>
          <SheetTextField
            testID="reset-password-confirm"
            label={t("auth.reset.confirmPassword")}
            value={confirmation}
            onChangeText={setConfirmation}
            autoCapitalize="none"
            autoComplete="new-password"
            secureTextEntry={!isPasswordVisible}
            editable={!isSubmitting}
            isInvalid={isMismatch}
          />
          {isMismatch && <EntryError>{t("auth.reset.mismatch")}</EntryError>}
        </FieldBlock>
      </KeyboardScrollView>

      {/* Pinned, and lifted by the keyboard the window does not shrink for. */}
      <View
        style={[
          styles.submit,
          {
            paddingBottom:
              keyboardHeight > 0
                ? keyboardHeight + insets.bottom + SPACING.sm
                : Math.max(insets.bottom, SPACING.md),
          },
        ]}
      >
        {hasFailed && <EntryError>{t("auth.reset.error")}</EntryError>}
        <ActionButton
          loading={isSubmitting}
          disabled={isSubmitting || !canSubmit}
          onPress={() => void submit()}
          accessibilityLabel={
            isSubmitting ? t("auth.reset.submitting") : undefined
          }
        >
          {t("auth.reset.submit")}
        </ActionButton>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: {
    flexGrow: 1,
    paddingHorizontal: SHEET.gutter,
    paddingTop: SPACING.sm + SPACING.xs,
  },
  state: { flex: 1 },
  stateBody: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: SPACING.md - 2,
    paddingHorizontal: SPACING.sm + SPACING.xs,
  },
  stateText: { fontSize: 16, lineHeight: 23, textAlign: "center" },
  left: { textAlign: "left" },
  centred: { textAlign: "center" },
  strong: { fontWeight: "600" },
  actions: { gap: SPACING.xs },
  form: { gap: SHEET.gap, paddingBottom: SPACING.md },
  eye: { margin: 0 },
  criteria: {
    gap: SPACING.xs,
    paddingHorizontal: SPACING.xs,
    paddingTop: SPACING.xs,
  },
  criterion: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.sm - 2,
  },
  criterionText: { fontSize: 14, lineHeight: 19 },
  submit: {
    gap: SPACING.sm,
    paddingHorizontal: SHEET.gutter,
    paddingTop: SPACING.sm,
  },
});
