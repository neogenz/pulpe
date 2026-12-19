import { router } from "expo-router";
import { LOCALE_METADATA, type SupportedCurrency } from "pulpe-shared";
import { useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { Appbar, useTheme } from "react-native-paper";

import { ScreenAppBar } from "@/core/ui/screen-app-bar";
import { useTranslation } from "@/core/i18n/locale-store";

import {
  cancelMonthlyReminder,
  cancelWeeklyRecaps,
  requestReminderPermission,
  scheduleMonthlyReminder,
  scheduleWeeklyRecaps,
} from "@/core/notifications/scheduler";
import {
  readRemindersEnabled,
  readWeeklyRecapEnabled,
  writeRemindersEnabled,
  writeWeeklyRecapEnabled,
} from "@/core/notifications/reminder-flags";
import {
  setDiagnosticSharing,
  useDiagnosticsConsent,
} from "@/core/observability/diagnostics-consent";
import {
  toggleAmountVisibility,
  useAmountVisibility,
} from "@/core/ui/amount-visibility";
import { SCREEN_PADDING, SPACING, TOUCH_SLOP } from "@/core/ui/theme";
import { captureReminderToggled } from "@/core/observability/product-events";
import { formatMonthName } from "@/core/ui/date-format";
import { Notice } from "@/core/ui/notice";
import { useCurrentMonth } from "@/features/current-month/current-month-queries";
import { useUserSettings } from "@/core/user-settings/user-settings-queries";
import { useAccountChoices } from "@/features/net-worth/use-account-selection";
import { usePullToRefresh } from "@/core/ui/pull-to-refresh";
import {
  SettingsRow,
  SettingsSection,
  SettingsSwitchRow,
} from "@/features/account/components/settings-section";
import { CurrencyChoice } from "@/features/account/components/currency-choice";
import { PayDaySheet } from "@/features/account/components/pay-day-sheet";
import { payDayPeriodBounds } from "@/features/account/pay-day-period";

const FALLBACK_CURRENCY: SupportedCurrency = "CHF";

function capitalized(text: string, locale: string) {
  return text.charAt(0).toLocaleUpperCase(locale) + text.slice(1);
}

/**
 * The two assumptions the whole app rests on — when a month starts and how an
 * amount reads — plus the one notification Pulpe sends. Mirrors
 * `PreferencesView` on iOS.
 */
export default function PreferencesScreen() {
  const theme = useTheme();
  const settings = useUserSettings();
  const pull = usePullToRefresh(() => settings.refetch());
  const { locale, t } = useTranslation();
  const [areRemindersEnabled, setRemindersEnabled] =
    useState(readRemindersEnabled);
  const [isWeeklyRecapEnabled, setWeeklyRecapEnabled] = useState(
    readWeeklyRecapEnabled,
  );
  const currentMonth = useCurrentMonth();
  const [notice, setNotice] = useState<string | null>(null);
  const [isPayDayOpen, setPayDayOpen] = useState(false);
  const areAmountsHidden = useAmountVisibility(
    (state) => state.areAmountsHidden,
  );
  const isDiagnosticSharingEnabled = useDiagnosticsConsent(
    (state) => state.isDiagnosticSharingEnabled,
  );

  const accounts = useAccountChoices();
  const defaultAccount = [
    ...accounts.choices.own,
    ...accounts.choices.owe,
  ].find((asset) => asset.id === accounts.defaultId);
  const currency = settings.data?.currency ?? FALLBACK_CURRENCY;
  const payDay = settings.data?.payDayOfMonth ?? null;
  const budget = currentMonth.details?.budget;
  const payDayFootnote =
    budget === undefined
      ? undefined
      : t("settings.preferences.payDayFootnote", {
          month: capitalized(
            formatMonthName(budget.month, budget.year, `${locale}-CH`),
            locale,
          ),
          ...payDayPeriodBounds(
            budget.month,
            budget.year,
            payDay,
            `${locale}-CH`,
          ),
        });

  async function applyReminders(isEnabled: boolean) {
    // Optimistic: the switch answers instantly, and a denied permission flips
    // it back rather than leaving it claiming a reminder that will not fire.
    setRemindersEnabled(isEnabled);

    if (!isEnabled) {
      writeRemindersEnabled(false);
      captureReminderToggled("monthly", false);
      await cancelMonthlyReminder();
      return;
    }

    const isGranted = await requestReminderPermission();
    if (!isGranted) {
      setRemindersEnabled(false);
      writeRemindersEnabled(false);
      setNotice(t("settings.preferences.reminderPermissionBlocked"));
      return;
    }
    writeRemindersEnabled(true);
    captureReminderToggled("monthly", true);
    await scheduleMonthlyReminder(payDay);
  }

  /**
   * Same contract as `applyReminders`. The recap needs the month's figures, so
   * the month already on screen schedules it; without one yet, the home
   * schedules it as soon as the month lands.
   */
  async function applyWeeklyRecap(isEnabled: boolean) {
    setWeeklyRecapEnabled(isEnabled);

    if (!isEnabled) {
      writeWeeklyRecapEnabled(false);
      captureReminderToggled("weekly_recap", false);
      await cancelWeeklyRecaps();
      return;
    }

    const isGranted = await requestReminderPermission();
    if (!isGranted) {
      setWeeklyRecapEnabled(false);
      writeWeeklyRecapEnabled(false);
      setNotice(t("settings.preferences.reminderPermissionBlocked"));
      return;
    }
    writeWeeklyRecapEnabled(true);
    captureReminderToggled("weekly_recap", true);
    if (currentMonth.details === null) return;
    await scheduleWeeklyRecaps({
      details: currentMonth.details,
      payDayOfMonth: payDay,
      currency,
    });
  }

  return (
    <View style={[styles.screen, { backgroundColor: theme.colors.background }]}>
      <ScreenAppBar largeTitle={t("settings.preferences.title")}>
        <Appbar.BackAction
          hitSlop={TOUCH_SLOP}
          onPress={() => router.back()}
          accessibilityLabel={t("common.back")}
        />
      </ScreenAppBar>

      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl {...pull} />}
      >
        <CurrencyChoice onNotice={setNotice} />

        <SettingsSection title={t("settings.language.title")}>
          <SettingsRow
            isFirst
            testID="settings-language"
            title={t("settings.preferences.languageRow")}
            value={LOCALE_METADATA[locale].nativeName}
            onPress={() => router.push("/settings/language")}
          />
        </SettingsSection>

        <SettingsSection
          title={t("settings.preferences.monthSection")}
          footnote={payDayFootnote}
        >
          <SettingsRow
            isFirst
            title={t("settings.payDay.title")}
            value={t(
              payDay === null
                ? "settings.preferences.payDayFirst"
                : "settings.preferences.payDayValue",
              { day: payDay },
            )}
            onPress={() => setPayDayOpen(true)}
          />
        </SettingsSection>

        {accounts.isOffered && (
          <SettingsSection title={t("netWorth.account.defaultSection")}>
            <SettingsRow
              isFirst
              testID="settings-default-account"
              title={t("netWorth.account.defaultLabel")}
              value={defaultAccount?.name ?? t("netWorth.account.none")}
              onPress={() => router.push("/settings/default-account")}
            />
          </SettingsSection>
        )}

        <SettingsSection
          title={t("settings.preferences.remindersSection")}
          footnote={t("settings.preferences.remindersFootnote")}
        >
          <SettingsSwitchRow
            isFirst
            title={t("settings.preferences.reminderTitle")}
            description={t("settings.preferences.reminderDescription")}
            value={areRemindersEnabled}
            onValueChange={(next) => void applyReminders(next)}
          />
          <SettingsSwitchRow
            title={t("settings.preferences.weeklyRecap.title")}
            description={t("settings.preferences.weeklyRecap.description")}
            value={isWeeklyRecapEnabled}
            onValueChange={(next) => void applyWeeklyRecap(next)}
          />
        </SettingsSection>

        <SettingsSection title={t("settings.preferences.privacySection")}>
          <SettingsSwitchRow
            isFirst
            title={t("settings.preferences.hideAmountsTitle")}
            description={t("settings.preferences.hideAmountsDescription")}
            value={areAmountsHidden}
            onValueChange={toggleAmountVisibility}
          />
        </SettingsSection>

        {/* Last, and worded exactly as on iOS and the webapp: the same promise
            has to read the same on all three. */}
        <SettingsSection
          title={t("settings.preferences.dataPrivacySection")}
          footnote={t("settings.preferences.diagnosticsFootnote")}
        >
          <SettingsSwitchRow
            isFirst
            title={t("settings.preferences.diagnosticsTitle")}
            value={isDiagnosticSharingEnabled}
            onValueChange={setDiagnosticSharing}
          />
        </SettingsSection>
      </ScrollView>

      {isPayDayOpen && <PayDaySheet onDismiss={() => setPayDayOpen(false)} />}
      <Notice visible={notice !== null} onDismiss={() => setNotice(null)}>
        {notice ?? ""}
      </Notice>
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
});
