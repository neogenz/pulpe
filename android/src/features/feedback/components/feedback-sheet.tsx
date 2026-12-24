import Constants from "expo-constants";
import { useMutation } from "@tanstack/react-query";
import type { FeedbackCreate } from "pulpe-shared";
import { useEffect, useState } from "react";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { IconButton, useTheme } from "react-native-paper";

import { useTranslation } from "@/core/i18n/locale-store";
import {
  captureFeedbackCancelled,
  captureFeedbackSubmitted,
  captureFeedbackViewed,
  type FeedbackSource,
} from "@/core/observability/product-events";
import { useSessionStore } from "@/core/auth/session-store";
import { ActionButton } from "@/core/ui/action-button";
import { EntryDisc } from "@/core/ui/entry-disc";
import { FieldError } from "@/core/ui/field-error";
import { hapticSuccess } from "@/core/ui/haptics";
import { FieldBlock } from "@/core/ui/keyboard-scroll";
import { useRipple } from "@/core/ui/ripple";
import { useCardSurface, useV2Colors } from "@/core/ui/scheme-colors";
import { FormModal } from "@/core/ui/sheet";
import { SheetLabel, SheetTextField } from "@/core/ui/sheet-parts";
import {
  BRAND_TYPE,
  ICON_SIZE,
  LEGEND_LABEL,
  RADIUS,
  SPACING,
  TOUCH_BOX,
} from "@/core/ui/theme";

import { submitFeedback } from "../feedback-api";
import { markFeedbackSubmitted } from "../feedback-prompt";

/** Same unit as the contract: Unicode code points, not UTF-16 units. */
const COMMENT_MAX_CODE_POINTS = 1_000;
const RATINGS = [1, 2, 3, 4, 5] as const;
const AREAS = [
  "onboarding",
  "budgetClarity",
  "currentMonth",
  "futurePlanning",
  "homeClarity",
] as const;

type Area = (typeof AREAS)[number];
type Rating = (typeof RATINGS)[number];

