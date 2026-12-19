import type { BudgetTemplate } from "pulpe-shared";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { Switch } from "react-native-paper";

import { ActionButton } from "@/core/ui/action-button";
import { hapticSuccess } from "@/core/ui/haptics";
import { useTranslation } from "@/core/i18n/locale-store";
import { FormModal } from "@/core/ui/sheet";
import {
  FormCard,
  FormRow,
  SheetCaption,
  SheetLabel,
  SheetTextField,
} from "@/core/ui/sheet-parts";
import { SPACING } from "@/core/ui/theme";
import { FieldError } from "@/core/ui/field-error";

import { useCreateTemplate, useUpdateTemplate } from "../template-queries";

const NAME_MAX_LENGTH = 100;
const DESCRIPTION_MAX_LENGTH = 500;

interface TemplateFormSheetProps {
  isVisible: boolean;
  onDismiss: () => void;
  /** Absent when creating; the model being renamed otherwise. */
  template?: BudgetTemplate;
  onSaved: (template: BudgetTemplate) => void;
}

/**
 * A model's identity: what it is called, what it is for, and whether new months
 * start from it.
 *
 * Departure from iOS, which collects the first forecasts in the same form: here
 * a model is created empty and filled from its own screen, where the lines
 * already have an editor, a propagation prompt and a bulk bar. Asking the same
 * questions twice would have meant two forms drifting apart.
 */
export function TemplateFormSheet({
  isVisible,
  onDismiss,
  template,
  onSaved,
}: TemplateFormSheetProps) {
  const { t } = useTranslation();
  const create = useCreateTemplate();
  const update = useUpdateTemplate();
  const [name, setName] = useState(template?.name ?? "");
  const [description, setDescription] = useState(template?.description ?? "");
  const [isDefault, setDefault] = useState(template?.isDefault ?? false);

  const isEditing = template !== undefined;
  const mutation = isEditing ? update : create;
  const isSubmittable = name.trim().length > 0 && !mutation.isPending;

  function dismiss() {
    setName(template?.name ?? "");
    setDescription(template?.description ?? "");
    setDefault(template?.isDefault ?? false);
    create.reset();
    update.reset();
    onDismiss();
  }

  function submit() {
    if (!isSubmittable) return;

    const onSuccess = (saved: BudgetTemplate) => {
      hapticSuccess();
      onSaved(saved);
    };
    const trimmed = description.trim();

    if (template === undefined) {
      create.mutate(
        {
          name: name.trim(),
          isDefault,
          lines: [],
          ...(trimmed.length > 0 ? { description: trimmed } : {}),
        },
        { onSuccess },
      );
      return;
    }
    update.mutate(
      {
        templateId: template.id,
        changes: { name: name.trim(), description: trimmed, isDefault },
      },
      { onSuccess },
    );
  }

  return (
    <FormModal
      isVisible={isVisible}
      onDismiss={dismiss}
      isBusy={mutation.isPending}
      title={t(`templates.form.${isEditing ? "editTitle" : "createTitle"}`)}
      footer={
        <>
          {mutation.isError && (
            <FieldError visible>{t("templates.form.error")}</FieldError>
          )}

          <ActionButton
            onPress={submit}
            disabled={!isSubmittable}
            loading={mutation.isPending}
          >
            {t(`templates.form.${isEditing ? "save" : "create"}`)}
          </ActionButton>
        </>
      }
    >
      <View style={styles.field}>
        <SheetLabel>{t("templates.form.name")}</SheetLabel>
        <SheetTextField
          label={t("templates.form.name")}
          placeholder={t("templates.form.namePlaceholder")}
          value={name}
          onChangeText={setName}
          maxLength={NAME_MAX_LENGTH}
          autoFocus={!isEditing}
        />
      </View>

      <View style={styles.field}>
        <SheetLabel>{t("templates.form.description")}</SheetLabel>
        <SheetTextField
          label={t("templates.form.description")}
          placeholder={t("templates.form.descriptionPlaceholder")}
          value={description}
          onChangeText={setDescription}
          maxLength={DESCRIPTION_MAX_LENGTH}
          multiline
        />
      </View>

      <View style={styles.field}>
        <FormCard>
          <FormRow
            label={t("templates.form.default")}
            trailing={
              <Switch
                value={isDefault}
                onValueChange={setDefault}
                accessibilityLabel={t("templates.form.default")}
              />
            }
          />
        </FormCard>
        <SheetCaption>{t("templates.form.defaultHint")}</SheetCaption>
      </View>
    </FormModal>
  );
}

const styles = StyleSheet.create({
  field: { gap: SPACING.xs },
});
