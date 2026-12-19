import { useKeyboardHeight } from "@/core/ui/keyboard-inset";
import { router } from "expo-router";
import { SUPPORTED_CURRENCIES, type SupportedCurrency } from "pulpe-shared";
import { useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { ActivityIndicator, Appbar, Text, useTheme } from "react-native-paper";

import { useTranslation } from "@/core/i18n/locale-store";
import { ActionButton } from "@/core/ui/action-button";
import { formatIsoDate } from "@/core/ui/date-format";
import { formatCurrency } from "@/core/ui/amount-format";
import { ScreenAppBar } from "@/core/ui/screen-app-bar";
import {
  SheetCaption,
  SheetLabel,
  SheetTextField,
} from "@/core/ui/sheet-parts";
import { SCREEN_PADDING, SPACING, TOUCH_SLOP } from "@/core/ui/theme";
import { useUserSettings } from "@/core/user-settings/user-settings-queries";
import { convertTypedAmount } from "@/features/account/currency-converter";
import { useCurrencyRate } from "@/features/account/currency-queries";

const FALLBACK_CURRENCY: SupportedCurrency = "CHF";
const RATE_DECIMALS = 4;

/** The converter between the two currencies, opened from Préférences. */
export default function CurrencyScreen() {
  const theme = useTheme();
  const keyboardHeight = useKeyboardHeight();
  const { locale, t } = useTranslation();
  const settings = useUserSettings();
  const [input, setInput] = useState("");

  const currency = settings.data?.currency ?? FALLBACK_CURRENCY;
  const target =
    SUPPORTED_CURRENCIES.find((candidate) => candidate !== currency) ??
    currency;
  const rate = useCurrencyRate(currency, target);
  const converted = convertTypedAmount(input, rate.data?.rate);

  return (
    <View style={[styles.screen, { backgroundColor: theme.colors.background }]}>
      <ScreenAppBar largeTitle={t("settings.currency.converter.title")}>
        <Appbar.BackAction
          hitSlop={TOUCH_SLOP}
          onPress={() => router.back()}
          accessibilityLabel={t("common.back")}
        />
      </ScreenAppBar>

      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: SPACING.xxl + keyboardHeight },
        ]}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.block}>
          <SheetCaption>{t("settings.currency.converter.hint")}</SheetCaption>
          <SheetLabel>{t("settings.currency.converter.from")}</SheetLabel>
          <SheetTextField
            label={t("settings.currency.converter.input", { currency })}
            value={input}
            onChangeText={setInput}
            keyboardType="decimal-pad"
            placeholder={`0 ${currency}`}
          />
          <SheetLabel>{t("settings.currency.converter.to")}</SheetLabel>
          <SheetTextField
            label={t("settings.currency.converter.output", {
              currency: target,
            })}
            value={converted === null ? "" : formatCurrency(converted, target)}
            placeholder={`0 ${target}`}
            editable={false}
          />
          <SheetCaption>{t("settings.currency.converter.auto")}</SheetCaption>
          <RateFooter
            isLoading={rate.isFetching}
            hasFailed={rate.isError}
            onRetry={() => void rate.refetch()}
            info={
              rate.data === undefined
                ? null
                : t("settings.currency.converter.rate", {
                    base: rate.data.base,
                    rate: rate.data.rate.toFixed(RATE_DECIMALS),
                    target: rate.data.target,
                    date: formatIsoDate(rate.data.date, locale),
                  })
            }
          />
        </View>
      </ScrollView>
    </View>
  );
}

function RateFooter({
  isLoading,
  hasFailed,
  info,
  onRetry,
}: {
  isLoading: boolean;
  hasFailed: boolean;
  info: string | null;
  onRetry: () => void;
}) {
  const theme = useTheme();
  const { t } = useTranslation();
  const muted = { color: theme.colors.onSurfaceVariant };

  if (isLoading) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator size="small" />
        <Text variant="bodySmall" style={muted}>
          {t("settings.currency.converter.loading")}
        </Text>
      </View>
    );
  }
  if (hasFailed) {
    return (
      <View style={styles.block}>
        <Text variant="bodySmall" style={muted}>
          {t("settings.currency.converter.failed")}
        </Text>
        <ActionButton variant="text" onPress={onRetry}>
          {t("settings.currency.converter.retry")}
        </ActionButton>
      </View>
    );
  }
  return info === null ? null : (
    <Text variant="bodySmall" style={muted}>
      {info}
    </Text>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: {
    paddingHorizontal: SCREEN_PADDING,
    paddingTop: SPACING.sm,
    gap: SPACING.lg - 2,
    paddingBottom: SPACING.xxl,
  },
  block: { gap: SPACING.sm },
  loading: { flexDirection: "row", alignItems: "center", gap: SPACING.sm },
});
