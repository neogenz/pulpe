import {
  type BudgetPeriodDates,
  keptCounterpart,
  type SupportedCurrency,
  type Transaction,
  type TransactionCreate,
  type TransactionKind,
} from "pulpe-shared";
import { useEffect, useRef, useState } from "react";
import { randomUUID } from "react-native-quick-crypto";
import { Keyboard, StyleSheet, View } from "react-native";
import { Switch, Text, useTheme } from "react-native-paper";
import DateTimePicker from "@react-native-community/datetimepicker";

import { hapticSuccess } from "@/core/ui/haptics";
import { useAmountMasking } from "@/core/ui/amount-visibility";
import { SegmentedPicker } from "@/core/ui/segmented-picker";
import { useBudgetDetails } from "@/features/budgets/budget-queries";
import { useTranslation } from "@/core/i18n/locale-store";
import { kindOptions } from "@/core/ui/vocabulary";
import { TagPicker } from "@/features/tags/tag-picker";
import { TagsRow } from "@/features/tags/tags-row";
import { useToggleCheck } from "@/features/budgets/toggle-check-mutation";
import { AmountField } from "@/core/ui/amount-field";
import { formatCurrency } from "@/core/ui/amount-format";
import { ActionButton } from "@/core/ui/action-button";
import {
  formatDayMonthShort,
  formatNamedDayShort,
  formatRelativeDay,
} from "@/core/ui/date-format";
import { FormModal } from "@/core/ui/sheet";
import { FormCard, FormRow, SheetTextField } from "@/core/ui/sheet-parts";
import { BRAND_TYPE, SHEET, SPACING } from "@/core/ui/theme";
import { FieldError } from "@/core/ui/field-error";
import { useUserSettings } from "@/core/user-settings/user-settings-queries";
import { useCurrencyRate } from "@/features/account/currency-queries";
import { useSavingsGoalWithdrawalOptions } from "@/features/savings-goals/goals-queries";
import { AccountField } from "@/features/net-worth/components/account-field";
import { ExpenseSuggestion } from "@/features/net-worth/components/expense-suggestion";
import {
  useAccountSelection,
  useCounterpartChoices,
} from "@/features/net-worth/use-account-selection";
import { refetchStaleNetWorth } from "@/features/net-worth/net-worth-queries";
import { useEffectContext } from "@/features/net-worth/use-effect-context";
import {
  effectOf,
  monthOf,
  transactionItem,
} from "@/features/budget-details/month-impact";
import {
  accountFigure,
  effectBlockFor,
  ImpactBlock,
  separatedAccountNote,
} from "@/features/budget-details/components/impact-confirm-sheet";

import {
  computeMovementImpact,
  movementImpactContent,
} from "../movement-impact";
import {
  eligibleLines,
  lineSections,
  suggestedLine,
} from "../movement-line-choices";
import {
  loadFirstMovementState,
  type FirstMovementSource,
} from "../first-movement-tracker";
import {
  convertMovementAmount,
  foreignLegOf,
  withConversion,
} from "../movement-conversion";
import { MovementCurrencyField } from "./movement-currency-field";
import { MovementLinePicker } from "./movement-line-picker";
import { MovementLineQuestion } from "./movement-line-question";
import { MovementOrigin } from "./movement-origin";
import { MovementPostponeAction } from "./movement-postpone-action";

import {
  initialForm,
  originProblemOf,
  type EnvelopeTarget,
  type FormState,
} from "../movement-form";
import {
  buildTransactionPayload,
  buildTransactionUpdate,
  defaultOperationDay,
  draftHint,
  isDraftSubmittable,
  type TransactionDraft,
} from "../transaction-draft";
import {
  isUnsavedCreate,
  useCreateTransaction,
  useRefreshAfterTransactionWrite,
  useUpdateTransaction,
} from "../transaction-mutations";

const NAME_MAX_LENGTH = 100;

