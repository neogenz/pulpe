import type {
  SavingsGoal,
  SavingsGoalProgress,
  SavingsGoalStatus,
  SupportedCurrency,
} from "pulpe-shared";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import { ActivityIndicator, FAB, useTheme } from "react-native-paper";

import { usePushOnce } from "@/core/navigation/push-once";
import { useTranslation } from "@/core/i18n/locale-store";
import { useFabOnScroll } from "@/core/ui/fab-on-scroll";
import { Amount } from "@/core/ui/amount";
import { LedgerCard, LedgerRow } from "@/core/ui/ledger";
import { SectionHeader } from "@/core/ui/section-header";
import { StateChip } from "@/core/ui/state-chip";
import { useAmountMasking } from "@/core/ui/amount-visibility";
import { formatAmount } from "@/core/ui/amount-format";
import { InlineQueryError } from "@/core/ui/inline-query-error";
import { PlaceholderScreen } from "@/core/ui/placeholder-screen";
import { TabHeader } from "@/core/ui/tab-header";
import {
  ACCESSIBLE_FONT_SCALE,
  BRAND_TYPE,
  FAB_CLEARANCE,
  SPACING,
} from "@/core/ui/theme";
import { EmptyCard } from "@/core/ui/empty-card";
import { useHeroColors } from "@/core/ui/scheme-colors";
import { HighlightedSentence } from "@/core/ui/text-highlight";
import { useUserSettings } from "@/core/user-settings/user-settings-queries";
import { usePullToRefresh } from "@/core/ui/pull-to-refresh";
import { GoalFormSheet } from "@/features/savings-goals/components/goal-form-sheet";
import { GoalsIntro } from "@/features/savings-goals/components/goals-intro";
import {
  hasSeenGoalsIntro,
  markGoalsIntroSeen,
} from "@/features/savings-goals/goals-intro-gate";
import {
  BLANK_LINE,
  GoalTile,
  NewGoalTile,
} from "@/features/savings-goals/components/goal-tile";
import {
  goalKeys,
  useSavingsGoals,
  useSavingsGoalsProgress,
} from "@/features/savings-goals/goals-queries";

const FALLBACK_CURRENCY: SupportedCurrency = "CHF";

