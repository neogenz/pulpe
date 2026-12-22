import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { Divider, IconButton, Text, useTheme } from "react-native-paper";

import { useTranslation } from "@/core/i18n/locale-store";
import { Menu } from "@/core/ui/menu";
import { useV2Colors } from "@/core/ui/scheme-colors";
import { RADIUS, TOUCH_TARGET, TOUCH_BOX } from "@/core/ui/theme";

import type { KindFilter } from "../budget-details-selectors";

const KINDS: KindFilter[] = ["all", "expense", "income", "saving"];

interface MonthMenuProps {
  kind: KindFilter;
  onChangeKind: (kind: KindFilter) => void;
  /** Held against the bank today: only the month being lived in can be compared. */
  canCompare: boolean;
  /** Only a month still to come can be deleted; otherwise the entry says why it cannot. */
  canDelete: boolean;
  onGoToMonth: () => void;
  onCompare: () => void;
  onSearch: () => void;
  onTracking: () => void;
  onDelete: () => void;
}

/**
 * The month's « … »: where to go, what to compare, which nature to show, and
 * the one destructive entry last. Naming the nature to show lives here rather
 * than in a second chip rail, so the screen asks a single question in its rail.
 */
export function MonthMenu({
  kind,
  onChangeKind,
  canCompare,
  canDelete,
  onGoToMonth,
  onCompare,
  onSearch,
  onTracking,
  onDelete,
}: MonthMenuProps) {
  const theme = useTheme();
  const v2 = useV2Colors();
  const { t } = useTranslation();
  const [isVisible, setVisible] = useState(false);

  // Each entry closes the menu first: an action that opens a sheet must not
  // leave the menu behind it.
  const choose = (action: () => void) => () => {
    setVisible(false);
    action();
  };

  return (
    <Menu
      visible={isVisible}
      onDismiss={() => setVisible(false)}
      contentStyle={styles.content}
      anchor={
        <IconButton
          style={TOUCH_BOX}
          icon="dots-vertical"
          accessibilityLabel={t("common.moreOptions")}
          onPress={() => setVisible(true)}
        />
      }
    >
      <Menu.Item
        title={t("budgets.detail.menu.goToMonth")}
        trailingIcon="calendar-outline"
        onPress={choose(onGoToMonth)}
        style={styles.item}
        contentStyle={styles.itemContent}
      />
      {canCompare && (
        <Menu.Item
          title={t("budgets.detail.menu.compareAccounts")}
          trailingIcon="bank-outline"
          onPress={choose(onCompare)}
          style={styles.item}
          contentStyle={styles.itemContent}
        />
      )}
      <Divider style={styles.divider} />
      <Text
        variant="labelLarge"
        style={[styles.header, { color: theme.colors.onSurfaceVariant }]}
      >
        {t("budgets.detail.menu.show")}
      </Text>
      {KINDS.map((choice) => (
        <Menu.Item
          key={choice}
          title={t(
            choice === "all"
              ? "budgets.detail.menu.showAll"
              : `budgets.detail.filters.${choice}`,
          )}
          trailingIcon={kind === choice ? "check" : undefined}
          accessibilityState={{ selected: kind === choice }}
          onPress={choose(() => onChangeKind(choice))}
          style={styles.item}
          contentStyle={styles.itemContent}
        />
      ))}
      <Divider style={styles.divider} />
      <Menu.Item
        title={t("budgets.detail.search")}
        trailingIcon="magnify"
        onPress={choose(onSearch)}
        style={styles.item}
        contentStyle={styles.itemContent}
      />
      <Menu.Item
        title={t("budgets.detail.tracking")}
        trailingIcon="chart-bar"
        onPress={choose(onTracking)}
        style={styles.item}
        contentStyle={styles.itemContent}
      />
      <Divider style={styles.divider} />
      <Menu.Item
        title={
          canDelete ? (
            t("budgets.detail.deleteMonth.action")
          ) : (
            <View>
              <Text
                variant="bodyLarge"
                style={{ color: theme.colors.onSurfaceDisabled }}
              >
                {t("budgets.detail.deleteMonth.action")}
              </Text>
              <Text variant="bodySmall" style={{ color: v2.ink3 }}>
                {t("budgets.detail.deleteMonth.onlyUpcoming")}
              </Text>
            </View>
          )
        }
        trailingIcon="trash-can-outline"
        disabled={!canDelete}
        onPress={choose(onDelete)}
        style={styles.item}
        contentStyle={styles.itemContent}
      />
    </Menu>
  );
}

const styles = StyleSheet.create({
  content: { width: 272, borderRadius: RADIUS.formCard },
  item: { minHeight: TOUCH_TARGET, maxWidth: 272 },
  // Grows to the row's width so the trailing icon sits at the right edge, as on the board.
  itemContent: { flex: 1, maxWidth: 272 },
  divider: { marginVertical: 4 },
  header: { paddingHorizontal: 16, paddingVertical: 6 },
});
