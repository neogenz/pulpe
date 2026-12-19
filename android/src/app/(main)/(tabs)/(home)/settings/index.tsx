import Constants from "expo-constants";
import { FEATURE_FLAGS } from "pulpe-shared";
import { router } from "expo-router";
import { useState } from "react";
import {
  Linking,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import {
  Appbar,
  Avatar,
  Button,
  Dialog,
  Portal,
  Text,
  useTheme,
} from "react-native-paper";

import { Notice } from "@/core/ui/notice";
import { ScreenAppBar } from "@/core/ui/screen-app-bar";

import { useSessionStore } from "@/core/auth/session-store";
import { useTranslation } from "@/core/i18n/locale-store";
import { useFeatureFlag } from "@/core/observability/feature-flags";
import { captureStoreReviewRequested } from "@/core/observability/product-events";
import { APP_URLS } from "@/core/ui/app-urls";
import { SPACING } from "@/core/ui/theme";
import { usePullToRefresh } from "@/core/ui/pull-to-refresh";
import { useConnections } from "@/features/connections/connections-queries";
import { useTags } from "@/features/tags/tag-queries";
import { useUserProfile } from "@/features/account/account-queries";
import { FeedbackSheet } from "@/features/feedback/components/feedback-sheet";
import { SuggestionSheet } from "@/features/suggestion/components/suggestion-sheet";
import { ProfileSheet } from "@/features/account/components/profile-sheet";
import {
  SettingsRow,
  SettingsSection,
} from "@/features/account/components/settings-section";

const AVATAR_SIZE = 72;

/**
 * Everything about the account rather than about a month: who you are, how the
 * app is locked, what it assumes about your money, and the way out. Mirrors
 * `AccountView` on iOS, section for section.
 */
export default function SettingsScreen() {
  const theme = useTheme();
  const { t } = useTranslation();
  const isNetWorthEnabled = useFeatureFlag(FEATURE_FLAGS.NET_WORTH);
  const profile = useUserProfile();
  const tags = useTags();
  const connections = useConnections();
  const pull = usePullToRefresh(() => profile.refetch());
  const sessionEmail = useSessionStore((state) => state.user?.email);
  const signOut = useSessionStore((state) => state.signOut);
  const [isEditingProfile, setEditingProfile] = useState(false);
  const [isSigningOut, setSigningOut] = useState(false);
  const [isGivingFeedback, setGivingFeedback] = useState(false);
  const [isSuggesting, setSuggesting] = useState(false);
  const [isSuggestionSent, setSuggestionSent] = useState(false);

  // The session knows the email before the profile request lands, so the
  // header is never blank on the way in.
  const email = profile.data?.email ?? sessionEmail ?? "";
  const fullName = [profile.data?.firstName, profile.data?.lastName]
    .filter((part) => part !== undefined && part.length > 0)
    .join(" ");
  const initial = (fullName || email || "?").slice(0, 1).toLocaleUpperCase();
  const version = Constants.expoConfig?.version ?? "";
  const androidRelease =
    Platform.OS === "android" ? Platform.constants.Release : "";

  return (
    <View style={[styles.screen, { backgroundColor: theme.colors.background }]}>
      <ScreenAppBar>
        <Appbar.BackAction
          onPress={() => router.back()}
          accessibilityLabel={t("common.back")}
        />
        <Appbar.Content title={t("settings.account.title")} />
      </ScreenAppBar>

      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl {...pull} />}
      >
        <View style={styles.profile}>
          {/* Decorative: the name and email right below carry the identity. */}
          <Avatar.Text
            size={AVATAR_SIZE}
            label={initial}
            accessibilityElementsHidden
            importantForAccessibility="no"
          />
          {fullName.length > 0 && <Text variant="titleMedium">{fullName}</Text>}
          <Text
            variant="bodyMedium"
            style={{ color: theme.colors.onSurfaceVariant }}
          >
            {email}
          </Text>
          {profile.data !== undefined && (
            <Button
              mode="text"
              icon="pencil-outline"
              onPress={() => setEditingProfile(true)}
            >
              {t("settings.account.editProfile")}
            </Button>
          )}
        </View>

        <SettingsSection title={t("settings.account.sections.application")}>
          <SettingsRow
            icon="shield-lock-outline"
            title={t("settings.account.rows.security.title")}
            description={t("settings.account.rows.security.description")}
            onPress={() => router.push("/settings/security")}
          />
          <SettingsRow
            testID="settings-preferences"
            icon="cog-outline"
            title={t("settings.account.rows.preferences.title")}
            // Préférences holds the default account only with the flag on.
            description={t(
              isNetWorthEnabled
                ? "settings.account.rows.preferences.descriptionWithDefaultAccount"
                : "settings.account.rows.preferences.description",
            )}
            onPress={() => router.push("/settings/preferences")}
          />
          <SettingsRow
            icon="tag-outline"
            title={t("settings.account.rows.tags.title")}
            description={
              tags.data === undefined
                ? t("settings.account.rows.tags.description")
                : t("settings.account.rows.tags.count", {
                    count: tags.data.length,
                  })
            }
            onPress={() => router.push("/settings/tags")}
          />
          <SettingsRow
            icon="link-variant"
            title={t("settings.account.rows.connections.title")}
            description={
              connections.data === undefined
                ? t("settings.account.rows.connections.description")
                : t("settings.account.rows.connections.count", {
                    count: connections.data.length,
                  })
            }
            onPress={() => router.push("/settings/connections")}
          />
        </SettingsSection>

        <SettingsSection title={t("settings.account.sections.support")}>
          <SettingsRow
            testID="settings-suggestion"
            icon="lightbulb-on-outline"
            title={t("settings.account.rows.suggestion.title")}
            description={t("settings.account.rows.suggestion.description")}
            onPress={() => setSuggesting(true)}
          />
          <SettingsRow
            testID="settings-faq"
            icon="help-circle-outline"
            title={t("settings.account.rows.faq.title")}
            description={t("settings.account.rows.faq.description")}
            isExternal
            onPress={() => void Linking.openURL(APP_URLS.support)}
          />
          <SettingsRow
            testID="settings-feedback"
            icon="message-outline"
            title={t("settings.account.rows.feedback.title")}
            description={t("settings.account.rows.feedback.description")}
            onPress={() => setGivingFeedback(true)}
          />
          <SettingsRow
            testID="settings-rate-app"
            icon="star-outline"
            title={t("settings.account.rows.rateApp.title")}
            description={t("settings.account.rows.rateApp.description")}
            isExternal
            onPress={() => {
              captureStoreReviewRequested("settings");
              void Linking.openURL(APP_URLS.playStoreReview);
            }}
          />
          <SettingsRow
            testID="settings-whats-new"
            icon="star-four-points-outline"
            title={t("settings.account.rows.whatsNew.title")}
            description={t("settings.account.rows.whatsNew.description", {
              version,
            })}
            isExternal
            onPress={() => void Linking.openURL(APP_URLS.changelog)}
          />
        </SettingsSection>

        <SettingsSection title={t("settings.account.sections.legal")}>
          <SettingsRow
            icon="file-document-outline"
            title={t("settings.account.rows.terms.title")}
            description={t("settings.account.rows.terms.description")}
            isExternal
            onPress={() => void Linking.openURL(APP_URLS.terms)}
          />
          <SettingsRow
            icon="hand-back-right-outline"
            title={t("settings.account.rows.privacy.title")}
            description={t("settings.account.rows.privacy.description")}
            isExternal
            onPress={() => void Linking.openURL(APP_URLS.privacy)}
          />
        </SettingsSection>

        <Button
          mode="text"
          textColor={theme.colors.error}
          onPress={() => setSigningOut(true)}
        >
          {t("common.signOut")}
        </Button>

        <Text
          variant="labelSmall"
          style={[styles.version, { color: theme.colors.onSurfaceVariant }]}
        >
          {t("settings.account.footer", { version, os: androidRelease })}
        </Text>
      </ScrollView>

      {/* Mounted only while open: it seeds its fields from the profile once. */}
      {isEditingProfile && profile.data !== undefined && (
        <ProfileSheet
          isVisible
          onDismiss={() => setEditingProfile(false)}
          profile={profile.data}
        />
      )}

      {isGivingFeedback && (
        <FeedbackSheet
          onDismiss={() => setGivingFeedback(false)}
          source={{ kind: "settings" }}
        />
      )}

      {isSuggesting && (
        <SuggestionSheet
          onDismiss={() => setSuggesting(false)}
          onSent={() => {
            setSuggesting(false);
            setSuggestionSent(true);
          }}
        />
      )}

      <Notice
        visible={isSuggestionSent}
        onDismiss={() => setSuggestionSent(false)}
      >
        {t("settings.suggestion.sent")}
      </Notice>

      <Portal>
        <Dialog visible={isSigningOut} onDismiss={() => setSigningOut(false)}>
          <Dialog.Title>{t("settings.account.signOut.title")}</Dialog.Title>
          <Dialog.Content>
            <Text variant="bodyMedium">
              {t("settings.account.signOut.description")}
            </Text>
          </Dialog.Content>
          <Dialog.Actions>
            <Button onPress={() => setSigningOut(false)}>
              {t("common.cancel")}
            </Button>
            {/* No navigation here: the root layout sends an unauthenticated
                session back to the login screen on its own. */}
            <Button
              textColor={theme.colors.error}
              onPress={() => void signOut().catch(() => undefined)}
            >
              {t("common.signOut")}
            </Button>
          </Dialog.Actions>
        </Dialog>
      </Portal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: SPACING.md, gap: SPACING.lg, paddingBottom: SPACING.xxl },
  profile: {
    alignItems: "center",
    gap: SPACING.sm,
    paddingVertical: SPACING.md,
  },
  version: { textAlign: "center" },
});