export default function GoalsScreen() {
  // Repaints this screen when amounts are hidden or shown; the masking
  // itself lives in the formatters.
  useAmountMasking();
  const theme = useTheme();
  const hero = useHeroColors();
  const push = usePushOnce();
  const queryClient = useQueryClient();
  const { t } = useTranslation();
  const fab = useFabOnScroll();
  const hasLargeText = useWindowDimensions().fontScale >= ACCESSIBLE_FONT_SCALE;
  const settings = useUserSettings();
  const goals = useSavingsGoals();
  const { byGoalId: progressById, hasFailed: hasProgressFailed } =
    useSavingsGoalsProgress(goals.data ?? []);
  // The progressions too: the total and the tiles read them, not the list.
  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: goalKeys.all });
  const pull = usePullToRefresh(refresh);
  // Read once, at mount: the flag is written the moment the intro is answered,
  // and re-reading it mid-render would make the intro vanish under the user.
  const [isIntroVisible, setIntroVisible] = useState(
    () => !hasSeenGoalsIntro(),
  );
  const [isCreating, setCreating] = useState(false);
  // The « Pour commencer » preset the form opens with.
  const [presetName, setPresetName] = useState<string | undefined>();

  const currency = settings.data?.currency ?? FALLBACK_CURRENCY;
  const payDayOfMonth = settings.data?.payDayOfMonth ?? null;

  const header = <TabHeader title={t("goals.list.title")} />;

  if (goals.isPending || settings.isPending) {
    return (
      <View
        style={[styles.screen, { backgroundColor: theme.colors.background }]}
      >
        {/* The intro, still to be seen, has no title of its own. */}
        {!isIntroVisible && header}
        <View style={styles.centered}>
          <ActivityIndicator accessibilityLabel={t("common.loading")} />
        </View>
      </View>
    );
  }

  const create = (name?: string) => {
    setPresetName(name);
    setCreating(true);
  };

  if (
    (goals.isError && goals.data === undefined) ||
    (settings.isError && settings.data === undefined)
  ) {
    return (
      <View
        style={[styles.screen, { backgroundColor: theme.colors.background }]}
      >
        {header}
        <PlaceholderScreen
          icon="cloud-off-outline"
          title={t("goals.list.loadErrorTitle")}
          hint={t("common.loadErrorHint")}
          action={{
            label: t("common.retry"),
            onPress: () =>
              void Promise.all([goals.refetch(), settings.refetch()]),
          }}
        />
      </View>
    );
  }

  if (isIntroVisible) {
    return (
      <GoalsIntro
        currency={currency}
        onComplete={(shouldCreate) => {
          markGoalsIntroSeen();
          setIntroVisible(false);
          setCreating(shouldCreate);
        }}
      />
    );
  }

  const list = goals.data ?? [];
  const activeGoals = list.filter((goal) => goal.status === "ACTIVE");
  const otherSections = RESTING_ORDER.map((status) => ({
    status,
    goals: list.filter((goal) => goal.status === status),
  })).filter((section) => section.goals.length > 0);
  // The board's one highlight: all that is set aside, reached goals included.
  // Unknown until every goal is read, or it would show too little.
  const progresses = list.map((goal) => progressById[goal.id]);
  const total = progresses.every((progress) => progress !== undefined)
    ? progresses.reduce((sum, progress) => sum + progress.confirmed, 0)
    : null;
  // Two columns of large text would break a goal's name mid-word.
  const tileSlot = hasLargeText ? styles.wideSlot : styles.tileSlot;
  const open = (goal: SavingsGoal) => push(`/goal/${goal.id}`);

  return (
    // The app bar carries the status bar inset; asking the safe area for the
    // top edge too would double it.
    <View style={[styles.screen, { backgroundColor: theme.colors.background }]}>
      {header}
      {list.length === 0 ? (
        <ScrollView contentContainerStyle={styles.content}>
          <EmptyCard
            icon="bullseye"
            title={t("goals.list.emptyTitle")}
            hint={t("goals.list.emptyHint")}
            action={{
              label: t("goals.list.create"),
              onPress: () => create(),
            }}
          />
          <Starters onPick={create} />
        </ScrollView>
      ) : (
        <ScrollView
          testID="goals-scroll"
          contentContainerStyle={styles.content}
          {...fab.scrollProps}
          refreshControl={<RefreshControl {...pull} />}
        >
          {hasProgressFailed ? (
            <InlineQueryError onRetry={() => void refresh()} />
          ) : (
            <HighlightedSentence
              style={{ ...styles.total, color: hero.support }}
              markStyle={{ ...styles.totalMark, color: hero.ink }}
            >
              {total === null
                ? BLANK_LINE
                : t("goals.list.totalSet", {
                    amount: formatAmount(total, currency),
                  })}
            </HighlightedSentence>
          )}
          <View style={styles.section}>
            <SectionHeader title={t("goals.list.sections.ACTIVE")} />
            <View style={styles.tiles}>
              {activeGoals.map((goal) => (
                <View key={goal.id} style={tileSlot}>
                  <GoalTile
                    goal={goal}
                    progress={progressById[goal.id]}
                    currency={currency}
                    onPress={() => open(goal)}
                  />
                </View>
              ))}
              <View style={tileSlot}>
                <NewGoalTile onPress={() => create()} />
              </View>
            </View>
          </View>
          {otherSections.map((section) => (
            <View key={section.status} style={styles.section}>
              <SectionHeader
                title={t(`goals.list.sections.${section.status}`)}
              />
              <LedgerCard dividerInset={SPACING.md}>
                {section.goals.map((goal) => (
                  <GoalRow
                    key={goal.id}
                    goal={goal}
                    progress={progressById[goal.id]}
                    currency={currency}
                    onPress={() => open(goal)}
                  />
                ))}
              </LedgerCard>
            </View>
          ))}
        </ScrollView>
      )}

      {/* The empty state names the action itself; once there is a list, the
          plus sign carries it. */}
      {list.length > 0 && (
        <FAB
          testID="goals-create"
          visible={fab.isFabVisible}
          icon="plus"
          color={theme.colors.onPrimary}
          style={[styles.fab, { backgroundColor: theme.colors.primary }]}
          onPress={() => create()}
          accessibilityLabel={t("goals.list.addAccessibility")}
        />
      )}

      <GoalFormSheet
        key={presetName ?? "blank"}
        isVisible={isCreating}
        onDismiss={() => setCreating(false)}
        currency={currency}
        payDayOfMonth={payDayOfMonth}
        initialName={presetName}
        onSaved={() => setCreating(false)}
      />
    </View>
  );
}

