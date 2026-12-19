import type { UserProfile } from "pulpe-shared";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { hapticSuccess } from "@/core/ui/haptics";
import { useTranslation } from "@/core/i18n/locale-store";
import { ActionButton } from "@/core/ui/action-button";
import { EntryError } from "@/core/ui/entry-error";
import { FormModal } from "@/core/ui/sheet";
import {
  SheetCaption,
  SheetLabel,
  SheetTextField,
} from "@/core/ui/sheet-parts";
import { SPACING } from "@/core/ui/theme";

import { useUpdateUserProfile } from "../account-queries";

/** `updateProfileSchema` accepts 1 to 50 characters on both names. */
const NAME_MAX_LENGTH = 50;

/**
 * The identity Pulpe greets you by. The email is shown but not editable: it is
 * the login itself, and changing it is a Supabase flow with its own
 * confirmation round-trip.
 */
export function ProfileSheet({
  isVisible,
  onDismiss,
  profile,
}: {
  isVisible: boolean;
  onDismiss: () => void;
  profile: UserProfile;
}) {
  const { t } = useTranslation();
  const update = useUpdateUserProfile();
  const [firstName, setFirstName] = useState(profile.firstName ?? "");
  const [lastName, setLastName] = useState(profile.lastName ?? "");

  // The server requires both, so a half-filled form has nothing to send.
  const isSubmittable =
    firstName.trim().length > 0 &&
    lastName.trim().length > 0 &&
    !update.isPending;

  function submit() {
    if (!isSubmittable) return;

    update.mutate(
      { firstName: firstName.trim(), lastName: lastName.trim() },
      {
        onSuccess: () => {
          hapticSuccess();
          onDismiss();
        },
      },
    );
  }

  return (
    <FormModal
      isVisible={isVisible}
      onDismiss={onDismiss}
      isBusy={update.isPending}
      title={t("settings.account.profile.title")}
      footer={
        <ActionButton
          onPress={submit}
          disabled={!isSubmittable}
          loading={update.isPending}
        >
          {t("settings.account.profile.save")}
        </ActionButton>
      }
    >
      <View style={styles.field}>
        <SheetLabel>{t("settings.account.profile.firstName")}</SheetLabel>
        <SheetTextField
          label={t("settings.account.profile.firstName")}
          value={firstName}
          onChangeText={setFirstName}
          maxLength={NAME_MAX_LENGTH}
          autoCapitalize="words"
          autoFocus
        />
      </View>
      <View style={styles.field}>
        <SheetLabel>{t("settings.account.profile.lastName")}</SheetLabel>
        <SheetTextField
          label={t("settings.account.profile.lastName")}
          value={lastName}
          onChangeText={setLastName}
          maxLength={NAME_MAX_LENGTH}
          autoCapitalize="words"
        />
      </View>
      <View style={styles.field}>
        <SheetLabel>{t("common.email")}</SheetLabel>
        <SheetTextField
          label={t("common.email")}
          value={profile.email}
          editable={false}
        />
        <SheetCaption>{t("settings.account.profile.emailHint")}</SheetCaption>
      </View>
      {update.isError && (
        <EntryError>{t("settings.account.profile.saveError")}</EntryError>
      )}
    </FormModal>
  );
}

const styles = StyleSheet.create({
  field: { gap: SPACING.xs + SPACING.xxs },
});
