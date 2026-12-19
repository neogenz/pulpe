import { router } from "expo-router";
import {
  ANALYTICS_EVENTS,
  LOCALE_METADATA,
  SUPPORTED_LOCALES,
  supportedLocaleSchema,
} from "pulpe-shared";
import { useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { Appbar, useTheme } from "react-native-paper";

import {
  setLocale,
  setLocaleWritePending,
  useTranslation,
} from "@/core/i18n/locale-store";
import { languageWriter } from "@/core/i18n/language-writer";
import { captureEvent } from "@/core/observability/analytics";
import { Notice } from "@/core/ui/notice";
import { ScreenAppBar } from "@/core/ui/screen-app-bar";
import { SCREEN_PADDING, SPACING, TOUCH_SLOP } from "@/core/ui/theme";
import { updateUserSettings } from "@/core/user-settings/user-settings-api";
import {
  cacheUserSettings,
  useUserSettings,
} from "@/core/user-settings/user-settings-queries";
import {
  SettingsChoiceRow,
  SettingsSection,
} from "@/features/account/components/settings-section";
import { readRemindersEnabled } from "@/core/notifications/reminder-flags";
import { scheduleMonthlyReminder } from "@/core/notifications/scheduler";

export default function LanguageScreen() {
  const theme = useTheme();
  const settings = useUserSettings();
  const { locale, t } = useTranslation();
  const [hasError, setHasError] = useState(false);
  function choose(value: string) {
    const next = supportedLocaleSchema.parse(value);
    void languageWriter.choose(next, {
      apply: setLocale,
      current: () => settings.data?.locale ?? locale,
      persist: (next) => updateUserSettings({ locale: next }),
      setPending: setLocaleWritePending,
      onConfirmed: (from, to, confirmedSettings) => {
        cacheUserSettings(confirmedSettings);
        if (readRemindersEnabled()) {
          void scheduleMonthlyReminder(confirmedSettings.payDayOfMonth ?? null);
        }
        captureEvent(ANALYTICS_EVENTS.LANGUAGE_CHANGED, {
          from,
          to,
          surface: "settings",
        });
      },
      onLatestError: () => setHasError(true),
    });
  }

  return (
    <View style={[styles.screen, { backgroundColor: theme.colors.background }]}>
      <ScreenAppBar largeTitle={t("settings.language.title")}>
        <Appbar.BackAction
          hitSlop={TOUCH_SLOP}
          onPress={() => router.back()}
          accessibilityLabel={t("common.back")}
        />
      </ScreenAppBar>

      <ScrollView contentContainerStyle={styles.content}>
        <SettingsSection>
          {SUPPORTED_LOCALES.map((candidate, index) => (
            <SettingsChoiceRow
              key={candidate}
              isFirst={index === 0}
              testID={`settings-language-${candidate}`}
              title={LOCALE_METADATA[candidate].nativeName}
              isSelected={candidate === locale}
              onPress={() => choose(candidate)}
            />
          ))}
        </SettingsSection>
      </ScrollView>

      <Notice visible={hasError} onDismiss={() => setHasError(false)}>
        {t("settings.language.saveError")}
      </Notice>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: SCREEN_PADDING, paddingTop: SPACING.sm },
});
