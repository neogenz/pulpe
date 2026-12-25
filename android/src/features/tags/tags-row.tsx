import { useTranslation } from "@/core/i18n/locale-store";
import { FormRow } from "@/core/ui/sheet-parts";

import { useTags } from "./tag-queries";

interface TagsRowProps {
  selectedIds: string[];
  onPress: () => void;
}

/** « Tags · Abonnements, Alimentation › », a row of a form card that opens the tag choice. */
export function TagsRow({ selectedIds, onPress }: TagsRowProps) {
  const { t } = useTranslation();
  const tags = useTags();
  const names = (tags.data ?? [])
    .filter((tag) => selectedIds.includes(tag.id))
    .map((tag) => tag.name);

  // Tags whose names have not loaded, or could not, are counted: « Aucun » would be false.
  const unnamed =
    tags.data === undefined && selectedIds.length > 0
      ? String(selectedIds.length)
      : t("settings.tags.none");

  return (
    <FormRow
      label={t("settings.tags.pickerTitle")}
      value={names.length > 0 ? names.join(", ") : unnamed}
      hasChevron
      onPress={onPress}
      testID="tags-row"
    />
  );
}
