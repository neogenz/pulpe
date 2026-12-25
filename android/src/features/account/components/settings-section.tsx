import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Switch, useTheme } from "react-native-paper";

import { Card } from "@/core/ui/card";
import { useRipple } from "@/core/ui/ripple";
import { useV2Colors } from "@/core/ui/scheme-colors";
import {
  EMPHASIS,
  ICON_SIZE,
  LEGEND_LABEL,
  RADIUS,
  SETTINGS_ROW,
  SPACING,
} from "@/core/ui/theme";

/** A group's name above its card: small, grey, never the accent (`.ghead`). */
export function SettingsSectionTitle({ children }: { children: string }) {
  const theme = useTheme();

  return (
    <Text
      accessibilityRole="header"
      style={[styles.title, { color: theme.colors.onSurfaceVariant }]}
    >
      {children}
    </Text>
  );
}

/** The quiet lines under a card (`.gfoot`). */
export function SettingsFootnote({
  children,
  align = "left",
}: {
  children: string;
  align?: "left" | "center";
}) {
  const theme = useTheme();

  return (
    <Text
      style={[
        styles.footnote,
        { color: theme.colors.onSurfaceVariant, textAlign: align },
      ]}
    >
      {children}
    </Text>
  );
}

/** One group: its grey title, its card of rows, and the note that explains it. */
export function SettingsSection({
  title,
  footnote,
  children,
}: {
  title?: string;
  footnote?: string;
  children: ReactNode;
}) {
  return (
    <View style={styles.section}>
      {title !== undefined && (
        <SettingsSectionTitle>{title}</SettingsSectionTitle>
      )}
      <Card mode="contained">
        <View style={styles.rows}>{children}</View>
      </Card>
      {footnote !== undefined && (
        <SettingsFootnote>{footnote}</SettingsFootnote>
      )}
    </View>
  );
}

/** The thin line between two rows of a card; the card's own padding insets it. */
function RowDivider() {
  const v2 = useV2Colors();
  return <View style={[styles.divider, { backgroundColor: v2.line }]} />;
}

/** What a row of the card says: a title and, under it, one grey line. */
function RowBody({
  title,
  description,
  titleColor,
}: {
  title: string;
  description?: string;
  titleColor?: string;
}) {
  const theme = useTheme();

  return (
    <View style={styles.body}>
      <Text
        numberOfLines={2}
        style={[
          styles.rowTitle,
          { color: titleColor ?? theme.colors.onSurface },
        ]}
      >
        {title}
      </Text>
      {description !== undefined && (
        <Text
          style={[
            styles.rowDescription,
            { color: theme.colors.onSurfaceVariant },
          ]}
        >
          {description}
        </Text>
      )}
    </View>
  );
}

/** The grey square a row opens with (`.sico`). */
function IconSquare({ icon, color }: { icon: string; color?: string }) {
  const theme = useTheme();
  const v2 = useV2Colors();

  return (
    <View style={[styles.square, { backgroundColor: v2.sunk }]}>
      <MaterialCommunityIcons
        name={icon as never}
        size={SETTINGS_ROW.glyph}
        color={color ?? theme.colors.onSurfaceVariant}
        importantForAccessibility="no"
      />
    </View>
  );
}

/**
 * A row of a settings card. A row that opens a screen ends on a chevron and one
 * that leaves the app on a diagonal arrow; the setting as it stands sits before
 * the chevron. A row with no `onPress` is a plain line.
 */
