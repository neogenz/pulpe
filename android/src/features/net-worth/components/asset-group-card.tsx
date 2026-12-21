import {
  type Asset,
  isAccountOffered,
  offersTransfer,
  type SupportedCurrency,
} from "pulpe-shared";
import { useState } from "react";
import { Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import { IconButton, Text, useTheme } from "react-native-paper";

import { useTranslation } from "@/core/i18n/locale-store";
import { queryClient } from "@/core/query/query-client";
import { Amount } from "@/core/ui/amount";
import { formatCurrency } from "@/core/ui/amount-format";
import { LedgerCard } from "@/core/ui/ledger";
import { Menu } from "@/core/ui/menu";
import { useRipple } from "@/core/ui/ripple";
import { useFinancialColors } from "@/core/ui/scheme-colors";
import { StateChip } from "@/core/ui/state-chip";
import {
  ACCESSIBLE_FONT_SCALE,
  SPACING,
  TOUCH_BOX,
  TOUCH_TARGET,
} from "@/core/ui/theme";

import { isDefaultAccount } from "../account-link";
import { assetHistoryQueryOptions } from "../asset-history-query";
import {
  assetBadges,
  entryCaption,
  type NetWorthGroup,
  showsConversion,
} from "../net-worth-sections";

const BADGE_KEYS = {
  overdraft: "netWorth.badgeOverdraft",
  excluded: "netWorth.badgeExcluded",
  separated: "netWorth.account.separatedBadge",
} as const;

export interface AssetActions {
  /** The element's detail and history; the menu still edits in place. */
  open: (asset: Asset) => void;
  edit: (asset: Asset) => void;
  toggleArchive: (asset: Asset) => void;
  remove: (asset: Asset) => void;
  /** « Utiliser par défaut… » and the « Par défaut » badge: both open the dialog that explains the role. */
  toggleDefault: (asset: Asset) => void;
  transfer: (asset: Asset) => void;
}

interface AssetGroupCardProps {
  group: NetWorthGroup;
  baseCurrency: SupportedCurrency;
  /** Every account, not only this group's: whether a transfer is offered depends on the others. */
  accounts: readonly Asset[];
  /** Absent for « Découverts », which is not a Type and cannot be renamed. */
  onRenameType?: (group: NetWorthGroup) => void;
  /** Names a row's Type where the card is not one (« Découverts »). */
  categoryNames?: Record<string, string>;
  actions: AssetActions;
  /** The element new movements start on. */
  defaultAccountId: string | null;
}

/** One Type: its name and total, then one row per asset. */
export function AssetGroupCard({
  group,
  baseCurrency,
  accounts,
  onRenameType,
  categoryNames,
  actions,
  defaultAccountId,
}: AssetGroupCardProps) {
  const theme = useTheme();
  const { t } = useTranslation();
  const [isMenuVisible, setMenuVisible] = useState(false);

  return (
    <View>
      <View style={styles.groupHeader}>
        <Text
          variant="titleSmall"
          accessibilityRole="header"
          numberOfLines={1}
          style={[styles.groupName, { color: theme.colors.onSurface }]}
        >
          {group.name}
        </Text>
        <Amount size="meta" tone="muted">
          {formatCurrency(group.total, baseCurrency)}
        </Amount>
        {onRenameType !== undefined && (
          <Menu
            visible={isMenuVisible}
            onDismiss={() => setMenuVisible(false)}
            anchor={
              <IconButton
                style={TOUCH_BOX}
                icon="dots-vertical"
                onPress={() => setMenuVisible(true)}
                accessibilityLabel={t("netWorth.actionsFor", {
                  name: group.name,
                })}
              />
            }
          >
            <Menu.Item
              leadingIcon="pencil-outline"
              title={t("netWorth.renameType")}
              onPress={() => {
                setMenuVisible(false);
                onRenameType(group);
              }}
            />
          </Menu>
        )}
      </View>
      <AssetRows
        assets={group.assets}
        baseCurrency={baseCurrency}
        accounts={accounts}
        categoryNames={group.isType ? undefined : categoryNames}
        actions={actions}
        defaultAccountId={defaultAccountId}
      />
    </View>
  );
}

interface AssetRowsProps {
  assets: Asset[];
  baseCurrency: SupportedCurrency;
  accounts: readonly Asset[];
  categoryNames?: Record<string, string>;
  actions: AssetActions;
  defaultAccountId: string | null;
}

export function AssetRows({
  assets,
  baseCurrency,
  accounts,
  categoryNames,
  actions,
  defaultAccountId,
}: AssetRowsProps) {
  return (
    <LedgerCard dividerInset={0}>
      {assets.map((asset) => (
        <AssetRow
          key={asset.id}
          asset={asset}
          baseCurrency={baseCurrency}
          canTransfer={offersTransfer(accounts, asset.id)}
          categoryName={categoryNames?.[asset.categoryId]}
          actions={actions}
          isDefault={isDefaultAccount(asset, defaultAccountId)}
        />
      ))}
    </LedgerCard>
  );
}

function AssetRow({
  asset,
  baseCurrency,
  canTransfer,
  categoryName,
  actions,
  isDefault,
}: {
  asset: Asset;
  baseCurrency: SupportedCurrency;
  canTransfer: boolean;
  categoryName?: string;
  actions: AssetActions;
  isDefault: boolean;
}) {
  const theme = useTheme();
  const financial = useFinancialColors();
  const ripple = useRipple();
  const { locale, t } = useTranslation();
  const [isMenuVisible, setMenuVisible] = useState(false);
  const isArchived = asset.archivedAt !== null;
  // Side by side, a large text leaves the name a few letters and cuts the value.
  const stacksValue = useWindowDimensions().fontScale >= ACCESSIBLE_FONT_SCALE;
  // Paper keeps a menu 8dp off each screen edge and spends 60dp of an entry on padding and icon:
  // any wider, the sentence under « Archiver » runs past the menu on a phone.
  const wideMenuItem = {
    maxWidth: Math.min(400, useWindowDimensions().width - 76),
  };
  const hintMenuItem = [wideMenuItem, styles.hintMenuItem];

  const updated = entryCaption(asset, locale, t, categoryName);
  // A followed account says where its balance comes from, in the same breath.
  const caption = asset.inPulpe
    ? t("netWorth.whenMatching", { line: updated })
    : updated;
  const value = formatCurrency(asset.latestValue, asset.currency);
  const converted = showsConversion(asset, baseCurrency)
    ? `≈ ${formatCurrency(asset.convertedValue ?? 0, baseCurrency)}`
    : null;
  const badges = assetBadges(asset);
  const calm = theme.colors.primary;
  const chips = badges.map((badge) => ({
    label: t(BADGE_KEYS[badge]),
    tint: badge === "separated" ? calm : financial.overBudget,
  }));
  const badgeLabels = chips.map((chip) => chip.label);
  // The row's own label hides its children from TalkBack: the badges go in it too.
  const rowLabel = [asset.name, value, converted, caption, ...badgeLabels]
    .filter(Boolean)
    .join(", ");

  // Only the badge takes a touch: everything else lets it through to the row's button underneath,
  // and stays out of TalkBack, which reads the row's label instead.
  const body = (
    <View style={styles.content} pointerEvents="box-none">
      <View
        style={stacksValue ? styles.stacked : styles.line}
        pointerEvents="box-none"
      >
        <View
          style={[styles.nameLine, !stacksValue && styles.name]}
          pointerEvents="box-none"
        >
          <View
            style={styles.nameText}
            pointerEvents="none"
            importantForAccessibility="no-hide-descendants"
          >
            <Text
              variant="titleMedium"
              numberOfLines={stacksValue ? undefined : 2}
              style={{ color: theme.colors.onSurface }}
            >
              {asset.name}
            </Text>
          </View>
          {isDefault && (
            <Pressable
              onPress={() => actions.toggleDefault(asset)}
              android_ripple={ripple}
              accessibilityRole="button"
              accessibilityLabel={t("netWorth.account.defaultBadgeAction")}
              style={[styles.defaultBadge, stacksValue && styles.wrappedBadge]}
              testID="default-badge"
            >
              <StateChip tint={calm}>
                {t("netWorth.account.defaultBadge")}
              </StateChip>
            </Pressable>
          )}
        </View>
        <View
          style={!stacksValue && styles.values}
          pointerEvents="none"
          importantForAccessibility="no-hide-descendants"
        >
          <Amount size="row" numberOfLines={1}>
            {value}
          </Amount>
          {converted !== null && (
            <Amount size="meta" tone="muted" numberOfLines={1}>
              {converted}
            </Amount>
          )}
        </View>
      </View>
      <View
        pointerEvents="none"
        importantForAccessibility="no-hide-descendants"
        style={styles.content}
      >
        <Text
          variant="bodyMedium"
          style={{ color: theme.colors.onSurfaceVariant }}
        >
          {caption}
        </Text>
        {chips.length > 0 && (
          <View style={styles.badges}>
            {chips.map(({ label, tint }) => (
              <StateChip key={label} tint={tint}>
                {label}
              </StateChip>
            ))}
          </View>
        )}
      </View>
    </View>
  );

  return (
    <View>
      <View style={styles.row}>
        <View style={styles.main}>
          {isArchived ? (
            <View accessible accessibilityLabel={rowLabel} style={styles.inset}>
              {body}
            </View>
          ) : (
            <>
              {/* Under the row, not around it: the badge beside the name is a button, and a button never holds a button. */}
              <Pressable
                // The detail opens on this history: start reading it as the finger lands.
                onPressIn={() =>
                  void queryClient.prefetchInfiniteQuery(
                    assetHistoryQueryOptions(asset.id),
                  )
                }
                onPress={() => actions.open(asset)}
                android_ripple={ripple}
                accessibilityRole="button"
                accessibilityLabel={rowLabel}
                accessibilityHint={t("netWorth.openAccessibility", {
                  name: asset.name,
                })}
                style={StyleSheet.absoluteFill}
              />
              <View style={styles.inset} pointerEvents="box-none">
                {body}
              </View>
            </>
          )}
        </View>
        <Menu
          visible={isMenuVisible}
          onDismiss={() => setMenuVisible(false)}
          anchor={
            <IconButton
              style={TOUCH_BOX}
              icon="dots-vertical"
              onPress={() => setMenuVisible(true)}
              accessibilityLabel={t("netWorth.actionsFor", {
                name: asset.name,
              })}
            />
          }
        >
          {!isArchived && (
            <Menu.Item
              leadingIcon="pencil-outline"
              title={t("common.edit")}
              onPress={() => {
                setMenuVisible(false);
                actions.edit(asset);
              }}
            />
          )}
          {canTransfer && (
            <Menu.Item
              leadingIcon="swap-horizontal"
              title={t("netWorth.transfer.action")}
              onPress={() => {
                setMenuVisible(false);
                actions.transfer(asset);
              }}
            />
          )}
          {!isArchived &&
            !isDefault &&
            isAccountOffered([asset], { list: "defaultAccount" }, asset.id) && (
              <Menu.Item
                leadingIcon="star-outline"
                style={wideMenuItem}
                contentStyle={wideMenuItem}
                title={t("netWorth.account.setDefault")}
                onPress={() => {
                  setMenuVisible(false);
                  actions.toggleDefault(asset);
                }}
              />
            )}
          <Menu.Item
            leadingIcon={
              isArchived ? "archive-arrow-up-outline" : "archive-outline"
            }
            style={hintMenuItem}
            contentStyle={wideMenuItem}
            title={
              isArchived ? (
                t("netWorth.unarchive")
              ) : (
                <MenuTitle
                  title={t("netWorth.archive")}
                  hint={t("netWorth.account.archiveHint")}
                />
              )
            }
            onPress={() => {
              setMenuVisible(false);
              actions.toggleArchive(asset);
            }}
          />
          <Menu.Item
            leadingIcon="delete-outline"
            style={hintMenuItem}
            contentStyle={wideMenuItem}
            title={
              <MenuTitle
                title={t("common.delete")}
                hint={t("netWorth.account.deleteHint")}
              />
            }
            onPress={() => {
              setMenuVisible(false);
              actions.remove(asset);
            }}
          />
        </Menu>
      </View>
    </View>
  );
}

/** A menu entry and, under it, what it does. */
function MenuTitle({ title, hint }: { title: string; hint: string }) {
  const theme = useTheme();
  return (
    <View>
      <Text variant="bodyLarge">{title}</Text>
      <Text
        variant="bodySmall"
        style={{ color: theme.colors.onSurfaceVariant }}
      >
        {hint}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  // Paper sets every entry to 48dp: a sentence under the title needs the entry to grow.
  hintMenuItem: { height: "auto", minHeight: 48, paddingVertical: SPACING.sm },
  // A 48dp target around the chip, 28dp at normal text size, without making the name's line taller.
  defaultBadge: {
    minHeight: TOUCH_TARGET,
    marginVertical: -(TOUCH_TARGET - 28) / 2,
    justifyContent: "center",
  },
  // Large text grows the chip past the 28dp those margins assume, and wraps it under the name.
  wrappedBadge: { marginVertical: 0 },
  nameLine: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: SPACING.sm,
  },
  nameText: { flexShrink: 1 },
  groupHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.sm,
    paddingLeft: SPACING.xs,
  },
  groupName: { flex: 1 },
  row: { flexDirection: "row", alignItems: "flex-start" },
  main: { flex: 1 },
  inset: { paddingLeft: SPACING.md, paddingVertical: SPACING.md },
  content: { gap: SPACING.xs },
  line: { flexDirection: "row", alignItems: "flex-start", gap: SPACING.md },
  stacked: { gap: SPACING.xxs },
  name: { flex: 1 },
  // The name wraps on two lines; a five-figure value must stay whole.
  values: { alignItems: "flex-end", flexShrink: 0, maxWidth: "70%" },
  badges: { flexDirection: "row", flexWrap: "wrap", gap: SPACING.xs },
});
