import { router } from "expo-router";
import type { Tag } from "pulpe-shared";
import { useState } from "react";
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import {
  ActivityIndicator,
  Appbar,
  IconButton,
  useTheme,
} from "react-native-paper";

import { Card } from "@/core/ui/card";
import { useTranslation } from "@/core/i18n/locale-store";
import { ActionButton } from "@/core/ui/action-button";
import { ConfirmAlert } from "@/core/ui/confirm-alert";
import { EntryError } from "@/core/ui/entry-error";
import { useV2Colors } from "@/core/ui/scheme-colors";
import { ScreenAppBar } from "@/core/ui/screen-app-bar";
import { FormModal } from "@/core/ui/sheet";
import { SheetLabel, SheetTextField } from "@/core/ui/sheet-parts";

import {
  useCreateTag,
  useDeleteTag,
  useRenameTag,
  useTags,
} from "@/features/tags/tag-queries";
import { useKeyboardHeight } from "@/core/ui/keyboard-inset";
import {
  ROW_ACTION_ICON_SIZE,
  SCREEN_PADDING,
  SPACING,
  TOUCH_SLOP,
} from "@/core/ui/theme";
import { FieldError } from "@/core/ui/field-error";
import { usePullToRefresh } from "@/core/ui/pull-to-refresh";
import { SettingsSectionTitle } from "@/features/account/components/settings-section";
import { TAG_NAME_MAX_LENGTH } from "@/features/tags/tag-selection";

/** `tagCreateSchema` caps a name at 30 characters. */
/**
 * Personal tags, editable here rather than read-only as on iOS: this is the
 * only surface either mobile app offers for them, and a tag that can be
 * created but never renamed or removed accumulates typos forever.
 */
