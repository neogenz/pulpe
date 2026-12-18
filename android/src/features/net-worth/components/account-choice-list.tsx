import { StyleSheet, View } from "react-native";
import { RadioButton, useTheme } from "react-native-paper";

import { useTranslation } from "@/core/i18n/locale-store";
import { Card } from "@/core/ui/card";
import { StateChip } from "@/core/ui/state-chip";
import { SPACING } from "@/core/ui/theme";
import { SettingsSection } from "@/features/account/components/settings-section";

import type { AccountChoices, Asset } from "pulpe-shared";

const NONE = "none";

interface AccountChoiceListProps {
  choices: AccountChoices<Asset>;
  /** The element id, `null` for « Aucun ». */
  value: string | null;
  onChange: (id: string | null) => void;
  /** The first choice, « Aucun » by default; `null` offers none. */
  noneLabel?: string | null;
}

/**
 * « Aucun », then what I have, what I owe, and the accounts apart from the budget: the one list behind the
 * « Compte » of a form and the « Compte par défaut » setting (CA1, CA28).
 */
export function AccountChoiceList({
  choices,
  value,
  onChange,
  noneLabel,
}: AccountChoiceListProps) {
  const { t } = useTranslation();
  const none = noneLabel === undefined ? t("netWorth.account.none") : noneLabel;
  const theme = useTheme();
  const groups = [
    { key: "own", title: t("netWorth.have"), assets: choices.own },
    { key: "owe", title: t("netWorth.owe"), assets: choices.owe },
    {
      key: "separated",
      title: t("netWorth.account.separatedGroup"),
      assets: choices.separated,
    },
  ].filter((group) => group.assets.length > 0);

  return (
    <RadioButton.Group
      value={value ?? NONE}
      onValueChange={(next) => onChange(next === NONE ? null : next)}
    >
      <View style={styles.groups}>
        {none !== null && (
          <Card mode="contained">
            <RadioButton.Item
              testID="account-none"
              value={NONE}
              label={none}
              accessibilityLabel={none}
            />
          </Card>
        )}
        {groups.map((group) => (
          <SettingsSection key={group.key} title={group.title}>
            {group.assets.map((asset) => (
              <View key={asset.id}>
                <RadioButton.Item
                  testID={`account-${asset.id}`}
                  value={asset.id}
                  label={asset.name}
                  accessibilityLabel={asset.name}
                />
                {/* « Dans le budget » marks what I have, and only when the list also holds accounts apart from the budget. */}
                {(group.key === "separated" ||
                  (group.key === "own" && choices.separated.length > 0)) && (
                  <View style={styles.badge}>
                    <StateChip tint={theme.colors.primary}>
                      {t(
                        group.key === "separated"
                          ? "netWorth.account.separatedBadge"
                          : "netWorth.account.inBudgetBadge",
                      )}
                    </StateChip>
                  </View>
                )}
              </View>
            ))}
          </SettingsSection>
        ))}
      </View>
    </RadioButton.Group>
  );
}

const styles = StyleSheet.create({
  groups: { gap: SPACING.lg },
  badge: {
    flexDirection: "row",
    paddingHorizontal: SPACING.md,
    paddingBottom: SPACING.sm,
  },
});