function RatingStars({
  value,
  onChange,
  context,
  size = 32,
}: {
  value: Rating | null;
  onChange: (rating: Rating) => void;
  context?: string;
  size?: number;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const v2 = useV2Colors();

  return (
    <View style={styles.stars}>
      {RATINGS.map((rating) => (
        <IconButton
          style={TOUCH_BOX}
          key={rating}
          icon={value !== null && rating <= value ? "star" : "star-outline"}
          iconColor={
            value !== null && rating <= value
              ? theme.colors.primary
              : v2.pointRing
          }
          size={size}
          onPress={() => onChange(rating)}
          selected={value === rating}
          accessibilityLabel={[
            context,
            t(`settings.feedback.ratings.${rating}`),
          ]
            .filter(Boolean)
            .join(", ")}
          accessibilityState={{ selected: value === rating }}
        />
      ))}
    </View>
  );
}

/**
 * Private feedback: an overall rating, optionally per-area ratings and a
 * comment. Mirrors `FeedbackSheet` on iOS. Mount it only while open — its
 * state starts empty and its `viewed` event fires on mount.
 */
export function FeedbackSheet({
  onDismiss,
  source,
}: {
  onDismiss: () => void;
  source: FeedbackSource;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const cardSurface = useCardSurface();
  const ripple = useRipple();
  const userId = useSessionStore((state) => state.user?.id);
  const [overall, setOverall] = useState<Rating | null>(null);
  const [areas, setAreas] = useState<Partial<Record<Area, Rating>>>({});
  const [comment, setComment] = useState("");
  const [showsDetails, setShowsDetails] = useState(false);
  const send = useMutation({ mutationFn: submitFeedback });

  useEffect(() => {
    captureFeedbackViewed(source);
    // Once per opening: `source` is fixed for the lifetime of the mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const trimmedComment = comment.trim();
  const canSubmit = overall !== null && !send.isPending;

  function close() {
    if (!send.isSuccess) captureFeedbackCancelled(source);
    onDismiss();
  }

  function submit() {
    if (overall === null || !canSubmit) return;
    const feedback: FeedbackCreate = {
      overallRating: overall,
      ...areas,
      comment: trimmedComment.length > 0 ? trimmedComment : undefined,
      appVersion: Constants.expoConfig?.version ?? "0",
      platform: "android",
    };
    send.mutate(feedback, {
      onSuccess: () => {
        hapticSuccess();
        if (userId !== undefined) markFeedbackSubmitted(userId);
        captureFeedbackSubmitted(source, {
          rating: overall,
          hasComment: trimmedComment.length > 0,
          hasDetails: Object.keys(areas).length > 0,
        });
      },
    });
  }

  return (
    <FormModal
      isVisible
      onDismiss={close}
      isBusy={send.isPending}
      showsCloseButton={false}
      footer={
        send.isSuccess ? (
          <ActionButton onPress={close}>{t("common.close")}</ActionButton>
        ) : (
          <>
            {send.isError && (
              <FieldError visible>{t("settings.feedback.error")}</FieldError>
            )}
            <ActionButton
              onPress={submit}
              disabled={!canSubmit}
              loading={send.isPending}
            >
              {t("settings.feedback.send")}
            </ActionButton>
            <ActionButton
              variant="text"
              onPress={close}
              disabled={send.isPending}
            >
              {t("settings.feedback.later")}
            </ActionButton>
          </>
        )
      }
    >
      <View style={styles.intro}>
        <EntryDisc icon="message-outline" />
        <Text
          accessibilityRole="header"
          style={[
            BRAND_TYPE.sheetHeading,
            styles.title,
            { color: theme.colors.onSurface },
          ]}
        >
          {t("settings.feedback.title")}
        </Text>
        {!send.isSuccess && (
          <View style={styles.privacy}>
            <MaterialCommunityIcons
              name="lock-outline"
              size={ICON_SIZE.sm}
              color={theme.colors.onSurfaceVariant}
              importantForAccessibility="no"
            />
            <Text
              style={[
                styles.privacyText,
                { color: theme.colors.onSurfaceVariant },
              ]}
            >
              {t("settings.feedback.privacy")}
            </Text>
          </View>
        )}
      </View>

      {send.isSuccess ? (
        <Text style={[styles.question, { color: theme.colors.onSurface }]}>
          {t("settings.feedback.thanks")}
        </Text>
      ) : (
        <>
          <View style={[styles.card, cardSurface]}>
            <Text style={[styles.question, { color: theme.colors.onSurface }]}>
              {t("settings.feedback.overallQuestion")}
            </Text>
            <RatingStars value={overall} onChange={setOverall} size={34} />
            {overall !== null && (
              <Text style={[styles.rating, { color: theme.colors.primary }]}>
                {t(`settings.feedback.ratings.${overall}`)}
              </Text>
            )}
          </View>

          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: showsDetails }}
            android_ripple={ripple}
            onPress={() => setShowsDetails((open) => !open)}
            style={styles.detailsRow}
          >
            <MaterialCommunityIcons
              name={
                showsDetails ? "minus-circle-outline" : "plus-circle-outline"
              }
              size={ICON_SIZE.lg}
              color={theme.colors.primary}
              importantForAccessibility="no"
            />
            <View style={styles.detailsText}>
              <Text
                style={[styles.detailsTitle, { color: theme.colors.onSurface }]}
              >
                {t("settings.feedback.detailsTitle")}
              </Text>
              <Text
                style={[LEGEND_LABEL, { color: theme.colors.onSurfaceVariant }]}
              >
                {t("settings.feedback.detailsDescription", {
                  count: AREAS.length,
                })}
              </Text>
            </View>
          </Pressable>

          {showsDetails && (
            <View style={styles.details}>
              {AREAS.map((area) => (
                <View key={area} style={styles.area}>
                  <Text
                    style={[styles.areaName, { color: theme.colors.onSurface }]}
                  >
                    {t(`settings.feedback.areas.${area}`)}
                  </Text>
                  <RatingStars
                    value={areas[area] ?? null}
                    onChange={(rating) =>
                      setAreas((current) => ({ ...current, [area]: rating }))
                    }
                    context={t(`settings.feedback.areas.${area}`)}
                  />
                </View>
              ))}
              <FieldBlock>
                <SheetLabel>{t("settings.feedback.commentLabel")}</SheetLabel>
                <SheetTextField
                  label={t("settings.feedback.commentLabel")}
                  placeholder={t("settings.feedback.commentPlaceholder")}
                  value={comment}
                  onChangeText={(value) =>
                    setComment(
                      Array.from(value)
                        .slice(0, COMMENT_MAX_CODE_POINTS)
                        .join(""),
                    )
                  }
                  multiline
                />
              </FieldBlock>
            </View>
          )}
        </>
      )}
    </FormModal>
  );
}

const styles = StyleSheet.create({
  intro: { alignItems: "center", gap: SPACING.sm + 2, paddingTop: SPACING.sm },
  title: { textAlign: "center" },
  privacy: { flexDirection: "row", alignItems: "center", gap: SPACING.sm - 2 },
  privacyText: { fontSize: 15, lineHeight: 21 },
  card: {
    alignItems: "center",
    gap: SPACING.sm + SPACING.xs,
    paddingVertical: SPACING.md + SPACING.xs,
    paddingHorizontal: SPACING.md,
    borderRadius: RADIUS.card,
  },
  question: {
    fontSize: 17,
    lineHeight: 23,
    fontWeight: "600",
    textAlign: "center",
  },
  rating: { fontSize: 15, lineHeight: 20, fontWeight: "600" },
  stars: { flexDirection: "row", justifyContent: "center" },
  detailsRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.sm + SPACING.xs,
    minHeight: 52,
    paddingHorizontal: SPACING.xs,
  },
  detailsText: { flex: 1, gap: 2 },
  detailsTitle: { fontSize: 16, lineHeight: 21, fontWeight: "600" },
  details: { gap: SPACING.md },
  area: { gap: SPACING.xs },
  areaName: { fontSize: 16, lineHeight: 21 },
});
