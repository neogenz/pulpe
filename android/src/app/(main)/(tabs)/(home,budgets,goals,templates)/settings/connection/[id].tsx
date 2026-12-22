import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { ActivityIndicator, Appbar, useTheme } from "react-native-paper";

import { useTranslation } from "@/core/i18n/locale-store";
import { Card } from "@/core/ui/card";
import { ConfirmAlert } from "@/core/ui/confirm-alert";
import {
  formatDayMonthShort,
  formatInstantDayShort,
} from "@/core/ui/date-format";
import { FieldError } from "@/core/ui/field-error";
import { useRipple } from "@/core/ui/ripple";
import { useFinancialColors, useV2Colors } from "@/core/ui/scheme-colors";
import { ScreenAppBar } from "@/core/ui/screen-app-bar";
import {
  LEGEND_LABEL,
  RADIUS,
  SCREEN_PADDING,
  SETTINGS_ROW,
  SPACING,
  TOUCH_BOX,
} from "@/core/ui/theme";
import {
  useConnectionActivity,
  useConnections,
  useRevokeConnection,
} from "@/features/connections/connections-queries";
import {
  SettingsFootnote,
  SettingsSectionTitle,
} from "@/features/account/components/settings-section";

/** Every write tool of the agent connector that has a plain-words label. */
const KNOWN_TOOLS = new Set([
  "add_movement",
  "update_movement",
  "delete_movement",
  "add_forecast",
  "update_forecast",
  "spread_expense",
  "create_month_from_template",
  "delete_month",
  "toggle_check",
  "create_tag",
  "rename_tag",
  "delete_tag",
  "tag_items",
  "create_template",
  "update_template",
  "delete_template",
  "duplicate_template",
  "edit_template_lines",
  "adjust_over_months",
]);

/**
 * One connection: what was granted, what the agent actually did, and the cut.
 * Mirrors `ConnectionDetailView` on iOS.
 */
