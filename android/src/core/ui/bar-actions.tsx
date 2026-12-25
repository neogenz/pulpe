import { Pressable, StyleSheet, Text, View } from "react-native";
import { Appbar, useTheme } from "react-native-paper";

import { useSessionStore } from "@/core/auth/session-store";
import { sessionFirstName } from "@/core/auth/session-first-name";
import { useTranslation } from "@/core/i18n/locale-store";
import {
  toggleAmountVisibility,
  useAmountVisibility,
} from "@/core/ui/amount-visibility";
import { useRipple } from "@/core/ui/ripple";
import { useCardSurface, useV2Colors } from "@/core/ui/scheme-colors";
import { BRAND_TYPE, TOUCH_TARGET, TOUCH_BOX } from "@/core/ui/theme";

/** The round buttons the boards put at the right of a bar: 44 drawn, 48 to touch. */
const DISC = 44;

/** Hides or shows every amount; the wash says it is on. */
export function AmountsToggleAction() {
  const theme = useTheme();
  const v2 = useV2Colors();
  const { t } = useTranslation();
  const areHidden = useAmountVisibility((state) => state.areAmountsHidden);
  const cardSurface = useCardSurface();

  return (
    <Appbar.Action
      style={[!areHidden && cardSurface, TOUCH_BOX]}
      testID="home-amounts-toggle"
      icon={areHidden ? "eye-off-outline" : "eye-outline"}
      iconColor={areHidden ? v2.accentInk : theme.colors.onSurface}
      containerColor={areHidden ? v2.accentWash : theme.colors.surface}
      onPress={toggleAmountVisibility}
      accessibilityLabel={t(
        areHidden ? "home.hero.showAmounts" : "home.hero.hideAmounts",
      )}
      accessibilityState={{ selected: areHidden }}
    />
  );
}

interface AccountActionProps {
  testID?: string;
  onPress: () => void;
}

/** The account, as the initial of its first name when the session carries one. */
export function AccountAction({
  testID = "home-account",
  onPress,
}: AccountActionProps) {
  const v2 = useV2Colors();
  const ripple = useRipple({ radius: DISC / 2 });
  const { t } = useTranslation();
  const initial = useSessionStore((state) =>
    sessionFirstName(state.user)?.charAt(0).toLocaleUpperCase(),
  );

  if (initial === undefined) {
    return (
      <Appbar.Action
        style={TOUCH_BOX}
        testID={testID}
        icon="account-circle-outline"
        onPress={onPress}
        accessibilityLabel={t("home.accountAccessibility")}
      />
    );
  }

  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      android_ripple={ripple}
      accessibilityRole="button"
      accessibilityLabel={t("home.accountAccessibility")}
      style={styles.target}
    >
      <View style={[styles.disc, { backgroundColor: v2.accentWash }]}>
        <Text
          importantForAccessibility="no"
          style={[BRAND_TYPE.rowAmount, { color: v2.accentInk }]}
        >
          {initial}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  target: {
    width: TOUCH_TARGET,
    height: TOUCH_TARGET,
    alignItems: "center",
    justifyContent: "center",
  },
  disc: {
    width: DISC,
    height: DISC,
    borderRadius: DISC / 2,
    alignItems: "center",
    justifyContent: "center",
  },
});
