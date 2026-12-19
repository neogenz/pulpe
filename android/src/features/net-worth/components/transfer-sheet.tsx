import DateTimePicker from "@react-native-community/datetimepicker";
import {
  accountChoices,
  type AccountListRequest,
  type AssetHistoryTransfer,
  getBudgetPeriodForDate,
  isAccountOffered,
  type NetWorth,
  nameStartsWithVowel,
  separatedAccountIds,
  type TransactionCreate,
  transferToHint,
} from "pulpe-shared";
import { useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { randomUUID } from "react-native-quick-crypto";
import { IconButton, Text, TextInput, useTheme } from "react-native-paper";

import { useTranslation } from "@/core/i18n/locale-store";
import { ActionButton } from "@/core/ui/action-button";
import { AmountField } from "@/core/ui/amount-field";
import { formatCurrency } from "@/core/ui/amount-format";
import { formatMonthName, formatRelativeDay } from "@/core/ui/date-format";
import { FieldError } from "@/core/ui/field-error";
import { hapticSuccess } from "@/core/ui/haptics";
import { SegmentedPicker } from "@/core/ui/segmented-picker";
import { FormModal } from "@/core/ui/sheet";
import { BRAND_TYPE, SPACING, TOUCH_TARGET, TOUCH_SLOP } from "@/core/ui/theme";
import { useUserSettings } from "@/core/user-settings/user-settings-queries";
import { useCurrencyRate } from "@/features/account/currency-queries";
import {
  useBudgetDetails,
  useBudgetPeriods,
} from "@/features/budgets/budget-queries";
import {
  type EffectContext,
  effectOf,
  monthOf,
  NO_EFFECT_CONTEXT,
  transferEffectOf,
} from "@/features/budget-details/month-impact";
import {
  effectBlockFor,
  ImpactBlock,
  ImpactConfirmSheet,
} from "@/features/budget-details/components/impact-confirm-sheet";
import { convertMovementAmount } from "@/features/transactions/movement-conversion";
import { isUnsavedCreate } from "@/features/transactions/transaction-mutations";

import {
  canSubmitTransfer,
  changeTransferFrom,
  CROSS_SIDE_DESCRIPTION_MAX_LENGTH,
  changeTransferTo,
  crossSideDescription,
  crossSideEffectItem,
  crossSideTransactionCreate,
  effectiveCrossSideKind,
  isBudgetToSeparatedDraft,
  isCrossSideDraft,
  newTransferDraft,
  storedTransferDraft,
  transferCreateBody,
  transferItems,
  transferUpdateBody,
} from "../transfer-draft";
import { transferLabelText } from "../transfer-label";
import {
  useCreateCrossSideTransfer,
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
  const settings = useUserSettings();
  const createTransfer = useCreateTransfer();
  const createCrossSideTransfer = useCreateCrossSideTransfer();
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
  // The ref captures even two presses in one render.
  const isSubmitting = useRef(false);
  // One id per opening, replayed unchanged on a retry with the values first
  // sent: a cross-side transfer whose answer was lost may have landed, and
  // `createOnce` reads it back instead of moving the money twice.
  const [crossSideId] = useState(() => randomUUID());
  const crossSideAttempt = useRef<TransactionCreate | null>(null);
  const [submittedCrossSide, setSubmittedCrossSide] =
    useState<TransactionCreate | null>(null);
  // From an attempt whose answer never came, the submitted values stay as they are.
  const hasUncertainAttempt = useRef(false);

  const isEditing = transfer !== undefined;
  const isCreationLine = transfer?.isCreation === true;
  // A deleted account cannot be re-picked: the accounts stay as they were.
  const areAccountsFixed =
    isCreationLine ||
    (isEditing &&
      (transfer.fromAssetId === null || transfer.toAssetId === null));
  const deletedLabel = t("netWorth.transfer.deletedAccount");

  const fromRequest: AccountListRequest = {
    list: "transferFrom",
    selectedId: transfer?.fromAssetId,
  };
  const fromChoices = accountChoices(accounts, fromRequest);
  // An archived « Vers » stays listed as the stored choice, but « De » never offers it.
  const canSwap =
    draft.fromId !== null &&
    draft.toId !== null &&
    isAccountOffered(accounts, fromRequest, draft.toId);
  const toChoices = accountChoices(accounts, {
    list: "transferTo",
    fromId: draft.fromId,
    selectedId:
      draft.fromId === transfer?.fromAssetId ? transfer?.toAssetId : undefined,
    allowCrossSide: !isEditing,
  });
  const hint = areAccountsFixed
    ? null
    : transferToHint(accounts, draft.fromId, !isEditing);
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
  const isCrossSide = isCrossSideDraft(accounts, draft, isEditing);
  const isBudgetToSeparated = isBudgetToSeparatedDraft(
    accounts,
    draft,
    isEditing,
  );
  const crossSideKind = effectiveCrossSideKind(accounts, draft, isEditing);
  const description = isCrossSide
    ? crossSideDescription(t, accounts, draft, isEditing)
    : "";
  // No month until the pay day is known: a calendar guess would pick the
  // wrong budget for anyone not paid on the 1st.
  const targetPeriod =
    settings.data === undefined
      ? null
      : getBudgetPeriodForDate(draft.day, settings.data.payDayOfMonth);
  const targetMonthLabel =
    targetPeriod === null
      ? ""
      : `${formatMonthName(targetPeriod.month, targetPeriod.year, locale)} ${targetPeriod.year}`;
  const periods = useBudgetPeriods(
    isCrossSide && targetPeriod !== null ? targetPeriod.year : null,
  );
  const matchedBudget =
    targetPeriod === null
      ? null
      : (periods.data?.find(
          (b) => b.month === targetPeriod.month && b.year === targetPeriod.year,
        ) ?? null);
  const isMissingBudget =
    isCrossSide &&
    targetPeriod !== null &&
    periods.isSuccess &&
    matchedBudget === null;
  const targetDetails = useBudgetDetails(
    isCrossSide ? (matchedBudget?.id ?? null) : null,
  );
  const failedTargetRead = !isCrossSide
    ? null
    : ([settings, periods, targetDetails].find(
        (read) => read.isError && read.data === undefined,
      ) ?? null);
  const needsFx = isCrossSide && currency !== baseCurrency;
  const fxRate = useCurrencyRate(
    needsFx ? currency : baseCurrency,
    baseCurrency,
  );
  const fxConversion = needsFx
    ? convertMovementAmount(
        draft.amount,
        currency,
        baseCurrency,
        fxRate.data?.rate,
      )
    : null;
  const isFxUnavailable = needsFx && fxRate.isError;
  const isFxReady = !needsFx || (!isFxUnavailable && fxConversion !== null);
  const crossSideBaseAmount =
    draft.amount === null || draft.amount <= 0
      ? null
      : needsFx
        ? (fxConversion?.amount ?? null)
        : draft.amount;

  const context: EffectContext = {
    ...NO_EFFECT_CONTEXT,
    accounts,
    rates: netWorth.rates,
    baseCurrency,
    separatedIds: new Set(separatedAccountIds(accounts)),
    accountNames: new Map(accounts.map((a) => [a.id, a.name] as const)),
  };
  const { before, after } = transferItems(draft, transfer ?? null, now);
  const effect = isCrossSide
    ? targetDetails.data === undefined || crossSideBaseAmount === null
      ? null
      : effectOf(
          monthOf(targetDetails.data),
          context,
          null,
          crossSideEffectItem({
            accounts,
            draft,
            baseAmount: crossSideBaseAmount,
            now,
          }),
        )
    : draft.amount === null ||
        draft.amount <= 0 ||
        (!isEditing && draft.toId === null)
      ? null
      : transferEffectOf(context, before, after);
  const removal = transferEffectOf(context, before, null);

  const submittable = canSubmitTransfer(
    draft,
    areAccountsFixed,
    isCrossSide
      ? {
          hasTargetBudget: matchedBudget !== null,
          description,
          isFxReady,
        }
      : undefined,
  );

  const title =
    transfer === undefined
      ? t("netWorth.transfer.action")
      : isCreationLine
        ? transferLabelText(t, transfer.label)
        : t("netWorth.transfer.editTitle");

  async function save() {
    if (isSubmitting.current) return;
    const crossSidePayload =
      transfer === undefined && isCrossSide
        ? (crossSideAttempt.current ??
          (matchedBudget === null
            ? null
            : {
                ...crossSideTransactionCreate({
                  accounts,
                  draft,
                  budgetId: matchedBudget.id,
                  name: description,
                  now,
                  conversion: fxConversion,
                }),
                id: crossSideId,
              }))
        : null;
    if (transfer === undefined && isCrossSide && crossSidePayload === null) {
      return;
    }
    isSubmitting.current = true;
    setSaving(true);
    setFailed(false);
    try {
      if (crossSidePayload !== null) {
        crossSideAttempt.current = crossSidePayload;
        setSubmittedCrossSide(crossSidePayload);
        await createCrossSideTransfer.mutateAsync(crossSidePayload);
      } else if (transfer === undefined) {
        await createTransfer.mutateAsync(transferCreateBody(draft, now));
      } else {
        const changes = transferUpdateBody(draft, transfer, now);
        if (Object.keys(changes).length > 0) {
          await updateTransfer.mutateAsync({ id: transfer.id, changes });
        }
      }
      hapticSuccess();
      onDismiss();
    } catch (error) {
      if (crossSidePayload !== null) {
        // Refused, and nothing stored under its id: the form opens again so
        // the values can be corrected.
        if (isUnsavedCreate(error) && !hasUncertainAttempt.current) {
          crossSideAttempt.current = null;
          setSubmittedCrossSide(null);
        } else {
          hasUncertainAttempt.current = true;
        }
      }
      setFailed(true);
      setSaving(false);
    } finally {
      isSubmitting.current = false;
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
            <ActionButton
              onPress={() => void save()}
              disabled={
                (submittedCrossSide === null && !submittable) || isSaving
              }
              loading={isSaving}
            >
              {submittedCrossSide !== null && hasFailed
                ? t("common.retry")
                : t(
                    isEditing
                      ? "netWorth.form.save"
                      : "netWorth.transfer.submit",
                  )}
            </ActionButton>
            {isEditing && (
              <ActionButton
                variant="destructive"
                size="small"
                icon="delete-outline"
                disabled={isSaving}
                onPress={() => setConfirmingDelete(true)}
              >
                {t(
                  isCreationLine
                    ? "netWorth.transfer.deleteLine"
                    : "netWorth.transfer.delete",
                )}
              </ActionButton>
            )}
          </>
        }
      >
        {submittedCrossSide !== null ? (
          <View style={styles.submitted}>
            {hasFailed && (
              <Text variant="bodyMedium">
                {t("budgets.mutations.activity.retryUnchanged")}
              </Text>
            )}
            <Text variant="titleMedium">{submittedCrossSide.name}</Text>
            <Text variant="bodyMedium">
              {t(`vocabulary.kind.${submittedCrossSide.kind}`)}
            </Text>
            <Text style={BRAND_TYPE.sheetHeading}>
              {formatCurrency(
                submittedCrossSide.originalAmount ?? submittedCrossSide.amount,
                submittedCrossSide.originalCurrency ?? currency,
              )}
            </Text>
            <Text variant="bodyMedium">
              {formatRelativeDay(draft.day, now, locale)}
            </Text>
          </View>
        ) : (
          <>
            <AmountField
              autoFocus={!isEditing}
              label={t("netWorth.transfer.amount")}
              amount={draft.amount}
              currency={currency}
              onChange={(amount) =>
                setDraft((current) => ({ ...current, amount }))
              }
            />
            <ActionButton
              variant="secondary"
              size="small"
              icon="calendar"
              disabled={isCreationLine}
              onPress={() => setPickingDate(true)}
              accessibilityLabel={`${t("netWorth.transfer.date")}, ${formatRelativeDay(draft.day, now, locale)}`}
            >
              {formatRelativeDay(draft.day, now, locale)}
            </ActionButton>
            <AccountField
              testID="transfer-from"
              label={t("netWorth.transfer.from")}
              choices={fromChoices}
              value={draft.fromId}
              noneLabel={null}
              disabled={areAccountsFixed}
              valueLabel={areAccountsFixed ? deletedLabel : undefined}
              onChange={(id) =>
                id !== null &&
                setDraft((current) =>
                  changeTransferFrom(current, accounts, id, transfer),
                )
              }
            />
            {!areAccountsFixed && (
              <IconButton
                hitSlop={TOUCH_SLOP}
                icon="swap-vertical"
                accessibilityLabel={t("netWorth.transfer.swap")}
                disabled={isSaving || !canSwap}
                // « Vers » picked as « De » is already a swap (`keptTransferTo`).
                onPress={() =>
                  setDraft((current) =>
                    current.toId === null
                      ? current
                      : changeTransferFrom(
                          current,
                          accounts,
                          current.toId,
                          transfer,
                        ),
                  )
                }
                style={styles.swap}
              />
            )}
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
              valueLabel={areAccountsFixed ? deletedLabel : undefined}
              onChange={(toId) =>
                setDraft((current) => changeTransferTo(current, toId))
              }
            />
            {hintText !== null && (
              <Text
                variant="bodySmall"
                style={{ color: theme.colors.onSurfaceVariant }}
              >
                {hintText}
              </Text>
            )}
            {isCrossSide && (
              <>
                {isBudgetToSeparated && (
                  <View style={styles.kindSection}>
                    <Text
                      variant="labelMedium"
                      style={{ color: theme.colors.onSurfaceVariant }}
                    >
                      {t("netWorth.transfer.countedAs")}
                    </Text>
                    <SegmentedPicker
                      value={draft.crossSideKind}
                      accessibilityLabel={t("netWorth.transfer.countedAs")}
                      onValueChange={(crossSideKind) =>
                        setDraft((current) => ({ ...current, crossSideKind }))
                      }
                      buttons={[
                        {
                          value: "saving" as const,
                          label: t("vocabulary.kind.saving"),
                        },
                        {
                          value: "expense" as const,
                          label: t("vocabulary.kind.expense"),
                        },
                      ]}
                    />
                  </View>
                )}
                <TextInput
                  testID="transfer-description"
                  mode="outlined"
                  label={t("netWorth.transfer.description")}
                  accessibilityLabel={t("netWorth.transfer.description")}
                  value={description}
                  onChangeText={(customDescription) =>
                    setDraft((current) => ({ ...current, customDescription }))
                  }
                  maxLength={CROSS_SIDE_DESCRIPTION_MAX_LENGTH}
                />
                {isMissingBudget && (
                  <FieldError visible>
                    {t("netWorth.transfer.missingBudget", {
                      month: targetMonthLabel,
                    })}
                  </FieldError>
                )}
                {failedTargetRead !== null && (
                  <View>
                    <FieldError visible>
                      {t("budgets.detail.loadErrorTitle")}
                    </FieldError>
                    <ActionButton
                      variant="text"
                      onPress={() => void failedTargetRead.refetch()}
                    >
                      {t("common.retry")}
                    </ActionButton>
                  </View>
                )}
                {isFxUnavailable && (
                  <FieldError visible>
                    {t("netWorth.transfer.fxUnavailable", {
                      from: currency,
                      to: baseCurrency,
                    })}
                  </FieldError>
                )}
              </>
            )}
          </>
        )}
        {effect !== null && (
          <ImpactBlock
            {...effectBlockFor(
              t,
              effect,
              baseCurrency,
              isCrossSide ? crossSideKind : "expense",
            )}
            eyebrow={
              isCrossSide && matchedBudget !== null
                ? t("budgets.impact.monthContext", { month: targetMonthLabel })
                : undefined
            }
            countedAs={
              isBudgetToSeparated
                ? t(
                    crossSideKind === "saving"
                      ? "netWorth.transfer.countedInSaving"
                      : "netWorth.transfer.countedInExpense",
                  )
                : undefined
            }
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

const styles = StyleSheet.create({
  kindSection: { gap: SPACING.xs },
  submitted: { gap: SPACING.sm },
  swap: {
    alignSelf: "center",
    width: TOUCH_TARGET,
    height: TOUCH_TARGET,
    margin: 0,
  },
});
