import { StyleSheet, View } from "react-native";
import { useTheme } from "react-native-paper";

import { useTranslation } from "@/core/i18n/locale-store";
import { IconDisc } from "@/core/ui/icon-disc";
import { LedgerCard, LedgerRow } from "@/core/ui/ledger";
import { SectionHeader } from "@/core/ui/section-header";
import { SPACING } from "@/core/ui/theme";

import { startSubtitle } from "../home-presentation";
import { HandNoteSlot } from "./home-todo-card";

interface HomeStartCardProps {
  /** The first names waiting to be pointed, in the order the home lists them. */
  uncheckedNames: string[];
  uncheckedCount: number;
  onAddFirstExpense: () => void;
  onPoint: () => void;
}

/**
 * « À faire » on a first month: the two gestures of a start. Add a first expense, then point what already went through the
 * account. `HomeStartCard` on iOS.
 */
export function HomeStartCard({
  uncheckedNames,
  uncheckedCount,
  onAddFirstExpense,
  onPoint,
}: HomeStartCardProps) {
  const { t } = useTranslation();
  const theme = useTheme();

  return (
    <View style={styles.section}>
      <SectionHeader title={t("home.todo.title")} />
      <LedgerCard testID="home-start-card" dividerInset={SPACING.md}>
        <LedgerRow
          testID="home-start-add"
          leading={<IconDisc name="plus" tint={theme.colors.primary} />}
          title={t("home.start.addTitle")}
          subtitle={t("home.start.addHint")}
          hasChevron
          onPress={onAddFirstExpense}
        />
        {uncheckedCount > 0 ? (
          <LedgerRow
            testID="home-start-point"
            leading={
              <IconDisc
                name="check-circle-outline"
                tint={theme.colors.primary}
              />
            }
            title={t("home.start.pointTitle")}
            subtitle={startSubtitle(t, uncheckedNames, uncheckedCount)}
            hasChevron
            onPress={onPoint}
          />
        ) : null}
      </LedgerCard>
      {/* After the card, so the arrow is drawn over its top edge. */}
      <HandNoteSlot>{t("home.todo.hint")}</HandNoteSlot>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: SPACING.sm + SPACING.xs },
});