/** « Aucune prévision : ton disponible baisse de 80 · Chantier Dupont : 20 000 → 19 920 », from the block's own verdict. */
function unplannedHintOf(
  t: ReturnType<typeof useTranslation>["t"],
  effect: NonNullable<ReturnType<typeof effectOf>>,
  currency: SupportedCurrency,
): string {
  const { title, accounts = [] } = effectBlockFor(
    t,
    effect,
    currency,
    "expense",
  );
  const verdict = `${title.charAt(0).toLocaleLowerCase()}${title.slice(1)}`;
  return [
    t("budgets.mutations.activity.picker.unplannedVerdict", { verdict }),
    ...accounts.map(
      (account) =>
        `${account.label} : ${accountFigure(account.before, account.currency, currency)} → ${accountFigure(account.after, account.currency, currency)}`,
    ),
  ].join(" · ");
}

interface TransactionSheetProps {
  isVisible: boolean;
  onDismiss: () => void;
  budgetId: string;
  currency: SupportedCurrency;
  /** Absent when writing a new operation; the one being corrected otherwise. */
  transaction?: Transaction;
  /** Present when the operation fills an envelope, whose kind it then takes. */
  envelope?: EnvelopeTarget;
  /**
   * The days the budget covers: a new operation starts inside them, and the
   * calendar offers no other.
   */
  period?: BudgetPeriodDates;
  /**
   * Opens a new income already « depuis mon épargne », this goal chosen
   * (« Faire un retrait » on a goal). Ignored when editing or with an envelope.
   */
  withdrawFromGoalId?: string;
  /** Which surface opened the sheet, for `first_transaction_created`. */
  source?: FirstMovementSource;
  onSaved: () => void;
  onDelete?: () => void;
  /**
   * The deletion asked from this sheet is in flight. The sheet is a separate
   * window above the screen, so it has to say so itself: the screen's own
   * notices are drawn underneath it.
   */
  isDeleting?: boolean;
  /** The deletion asked from this sheet failed and can be asked again. */
  hasDeleteFailed?: boolean;
}

/**
 * Writing an operation and correcting one, in a single form: they ask for the
 * same amount, the same name, the same day and the same tags.
 *
 * Two of the fields are creation-only, and not by choice of layout: the update
 * endpoint takes neither. The envelope an operation answers to is settled when it
 * is written because moving it would move two consumptions at once, and the goal
 * an income came out of is an origin, not an attribute to be edited afterwards.
 * Pointing is editable, and goes through its own route once the update is saved.
 */
