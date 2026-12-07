import DateTimePicker from "@react-native-community/datetimepicker";
import {
  accountChoices,
  type AssetHistoryTransfer,
  type NetWorth,
  nameStartsWithVowel,
  transferToHint,
} from "pulpe-shared";
import { useState } from "react";
import { Button, Text, useTheme } from "react-native-paper";

import { useTranslation } from "@/core/i18n/locale-store";
import { AmountField } from "@/core/ui/amount-field";
import { formatRelativeDay } from "@/core/ui/date-format";
import { FieldError } from "@/core/ui/field-error";
import { hapticSuccess } from "@/core/ui/haptics";
import { FormModal } from "@/core/ui/sheet";
import {
  type EffectContext,
  NO_EFFECT_CONTEXT,
  transferEffectOf,
} from "@/features/budget-details/month-impact";
import {
  effectBlockFor,
  ImpactBlock,
  ImpactConfirmSheet,
} from "@/features/budget-details/components/impact-confirm-sheet";

import {
  canSubmitTransfer,
  changeTransferFrom,
  newTransferDraft,
  storedTransferDraft,
  transferCreateBody,
  transferItems,
  transferUpdateBody,
} from "../transfer-draft";
import { transferLabelText } from "../transfer-label";
import {
  useCreateTransfer,
  useDeleteTransfer,
  useUpdateTransfer,
} from "../net-worth-queries";
import { AccountField } from "./account-field";

interface TransferSheetProps {
  netWorth: NetWorth;
  /** « De » of a new transfer. */
  fromId?: string;
  /** The transfer being edited, as a history line carries it. */
  transfer?: AssetHistoryTransfer;
  onDismiss: () => void;
}

/**
 * Notes, edits or deletes a transfer between two accounts, or edits the
 * amount of a « Création de … » line. Mounted only while open, so every
 * opening starts from a fresh draft.
 */
