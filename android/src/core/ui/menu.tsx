import { useEffect, useRef, type ComponentProps } from "react";
import {
  BackHandler,
  type StyleProp,
  StyleSheet,
  View,
  type ViewStyle,
} from "react-native";
import {
  Icon,
  Menu as PaperMenu,
  Text,
  TouchableRipple,
  useTheme,
} from "react-native-paper";

import { useV2Colors } from "./scheme-colors";
import { ICON_SIZE, SPACING, TOUCH_TARGET } from "./theme";

/**
 * Every ⋮ menu in the app. Paper's Menu closes on Back but does not consume
 * the press, so the screen behind it pops too. While the menu is open, Back
 * only closes it.
 */
export function Menu(props: ComponentProps<typeof PaperMenu>) {
  const { visible, onDismiss } = props;
  // Callers pass an inline onDismiss: a ref keeps one Back listener for as
  // long as the menu is open. Refreshed before the effect that reads it.
  const onDismissRef = useRef(onDismiss);

  useEffect(() => {
    onDismissRef.current = onDismiss;
  });

  useEffect(() => {
    if (!visible) return;
    const subscription = BackHandler.addEventListener(
      "hardwareBackPress",
      () => {
        onDismissRef.current?.();
        return true;
      },
    );
    return () => subscription.remove();
  }, [visible]);

  return <PaperMenu {...props} />;
}

Menu.Item = PaperMenu.Item;

type IconSource = ComponentProps<typeof Icon>["source"];

interface MenuHintItemProps {
  title: string;
  /** What the entry does, or why it cannot be chosen yet. */
  hint: string;
  leadingIcon?: IconSource;
  trailingIcon?: IconSource;
  disabled?: boolean;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
}

/**
 * A menu entry with a sentence under its title. Paper's `Menu.Item` holds a
 * title on one line: two lines nested in it vanish as soon as they fill its
 * width, and the entry is left with its icon alone.
 */
export function MenuHintItem({
  title,
  hint,
  leadingIcon,
  trailingIcon,
  disabled = false,
  onPress,
  style,
}: MenuHintItemProps) {
  const { colors } = useTheme();
  const v2 = useV2Colors();
  const iconColor = disabled
    ? colors.onSurfaceDisabled
    : colors.onSurfaceVariant;

  return (
    <TouchableRipple
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="menuitem"
      accessibilityState={{ disabled }}
      style={[styles.entry, style]}
    >
      <View style={styles.row}>
        {leadingIcon !== undefined && (
          <Icon source={leadingIcon} size={ICON_SIZE.lg} color={iconColor} />
        )}
        <View
          style={[
            styles.text,
            leadingIcon !== undefined && styles.textAfterIcon,
          ]}
        >
          <Text
            variant="bodyLarge"
            maxFontSizeMultiplier={ENTRY_MAX_FONT_SCALE}
            style={{
              color: disabled ? colors.onSurfaceDisabled : colors.onSurface,
            }}
          >
            {title}
          </Text>
          <Text
            variant="bodySmall"
            maxFontSizeMultiplier={ENTRY_MAX_FONT_SCALE}
            style={{ color: disabled ? v2.ink3 : colors.onSurfaceVariant }}
          >
            {hint}
          </Text>
        </View>
        {trailingIcon !== undefined && (
          <Icon source={trailingIcon} size={ICON_SIZE.lg} color={iconColor} />
        )}
      </View>
    </TouchableRipple>
  );
}

/** Where Paper stops growing the title of the entries beside this one. */
const ENTRY_MAX_FONT_SCALE = 1.5;

// The insets are Paper's own, so both kinds of entries line up.
const styles = StyleSheet.create({
  entry: {
    minHeight: TOUCH_TARGET,
    justifyContent: "center",
    paddingHorizontal: 12,
    paddingVertical: SPACING.xs,
  },
  row: { flexDirection: "row" },
  text: { flexGrow: 1, flexShrink: 1, marginLeft: 4 },
  textAfterIcon: { marginLeft: 12 },
});
