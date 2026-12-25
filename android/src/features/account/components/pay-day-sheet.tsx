import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useTheme } from "react-native-paper";

import { useTranslation } from "@/core/i18n/locale-store";
import { readRemindersEnabled } from "@/core/notifications/reminder-flags";
import { scheduleMonthlyReminder } from "@/core/notifications/scheduler";
import { ActionButton } from "@/core/ui/action-button";
import {
  capitalizeFirst,
  formatDayNumber,
  formatMonthName,
} from "@/core/ui/date-format";
import { EntryError } from "@/core/ui/entry-error";
import { useRipple } from "@/core/ui/ripple";
import { useV2Colors } from "@/core/ui/scheme-colors";
import { FormModal } from "@/core/ui/sheet";
import { SheetCaption } from "@/core/ui/sheet-parts";
import {
  BRAND_TYPE,
  ICON_SIZE,
  LEGEND_LABEL,
  RADIUS,
  SPACING,
  TABULAR_DIGITS,
  TOUCH_TARGET,
} from "@/core/ui/theme";
import { useUserSettings } from "@/core/user-settings/user-settings-queries";
import { useUpdateUserSettings } from "@/features/account/account-queries";
import { payDayPeriodBounds } from "@/features/account/pay-day-period";

const DAYS = Array.from({ length: 31 }, (_, index) => index + 1);
const COLUMNS = 7;
/**
 * The disc itself, kept at 44 so seven of them still fit across a phone — at 48
 * the grid drops to six columns and stops reading as a month. `CELL_SLOP`
 * carries the target to `TOUCH_TARGET` without widening anything: the rows are
 * `SPACING.sm` apart, so the slops never overlap.
 */
const CELL_SIZE = 44;
const CELL_SLOP = (TOUCH_TARGET - CELL_SIZE) / 2;

/**
 * The day the budget month restarts, in a sheet over Préférences as the board
 * draws it. Mounted only while open, so each opening starts from the saved day.
 * Stored as `null` for the 1st, which is what "no shift" means everywhere the
 * period is computed: sending 1 would be a second way to say the same thing.
 */
export function PayDaySheet({ onDismiss }: { onDismiss: () => void }) {
  const theme = useTheme();
  const v2 = useV2Colors();
  const { locale, t } = useTranslation();
  const ripple = useRipple({ radius: CELL_SIZE / 2 });
  const settings = useUserSettings();
  const update = useUpdateUserSettings();
  const [selectedDay, setSelectedDay] = useState(
    settings.data?.payDayOfMonth ?? 1,
  );

  const now = new Date();
  const month = now.getMonth() + 1;
  const year = now.getFullYear();
  const { start, end } = payDayPeriodBounds(
    month,
    year,
    selectedDay === 1 ? null : selectedDay,
    `${locale}-CH`,
  );
  const monthName = formatMonthName(month, year, `${locale}-CH`);

  function submit() {
    const payDayOfMonth = selectedDay === 1 ? null : selectedDay;

    update.mutate(
      { payDayOfMonth },
      {
        onSuccess: () => {
          // The reminder fires on the pay day, so moving the day moves it —
          // when there is one. The system grant outlives the in-app switch, so
          // it is the switch that says whether to arm anything.
          if (readRemindersEnabled()) {
            void scheduleMonthlyReminder(payDayOfMonth);
          }
          onDismiss();
        },
      },
    );
  }

  return (
    <FormModal
      isVisible
      onDismiss={onDismiss}
      isBusy={update.isPending}
      title={t("settings.payDay.title")}
      footer={
        <ActionButton
          onPress={submit}
          disabled={update.isPending}
          loading={update.isPending}
        >
          {t("settings.payDay.save", {
            day: formatDayNumber(selectedDay, locale),
          })}
        </ActionButton>
      }
    >
      <View style={styles.intro}>
        <Text
          accessibilityRole="header"
          style={[BRAND_TYPE.emptyTitle, { color: theme.colors.onSurface }]}
        >
          {t("settings.payDay.startTitle")}
        </Text>
        <Text
          style={[styles.description, { color: theme.colors.onSurfaceVariant }]}
        >
          {t("settings.payDay.description")}
        </Text>
      </View>

      <View style={styles.grid}>
        {DAYS.map((day) => {
          const isSelected = day === selectedDay;

          return (
            <View key={day} style={styles.column}>
              <Pressable
                onPress={() => setSelectedDay(day)}
                android_ripple={ripple}
                hitSlop={CELL_SLOP}
                accessibilityRole="button"
                accessibilityState={{ selected: isSelected }}
                accessibilityLabel={t("settings.payDay.dayLabel", {
                  day: formatDayNumber(day, locale),
                })}
                style={[
                  styles.cell,
                  {
                    backgroundColor: isSelected
                      ? v2.accentWash
                      : theme.colors.surface,
                    borderColor: isSelected ? theme.colors.primary : v2.line,
                    borderWidth: isSelected ? 2 : 1,
                  },
                ]}
              >
                <Text
                  style={[
                    BRAND_TYPE.rowAmount,
                    TABULAR_DIGITS,
                    {
                      color: isSelected ? v2.accentInk : theme.colors.onSurface,
                    },
                  ]}
                >
                  {day}
                </Text>
              </Pressable>
            </View>
          );
        })}
      </View>

      <View style={[styles.impact, { backgroundColor: v2.sunk }]}>
        <Text
          style={[
            LEGEND_LABEL,
            styles.impactLabel,
            { color: theme.colors.onSurfaceVariant },
          ]}
        >
          {t("settings.payDay.budgetTitle", {
            month: capitalizeFirst(monthName, locale),
          })}
        </Text>
        <View
          accessible
          accessibilityLabel={t("settings.payDay.periodReading", {
            start,
            end,
          })}
          style={styles.fromTo}
        >
          <Text
            style={[BRAND_TYPE.impactFigure, { color: theme.colors.onSurface }]}
          >
            {start}
          </Text>
          <MaterialCommunityIcons
            name="arrow-right"
            size={ICON_SIZE.sm + 2}
            color={theme.colors.onSurface}
            importantForAccessibility="no"
            style={styles.arrow}
          />
          <Text
            style={[BRAND_TYPE.impactFigure, { color: theme.colors.onSurface }]}
          >
            {end}
          </Text>
        </View>
        <SheetCaption>{t("settings.payDay.calendarNote")}</SheetCaption>
        {selectedDay > 28 && (
          <SheetCaption>{t("settings.payDay.shortMonths")}</SheetCaption>
        )}
      </View>

      {update.isError && (
        <EntryError>{t("settings.payDay.saveError")}</EntryError>
      )}
    </FormModal>
  );
}

const styles = StyleSheet.create({
  intro: { gap: SPACING.xs + SPACING.xxs },
  description: { fontSize: 15, lineHeight: 21 },
  // Seven equal columns across the width, so the last row's three days sit
  // under the first three instead of spreading out.
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    rowGap: SPACING.sm + SPACING.xxs,
  },
  column: { width: `${100 / COLUMNS}%`, alignItems: "center" },
  cell: {
    width: CELL_SIZE,
    height: CELL_SIZE,
    borderRadius: RADIUS.full,
    alignItems: "center",
    justifyContent: "center",
  },
  impact: {
    gap: SPACING.xs,
    paddingVertical: SPACING.sm + SPACING.xs,
    paddingHorizontal: SPACING.md - 2,
    borderRadius: RADIUS.tile,
  },
  impactLabel: { fontWeight: "600" },
  fromTo: { flexDirection: "row", alignItems: "baseline", gap: SPACING.sm },
  arrow: { alignSelf: "center" },
});
