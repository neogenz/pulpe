import Constants from "expo-constants";
import { useMutation } from "@tanstack/react-query";
import {
  API_ERROR_CODES,
  suggestionCategorySchema,
  type SuggestionCategory,
} from "pulpe-shared";
import { useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useTheme } from "react-native-paper";

import { isApiError } from "@/core/api/api-error";
import { useTranslation } from "@/core/i18n/locale-store";
import { captureSuggestionSent } from "@/core/observability/product-events";
import { ActionButton } from "@/core/ui/action-button";
import { EntryDisc } from "@/core/ui/entry-disc";
import { FieldError } from "@/core/ui/field-error";
import { FilterChip } from "@/core/ui/filter-chip";
import { hapticSuccess } from "@/core/ui/haptics";
import { FieldBlock } from "@/core/ui/keyboard-scroll";
import { FormModal } from "@/core/ui/sheet";
import { SheetLabel, SheetTextField } from "@/core/ui/sheet-parts";
import { BRAND_TYPE, SPACING } from "@/core/ui/theme";

import { sendSuggestion } from "../suggestion-api";

/** Same unit as the contract: Unicode code points, not UTF-16 units. */
const MESSAGE_MAX_CODE_POINTS = 2_000;
const TOO_MANY_REQUESTS = 429;

/** The hourly throttle answers 429 too: only the daily limit has its own code. */
function errorKey(error: unknown) {
  if (!isApiError(error)) return "settings.suggestion.error";
  if (error.code === API_ERROR_CODES.SUGGESTION_DAILY_LIMIT) {
    return "settings.suggestion.limitReached";
  }
  return error.status === TOO_MANY_REQUESTS
    ? "settings.suggestion.rateLimited"
    : "settings.suggestion.error";
}

/**
 * The "Une idée ? Un souci ?" form. Mount it only while open: its fields start
 * empty each time. `onSent` is the parent's cue to close it and say thanks.
 */
export function SuggestionSheet({
  onDismiss,
  onSent,
}: {
  onDismiss: () => void;
  onSent: () => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const [category, setCategory] = useState<SuggestionCategory>();
  const [message, setMessage] = useState("");
  const send = useMutation({ mutationFn: sendSuggestion });
  // `isPending` only turns true at the next render: a quick double tap sent the
  // message twice before the button was disabled.
  const isSending = useRef(false);

  const trimmedMessage = message.trim();
  const canSubmit = trimmedMessage.length > 0 && !send.isPending;

  function submit() {
    if (!canSubmit || isSending.current) return;
    isSending.current = true;
    send.mutate(
      {
        category,
        message: trimmedMessage,
        platform: "android",
        appVersion: Constants.expoConfig?.version ?? "0",
        screen: "settings",
      },
      {
        onSuccess: () => {
          hapticSuccess();
          captureSuggestionSent(category);
          onSent();
        },
        onSettled: () => {
          isSending.current = false;
        },
      },
    );
  }

  return (
    <FormModal
      isVisible
      onDismiss={onDismiss}
      isBusy={send.isPending}
      footer={
        <>
          {send.isError && (
            <FieldError visible>{t(errorKey(send.error))}</FieldError>
          )}
          <ActionButton
            onPress={submit}
            disabled={!canSubmit}
            loading={send.isPending}
          >
            {t("settings.suggestion.send")}
          </ActionButton>
        </>
      }
    >
      <View style={styles.intro}>
        <EntryDisc icon="lightbulb-on-outline" />
        <Text
          accessibilityRole="header"
          style={[
            BRAND_TYPE.sheetHeading,
            styles.title,
            { color: theme.colors.onSurface },
          ]}
        >
          {t("settings.suggestion.title")}
        </Text>
        <Text
          style={[styles.introText, { color: theme.colors.onSurfaceVariant }]}
        >
          {t("settings.suggestion.intro")}
        </Text>
      </View>
      <View style={styles.chips}>
        {suggestionCategorySchema.options.map((value) => (
          <FilterChip
            key={value}
            selected={category === value}
            onPress={() =>
              setCategory((current) => (current === value ? undefined : value))
            }
          >
            {t(`settings.suggestion.categories.${value}`)}
          </FilterChip>
        ))}
      </View>
      <FieldBlock>
        <SheetLabel>{t("settings.suggestion.messageLabel")}</SheetLabel>
        <SheetTextField
          label={t("settings.suggestion.messageLabel")}
          placeholder={t("settings.suggestion.messagePlaceholder")}
          value={message}
          onChangeText={(value) =>
            setMessage(
              Array.from(value).slice(0, MESSAGE_MAX_CODE_POINTS).join(""),
            )
          }
          multiline
          isMessage
        />
      </FieldBlock>
    </FormModal>
  );
}

const styles = StyleSheet.create({
  intro: { alignItems: "center", gap: SPACING.sm + 2, paddingTop: SPACING.sm },
  title: { textAlign: "center" },
  introText: { fontSize: 15, lineHeight: 21, textAlign: "center" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: SPACING.sm },
});
