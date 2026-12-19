import { StyleSheet, Text, View } from "react-native";
import { useTheme } from "react-native-paper";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { DiscControl } from "./disc-control";
import { BRAND_TYPE, SCREEN_PADDING, SPACING, TOUCH_TARGET } from "./theme";

interface SheetPageHeaderProps {
  title: string;
  closeLabel: string;
  onClose: () => void;
}

/**
 * The top of a screen whose board is a sheet but which stays a page here, so
 * it keeps the system back: the cross in its paper disc at the left, the
 * Poppins title in the middle, as `FormModal` draws them.
 */
export function SheetPageHeader({
  title,
  closeLabel,
  onClose,
}: SheetPageHeaderProps) {
  const theme = useTheme();
  const { top } = useSafeAreaInsets();

  return (
    <View style={[styles.row, { paddingTop: top + SPACING.xs }]}>
      <DiscControl icon="close" label={closeLabel} onPress={onClose} />
      <Text
        accessibilityRole="header"
        numberOfLines={1}
        style={[
          BRAND_TYPE.barTitle,
          styles.title,
          { color: theme.colors.onSurface },
        ]}
      >
        {title}
      </Text>
      <View style={styles.slot} />
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.sm,
    paddingHorizontal: SCREEN_PADDING - SPACING.xs,
    paddingBottom: SPACING.xs,
  },
  title: { flex: 1, textAlign: "center" },
  slot: { width: TOUCH_TARGET },
});
