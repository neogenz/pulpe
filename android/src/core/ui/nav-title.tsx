import { type ReactNode, useState } from "react";
import { StyleSheet, View } from "react-native";
import { Appbar, Text, useTheme } from "react-native-paper";

import { useTranslation } from "@/core/i18n/locale-store";
import {
  BRAND_TYPE,
  SCREEN_PADDING,
  SPACING,
  TOUCH_TARGET,
  TOUCH_BOX,
} from "@/core/ui/theme";

/** The bar keeps its height: past this size its second line would be cut. */
const MAX_FONT_SCALE = 1.3;

interface NavTitleProps {
  title: string;
  /** One quiet line under the title: a month's period, a goal's target. */
  caption?: string;
  /** Present on a pushed screen. */
  onBack?: () => void;
  /** Names where back leads, when « Retour » alone would not say it. */
  backLabel?: string;
  /** `Appbar.Action`s, trailing. */
  children?: ReactNode;
}

/**
 * The bar of the screens whose board centres a Poppins title with a caption
 * under it. Paper's `subtitle` is deprecated, so the two lines are composed in
 * `title`. The bar is the paper of the screen: no tint, no elevation.
 */
export function NavTitle({
  title,
  caption,
  onBack,
  backLabel,
  children,
}: NavTitleProps) {
  const theme = useTheme();
  const { t } = useTranslation();
  const [trailingWidth, setTrailingWidth] = useState(0);
  // Paper centres the title between what sits on each side of it, so a bar
  // with two actions and no arrow would drift left: a blank of the same width
  // as the actions (less the arrow, when there is one) puts it back in the middle.
  const balance = Math.max(
    0,
    trailingWidth - (onBack === undefined ? 0 : TOUCH_TARGET),
  );

  return (
    <Appbar.Header
      mode="center-aligned"
      elevated={false}
      style={{ backgroundColor: theme.colors.background }}
    >
      {onBack === undefined && children !== undefined && (
        <View style={{ width: balance }} />
      )}
      {onBack !== undefined && (
        <Appbar.BackAction
          style={TOUCH_BOX}
          color={theme.colors.onBackground}
          onPress={onBack}
          accessibilityLabel={backLabel ?? t("common.back")}
        />
      )}
      <Appbar.Content
        title={
          <View style={styles.title}>
            <Text
              accessibilityRole="header"
              numberOfLines={1}
              maxFontSizeMultiplier={MAX_FONT_SCALE}
              style={[
                BRAND_TYPE.barTitle,
                { color: theme.colors.onBackground },
              ]}
            >
              {title}
            </Text>
            {caption !== undefined && (
              <Text
                variant="bodySmall"
                numberOfLines={1}
                maxFontSizeMultiplier={MAX_FONT_SCALE}
                style={{ color: theme.colors.onSurfaceVariant }}
              >
                {caption}
              </Text>
            )}
          </View>
        }
      />
      {children !== undefined && (
        <View
          style={styles.trailing}
          onLayout={(event) => setTrailingWidth(event.nativeEvent.layout.width)}
        >
          {children}
        </View>
      )}
    </Appbar.Header>
  );
}

const styles = StyleSheet.create({
  title: { alignItems: "center" },
  // The bar's own 4 already sits at the edge: the boards keep 16 from it.
  trailing: {
    flexDirection: "row",
    alignItems: "center",
    paddingRight: SCREEN_PADDING - SPACING.xs,
  },
});