const HALF_GUTTER = SPACING.xs + SPACING.xxs;

const RESTING_ORDER: SavingsGoalStatus[] = ["PAUSED", "COMPLETED"];

/**
 * A paused or reached goal as a quiet row: its name, a tag for its state, what
 * it holds, and the chevron that opens it. Only active goals are tiles.
 */
function GoalRow({
  goal,
  progress,
  currency,
  onPress,
}: {
  goal: SavingsGoal;
  progress: SavingsGoalProgress | undefined;
  currency: SupportedCurrency;
  onPress: () => void;
}) {
  const theme = useTheme();
  const { t } = useTranslation();

  return (
    <LedgerRow
      testID={`goal-row-${goal.id}`}
      title={goal.name}
      subtitle={
        <StateChip tint={theme.colors.onSurfaceVariant}>
          {t(
            goal.status === "PAUSED"
              ? "goals.list.sections.PAUSED"
              : "goals.status.COMPLETED",
          )}
        </StateChip>
      }
      trailing={
        progress === undefined ? undefined : (
          <Amount size="row" numberOfLines={1}>
            {formatAmount(progress.confirmed, currency)}
          </Amount>
        )
      }
      hasChevron
      onPress={onPress}
    />
  );
}

/** « Pour commencer »: three starting points; each opens the form with its name. */
function Starters({ onPick }: { onPick: (name: string) => void }) {
  const { t } = useTranslation();
  const starters = [
    ["cushion", "cushionHint"],
    ["trip", "tripHint"],
    ["purchase", "purchaseHint"],
  ] as const;

  return (
    <View style={styles.section}>
      <SectionHeader title={t("goals.list.starter.title")} />
      <LedgerCard dividerInset={SPACING.md}>
        {starters.map(([name, hint]) => (
          <LedgerRow
            key={name}
            title={t(`goals.list.starter.${name}`)}
            subtitle={t(`goals.list.starter.${hint}`)}
            hasChevron
            onPress={() => onPick(t(`goals.list.starter.${name}`))}
          />
        ))}
      </LedgerCard>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  centered: { flex: 1, alignItems: "center", justifyContent: "center" },
  content: {
    padding: SPACING.md,
    gap: SPACING.lg,
    paddingBottom: FAB_CLEARANCE,
  },
  section: { gap: SPACING.sm },
  total: { fontSize: 17, lineHeight: 24 },
  totalMark: BRAND_TYPE.totalMark,
  // Two columns with a 12dp gutter: half-width slots padded by half of it.
  tiles: {
    flexDirection: "row",
    flexWrap: "wrap",
    marginHorizontal: -HALF_GUTTER,
  },
  tileSlot: { width: "50%", padding: HALF_GUTTER },
  wideSlot: { width: "100%", padding: HALF_GUTTER },
  fab: { position: "absolute", right: SPACING.md, bottom: SPACING.md },
});