export default function TagsSettingsScreen() {
  const theme = useTheme();
  const v2 = useV2Colors();
  const { t } = useTranslation();
  const keyboardHeight = useKeyboardHeight();
  const tags = useTags();
  const pull = usePullToRefresh(() => tags.refetch());
  const create = useCreateTag();
  const rename = useRenameTag();
  const remove = useDeleteTag();
  const [draftName, setDraftName] = useState("");
  const [renamedTag, setRenamedTag] = useState<Tag | null>(null);
  const [renamedName, setRenamedName] = useState("");
  const [deletedTag, setDeletedTag] = useState<Tag | null>(null);

  const list = tags.data ?? [];
  const hasLoadError = tags.isError && tags.data === undefined;

  function submitDraft() {
    const name = draftName.trim();
    if (name.length === 0 || create.isPending || hasLoadError) return;

    create.mutate(name, { onSuccess: () => setDraftName("") });
  }

  function startRename(tag: Tag) {
    rename.reset();
    setRenamedTag(tag);
    setRenamedName(tag.name);
  }

  function startDelete(tag: Tag) {
    remove.reset();
    setDeletedTag(tag);
  }

  return (
    <View style={[styles.screen, { backgroundColor: theme.colors.background }]}>
      <ScreenAppBar largeTitle={t("settings.tags.title")}>
        <Appbar.BackAction
          hitSlop={TOUCH_SLOP}
          onPress={() => router.back()}
          accessibilityLabel={t("common.back")}
        />
      </ScreenAppBar>

      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: SPACING.xxl + keyboardHeight },
        ]}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl {...pull} />}
      >
        <View style={styles.addRow}>
          <View style={styles.addInput}>
            <SheetTextField
              label={t("settings.tags.newTag")}
              placeholder={t("settings.tags.newTag")}
              value={draftName}
              onChangeText={setDraftName}
              maxLength={TAG_NAME_MAX_LENGTH}
              onSubmitEditing={submitDraft}
              returnKeyType="done"
            />
          </View>
          <ActionButton
            variant="secondary"
            size="small"
            onPress={submitDraft}
            disabled={
              draftName.trim().length === 0 || create.isPending || hasLoadError
            }
            loading={create.isPending}
          >
            {t("settings.tags.add")}
          </ActionButton>
        </View>

        {create.isError && (
          <FieldError visible>{t("settings.tags.createError")}</FieldError>
        )}

        {tags.isPending ? (
          <ActivityIndicator accessibilityLabel={t("common.loading")} />
        ) : hasLoadError ? (
          <View style={styles.loadError}>
            <FieldError visible>{t("settings.tags.loadError")}</FieldError>
            <ActionButton
              variant="secondary"
              size="small"
              onPress={() => void tags.refetch()}
            >
              {t("common.retry")}
            </ActionButton>
          </View>
        ) : list.length === 0 ? (
          <Text
            style={[styles.empty, { color: theme.colors.onSurfaceVariant }]}
          >
            {t("settings.tags.empty")}
          </Text>
        ) : (
          <View style={styles.list}>
            <SettingsSectionTitle>
              {t("settings.tags.count", { count: list.length })}
            </SettingsSectionTitle>
            <Card mode="contained">
              <View style={styles.rows}>
                {list.map((tag, index) => (
                  <View key={tag.id}>
                    {index > 0 && (
                      <View
                        style={[styles.divider, { backgroundColor: v2.line }]}
                      />
                    )}
                    <View style={styles.row}>
                      <Text
                        numberOfLines={1}
                        style={[styles.name, { color: theme.colors.onSurface }]}
                      >
                        {tag.name}
                      </Text>
                      <IconButton
                        hitSlop={TOUCH_SLOP}
                        icon="pencil-outline"
                        size={ROW_ACTION_ICON_SIZE}
                        iconColor={v2.ink3}
                        style={styles.action}
                        onPress={() => startRename(tag)}
                        accessibilityLabel={t("settings.tags.renameA11y", {
                          name: tag.name,
                        })}
                      />
                      <IconButton
                        hitSlop={TOUCH_SLOP}
                        icon="delete-outline"
                        size={ROW_ACTION_ICON_SIZE}
                        iconColor={v2.ink3}
                        style={styles.action}
                        onPress={() => startDelete(tag)}
                        accessibilityLabel={t("settings.tags.deleteA11y", {
                          name: tag.name,
                        })}
                      />
                    </View>
                  </View>
                ))}
              </View>
            </Card>
          </View>
        )}
      </ScrollView>

      {renamedTag !== null && (
        <FormModal
          isVisible
          onDismiss={() => {
            if (!rename.isPending) setRenamedTag(null);
          }}
          isBusy={rename.isPending}
          title={t("settings.tags.renameTitle")}
          footer={
            <ActionButton
              disabled={renamedName.trim().length === 0 || rename.isPending}
              loading={rename.isPending}
              onPress={() => {
                rename.mutate(
                  { tagId: renamedTag.id, name: renamedName.trim() },
                  { onSuccess: () => setRenamedTag(null) },
                );
              }}
            >
              {t("settings.tags.rename")}
            </ActionButton>
          }
        >
          <View style={styles.field}>
            <SheetLabel>{t("settings.tags.name")}</SheetLabel>
            <SheetTextField
              label={t("settings.tags.name")}
              value={renamedName}
              onChangeText={setRenamedName}
              maxLength={TAG_NAME_MAX_LENGTH}
              autoFocus
              isInvalid={rename.isError}
            />
            {rename.isError && (
              <EntryError>{t("settings.tags.renameError")}</EntryError>
            )}
          </View>
        </FormModal>
      )}

      <ConfirmAlert
        isVisible={deletedTag !== null}
        onDismiss={() => {
          if (!remove.isPending) setDeletedTag(null);
        }}
        title={t("settings.tags.deleteTitle")}
        message={t("settings.tags.deleteDescription", {
          name: deletedTag?.name ?? "",
        })}
        confirmLabel={t("settings.tags.delete")}
        isDestructive
        isBusy={remove.isPending}
        error={remove.isError ? t("settings.tags.deleteError") : null}
        onConfirm={() => {
          if (deletedTag === null) return;
          remove.mutate(deletedTag.id, {
            onSuccess: () => setDeletedTag(null),
          });
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: {
    paddingHorizontal: SCREEN_PADDING,
    paddingTop: SPACING.sm,
    gap: SPACING.md,
    paddingBottom: SPACING.xxl,
  },
  addRow: { flexDirection: "row", alignItems: "center", gap: SPACING.sm },
  addInput: { flex: 1 },
  list: { gap: SPACING.sm - 2 },
  rows: { paddingLeft: SPACING.md, paddingRight: SPACING.xs },
  row: { flexDirection: "row", alignItems: "center", minHeight: 50 },
  name: { flex: 1, fontSize: 17, lineHeight: 22 },
  divider: { height: StyleSheet.hairlineWidth },
  action: { margin: 0 },
  empty: { fontSize: 15, lineHeight: 21 },
  field: { gap: SPACING.xs + SPACING.xxs },
  loadError: { alignItems: "flex-start" },
});