export default function ConnectionDetailScreen() {
  const theme = useTheme();
  const v2 = useV2Colors();
  const financial = useFinancialColors();
  const ripple = useRipple();
  const { locale, t } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const connection = useConnections().data?.find((item) => item.id === id);
  const canWrite = connection?.mode === "read_write";
  const activity = useConnectionActivity(id, canWrite);
  const revoke = useRevokeConnection();
  const [isConfirming, setConfirming] = useState(false);

  function confirmRevoke() {
    setConfirming(false);
    revoke.mutate(id, { onSuccess: () => router.back() });
  }

  // The tool in plain words; an unknown one falls back to its raw name rather
  // than a vague "Action": a wrong reassurance is worse than a slug.
  function toolLabel(tool: string): string {
    return KNOWN_TOOLS.has(tool)
      ? t(`settings.connections.tools.${tool}`)
      : tool;
  }

  // « Auj. 09:12 », « Hier 18:40 », then the date alone: the time only helps
  // while the day is still fresh.
  function timestamp(instant: string): string {
    const date = new Date(instant);
    const midnight = (day: Date) =>
      new Date(day.getFullYear(), day.getMonth(), day.getDate()).getTime();
    const daysAgo = Math.round(
      (midnight(new Date()) - midnight(date)) / 86_400_000,
    );
    // A server clock a little ahead of the phone counts as today.
    if (daysAgo > 1) return formatDayMonthShort(date, locale);
    const time = date.toLocaleTimeString(locale, {
      hour: "2-digit",
      minute: "2-digit",
    });
    const day = t(
      daysAgo <= 0
        ? "settings.connections.todayShort"
        : "settings.connections.yesterdayShort",
    );
    return `${day} ${time}`;
  }

  const consequence = t("settings.connections.revokeConsequence", {
    name: connection?.clientName ?? "",
  });

  return (
    <View style={[styles.screen, { backgroundColor: theme.colors.background }]}>
      <ScreenAppBar
        largeTitle={
          connection?.clientName ?? t("settings.connections.detailTitle")
        }
        caption={
          connection === undefined
            ? undefined
            : t("settings.connections.grantedOn", {
                mode: t(`settings.connections.modes.${connection.mode}`),
                date: formatInstantDayShort(
                  connection.authorizedAt,
                  new Date(),
                  locale,
                ),
              })
        }
      >
        <Appbar.BackAction
          style={TOUCH_BOX}
          onPress={() => router.back()}
          accessibilityLabel={t("common.back")}
        />
      </ScreenAppBar>

      {connection === undefined ? (
        <ActivityIndicator
          style={styles.loading}
          accessibilityLabel={t("common.loading")}
        />
      ) : (
        <ScrollView contentContainerStyle={styles.content}>
          {canWrite && (
            <View style={styles.section}>
              <SettingsSectionTitle>
                {t("settings.connections.activityTitle")}
              </SettingsSectionTitle>
              <Card mode="contained">
                <View style={styles.rows}>
                  {activity.isPending ? (
                    <ActivityIndicator
                      style={styles.loading}
                      accessibilityLabel={t("common.loading")}
                    />
                  ) : activity.isError ? (
                    <Text
                      style={[styles.note, { color: theme.colors.onSurface }]}
                    >
                      {t("settings.connections.activityError")}
                    </Text>
                  ) : activity.data.length === 0 ? (
                    <Text
                      style={[styles.note, { color: theme.colors.onSurface }]}
                    >
                      {t("settings.connections.activityEmpty")}
                    </Text>
                  ) : (
                    activity.data.map((entry, index) => (
                      <View key={`${entry.tool}-${entry.createdAt}-${index}`}>
                        {index > 0 && (
                          <View
                            style={[
                              styles.divider,
                              { backgroundColor: v2.line },
                            ]}
                          />
                        )}
                        <View style={styles.row}>
                          <Text
                            style={[
                              styles.tool,
                              { color: theme.colors.onSurface },
                            ]}
                          >
                            {toolLabel(entry.tool)}
                          </Text>
                          {entry.outcome === "error" && (
                            <View
                              style={[
                                styles.failed,
                                { backgroundColor: v2.overWash },
                              ]}
                            >
                              <Text
                                style={[
                                  styles.failedLabel,
                                  { color: financial.overBudget },
                                ]}
                              >
                                {t("settings.connections.failed")}
                              </Text>
                            </View>
                          )}
                          <Text
                            style={[
                              LEGEND_LABEL,
                              { color: theme.colors.onSurfaceVariant },
                            ]}
                          >
                            {timestamp(entry.createdAt)}
                          </Text>
                        </View>
                      </View>
                    ))
                  )}
                </View>
              </Card>
            </View>
          )}

          <View style={styles.section}>
            {revoke.isError && (
              <FieldError visible>
                {t("settings.connections.revokeError")}
              </FieldError>
            )}
            <Card mode="contained">
              <Pressable
                accessibilityRole="button"
                disabled={revoke.isPending}
                android_ripple={ripple}
                onPress={() => {
                  revoke.reset();
                  setConfirming(true);
                }}
                style={styles.revoke}
              >
                {revoke.isPending ? (
                  <ActivityIndicator color={financial.destructive} />
                ) : (
                  <Text
                    style={[
                      styles.revokeLabel,
                      { color: financial.destructive },
                    ]}
                  >
                    {t("settings.connections.revoke")}
                  </Text>
                )}
              </Pressable>
            </Card>
            <SettingsFootnote>{consequence}</SettingsFootnote>
          </View>
        </ScrollView>
      )}

      <ConfirmAlert
        isVisible={isConfirming}
        onDismiss={() => setConfirming(false)}
        title={t("settings.connections.revokeTitle")}
        message={consequence}
        confirmLabel={t("settings.connections.revoke")}
        isDestructive
        onConfirm={confirmRevoke}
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
  section: { gap: SPACING.sm - 2 },
  rows: { paddingHorizontal: SPACING.md },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.sm,
    minHeight: 52,
  },
  tool: { flex: 1, fontSize: 16, lineHeight: 21 },
  note: { fontSize: 16, lineHeight: 21, paddingVertical: SPACING.md },
  divider: { height: StyleSheet.hairlineWidth },
  failed: {
    borderRadius: RADIUS.full,
    paddingHorizontal: SPACING.sm + 2,
    paddingVertical: SPACING.xs,
  },
  failedLabel: { fontSize: 13, lineHeight: 16, fontWeight: "700" },
  revoke: {
    minHeight: SETTINGS_ROW.minHeight,
    alignItems: "center",
    justifyContent: "center",
  },
  revokeLabel: { fontSize: 16, lineHeight: 21, fontWeight: "600" },
  loading: { marginTop: SPACING.xl },
});
