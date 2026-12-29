import { QueryClientProvider } from "@tanstack/react-query";
import { useFonts } from "expo-font";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { useEffect, useState } from "react";
import { useColorScheme } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { PaperProvider } from "react-native-paper";

import { observeSessionRejection } from "@/core/auth/session-invalidation";
import { observeSession, useSessionStore } from "@/core/auth/session-store";
import { startSupabaseAutoRefresh } from "@/core/auth/supabase";
import { useTranslation } from "@/core/i18n/locale-store";
import { LocaleSync } from "@/core/i18n/locale-sync";
import { DeepLinkRouter } from "@/core/linking/deep-link-router";
import { useLandingPreference } from "@/core/navigation/landing-preference";
import { openGroups } from "@/core/navigation/route-gates";
import {
  startAnalytics,
  useScreenTracking,
} from "@/core/observability/analytics";
import { captureException } from "@/core/observability/analytics-client";
import { queryClient } from "@/core/query/query-client";
import { ForegroundRefresh } from "@/core/system/foreground-refresh";
import { RouteStatusBar } from "@/core/system/route-status-bar";
import { armPrivacyShield } from "@/core/system/privacy-shield";
import { SystemGateScreen } from "@/core/system/system-gate-screen";
import { WhatsNewSheet } from "@/core/system/whats-new-sheet";
import { PlaceholderScreen } from "@/core/ui/placeholder-screen";
import {
  DISPLAY_FAMILY,
  pulpeDarkTheme,
  pulpeLightTheme,
} from "@/core/ui/theme";
import { armAutoLock } from "@/core/vault/auto-lock";
import { observeVaultKeyRejection } from "@/core/vault/key-invalidation";
import { bootstrapVault, useVaultStore } from "@/core/vault/vault-store";
import {
  reconcileOnboardingWithVault,
  restoreOnboardingDraft,
  useOnboardingStore,
} from "@/features/onboarding/onboarding-store";
import { RecoveryKeyNotice } from "@/ui/recovery-key-notice";

void SplashScreen.preventAutoHideAsync();

