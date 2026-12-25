import type { ComponentProps } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Snackbar, useTheme } from "react-native-paper";

import { HandTick } from "@/core/ui/hand-marks";
import { FAB_CLEARANCE, LEGEND_LABEL, RADIUS, SPACING } from "@/core/ui/theme";

type SnackbarProps = ComponentProps<typeof Snackbar>;

interface NoticeProps extends SnackbarProps {
  /**
   * The screen underneath has a FAB. Android stacks by elevation before it
   * stacks by tree order, so a FAB drawn at level 6 comes out on top of a
   * snackbar at level 3 however late the snackbar is written — the way out is
   * not to overlap it at all, and M3 puts the snackbar above the FAB anyway.
   */
  clearsFab?: boolean;
  /** A quieter line under the message: what the message is about. */
  caption?: string;
  /** Opens with the hand-drawn tick: the message says something was done. */
  confirms?: boolean;
}

/**
 * Every toast in the app, on the V2 board: a white card with ink text and a
 * green action, in both schemes — `ToastView` on iOS. MD3 asks a snackbar to
 * invert its surroundings; the override is local to this component because
 * `inverseSurface` is read by other Paper components, and it is not wrong
 * there.
 */
export function Notice({
  clearsFab = false,
  caption,
  confirms = false,
  children,
  wrapperStyle,
  style,
  ...rest
}: NoticeProps) {
  const theme = useTheme();
  const hasBody = caption !== undefined || confirms;

  return (
    <Snackbar
      {...rest}
      theme={{
        colors: {
          inverseSurface: theme.dark
            ? theme.colors.elevation.level3
            : theme.colors.surface,
          inverseOnSurface: theme.colors.onSurface,
          inversePrimary: theme.colors.primary,
        },
      }}
      style={[{ borderRadius: RADIUS.toast }, style]}
      wrapperStyle={[clearsFab && { bottom: FAB_CLEARANCE }, wrapperStyle]}
    >
      {hasBody ? (
        <View style={styles.row}>
          {confirms && <HandTick />}
          <View style={styles.text}>
            <Text style={[styles.message, { color: theme.colors.onSurface }]}>
              {children}
            </Text>
            {caption !== undefined && (
              <Text
                style={[LEGEND_LABEL, { color: theme.colors.onSurfaceVariant }]}
              >
                {caption}
              </Text>
            )}
          </View>
        </View>
      ) : (
        children
      )}
    </Snackbar>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.sm + SPACING.xs,
  },
  text: { flexShrink: 1, gap: 1 },
  message: { fontSize: 15, lineHeight: 20, fontWeight: "600" },
});
