import Constants from "expo-constants";
import { FEATURE_FLAGS } from "pulpe-shared";
import { router, useNavigation } from "expo-router";
import { useState } from "react";
import type { WhatsNewEntry } from "pulpe-shared";
import {
  Linking,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { Appbar, useTheme } from "react-native-paper";

import { Notice } from "@/core/ui/notice";
import { ScreenAppBar } from "@/core/ui/screen-app-bar";

import { useSessionStore } from "@/core/auth/session-store";
import { useTranslation } from "@/core/i18n/locale-store";
import { WhatsNewModal } from "@/core/system/whats-new-sheet";
import { fetchLatestWhatsNew } from "@/core/system/whats-new-store";
import { useFeatureFlag } from "@/core/observability/feature-flags";
import { captureStoreReviewRequested } from "@/core/observability/product-events";
import { ActionButton } from "@/core/ui/action-button";
import { APP_URLS } from "@/core/ui/app-urls";
import { Card } from "@/core/ui/card";
import { ConfirmAlert } from "@/core/ui/confirm-alert";
import { useRipple } from "@/core/ui/ripple";
import { useV2Colors } from "@/core/ui/scheme-colors";
import {
  ACCESSIBLE_FONT_SCALE,
  ACTION_HEIGHT,
  LEGEND_LABEL,
  SCREEN_PADDING,
  SETTINGS_ROW,
  SPACING,
  TOUCH_BOX,
} from "@/core/ui/theme";
import { usePullToRefresh } from "@/core/ui/pull-to-refresh";
import { useConnections } from "@/features/connections/connections-queries";
import { useTags } from "@/features/tags/tag-queries";
import { useUserProfile } from "@/features/account/account-queries";
import { FeedbackSheet } from "@/features/feedback/components/feedback-sheet";
import { SuggestionSheet } from "@/features/suggestion/components/suggestion-sheet";
import { ProfileSheet } from "@/features/account/components/profile-sheet";
import {
  SettingsFootnote,
  SettingsRow,
  SettingsSection,
} from "@/features/account/components/settings-section";

const AVATAR_SIZE = 64;

/**
 * Everything about the account rather than about a month: who you are, how the
 * app is locked, what it assumes about your money, and the way out. Mirrors
 * `AccountView` on iOS, section for section.
 */
export default function SettingsScreen() {
  const theme = useTheme();
  const navigation = useNavigation();
  const v2 = useV2Colors();
  const ripple = useRipple();
  const { locale, t } = useTranslation();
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
  const [latestNote, setLatestNote] = useState<WhatsNewEntry | null>(null);
  const [isLoadingNote, setLoadingNote] = useState(false);

  // Without a note to show (offline, nothing published for Android) the row
  // still leads somewhere: the public changelog.
  async function openWhatsNew() {
    setLoadingNote(true);
    const entry = await fetchLatestWhatsNew(locale);
    setLoadingNote(false);
    // Offline the answer takes seconds: it never opens over another screen.
    if (!navigation.isFocused()) return;
    if (entry === undefined) {
      void Linking.openURL(APP_URLS.changelog);
      return;
    }
    setLatestNote(entry);
  }
  const [isSuggesting, setSuggesting] = useState(false);
  const [isSuggestionSent, setSuggestionSent] = useState(false);

  // The session knows the email before the profile request lands, so the
  // header is never blank on the way in.
  const email = profile.data?.email ?? sessionEmail ?? "";
  const fullName = [profile.data?.firstName, profile.data?.lastName]
    .filter((part) => part !== undefined && part.length > 0)
    .join(" ");
  const initial = (fullName || email || "?").slice(0, 1).toLocaleUpperCase();
  // Very large, the button would leave the name and email a few letters each.
  const stacksEdit = useWindowDimensions().fontScale >= ACCESSIBLE_FONT_SCALE;
  const identityLines = stacksEdit ? undefined : 1;
  const editButton = profile.data !== undefined && (
    <ActionButton
      variant="secondary"
      size="small"
      onPress={() => setEditingProfile(true)}
    >
      {t("settings.account.editProfile")}
    </ActionButton>
  );
  const version = Constants.expoConfig?.version ?? "";
  const androidRelease =
    Platform.OS === "android" ? Platform.constants.Release : "";

  return (
    <View style={[styles.screen, { backgroundColor: theme.colors.background }]}>
      <ScreenAppBar largeTitle={t("settings.account.title")}>
        <Appbar.BackAction
          style={TOUCH_BOX}
          onPress={() => router.back()}
          accessibilityLabel={t("common.back")}
        />
      </ScreenAppBar>

      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl {...pull} />}
      >
        <Card mode="contained">
          <View style={styles.profile}>
            {/* Decorative: the name and email beside it carry the identity. */}
            <View
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
              style={[styles.avatar, { backgroundColor: v2.accentWash }]}
            >
              <Text style={[styles.initial, { color: v2.accentInk }]}>
                {initial}
              </Text>
            </View>
            <View testID="settings-identity" style={styles.identity}>
              {fullName.length > 0 && (
                <Text
                  numberOfLines={identityLines}
                  style={[styles.name, { color: theme.colors.onSurface }]}
                >
                  {fullName}
                </Text>
              )}
              <Text
                numberOfLines={identityLines}
                style={[styles.email, { color: theme.colors.onSurfaceVariant }]}
              >
                {email}
              </Text>
              {stacksEdit && (
                <View testID="settings-edit-room" style={styles.stackedEdit}>
                  {editButton}
                </View>
              )}
            </View>
            {!stacksEdit && editButton}
          </View>
        </Card>

        <SettingsSection title={t("settings.account.sections.application")}>
          <SettingsRow
            isFirst
            icon="lock-outline"
            title={t("settings.account.rows.security.title")}
            description={t("settings.account.rows.security.description")}
            onPress={() => router.push("/settings/security")}
          />
          <SettingsRow
            testID="settings-preferences"
            icon="tune-variant"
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
            isFirst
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
            isDisabled={isLoadingNote}
            onPress={() => void openWhatsNew()}
          />
        </SettingsSection>

        <SettingsSection title={t("settings.account.sections.legal")}>
          <SettingsRow
            isFirst
            icon="file-document-outline"
            title={t("settings.account.rows.terms.title")}
            isExternal
            onPress={() => void Linking.openURL(APP_URLS.terms)}
          />
          <SettingsRow
            icon="shield-check-outline"
            title={t("settings.account.rows.privacy.title")}
            isExternal
            onPress={() => void Linking.openURL(APP_URLS.privacy)}
          />
        </SettingsSection>

        <View style={styles.signOut}>
          <Card mode="contained">
            <Pressable
              accessibilityRole="button"
              onPress={() => setSigningOut(true)}
              android_ripple={ripple}
              style={styles.signOutRow}
            >
              <Text
                style={[styles.signOutLabel, { color: theme.colors.primary }]}
              >
                {t("common.signOut")}
              </Text>
            </Pressable>
          </Card>
          <SettingsFootnote align="center">
            {t("settings.account.footer", { version, os: androidRelease })}
          </SettingsFootnote>
        </View>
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
        confirms
        onDismiss={() => setSuggestionSent(false)}
      >
        {t("settings.suggestion.sent")}
      </Notice>

      {latestNote !== null && (
        <WhatsNewModal
          version={latestNote.version}
          entries={[latestNote]}
          onDismiss={() => setLatestNote(null)}
        />
      )}

      {/* No navigation here: the root layout sends an unauthenticated session
          back to the login screen on its own. */}
      <ConfirmAlert
        isVisible={isSigningOut}
        onDismiss={() => setSigningOut(false)}
        title={t("settings.account.signOut.title")}
        message={t("settings.account.signOut.description")}
        confirmLabel={t("common.signOut")}
        onConfirm={() => void signOut().catch(() => undefined)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: {
    paddingHorizontal: SCREEN_PADDING,
    paddingTop: SPACING.sm,
    gap: SPACING.lg - 2,
    paddingBottom: SPACING.xxl,
  },
  profile: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.md - 2,
    padding: SPACING.md,
  },
  avatar: {
    width: AVATAR_SIZE,
    height: AVATAR_SIZE,
    borderRadius: AVATAR_SIZE / 2,
    alignItems: "center",
    justifyContent: "center",
  },
  initial: { fontSize: 26, lineHeight: 32, fontWeight: "700" },
  identity: { flex: 1, minWidth: 0, gap: SPACING.xxs },
  name: { fontSize: 20, lineHeight: 26, fontWeight: "700" },
  email: LEGEND_LABEL,
  // Kept while the profile loads, so the button does not push the page down.
  stackedEdit: {
    alignItems: "flex-start",
    minHeight: ACTION_HEIGHT.pill,
    marginTop: SPACING.sm,
  },
  signOut: { gap: SPACING.sm },
  signOutRow: {
    minHeight: SETTINGS_ROW.minHeight,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: SPACING.sm + 2,
  },
  signOutLabel: { fontSize: 16, lineHeight: 21, fontWeight: "600" },
});
