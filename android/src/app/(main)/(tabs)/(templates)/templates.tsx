import { router } from "expo-router";
import type { BudgetTemplate, SupportedCurrency } from "pulpe-shared";
import { useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { ActivityIndicator, FAB, Text, useTheme } from "react-native-paper";
import { SafeAreaView } from "react-native-safe-area-context";

import { useFabOnScroll } from "@/core/ui/fab-on-scroll";
import { usePushOnce } from "@/core/navigation/push-once";
import { useTranslation } from "@/core/i18n/locale-store";
import { EmptyCard } from "@/core/ui/empty-card";
import { useV2Colors } from "@/core/ui/scheme-colors";
import { StateChip } from "@/core/ui/state-chip";
import { LedgerCard, LedgerRow } from "@/core/ui/ledger";
import { Amount } from "@/core/ui/amount";
import { formatAmount } from "@/core/ui/amount-format";
import { useUserSettings } from "@/core/user-settings/user-settings-queries";
import { ActionButton } from "@/core/ui/action-button";
import { useAmountMasking } from "@/core/ui/amount-visibility";
import { PlaceholderScreen } from "@/core/ui/placeholder-screen";
import { TabHeader } from "@/core/ui/tab-header";
import { FAB_CLEARANCE, SPACING } from "@/core/ui/theme";
import { usePullToRefresh } from "@/core/ui/pull-to-refresh";
import { TemplateFormSheet } from "@/features/templates/components/template-form-sheet";
import {
  type TemplateSummary,
  useTemplateSummaries,
  useTemplates,
} from "@/features/templates/template-queries";
import {
  canCreateTemplate,
  MAX_TEMPLATES,
} from "@/features/templates/template-vm";

/**
 * The models new months are created from. Capped at five, same as iOS — the
 * count is shown rather than the cap being discovered at the moment of adding
 * a sixth.
 */
export default function TemplatesScreen() {
  // Repaints this screen when amounts are hidden or shown; the masking
  // itself lives in the formatters.
  useAmountMasking();
  const theme = useTheme();
  const { t } = useTranslation();
  const templates = useTemplates();
  const pull = usePullToRefresh(() => templates.refetch());
  const [isCreating, setCreating] = useState(false);
  const fab = useFabOnScroll();
  const settings = useUserSettings();
  const summaries = useTemplateSummaries(
    (templates.data ?? []).map((template) => template.id),
  );
  const currency = settings.data?.currency ?? "CHF";

  if (templates.isPending) {
    return (
      <SafeAreaView
        edges={["top"]}
        style={[styles.centered, { backgroundColor: theme.colors.background }]}
      >
        <ActivityIndicator accessibilityLabel={t("common.loading")} />
      </SafeAreaView>
    );
  }

  // The default model leads, as the board has it; the others keep the server's order.
  const list = [...(templates.data ?? [])].sort(
    (a, b) => Number(b.isDefault === true) - Number(a.isDefault === true),
  );
  const canAdd = canCreateTemplate(list.length);
  const header = <TabHeader title={t("templates.list.title")} />;

  if (templates.isError && templates.data === undefined) {
    return (
      <View
        style={[styles.screen, { backgroundColor: theme.colors.background }]}
      >
        {header}
        <PlaceholderScreen
          icon="cloud-off-outline"
          title={t("templates.list.loadErrorTitle")}
          hint={t("common.loadErrorHint")}
          action={{
            label: t("common.retry"),
            onPress: () => void templates.refetch(),
          }}
        />
      </View>
    );
  }

  return (
    // The app bar carries the status bar inset; asking the safe area for the
    // top edge too would double it.
    <View style={[styles.screen, { backgroundColor: theme.colors.background }]}>
      {header}
      {list.length === 0 ? (
        <ScrollView contentContainerStyle={styles.content}>
          <EmptyCard
            icon="file-document-outline"
            title={t("templates.list.emptyTitle")}
            action={{
              label: t("templates.list.create"),
              onPress: () => setCreating(true),
            }}
          />
          <Text
            variant="bodySmall"
            style={{ color: theme.colors.onSurfaceVariant }}
          >
            {t("templates.list.emptyExplainer")}
          </Text>
        </ScrollView>
      ) : (
        <ScrollView
          contentContainerStyle={styles.content}
          {...fab.scrollProps}
          refreshControl={<RefreshControl {...pull} />}
        >
          <LedgerCard dividerInset={SPACING.md}>
            {list.map((template) => (
              <TemplateRow
                key={template.id}
                template={template}
                summary={summaries.get(template.id)}
                currency={currency}
              />
            ))}
          </LedgerCard>
          {/* The count is shown rather than the cap being discovered at the
              moment of adding a sixth; at the cap it says why there is no
              button. */}
          <Text
            variant="bodySmall"
            style={[styles.footer, { color: theme.colors.onSurfaceVariant }]}
          >
            {canAdd
              ? t("templates.list.count", {
                  count: list.length,
                  max: MAX_TEMPLATES,
                })
              : t("templates.list.limit", { count: MAX_TEMPLATES })}
          </Text>
          {canAdd && (
            <ActionButton
              variant="secondary"
              icon="plus"
              testID="templates-create"
              onPress={() => setCreating(true)}
            >
              {t("templates.list.new")}
            </ActionButton>
          )}
        </ScrollView>
      )}

      {list.length > 0 && canAdd && (
        <FAB
          testID="templates-fab"
          visible={fab.isFabVisible}
          icon="plus"
          color={theme.colors.onPrimary}
          style={[styles.fab, { backgroundColor: theme.colors.primary }]}
          onPress={() => setCreating(true)}
          accessibilityLabel={t("templates.list.create")}
        />
      )}

      {/* Mounted only while open: the form seeds its fields once, so a sheet
          kept alive would reopen on the last thing that was typed into it. */}
      {isCreating && (
        <TemplateFormSheet
          isVisible
          onDismiss={() => setCreating(false)}
          onSaved={(template) => {
            setCreating(false);
            router.push(`/template/${template.id}`);
          }}
        />
      )}
    </View>
  );
}

function TemplateRow({
  template,
  summary,
  currency,
}: {
  template: BudgetTemplate;
  summary: TemplateSummary | undefined;
  currency: SupportedCurrency;
}) {
  const theme = useTheme();
  const v2 = useV2Colors();
  const push = usePushOnce();
  const { t } = useTranslation();
  const isDefault = template.isDefault === true;
  const facts = [
    !isDefault && template.description !== undefined
      ? template.description
      : "",
    summary === undefined
      ? ""
      : t("templates.list.lineCount", { count: summary.lineCount }),
  ].filter((fact) => fact.length > 0);

  return (
    <LedgerRow
      testID={`template-row-${template.id}`}
      title={template.name}
      subtitle={
        <View style={styles.facts}>
          {isDefault && (
            <StateChip tint={v2.accentInk} wash={v2.accentWash}>
              {t("templates.list.default")}
            </StateChip>
          )}
          {facts.length > 0 && (
            <Text
              variant="bodyMedium"
              style={[styles.fact, { color: theme.colors.onSurfaceVariant }]}
            >
              {facts.join(" · ")}
            </Text>
          )}
        </View>
      }
      trailing={
        summary === undefined ? undefined : (
          <View style={styles.available}>
            <Amount
              size="row"
              tone={summary.available < 0 ? "overBudget" : "neutral"}
            >
              {formatAmount(summary.available, currency)}
            </Amount>
            <Text
              variant="bodySmall"
              style={{ color: theme.colors.onSurfaceVariant }}
            >
              {t("templates.list.available")}
            </Text>
          </View>
        )
      }
      hasChevron
      onPress={() => push(`/template/${template.id}`)}
    />
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  centered: { flex: 1, alignItems: "center", justifyContent: "center" },
  content: {
    padding: SPACING.md,
    gap: SPACING.lg,
    paddingBottom: FAB_CLEARANCE,
  },
  available: { alignItems: "flex-end" },
  facts: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: SPACING.sm,
  },
  fact: { flexShrink: 1 },
  footer: { paddingHorizontal: SPACING.md },
  fab: { position: "absolute", right: SPACING.md, bottom: SPACING.md },
});
