import { router } from "expo-router";
import { RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { ActivityIndicator, Appbar, useTheme } from "react-native-paper";

import { useTranslation } from "@/core/i18n/locale-store";
import { formatInstantDayShort } from "@/core/ui/date-format";
import { InfoBanner } from "@/core/ui/info-banner";
import { PlaceholderScreen } from "@/core/ui/placeholder-screen";
import { usePullToRefresh } from "@/core/ui/pull-to-refresh";
import { ScreenAppBar } from "@/core/ui/screen-app-bar";
import { SCREEN_PADDING, SPACING, TOUCH_BOX } from "@/core/ui/theme";
import {
  SettingsRow,
  SettingsSection,
} from "@/features/account/components/settings-section";
import { useConnections } from "@/features/connections/connections-queries";

/**
 * The AI assistants branched on this account: the visible side of the promise
 * made on the web consent page. Mirrors `ConnectionsView` on iOS — connecting a
 * new one happens on the web, here one can only look and cut.
 */
export default function ConnectionsScreen() {
  const theme = useTheme();
  const { locale, t } = useTranslation();
  const connections = useConnections();
  const pull = usePullToRefresh(() => connections.refetch());
  const list = connections.data ?? [];

  return (
    <View style={[styles.screen, { backgroundColor: theme.colors.background }]}>
      <ScreenAppBar
        largeTitle={t("settings.connections.title")}
        caption={
          list.length > 0 ? t("settings.connections.subtitle") : undefined
        }
      >
        <Appbar.BackAction
          style={TOUCH_BOX}
          onPress={() => router.back()}
          accessibilityLabel={t("common.back")}
        />
      </ScreenAppBar>

      {connections.isPending ? (
        <ActivityIndicator
          style={styles.loading}
          accessibilityLabel={t("common.loading")}
        />
      ) : connections.isError ? (
        // An empty list means "no agent has access": a failure must never
        // borrow that face, or a network blip reads as a reassurance.
        <PlaceholderScreen
          icon="link-off"
          tone="neutral"
          title={t("system.queryError")}
          hint={t("common.loadErrorHint")}
          action={{
            label: t("common.retry"),
            onPress: () => void connections.refetch(),
          }}
        />
      ) : list.length === 0 ? (
        <PlaceholderScreen
          icon="link-variant"
          title={t("settings.connections.emptyTitle")}
          hint={t("settings.connections.emptyHint")}
        />
      ) : (
        <ScrollView
          contentContainerStyle={styles.content}
          refreshControl={<RefreshControl {...pull} />}
        >
          <SettingsSection footnote={t("settings.connections.listFooter")}>
            {list.map((connection, index) => (
              <SettingsRow
                key={connection.id}
                isFirst={index === 0}
                title={connection.clientName}
                description={t("settings.connections.since", {
                  mode: t(`settings.connections.modes.${connection.mode}`),
                  date: formatInstantDayShort(
                    connection.authorizedAt,
                    new Date(),
                    locale,
                  ),
                })}
                onPress={() =>
                  router.push({
                    pathname: "/settings/connection/[id]",
                    params: { id: connection.id },
                  })
                }
              />
            ))}
          </SettingsSection>
          <InfoBanner>{t("settings.connections.addHint")}</InfoBanner>
        </ScrollView>
      )}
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
  loading: { marginTop: SPACING.xl },
});
