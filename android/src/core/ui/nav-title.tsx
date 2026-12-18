import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { Appbar, Text, useTheme } from "react-native-paper";

import { useTranslation } from "@/core/i18n/locale-store";
import { BRAND_TYPE } from "@/core/ui/theme";

interface NavTitleProps {
  title: string;
  /** One quiet line under the title: a month's period, a goal's target. */
  caption?: string;
  /** Present on a pushed screen. */
  onBack?: () => void;
  /** `Appbar.Action`s, trailing. */
  children?: ReactNode;
}

/**
 * The bar of the screens whose board centres a Poppins title with a caption
 * under it. Paper's `subtitle` is deprecated, so the two lines are composed in
 * `title`. The bar is the paper of the screen: no tint, no elevation.
 */
export function NavTitle({ title, caption, onBack, children }: NavTitleProps) {
  const theme = useTheme();
  const { t } = useTranslation();

  return (
    <Appbar.Header
      mode="center-aligned"
      elevated={false}
      style={{ backgroundColor: theme.colors.background }}
    >
      {onBack !== undefined && (
        <Appbar.BackAction
          color={theme.colors.onBackground}
          onPress={onBack}
          accessibilityLabel={t("common.back")}
        />
      )}
      <Appbar.Content
        title={
          <View style={styles.title}>
            <Text
              accessibilityRole="header"
              numberOfLines={1}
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
                style={{ color: theme.colors.onSurfaceVariant }}
              >
                {caption}
              </Text>
            )}
          </View>
        }
      />
      {children}
    </Appbar.Header>
  );
}

const styles = StyleSheet.create({
  title: { alignItems: "center" },
});
