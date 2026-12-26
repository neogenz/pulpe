import { type ReactNode, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useTheme } from "react-native-paper";

import { ActionButton } from "@/core/ui/action-button";
import { useKeyboardHeight } from "@/core/ui/keyboard-inset";
import { BRAND_TYPE, SPACING, TOUCH_TARGET } from "@/core/ui/theme";

interface PinScreenProps {
  testID?: string;
  /** Where this step sits in a ceremony ("Étape 1 sur 2"). */
  eyebrow?: string;
  /** Above the title: the avatar of a returning user. */
  mark?: ReactNode;
  title: string;
  subtitle?: string;
  /** The pad, or whatever the step asks for instead. */
  children: ReactNode;
  /** At the top right, as a link: signing out. */
  topAction?: { label: string; onPress: () => void; isDisabled?: boolean };
  /** At the bottom: a link to the other way, or a line saying what comes next. */
  footer?: ReactNode;
}

/**
 * The frame the vault steps share. Keeping it in one place is what stops
 * setup, unlock and recovery from drifting into three slightly different
 * screens: the user meets them as one moment.
 */
export function PinScreen({
  testID,
  eyebrow,
  mark,
  title,
  subtitle,
  children,
  topAction,
  footer,
}: PinScreenProps) {
  const theme = useTheme();
  const keyboardHeight = useKeyboardHeight();
  // The tallest header met so far: a step that says less must not move the pad
  // under a thumb already typing.
  const [headerHeight, setHeaderHeight] = useState(0);

  return (
    <SafeAreaView
      testID={testID}
      style={[styles.screen, { backgroundColor: theme.colors.background }]}
    >
      {/* The pad needs no keyboard, but a step may ask for one, and the window
          does not shrink for it (`keyboard-inset.ts`). Padding a scroll by the
          inset recentres the step in what the keys leave, and lets a step
          taller than that scroll rather than lose its top. With the keyboard
          down the padding is zero and the layout is the column it was. */}
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: keyboardHeight },
        ]}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.top}>
          {topAction !== undefined && (
            <ActionButton
              variant="text"
              size="small"
              disabled={topAction.isDisabled}
              onPress={topAction.onPress}
            >
              {topAction.label}
            </ActionButton>
          )}
        </View>

        <View style={styles.middle}>
          <View
            testID="pin-screen-header"
            onLayout={(event) => {
              const { height } = event.nativeEvent.layout;
              setHeaderHeight((held) => Math.max(held, height));
            }}
            style={[styles.header, { minHeight: headerHeight }]}
          >
            {mark}
            {eyebrow ? (
              <Text
                style={[
                  styles.eyebrow,
                  { color: theme.colors.onSurfaceVariant },
                ]}
              >
                {eyebrow}
              </Text>
            ) : null}
            <Text
              accessibilityRole="header"
              style={[
                BRAND_TYPE.pinTitle,
                styles.centred,
                { color: theme.colors.onSurface },
              ]}
            >
              {title}
            </Text>
            {subtitle ? (
              <Text
                style={[
                  styles.subtitle,
                  { color: theme.colors.onSurfaceVariant },
                ]}
              >
                {subtitle}
              </Text>
            ) : null}
          </View>

          {children}
        </View>

        <View style={styles.footer}>{footer}</View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { flexGrow: 1, paddingHorizontal: SPACING.md },
  top: {
    minHeight: TOUCH_TARGET,
    alignItems: "flex-end",
    justifyContent: "center",
  },
  middle: {
    flexGrow: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: SPACING.lg,
  },
  header: {
    alignItems: "center",
    justifyContent: "flex-end",
    gap: SPACING.sm,
    paddingHorizontal: SPACING.sm,
  },
  eyebrow: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "600",
    textAlign: "center",
  },
  centred: { textAlign: "center" },
  subtitle: { fontSize: 16, lineHeight: 23, textAlign: "center" },
  footer: {
    alignItems: "center",
    justifyContent: "center",
    minHeight: TOUCH_TARGET,
  },
});
