import { CATEGORY_NAME_MAX_LENGTH } from "pulpe-shared";
import { type ComponentProps, useState } from "react";
import type { TextInput as NativeTextInput } from "react-native";
import { TextInput } from "react-native-paper";

import { useTranslation } from "@/core/i18n/locale-store";
import { ActionButton } from "@/core/ui/action-button";
import { FieldError } from "@/core/ui/field-error";
import { hapticSuccess } from "@/core/ui/haptics";
import { useFieldAutoFocus } from "@/core/ui/keyboard-scroll";
import { FormModal } from "@/core/ui/sheet";

import type { NetWorthGroup } from "../net-worth-sections";
import { useRenameAssetCategory } from "../net-worth-queries";

/** Inside the sheet, where the field can wait for it to be on screen. */
function NameInput(props: ComponentProps<typeof TextInput>) {
  const focus = useFieldAutoFocus<NativeTextInput>(true);
  return <TextInput mode="outlined" {...props} {...focus} />;
}

/** Renames one Type, opened from the menu of its card. Mounted only while open. */
export function RenameTypeSheet({
  type,
  onDismiss,
}: {
  type: NetWorthGroup;
  onDismiss: () => void;
}) {
  const { t } = useTranslation();
  const rename = useRenameAssetCategory();
  const [name, setName] = useState(type.name);
  const trimmed = name.trim();
  const canSave = trimmed !== "" && !rename.isPending;

  function save() {
    if (!canSave) return;
    if (trimmed === type.name) {
      onDismiss();
      return;
    }
    rename.mutate(
      { categoryId: type.id, changes: { name: trimmed } },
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
      isVisible
      onDismiss={onDismiss}
      isBusy={rename.isPending}
      title={t("netWorth.renameType")}
      footer={
        <>
          {rename.isError && (
            <FieldError visible>{t("netWorth.saveError")}</FieldError>
          )}
          <ActionButton
            onPress={save}
            disabled={!canSave}
            loading={rename.isPending}
          >
            {t("netWorth.form.save")}
          </ActionButton>
        </>
      }
    >
      <NameInput
        label={t("netWorth.typeName")}
        value={name}
        onChangeText={setName}
        maxLength={CATEGORY_NAME_MAX_LENGTH}
        onSubmitEditing={save}
      />
    </FormModal>
  );
}