function RootLayout() {
  const colorScheme = useColorScheme();
  const { t } = useTranslation();
  const status = useSessionStore((state) => state.status);
  const retrySessionRestore = useSessionStore(
    (state) => state.retrySessionRestore,
  );
  const signOut = useSessionStore((state) => state.signOut);
  const [isRetryingSession, setIsRetryingSession] = useState(false);
  const vaultStatus = useVaultStore((state) => state.status);
  const isOnboarding = useOnboardingStore((state) => state.isFlowActive);
  const hasCompletedOnboarding = useOnboardingStore(
    (state) => state.hasCompletedOnboarding,
  );
  const hasSeenHandoff = useOnboardingStore((state) => state.hasSeenHandoff);
  const prefersSignIn = useLandingPreference((state) => state.prefersSignIn);
  const [areFontsLoaded, fontError] = useFonts({
    [DISPLAY_FAMILY.medium]: require("../../assets/fonts/Poppins-Medium.ttf"),
    [DISPLAY_FAMILY.semiBold]: require("../../assets/fonts/Poppins-SemiBold.ttf"),
    [DISPLAY_FAMILY.bold]: require("../../assets/fonts/Poppins-Bold.ttf"),
    [DISPLAY_FAMILY.extraBold]: require("../../assets/fonts/Poppins-ExtraBold.ttf"),
  });
  const groups = openGroups({
    status,
    vaultStatus,
    isOnboarding,
    hasCompletedOnboarding,
    hasSeenHandoff,
    prefersSignIn,
  });

  useEffect(() => observeSession(), []);
  useEffect(() => startSupabaseAutoRefresh(), []);
  useEffect(() => armPrivacyShield(), []);
  useEffect(() => observeVaultKeyRejection(), []);
  useEffect(() => observeSessionRejection(), []);
  useEffect(() => armAutoLock(), []);
  useEffect(() => startAnalytics(), []);
  useEffect(() => {
    if (status === "error") {
      captureException(new Error("Session restore failed"), {
        phase: "session_restore",
      });
    }
  }, [status]);
  useScreenTracking();
  // Synchronous, and before the first route decision: an unfinished run has to
  // be known by the time the guards below are evaluated.
  useEffect(() => restoreOnboardingDraft(), []);

  // Signing in tells us nothing about the vault — only the server does, and
  // every screen past the gate reads amounts that need it open.
  useEffect(() => {
    if (status !== "authenticated") return;
    void bootstrapVault();
  }, [status]);

  useEffect(() => {
    if (status !== "authenticated" || vaultStatus === "unknown") return;
    reconcileOnboardingWithVault(vaultStatus);
  }, [status, vaultStatus, isOnboarding]);

  // A font that fails to load must not hold the splash forever: the system
  // font is a perfectly usable fallback, a permanently blank screen is not.
  const isReady =
    (areFontsLoaded || fontError !== null) && status !== "loading";

  useEffect(() => {
    if (isReady) void SplashScreen.hideAsync();
  }, [isReady]);

  // Holding the splash rather than rendering a spinner keeps the first frame
  // from showing a signed-out shell to a user who is in fact signed in.
  if (!isReady) return null;

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      {/* Query above Paper, and not the other way round: a Paper `Portal` is
          not a React portal — it re-renders its children under the `Portal.Host`
          that `PaperProvider` mounts, so they see the context of *that* spot in
          the tree, not of where they were written. With Paper on the outside,
          every sheet calling a query hook threw "No QueryClient set". */}
      <QueryClientProvider client={queryClient}>
        <LocaleSync />
        <PaperProvider
          theme={colorScheme === "dark" ? pulpeDarkTheme : pulpeLightTheme}
        >
          <RouteStatusBar />
          {status === "error" ? (
            <PlaceholderScreen
              icon="wifi-off"
              tone="neutral"
              title={t("auth.restore.title")}
              hint={t("auth.restore.hint")}
              action={{
                label: t("common.retry"),
                icon: "refresh",
                loading: isRetryingSession,
                onPress: () => {
                  setIsRetryingSession(true);
                  void retrySessionRestore().finally(() =>
                    setIsRetryingSession(false),
                  );
                },
              }}
              // A session storage that keeps failing to read would otherwise
              // hold the user on this screen for good.
              secondaryAction={{
                label: t("common.backToSignIn"),
                onPress: () => void signOut().catch(() => undefined),
              }}
            />
          ) : (
            <>
              <Stack screenOptions={{ headerShown: false }}>
                {/* First on purpose. When a guard flip empties the stack,
                    react-navigation restarts it on `initialRouteName ??
                    routeNames[0]`, and declared screens come before the
                    discovered ones — so `index`, the one route no guard can
                    remove, is where every flip lands and `landingRoute`
                    decides again. Without it the first open group would
                    become a second, silent decider. */}
                <Stack.Screen name="index" />
                {/* The server vault may temporarily outrank an interrupted run.
                    Which groups are open, and why, lives in `openGroups`. */}
                <Stack.Protected guard={groups.includes("(onboarding)")}>
                  <Stack.Screen name="(onboarding)" />
                </Stack.Protected>
                <Stack.Protected guard={groups.includes("(main)")}>
                  <Stack.Screen name="(main)" />
                </Stack.Protected>
                <Stack.Protected guard={groups.includes("(vault)")}>
                  <Stack.Screen name="(vault)" />
                </Stack.Protected>
                <Stack.Protected guard={groups.includes("(auth)")}>
                  <Stack.Screen name="(auth)" />
                </Stack.Protected>
              </Stack>
              {/* Above the navigator: the key it announces outlives the screen
                  that minted it, which unmounts the moment the vault unlocks. */}
              <RecoveryKeyNotice />
              <ForegroundRefresh />
              {/* Inside the navigator: it navigates, so it needs the router
                  mounted — and it holds a link until the vault opens one. */}
              <DeepLinkRouter />
              <WhatsNewSheet />
              {/* Last, so it covers every route and every dialog above them. */}
              <SystemGateScreen />
            </>
          )}
        </PaperProvider>
      </QueryClientProvider>
    </GestureHandlerRootView>
  );
}

export default RootLayout;

// The last resort: a render error anywhere below would otherwise close the app.
export { RouteErrorBoundary as ErrorBoundary } from "@/core/ui/route-error-boundary";
