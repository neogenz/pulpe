import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { StyleSheet, View } from "react-native";
import { IconButton, Surface, Text } from "react-native-paper";

import { useTranslation } from "@/core/i18n/locale-store";
import { ActionButton } from "@/core/ui/action-button";
import { useV2Colors } from "@/core/ui/scheme-colors";
import { ICON_SIZE, RADIUS, SPACING, TOUCH_TARGET } from "@/core/ui/theme";

import { dismissTip, type TipId, useTipsStore } from "./tips-store";

interface TooltipAction {
  label: string;
  onPress: () => void;
}

type IconName = React.ComponentProps<typeof MaterialCommunityIcons>["name"];

interface TooltipProps {
  id: TipId;
  title: string;
  message: string;
  icon: IconName;
  action?: TooltipAction;
}

/**
 * An inline card, not a popover: RN has no popover primitive worth its weight,
 * and iOS's `TipView` is itself a card sitting in the list. Renders nothing
 * once answered, so callers can mount it unconditionally.
 */
export function Tooltip({ id, title, message, icon, action }: TooltipProps) {
  const { t } = useTranslation();
  const v2 = useV2Colors();
  const isDismissed = useTipsStore((state) => state.dismissedIds.includes(id));

  if (isDismissed) return null;

  return (
    <Surface
      mode="flat"
      style={[styles.card, { backgroundColor: v2.accentWash }]}
    >
      <View style={styles.header}>
        <MaterialCommunityIcons
          name={icon}
          size={ICON_SIZE.md}
          color={v2.accentInk}
        />
        <Text
          variant="titleSmall"
          style={[styles.title, { color: v2.accentInk }]}
        >
          {title}
        </Text>
        <IconButton
          icon="close"
          size={ICON_SIZE.md}
          onPress={() => dismissTip(id)}
          accessibilityLabel={t("common.close")}
          iconColor={v2.accentInk}
          style={styles.close}
        />
      </View>

      <Text variant="bodyMedium" style={{ color: v2.accentInk }}>
        {message}
      </Text>

      {action !== undefined && (
        <ActionButton
          variant="text"
          onPress={() => {
            dismissTip(id);
            action.onPress();
          }}
          style={styles.action}
        >
          {action.label}
        </ActionButton>
      )}
    </Surface>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: RADIUS.card,
    padding: SPACING.md,
    gap: SPACING.xs,
  },
  header: { flexDirection: "row", alignItems: "center", gap: SPACING.xs },
  title: { flex: 1 },
  // Holds the 48dp target without letting the close button set the card's height.
  close: { margin: 0, width: TOUCH_TARGET, height: TOUCH_TARGET },
  action: { alignSelf: "flex-start" },
});