export function TransferSheet({
  netWorth,
  fromId = "",
  transfer,
  onDismiss,
}: TransferSheetProps) {
  const theme = useTheme();
  const { locale, t } = useTranslation();
  const createTransfer = useCreateTransfer();
  const updateTransfer = useUpdateTransfer();
  const deleteTransfer = useDeleteTransfer();
  const accounts = netWorth.assets;
  const baseCurrency = netWorth.totals.baseCurrency;
  const [now] = useState(() => new Date());
  const [draft, setDraft] = useState(() =>
    transfer === undefined
      ? newTransferDraft(accounts, fromId, now)
      : storedTransferDraft(transfer),
  );
  const [isPickingDate, setPickingDate] = useState(false);
  const [isConfirmingDelete, setConfirmingDelete] = useState(false);
  const [isSaving, setSaving] = useState(false);
  const [hasFailed, setFailed] = useState(false);

  const isEditing = transfer !== undefined;
  const isCreationLine = transfer?.isCreation === true;
  // A deleted account cannot be re-picked: the accounts stay as they were.
  const areAccountsFixed =
    isCreationLine ||
    (isEditing &&
      (transfer.fromAssetId === null || transfer.toAssetId === null));
  const deletedLabel = t("netWorth.transfer.deletedAccount");

  const fromChoices = accountChoices(accounts, {
    list: "transferFrom",
    selectedId: transfer?.fromAssetId,
  });
  const toChoices = accountChoices(accounts, {
    list: "transferTo",
    fromId: draft.fromId,
    selectedId:
      draft.fromId === transfer?.fromAssetId ? transfer?.toAssetId : undefined,
  });
  const hint = areAccountsFixed ? null : transferToHint(accounts, draft.fromId);
  const fromAccount = accounts.find((account) => account.id === draft.fromId);
  const hintText =
    hint === null
      ? null
      : hint.kind === "noOtherInCurrency"
        ? t("netWorth.transfer.hint.noOtherInCurrency", {
            currency: hint.currency,
          })
        : t(
            `netWorth.transfer.hint.${hint.kind}${
              hint.kind === "budgetNotOffered" &&
              nameStartsWithVowel(fromAccount?.name ?? "")
                ? "Elided"
                : ""
            }`,
            { name: fromAccount?.name ?? "" },
          );

  const currency =
    accounts.find((account) => account.id === (draft.fromId ?? draft.toId))
      ?.currency ?? baseCurrency;
  const context: EffectContext = {
    ...NO_EFFECT_CONTEXT,
    accounts,
    rates: netWorth.rates,
    baseCurrency,
  };
  const { before, after } = transferItems(draft, transfer ?? null, now);
  const effect =
    draft.amount === null || draft.amount <= 0
      ? null
      : transferEffectOf(context, before, after);
  const removal = transferEffectOf(context, before, null);

  const title =
    transfer === undefined
      ? t("netWorth.transfer.action")
      : isCreationLine
        ? transferLabelText(t, transfer.label)
        : t("netWorth.transfer.editTitle");

  async function save() {
    setSaving(true);
    setFailed(false);
    try {
      if (transfer === undefined) {
        await createTransfer.mutateAsync(transferCreateBody(draft, now));
      } else {
        const changes = transferUpdateBody(draft, transfer, now);
        if (Object.keys(changes).length > 0) {
          await updateTransfer.mutateAsync({ id: transfer.id, changes });
        }
      }
      hapticSuccess();
      onDismiss();
    } catch {
      setFailed(true);
      setSaving(false);
    }
  }

  async function remove() {
    if (transfer === undefined) return;
    setSaving(true);
    setFailed(false);
    try {
      await deleteTransfer.mutateAsync(transfer.id);
      hapticSuccess();
      onDismiss();
    } catch {
      setFailed(true);
      setSaving(false);
    }
  }

  const failure = hasFailed ? t("netWorth.saveError") : null;

  return (
    <>
      <FormModal
        isVisible={!isConfirmingDelete}
        onDismiss={onDismiss}
        isBusy={isSaving}
        title={title}
        subtitle={isCreationLine ? undefined : t("netWorth.transfer.subtitle")}
        footer={
          <>
            {failure !== null && <FieldError visible>{failure}</FieldError>}
            <Button
              mode="contained"
              onPress={() => void save()}
              disabled={!canSubmitTransfer(draft, areAccountsFixed) || isSaving}
              loading={isSaving}
            >
              {t(isEditing ? "netWorth.form.save" : "netWorth.transfer.submit")}
            </Button>
            {isEditing && (
              <Button
                mode="text"
                icon="delete-outline"
                textColor={theme.colors.error}
                disabled={isSaving}
                onPress={() => setConfirmingDelete(true)}
              >
                {t(
                  isCreationLine
                    ? "netWorth.transfer.deleteLine"
                    : "netWorth.transfer.delete",
                )}
              </Button>
            )}
          </>
        }
      >
        <AmountField
          isProminent
          autoFocus={!isEditing}
          label={t("netWorth.transfer.amount")}
          amount={draft.amount}
          currency={currency}
          onChange={(amount) => setDraft((current) => ({ ...current, amount }))}
        />
        <Button
          mode="outlined"
          icon="calendar"
          disabled={isCreationLine}
          onPress={() => setPickingDate(true)}
          accessibilityLabel={`${t("netWorth.transfer.date")}, ${formatRelativeDay(draft.day, now, locale)}`}
        >
          {formatRelativeDay(draft.day, now, locale)}
        </Button>
        <AccountField
          testID="transfer-from"
          label={t("netWorth.transfer.from")}
          choices={fromChoices}
          value={draft.fromId}
          noneLabel={null}
          disabled={areAccountsFixed}
          valueLabel={deletedLabel}
          onChange={(id) =>
            id !== null &&
            setDraft((current) =>
              changeTransferFrom(current, accounts, id, transfer),
            )
          }
        />
        <AccountField
          testID="transfer-to"
          label={t("netWorth.transfer.to")}
          choices={toChoices}
          value={draft.toId}
          noneLabel={null}
          emptyLabel={
            areAccountsFixed ? undefined : t("netWorth.transfer.noAccount")
          }
          disabled={areAccountsFixed}
          valueLabel={deletedLabel}
          onChange={(toId) => setDraft((current) => ({ ...current, toId }))}
        />
        {hintText !== null && (
          <Text
            variant="bodySmall"
            style={{ color: theme.colors.onSurfaceVariant }}
          >
            {hintText}
          </Text>
        )}
        {effect !== null && (
          <ImpactBlock
            {...effectBlockFor(t, effect, baseCurrency, "expense")}
            currency={baseCurrency}
          />
        )}
      </FormModal>

      {isPickingDate && (
        <DateTimePicker
          value={draft.day}
          mode="date"
          maximumDate={now}
          onChange={(event, date) => {
            setPickingDate(false);
            if (event.type !== "set" || date === undefined) return;
            setDraft((current) => ({ ...current, day: date }));
          }}
        />
      )}

      {isConfirmingDelete && (
        <ImpactConfirmSheet
          isVisible
          isDestructive
          onDismiss={() => setConfirmingDelete(false)}
          title={t(
            isCreationLine
              ? "netWorth.transfer.deleteLineTitle"
              : "netWorth.transfer.deleteTitle",
          )}
          impact={
            removal === null
              ? undefined
              : effectBlockFor(t, removal, baseCurrency, "expense")
          }
          currency={baseCurrency}
          confirmLabel={t(
            isCreationLine
              ? "netWorth.transfer.deleteLine"
              : "netWorth.transfer.delete",
          )}
          onConfirm={() => void remove()}
          isBusy={isSaving}
          error={failure}
        />
      )}
    </>
  );
}