export function TransactionSheet({
  isVisible,
  onDismiss,
  budgetId,
  currency,
  transaction,
  envelope,
  period,
  withdrawFromGoalId,
  source,
  onSaved,
  onDelete,
  isDeleting = false,
  hasDeleteFailed = false,
}: TransactionSheetProps) {
  const theme = useTheme();
  useAmountMasking();
  const isEditing = transaction !== undefined;
  const prefilledGoalId =
    isEditing || envelope !== undefined ? undefined : withdrawFromGoalId;
  const { locale, t } = useTranslation();
  const descriptionLabel = t("budgets.mutations.description");
  const details = useBudgetDetails(budgetId);
  const create = useCreateTransaction(source);
  const update = useUpdateTransaction();
  const point = useToggleCheck(budgetId);
  const refreshAfterWrite = useRefreshAfterTransactionWrite();
  // The budget is not part of the draft: it belongs to the screen, and holding
  // a copy in form state is how a sheet ends up posting to last month's budget
  // after a period rolls over while it is open.
  // A movement booked from another currency is edited in that currency.
  const foreign =
    transaction === undefined ? null : foreignLegOf(transaction, currency);
  const [form, setForm] = useState<FormState>(() =>
    initialForm(transaction, envelope, period, prefilledGoalId, foreign),
  );
  const [isDatePickerVisible, setDatePickerVisible] = useState(false);
  // Held apart from the chosen goal: "yes, from a goal" and "which one" are two
  // answers, and the block has to stay open between them.
  const [isFromSavingsGoal, setFromSavingsGoal] = useState(
    prefilledGoalId !== undefined,
  );
  // The answer to « C'était prévu dans ton budget ? »: null is the untouched
  // « imprévu », and a suggestion is only ever offered, never picked for the user.
  const [pickedLineId, setPickedLineId] = useState<string | null>(null);
  const [isPickingLine, setPickingLine] = useState(false);
  const [isPickingTags, setPickingTags] = useState(false);
  // Bumped on every reset. The amount field holds its own text so a decimal
  // separator survives typing, which means clearing the number behind it is not
  // enough to clear what is on screen — only a remount is.
  const [generation, setGeneration] = useState(0);
  // One id per operation being written, replayed unchanged on a retry, so a
  // request whose answer was lost cannot write it twice.
  const [createId, setCreateId] = useState(() => randomUUID());
  const [submittedCreate, setSubmittedCreate] =
    useState<TransactionCreate | null>(null);
  // The ref captures even two presses in one render; the state shows the
  // exact submitted values while the request is pending or being retried.
  const createAttempt = useRef<TransactionCreate | null>(null);
  // An attempt whose answer never came may still land, possibly after a later
  // one is refused: from then on the submitted values stay as they are.
  const hasUncertainAttempt = useRef(false);
  const draft: TransactionDraft = { ...form, budgetId };
  const isGoalWithdrawal = transaction?.sourceSavingsGoalId != null;
  const account = useAccountSelection(
    transaction?.accountId ?? null,
    !isEditing,
    null,
    !isGoalWithdrawal ? draft.assetId : null,
  );
  const settings = useUserSettings();
  // Entered in the other currency, converted on the way out: an edit keeps the
  // currency the row was typed in, and cannot change it.
  const canPickCurrency =
    !isEditing && settings.data?.showCurrencySelector === true;
  const [pickedCurrency, setPickedCurrency] = useState(currency);
  const inputCurrency = canPickCurrency
    ? pickedCurrency
    : (foreign?.currency ?? currency);
  const rate = useCurrencyRate(inputCurrency, currency);
  const conversion = convertMovementAmount(
    draft.amount,
    inputCurrency,
    currency,
    rate.data?.rate,
  );
  const isRatePending =
    inputCurrency !== currency &&
    draft.amount !== null &&
    draft.amount > 0 &&
    draft.amount !== foreign?.amount &&
    conversion === null;
  // What the budget will hold, whichever currency it was typed in: nothing to
  // announce without a rate, and an amount left as typed keeps its stored one.
  const bookedAmount =
    inputCurrency === currency
      ? draft.amount
      : transaction !== undefined && draft.amount === foreign?.amount
        ? transaction.amount
        : (conversion?.amount ?? null);
  // A sheet that stays mounted keeps the day it was mounted on: opened two
  // days later, it booked the operation on the wrong day — possibly in the
  // previous month — unless the user happened to look at the date. A new
  // operation is dated the day the sheet opens.
  const [wasVisible, setWasVisible] = useState(isVisible);
  if (isVisible !== wasVisible) {
    setWasVisible(isVisible);
    if (isVisible && !isEditing) {
      setForm((current) => ({
        ...current,
        day: defaultOperationDay(new Date(), period),
      }));
    }
  }
  // Asked before the first create: once it is saved, the server always says yes.
  useEffect(() => {
    if (isVisible && !isEditing) void loadFirstMovementState();
  }, [isVisible, isEditing]);
  // A pointing only marks the accounts stale and this sheet stays mounted: reread when it opens.
  useEffect(() => {
    if (isVisible) void refetchStaleNetWorth();
  }, [isVisible]);
  const mutation = isEditing ? update : create;
  // Saving an edit is the update, then the pointing when « Déjà sur mon compte » moved.
  const isSaving = mutation.isPending || point.isPending;
  // An allocated operation must keep its envelope's kind: the server refuses
  // the mismatch, and the envelope is the reason the user opened this form.
  const isKindLocked =
    envelope !== undefined || (transaction?.budgetLineId ?? null) !== null;
  // Only a free income can name its origin, and only at creation: the update
  // endpoint does not take the field, and an allocated one is answered for by
  // the forecast it fills.
  const isOriginOffered =
    !isEditing && envelope === undefined && draft.kind === "income";
  const options = useSavingsGoalWithdrawalOptions(
    isOriginOffered && isFromSavingsGoal,
  );
  const chosenOption =
    options.data?.find(
      (option) => option.goalId === draft.sourceSavingsGoalId,
    ) ?? null;
  const remainingAfterWithdrawal =
    chosenOption === null || bookedAmount === null
      ? null
      : chosenOption.availableAmount - bookedAmount;
  const originProblem = originProblemOf({
    isActive: isOriginOffered && isFromSavingsGoal,
    hasChosenGoal: draft.sourceSavingsGoalId !== null,
    remainingAfterWithdrawal,
  });

  // Both sides: a prévision of a separated account can be chosen too.
  const month = details.data === undefined ? null : monthOf(details.data);
  const lines = month?.lines ?? [];
  const transactions = month?.transactions ?? [];
  const effectContext = useEffectContext(details.data?.separatedAccounts);
  // Savings drawn from a goal are free by backend rule: they carry no prévision.
  const isQuestionLockedByGoal = isOriginOffered && isFromSavingsGoal;
  const isQuestionLocked = isEditing || isQuestionLockedByGoal;
  const selectedLineId = isEditing
    ? (transaction.budgetLineId ?? null)
    : envelope !== undefined
      ? envelope.id
      : isQuestionLocked
        ? null
        : pickedLineId;
  const selectedLine = lines.find((line) => line.id === selectedLineId);
  // A movement allocated to a prévision follows its account (CA4). An income
  // drawn from a goal is still a free movement: iOS and the web keep the field.
  const isFreeMovement = selectedLineId === null;
  const showsAccount = account.isOffered && isFreeMovement;
  const activeAccountId = showsAccount
    ? account.account
    : (transaction?.accountId ?? null);
  const counterpart = useCounterpartChoices(
    draft.kind,
    activeAccountId,
    draft.assetId,
  );
  const showsCounterpart =
    isFreeMovement &&
    !isGoalWithdrawal &&
    counterpart.isOffered &&
    (draft.kind !== "income" || (isEditing && transaction.assetId != null));
  const activeAssetId =
    isFreeMovement && !isGoalWithdrawal && counterpart.isOffered
      ? draft.assetId
      : null;
  const storedCounterpart =
    transaction !== undefined
      ? {
          kind: transaction.kind,
          accountId: transaction.accountId ?? null,
          counterpartId: transaction.assetId ?? null,
        }
      : null;
  const hasEligibleLines = eligibleLines(lines, draft.kind).length > 0;
  const showsQuestion =
    envelope === undefined && (hasEligibleLines || isEditing);
  // The first chip: the user's own pick, else the suggestion; an edit shows
  // the prévision it already sits in.
  const shownLine = isEditing
    ? selectedLine
    : (lines.find((line) => line.id === pickedLineId) ??
      suggestedLine({
        lines: details.data?.budgetLines ?? [],
        transactions: details.data?.transactions ?? [],
        kind: draft.kind,
        name: draft.name,
      }) ??
      undefined);
  const accountChanged = showsAccount && "accountId" in account.change;
  const assetChanged =
    isFreeMovement &&
    !isGoalWithdrawal &&
    transaction !== undefined &&
    draft.assetId !== (transaction.assetId ?? null);
  const isUnchangedEdit =
    transaction !== undefined &&
    (foreign?.amount ?? transaction.amount) === draft.amount &&
    transaction.kind === draft.kind &&
    !accountChanged &&
    !assetChanged &&
    draft.isChecked === (transaction.checkedAt !== null);
  const impact =
    month === null ||
    bookedAmount === null ||
    bookedAmount <= 0 ||
    isUnchangedEdit
      ? null
      : computeMovementImpact({
          ...month,
          context: effectContext,
          replacingId: transaction?.id,
          draft: {
            kind: draft.kind,
            amount: bookedAmount,
            lineId: selectedLineId,
            accountId: activeAccountId,
            assetId: activeAssetId,
            isChecked: draft.isChecked,
          },
        });
  // What leaving the movement unplanned would do, said under « Imprévu » in the picker.
  const unplannedEffect =
    month === null || bookedAmount === null || bookedAmount <= 0
      ? null
      : effectOf(
          month,
          effectContext,
          transaction === undefined ? null : transactionItem(transaction),
          {
            type: "transaction",
            id: transaction?.id,
            kind: draft.kind,
            amount: bookedAmount,
            accountId: account.isOffered ? account.account : null,
            assetId: activeAssetId,
            budgetLineId: null,
            checkedAt: draft.isChecked ? new Date().toISOString() : null,
          },
        );
  const separatedName =
    selectedLine?.accountId != null &&
    effectContext.separatedIds.has(selectedLine.accountId)
      ? effectContext.accountNames.get(selectedLine.accountId)
      : undefined;
  const primarySeparatedName =
    showsAccount &&
    account.account !== null &&
    effectContext.separatedIds.has(account.account)
      ? effectContext.accountNames.get(account.account)
      : undefined;

  function change(changes: Partial<FormState>) {
    setForm((current) => ({ ...current, ...changes }));
  }

  function nextAssetId(
    nextKind: TransactionKind,
    nextAccountId: string | null,
  ) {
    if (nextKind === "income" && !(isEditing && transaction?.assetId != null)) {
      return null;
    }
    return keptCounterpart(counterpart.accounts, {
      from: { kind: draft.kind, counterpartId: draft.assetId },
      to: { kind: nextKind, accountId: nextAccountId },
      stored: storedCounterpart,
    });
  }

  function changeKind(kind: TransactionKind) {
    change({
      kind,
      assetId: nextAssetId(kind, activeAccountId),
      ...(kind === "income" ? {} : { sourceSavingsGoalId: null }),
    });
    setPickedLineId(null);
    if (kind !== "income") setFromSavingsGoal(false);
  }

  function changeAccount(id: string | null) {
    account.setAccount(id);
    change({ assetId: nextAssetId(draft.kind, id) });
  }

  function reset() {
    setForm(
      initialForm(transaction, envelope, period, prefilledGoalId, foreign),
    );
    setPickedCurrency(currency);
    setFromSavingsGoal(prefilledGoalId !== undefined);
    setPickedLineId(null);
    setPickingLine(false);
    setPickingTags(false);
    account.reset();
    setGeneration((current) => current + 1);
    setCreateId(randomUUID());
    setSubmittedCreate(null);
    createAttempt.current = null;
    hasUncertainAttempt.current = false;
  }

  /** Dismissing means abandoning: a half-filled form must not greet the next open. */
  function dismiss() {
    // The retry copy says this one may already be saved; closing instead of
    // retrying must not leave the budget hiding it.
    if (submittedCreate !== null && create.isError) refreshAfterWrite();
    reset();
    create.reset();
    update.reset();
    onDismiss();
  }

  function submit() {
    if (
      createAttempt.current === null &&
      (!isDraftSubmittable(draft) || originProblem !== null || isRatePending)
    ) {
      return;
    }

    const onSuccess = () => {
      hapticSuccess();
      reset();
      onSaved();
    };

    if (transaction === undefined) {
      const createDraft: TransactionDraft =
        selectedLineId === null && counterpart.isOffered
          ? draft
          : { ...draft, assetId: null };
      const payload = createAttempt.current ?? {
        ...withConversion(
          buildTransactionPayload(createDraft, new Date()),
          conversion,
        ),
        id: createId,
        ...(selectedLineId === null
          ? isFreeMovement
            ? account.create
            : {}
          : { budgetLineId: selectedLineId }),
      };
      createAttempt.current = payload;
      setSubmittedCreate(payload);
      setDatePickerVisible(false);
      Keyboard.dismiss();
      create.mutate(payload, {
        onSuccess,
        onError: (error) => {
          // Refused, and nothing stored under its id: the form opens again
          // on the same values, so a wrong amount or goal can be corrected.
          if (isUnsavedCreate(error) && !hasUncertainAttempt.current) {
            createAttempt.current = null;
            setSubmittedCreate(null);
          } else {
            hasUncertainAttempt.current = true;
          }
        },
      });
      return;
    }

    // The update route does not take pointing: it has its own, the one the rows' tick uses.
    const needsPointing = draft.isChecked !== (transaction.checkedAt !== null);
    update.mutate(
      {
        id: transaction.id,
        changes: {
          ...buildTransactionUpdate(
            draft,
            transaction,
            foreign === null ? null : { leg: foreign, conversion },
          ),
          ...(showsAccount ? account.change : {}),
        },
      },
      {
        onSuccess: needsPointing
          ? () =>
              point.mutate(
                { source: "transaction", sourceId: transaction.id },
                { onSuccess },
              )
          : onSuccess,
      },
    );
  }

  const dayLabel = isEditing
    ? formatDayMonthShort(draft.day, locale)
    : formatNamedDayShort(draft.day, new Date(), locale);
  const problem =
    submittedCreate === null ? (draftHint(draft) ?? originProblem) : null;
  // The amount says what is wrong with itself; the button's hint keeps the rest.
  const amountProblem =
    problem === "amount" || problem === "amountTooLarge" ? problem : null;

  return (
    <>
      <FormModal
        isVisible={isVisible}
        onDismiss={dismiss}
        onBack={
          isPickingTags
            ? () => setPickingTags(false)
            : isPickingLine
              ? () => setPickingLine(false)
              : undefined
        }
        showsBackButton={isPickingLine || isPickingTags}
        isBusy={isSaving || isDeleting}
        title={
          isPickingTags
            ? t("settings.tags.pickerTitle")
            : isPickingLine
              ? t("budgets.mutations.activity.picker.title")
              : isEditing
                ? t("budgets.mutations.activity.editTitle")
                : t(`budgets.mutations.activity.titles.${draft.kind}`)
        }
        subtitle={
          envelope === undefined
            ? undefined
            : t("budgets.mutations.activity.allocatedIn", {
                name: envelope.name,
              })
        }
        footer={
          isPickingLine || isPickingTags ? undefined : (
            <>
              {(mutation.isError || point.isError) && (
                <FieldError visible>
                  {t("budgets.mutations.activity.error")}
                </FieldError>
              )}

              <ActionButton
                testID="transaction-submit"
                onPress={submit}
                disabled={
                  (submittedCreate === null &&
                    (!isDraftSubmittable(draft) ||
                      originProblem !== null ||
                      isRatePending)) ||
                  isSaving
                }
                loading={isSaving}
              >
                {submittedCreate !== null && create.isError
                  ? t("common.retry")
                  : isEditing
                    ? t("budgets.mutations.save")
                    : draft.amount !== null && draft.amount > 0
                      ? t("budgets.mutations.activity.addAmount", {
                          amount: formatCurrency(draft.amount, inputCurrency),
                        })
                      : t("budgets.mutations.add")}
              </ActionButton>

              {problem !== null && amountProblem === null && (
                <Text
                  variant="labelMedium"
                  style={[
                    styles.hint,
                    { color: theme.colors.onSurfaceVariant },
                  ]}
                >
                  {t(`budgets.mutations.validation.${problem}`)}
                </Text>
              )}
            </>
          )
        }
      >
        {isPickingTags && (
          <TagPicker
            selectedIds={draft.tagIds}
            onChange={(tagIds) => change({ tagIds })}
          />
        )}
        {isPickingLine && (
          <MovementLinePicker
            sections={lineSections(
              details.data?.budgetLines ?? [],
              transactions,
              draft.kind,
              details.data?.separatedAccounts,
            )}
            unplannedHint={
              unplannedEffect === null
                ? undefined
                : unplannedHintOf(t, unplannedEffect, currency)
            }
            kind={draft.kind}
            currency={currency}
            selectedLineId={selectedLineId}
            onPick={(lineId) => {
              setPickedLineId(lineId);
              setPickingLine(false);
            }}
          />
        )}
        {submittedCreate !== null ? (
          <View style={styles.submitted}>
            {create.isError && (
              <Text variant="bodyMedium">
                {t("budgets.mutations.activity.retryUnchanged")}
              </Text>
            )}
            <Text variant="titleMedium">{submittedCreate.name}</Text>
            <Text variant="bodyMedium">
              {t(`vocabulary.kind.${submittedCreate.kind}`)}
            </Text>
            <Text style={BRAND_TYPE.sheetHeading}>
              {formatCurrency(submittedCreate.amount, currency)}
            </Text>
            <Text variant="bodyMedium">
              {formatRelativeDay(
                new Date(submittedCreate.transactionDate ?? ""),
                new Date(),
                locale,
              )}
            </Text>
          </View>
        ) : (
          <View
            // The amount field keeps its pending decimal separator in local state.
            style={
              isPickingLine || isPickingTags ? styles.hiddenForm : styles.form
            }
          >
            {!isKindLocked && (
              <SegmentedPicker
                value={draft.kind}
                onValueChange={changeKind}
                buttons={kindOptions(t)}
              />
            )}

            {(canPickCurrency || foreign !== null) && (
              <MovementCurrencyField
                isReadOnly={isEditing}
                inputCurrency={inputCurrency}
                onChange={setPickedCurrency}
                currency={currency}
                rate={rate}
                conversion={conversion}
              />
            )}
            <AmountField
              key={generation}
              variant="hero"
              label={t("budgets.mutations.amount")}
              amount={draft.amount}
              currency={inputCurrency}
              onChange={(amount) => change({ amount })}
              error={
                amountProblem === null
                  ? undefined
                  : t(`budgets.mutations.validation.${amountProblem}`)
              }
            />

            <SheetTextField
              testID="transaction-description"
              label={descriptionLabel}
              placeholder={t(
                `budgets.mutations.activity.placeholders.${draft.kind}`,
              )}
              value={draft.name}
              onChangeText={(name) => change({ name })}
              maxLength={NAME_MAX_LENGTH}
            />

            {showsQuestion && (
              <MovementLineQuestion
                isEditing={isEditing}
                isLocked={isQuestionLocked}
                kind={draft.kind}
                shownLine={shownLine}
                selectedLineId={selectedLineId}
                hasEligibleLines={hasEligibleLines}
                transactions={transactions}
                currency={currency}
                onPick={setPickedLineId}
                onPickOther={() => {
                  Keyboard.dismiss();
                  setPickingLine(true);
                }}
              />
            )}

            {isOriginOffered && (
              <MovementOrigin
                isFromSavingsGoal={isFromSavingsGoal}
                onToggle={(isOn) => {
                  setFromSavingsGoal(isOn);
                  if (!isOn) change({ sourceSavingsGoalId: null });
                }}
                options={options}
                selectedGoalId={draft.sourceSavingsGoalId}
                chosenOption={chosenOption}
                onPick={(goalId) => change({ sourceSavingsGoalId: goalId })}
                remaining={remainingAfterWithdrawal}
              />
            )}

            {impact !== null && (
              <ImpactBlock
                {...movementImpactContent(
                  t,
                  impact,
                  selectedLine,
                  currency,
                  draft.kind,
                  separatedName,
                )}
                separatedNote={separatedAccountNote(
                  t,
                  primarySeparatedName,
                  draft.kind,
                )}
                currency={currency}
              />
            )}

            <FormCard>
              {showsAccount && (
                <AccountField
                  isInCard
                  kind={draft.kind}
                  choices={account.choices}
                  value={account.account}
                  onChange={changeAccount}
                />
              )}
              {showsCounterpart && (
                <AccountField
                  isInCard
                  testID="counterpart-field"
                  label={counterpart.label}
                  choices={counterpart.choices}
                  value={draft.assetId}
                  onChange={(assetId) => change({ assetId })}
                />
              )}
              <FormRow
                label={t("budgets.mutations.activity.alreadyChecked")}
                trailing={
                  <Switch
                    value={draft.isChecked}
                    onValueChange={(isChecked) => change({ isChecked })}
                    accessibilityLabel={t(
                      "budgets.mutations.activity.alreadyCheckedAccessibility",
                    )}
                  />
                }
              />
              <FormRow
                label={t("budgets.mutations.activity.date")}
                value={dayLabel}
                hasChevron
                onPress={() => setDatePickerVisible(true)}
                // The label replaces the row's text for TalkBack: it names the day too.
                accessibilityLabel={`${t("budgets.mutations.activity.date")}, ${formatRelativeDay(draft.day, new Date(), locale)}`}
              />
              <TagsRow
                selectedIds={draft.tagIds}
                onPress={() => {
                  Keyboard.dismiss();
                  setPickingTags(true);
                }}
              />
            </FormCard>

            {showsCounterpart && draft.kind !== "income" && (
              <ExpenseSuggestion
                kind={draft.kind}
                savingsGoalId={null}
                amount={draft.amount}
                counterpartId={draft.assetId}
                currency={inputCurrency}
                onConvert={() => changeKind("expense")}
              />
            )}

            {transaction !== undefined && (
              <View style={styles.actions}>
                {details.data !== undefined && (
                  <MovementPostponeAction
                    transaction={transaction}
                    period={details.data.budget}
                    currency={currency}
                    effect={
                      month === null
                        ? null
                        : effectOf(
                            month,
                            effectContext,
                            transactionItem(transaction),
                            null,
                          )
                    }
                    onPostponed={dismiss}
                  />
                )}
                <View style={styles.grow} />
                {onDelete !== undefined && (
                  <ActionButton
                    testID="transaction-delete"
                    variant="destructive"
                    size="small"
                    onPress={onDelete}
                    // One request at a time: a second tap used to send a second
                    // DELETE for a row the first one had already removed.
                    disabled={isDeleting || isSaving}
                    loading={isDeleting}
                  >
                    {t("budgets.mutations.delete")}
                  </ActionButton>
                )}
              </View>
            )}
            {isEditing && hasDeleteFailed && (
              <FieldError visible>
                {t("budgets.mutations.removal.deleteError")}
              </FieldError>
            )}
          </View>
        )}
      </FormModal>

      {/* Android's own dialog, not a full-page calendar: mounting this renders
          nothing and asks the platform to present its picker. */}
      {isDatePickerVisible && (
        <DateTimePicker
          value={draft.day}
          mode="date"
          minimumDate={period?.startDate}
          maximumDate={period?.endDate}
          onChange={(event, date) => {
            setDatePickerVisible(false);
            if (event.type !== "set" || date === undefined) return;
            change({ day: date });
          }}
        />
      )}
    </>
  );
}

const styles = StyleSheet.create({
  form: { gap: SHEET.gap },
  hiddenForm: { display: "none" },
  submitted: { gap: SPACING.sm },
  hint: { textAlign: "center" },
  actions: { flexDirection: "row", alignItems: "center", gap: SPACING.sm },
  grow: { flex: 1 },
});
