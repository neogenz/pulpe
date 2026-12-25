import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { Appbar, Text, useTheme } from "react-native-paper";

import { useTranslation } from "@/core/i18n/locale-store";
import {
  BRAND_TYPE,
  SCREEN_PADDING,
  SPACING,
  TOUCH_BOX,
} from "@/core/ui/theme";

interface ScreenAppBarProps {
  /** Present on a pushed screen. */
  onBack?: () => void;
  /** What follows the arrow: a title, or a tab's actions. */
  children?: ReactNode;
  /**
   * The « grand titre » form of the boards: the bar keeps its actions alone and
   * the title, in Poppins ExtraBold, opens the content under it.
   */
  largeTitle?: string;
  /** One quiet line under the large title. */
  caption?: string;
}

/**
 * The top app bar of the tabs and of every screen without a centred title
 * (`NavTitle`). Paper paints a bar on `surface`, white, and the app draws edge
 * to edge: left as is, a white slab ran above the paper and into the status bar.
 */
export function ScreenAppBar({
  onBack,
  children,
  largeTitle,
  caption,
}: ScreenAppBarProps) {
  const theme = useTheme();
  const { t } = useTranslation();

  return (
    <>
      <Appbar.Header
        mode="small"
        elevated={false}
        style={{ backgroundColor: theme.colors.background }}
      >
        {onBack !== undefined && (
          <Appbar.BackAction
            style={TOUCH_BOX}
            onPress={onBack}
            accessibilityLabel={t("common.back")}
          />
        )}
        {children}
      </Appbar.Header>
      {largeTitle !== undefined && (
        <View style={styles.large}>
          <Text
            accessibilityRole="header"
            style={[BRAND_TYPE.pageTitle, { color: theme.colors.onBackground }]}
          >
            {largeTitle}
          </Text>
          {caption !== undefined && (
            <Text
              variant="bodyLarge"
              style={{ color: theme.colors.onSurfaceVariant }}
            >
              {caption}
            </Text>
          )}
        </View>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  large: { paddingHorizontal: SCREEN_PADDING, paddingBottom: SPACING.sm },
});