export function SettingsRow({
  testID,
  title,
  description,
  icon,
  /** Right-hand text: the setting as it stands, not what tapping does. */
  value,
  isExternal = false,
  isDestructive = false,
  isDisabled = false,
  isFirst = false,
  hasChevron = true,
  onPress,
}: {
  testID?: string;
  title: string;
  description?: string;
  icon?: string;
  value?: string;
  isExternal?: boolean;
  isDestructive?: boolean;
  isDisabled?: boolean;
  /** The first row of a card draws no line above it. */
  isFirst?: boolean;
  hasChevron?: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  const v2 = useV2Colors();
  const ripple = useRipple();
  const tint = isDestructive ? theme.colors.error : undefined;

  return (
    <>
      {!isFirst && <RowDivider />}
      <Pressable
        testID={testID}
        accessibilityRole="button"
        accessibilityState={{ disabled: isDisabled }}
        accessibilityLabel={[title, description, value]
          .filter((part) => part !== undefined)
          .join(", ")}
        disabled={isDisabled}
        onPress={onPress}
        android_ripple={ripple}
        style={[styles.row, isDisabled && { opacity: EMPHASIS.disabled }]}
      >
        {icon !== undefined && <IconSquare icon={icon} color={tint} />}
        <RowBody title={title} description={description} titleColor={tint} />
        {value !== undefined && (
          <Text
            numberOfLines={1}
            style={[styles.value, { color: theme.colors.onSurfaceVariant }]}
          >
            {value}
          </Text>
        )}
        {isExternal ? (
          <MaterialCommunityIcons
            name="arrow-top-right"
            size={ICON_SIZE.md}
            color={v2.ink3}
            importantForAccessibility="no"
          />
        ) : (
          hasChevron && (
            <MaterialCommunityIcons
              name="chevron-right"
              size={ICON_SIZE.lg}
              color={v2.ink3}
              importantForAccessibility="no"
            />
          )
        )}
      </Pressable>
    </>
  );
}

/** A row that turns a setting on or off; Material's switch stays. */
export function SettingsSwitchRow({
  testID,
  title,
  description,
  value,
  onValueChange,
  isFirst = false,
  isDisabled = false,
}: {
  testID?: string;
  title: string;
  description?: string;
  value: boolean;
  onValueChange: (next: boolean) => void;
  isFirst?: boolean;
  /** Held while the change it asks for is still in flight. */
  isDisabled?: boolean;
}) {
  return (
    <>
      {!isFirst && <RowDivider />}
      <View style={styles.row}>
        <RowBody title={title} description={description} />
        <Switch
          testID={testID}
          value={value}
          onValueChange={onValueChange}
          disabled={isDisabled}
          accessibilityLabel={title}
        />
      </View>
    </>
  );
}

/** A row that picks one value among several: the chosen one ends on a tick. */
export function SettingsChoiceRow({
  testID,
  title,
  isSelected,
  isFirst = false,
  onPress,
}: {
  testID?: string;
  title: string;
  isSelected: boolean;
  isFirst?: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  const ripple = useRipple();

  return (
    <>
      {!isFirst && <RowDivider />}
      <Pressable
        testID={testID}
        accessibilityRole="radio"
        accessibilityState={{ checked: isSelected }}
        accessibilityLabel={title}
        onPress={onPress}
        android_ripple={ripple}
        style={styles.row}
      >
        <RowBody title={title} />
        {isSelected && (
          <MaterialCommunityIcons
            name="check"
            size={ICON_SIZE.lg}
            color={theme.colors.primary}
            importantForAccessibility="no"
          />
        )}
      </Pressable>
    </>
  );
}

const styles = StyleSheet.create({
  section: { gap: SPACING.sm - 2 },
  title: {
    ...LEGEND_LABEL,
    fontWeight: "600",
    paddingHorizontal: SPACING.md,
  },
  footnote: { ...LEGEND_LABEL, paddingHorizontal: SPACING.md },
  rows: { paddingHorizontal: SPACING.md },
  divider: { height: StyleSheet.hairlineWidth },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.sm + SPACING.xs,
    minHeight: SETTINGS_ROW.minHeight,
    paddingVertical: SPACING.sm + 2,
  },
  square: {
    width: SETTINGS_ROW.square,
    height: SETTINGS_ROW.square,
    borderRadius: RADIUS.sm + 1,
    alignItems: "center",
    justifyContent: "center",
  },
  body: { flex: 1, minWidth: 0, gap: 3 },
  rowTitle: { fontSize: 16, lineHeight: 21, fontWeight: "600" },
  rowDescription: LEGEND_LABEL,
  value: { fontSize: 16, flexShrink: 0, maxWidth: "40%" },
});
