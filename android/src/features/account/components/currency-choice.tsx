import { router } from "expo-router";
import {
  CURRENCY_METADATA,
  SUPPORTED_CURRENCIES,
  type SupportedCurrency,
} from "pulpe-shared";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useTheme } from "react-native-paper";

import { useTranslation } from "@/core/i18n/locale-store";
import {
  captureCurrencyChanged,
  captureCurrencySelectorToggled,
} from "@/core/observability/product-events";
import { ConfirmAlert } from "@/core/ui/confirm-alert";
import { SegmentedPicker } from "@/core/ui/segmented-picker";
import { SPACING } from "@/core/ui/theme";
import { FALLBACK_CURRENCY } from "@/core/user-settings/fallback-currency";
import { useUserSettings } from "@/core/user-settings/user-settings-queries";
import { useUpdateUserSettings } from "@/features/account/account-queries";

import {
  SettingsRow,
  SettingsSection,
  SettingsSwitchRow,
} from "./settings-section";

/**
 * The « Devise » group of Préférences: the display currency as a segment, the
 * switch that adds a currency field to the movement forms, and the way to the
 * converter. Changing the currency converts nothing: only the symbol changes.
 */
export function CurrencyChoice({
  onNotice,
}: {
  onNotice: (message: string) => void;
}) {
  const theme = useTheme();
  const { t } = useTranslation();
  const settings = useUserSettings();
  const update = useUpdateUserSettings();
  const [pending, setPending] = useState<SupportedCurrency | null>(null);

  const currency = settings.data?.currency ?? FALLBACK_CURRENCY;

  function apply(next: SupportedCurrency) {
    setPending(null);
    update.mutate(
      { currency: next },
      {
        onSuccess: () => {
          captureCurrencyChanged(currency, next);
          onNotice(
            t("settings.currency.saved", {
              symbol: CURRENCY_METADATA[next].symbol,
            }),
          );
        },
        onError: () => onNotice(t("settings.currency.saveError")),
      },
    );
  }

  return (
    <>
      <SettingsSection
        title={t("settings.preferences.currencyTitle")}
        footnote={t("settings.currency.selectorDescription")}
      >
        <View style={styles.choice}>
          <SegmentedPicker
            value={currency}
            onValueChange={(next) => {
              if (next !== currency) setPending(next);
            }}
            buttons={SUPPORTED_CURRENCIES.map((candidate) => ({
              value: candidate,
              label: `${candidate} · ${t(`common.currencyName${candidate}`)}`,
              disabled: update.isPending,
            }))}
          />
          <Text
            style={[styles.caption, { color: theme.colors.onSurfaceVariant }]}
          >
            {t("settings.currency.description")}
          </Text>
        </View>
        {/* Without it the currency field never shows in the movement sheet. */}
        <SettingsSwitchRow
          title={t("settings.currency.selectorTitle")}
          isDisabled={update.isPending}
          value={settings.data?.showCurrencySelector === true}
          onValueChange={(next) =>
            update.mutate(
              { showCurrencySelector: next },
              {
                onSuccess: () => captureCurrencySelectorToggled(next),
                onError: () => onNotice(t("settings.currency.saveError")),
              },
            )
          }
        />
        <SettingsRow
          title={t("settings.currency.converter.title")}
          onPress={() => router.push("/settings/currency")}
        />
      </SettingsSection>

      <ConfirmAlert
        isVisible={pending !== null}
        onDismiss={() => setPending(null)}
        title={t("settings.currency.confirmTitle", { currency: pending ?? "" })}
        message={t("settings.currency.confirmBody", {
          symbol: pending === null ? "" : CURRENCY_METADATA[pending].symbol,
        })}
        confirmLabel={t("settings.currency.show", { currency: pending ?? "" })}
        cancelLabel={t("settings.currency.keep", { currency })}
        onConfirm={() => {
          if (pending !== null) apply(pending);
        }}
      />
    </>
  );
}

const styles = StyleSheet.create({
  choice: {
    gap: SPACING.sm,
    paddingTop: SPACING.sm,
    paddingBottom: SPACING.sm,
  },
  caption: { fontSize: 13, lineHeight: 18, paddingHorizontal: SPACING.xs },
});
