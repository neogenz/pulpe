import {
  API_ERROR_CODES,
  type Asset,
  type AssetBudgetImpact,
  CURRENCY_METADATA,
  FEATURE_FLAGS,
  isAccountOffered,
  type NetWorth,
  type SupportedCurrency,
} from "pulpe-shared";
import { useState } from "react";
import { Keyboard, StyleSheet, View } from "react-native";
import {
  RadioButton,
  Switch,
  Text,
  TextInput,
  useTheme,
} from "react-native-paper";

import { isApiError } from "@/core/api/api-error";
import { useTranslation } from "@/core/i18n/locale-store";
import { ActionButton } from "@/core/ui/action-button";
import { useFeatureFlag } from "@/core/observability/feature-flags";
import { useUserSettings } from "@/core/user-settings/user-settings-queries";
import { AmountField } from "@/core/ui/amount-field";
import { formatCurrency } from "@/core/ui/amount-format";
import { FieldError } from "@/core/ui/field-error";
import { hapticSuccess } from "@/core/ui/haptics";
import { SegmentedPicker } from "@/core/ui/segmented-picker";
import { FilterChip } from "@/core/ui/filter-chip";
import { FormModal } from "@/core/ui/sheet";
import {
  accountFigure,
  ImpactConfirmSheet,
} from "@/features/budget-details/components/impact-confirm-sheet";
import {
  NO_EFFECT_CONTEXT,
  transferEffectOf,
} from "@/features/budget-details/month-impact";
import { SPACING } from "@/core/ui/theme";

import {
  type AssetCategoryChoice,
  assetCreatePayload,
  assetDraftFrom,
  assetEdit,
  asksBudgetFunding,
  choiceForName,
  defaultChoice,
  emptyAssetDraft,
  fundingChoices,
  heldBy,
  holdingChoices,
  isAssetDraftValid,
  needsBudgetFundingAnswer,
  budgetShare,
  signedValue,
  STARTER_KEYS,
  typeOptions,
  withCountsInBudget,
  withFundingSource,
} from "../asset-form-draft";
import { AccountField } from "./account-field";
import { budgetImpactMessage } from "../budget-impact-message";
import type { SeparatedGuideSource } from "../separated-guide";
import {
  hasSeenSeparatedGuide,
  markSeparatedGuideSeen,
} from "../separated-guide-gate";
import { SeparatedGuideSheet } from "./separated-guide-sheet";
import { fetchAssetBudgetImpact } from "../net-worth-api";
import { formatEntryDate, signedAmount } from "../net-worth-sections";
import {
  useCreateAsset,
  useCreateAssetCategory,
  useRecordAssetSnapshots,
  useUpdateAsset,
} from "../net-worth-queries";

const NAME_MAX_LENGTH = 100;
const TYPE_MAX_LENGTH = 30;
const CURRENCIES = Object.keys(CURRENCY_METADATA) as SupportedCurrency[];

interface AssetFormSheetProps {
  /** Absent when adding; the asset being corrected otherwise. */
  asset?: Asset;
  netWorth: NetWorth | undefined;
  baseCurrency: SupportedCurrency;
  onDismiss: () => void;
  onToggleArchive: (asset: Asset) => void;
  onDelete: (asset: Asset) => void;
}

/**
 * Adds an asset to « Mon patrimoine », or edits one: its value, its name and
 * its Type, in one sheet. Direction and currency are frozen at creation.
 * Mounted only while open, so every opening starts from a fresh draft.
 */
export function AssetFormSheet({
  asset,
  netWorth,
  baseCurrency,
  onDismiss,
  onToggleArchive,
  onDelete,
}: AssetFormSheetProps) {
  const theme = useTheme();
  const { locale, t } = useTranslation();
  const createAsset = useCreateAsset();
  const updateAsset = useUpdateAsset();
  const recordSnapshots = useRecordAssetSnapshots();
  const createCategory = useCreateAssetCategory();
  const categories = netWorth?.categories ?? [];
  const assets = netWorth?.assets ?? [];
  const isEditing = asset !== undefined;
  const isFlagOn = useFeatureFlag(FEATURE_FLAGS.NET_WORTH);
  const defaultAccountId = useUserSettings().data?.defaultAccountId ?? null;

  const optionsFor = (direction: Asset["direction"]) =>
    typeOptions(
      direction,
      categories,
      assets,
      STARTER_KEYS[direction].map((key) => t(`netWorth.starter.${key}`)),
    );

  // The separated accounts whose money is on this one: its bank balance holds theirs.
  // Frozen at opening, like the amount typed from it: a later net worth must not change what saving subtracts.
  const [held] = useState(() =>
    asset === undefined ? [] : heldBy(assets, asset),
  );

  const [draft, setDraft] = useState(() => {
    if (asset !== undefined) return assetDraftFrom(asset, held);
    const empty = emptyAssetDraft(baseCurrency);
    return { ...empty, category: defaultChoice(optionsFor(empty.direction)) };
  });
  const [typedType, setTypedType] = useState("");
  const [isTypingType, setTypingType] = useState(false);
  const [isSaving, setSaving] = useState(false);
  const [failure, setFailure] = useState<"generic" | "needsBudget" | null>(
    null,
  );
  const [hasTouchedName, setTouchedName] = useState(false);
  // The announcement over the form; `impact` is null when the dry run failed.
  const [announcement, setAnnouncement] = useState<{
    impact: AssetBudgetImpact | null;
  } | null>(null);
  // The guide over the form; the form steps aside and its draft waits here.
  const [guideSource, setGuideSource] = useState<SeparatedGuideSource | null>(
    null,
  );

  const options = optionsFor(draft.direction);
  const isSubmittable =
    isAssetDraftValid(draft) &&
    !isSaving &&
    !needsBudgetFundingAnswer(assets, draft, baseCurrency);

  function change(changes: Partial<typeof draft>) {
    setDraft((current) => ({ ...current, ...changes }));
  }

  // The Types and the overdraft follow the direction: a debt is never filed
  // under « Comptes ».
  function changeDirection(direction: Asset["direction"]) {
    setTypingType(false);
    setTypedType("");
    change({
      direction,
      isOverdraft: false,
      category: defaultChoice(optionsFor(direction)),
    });
  }

  // Never two modals at once: nothing opens over the guide or the announcement.
  function openGuide(source: SeparatedGuideSource) {
    if (guideSource !== null || announcement !== null) return;
    Keyboard.dismiss();
    markSeparatedGuideSeen();
    setGuideSource(source);
  }

  function changeCountsInBudget(countsInBudget: boolean) {
    setDraft((current) =>
      asset === undefined
        ? { ...current, countsInBudget }
        : withCountsInBudget(current, countsInBudget, asset, held),
    );
    if (!countsInBudget && !hasSeenSeparatedGuide()) openGuide("auto");
  }

  function pick(choice: AssetCategoryChoice) {
    change({ category: choice });
    setTypingType(false);
    setTypedType("");
  }

  function typeLabel(): string {
    if (isTypingType) return t("netWorth.form.otherType");
    const { category } = draft;
    if (category === null) return t("common.choose");
    if (category.kind === "starter") return category.name;
    return (
      categories.find((c) => c.id === category.id)?.name ?? t("common.choose")
    );
  }

  async function resolveCategoryId(
    choice: AssetCategoryChoice,
  ): Promise<string> {
    if (choice.kind === "existing") return choice.id;
    // A hidden Type of the same name must be reused, never duplicated.
    const match = choiceForName(choice.name, categories);
    if (match?.kind === "existing") return match.id;
    return (await createCategory.mutateAsync({ name: choice.name.trim() })).id;
  }

  async function submit() {
    if (!isSubmittable || draft.category === null) return;
    const newSide =
      asset === undefined
        ? undefined
        : assetEdit(draft, asset, held).separatedFromBudget;
    if (asset === undefined || newSide === undefined) return void save();

    setSaving(true);
    setFailure(null);
    try {
      const impact = await fetchAssetBudgetImpact(asset.id, newSide);
      if (impact.movementCount === 0) return void save();
      setAnnouncement({ impact });
    } catch {
      setAnnouncement({ impact: null });
    }
    setSaving(false);
  }

  async function save() {
    if (draft.category === null) return;
    setSaving(true);
    setFailure(null);
    try {
      if (asset === undefined) {
        const categoryId = await resolveCategoryId(draft.category);
        await createAsset.mutateAsync(
          assetCreatePayload(draft, categoryId, assets, baseCurrency),
        );
      } else {
        const edit = assetEdit(draft, asset, held);
        const changes = {
          ...(edit.name !== undefined && { name: edit.name }),
          ...(edit.category !== undefined && {
            categoryId: await resolveCategoryId(edit.category),
          }),
          ...(edit.separatedFromBudget !== undefined && {
            separatedFromBudget: edit.separatedFromBudget,
          }),
          ...(edit.holdingAccountId !== undefined && {
            holdingAccountId: edit.holdingAccountId,
          }),
        };
        if (Object.keys(changes).length > 0) {
          await updateAsset.mutateAsync({ assetId: asset.id, changes });
        }
        if (edit.value !== undefined) {
          await recordSnapshots.mutateAsync({
            items: [{ assetId: asset.id, value: edit.value }],
          });
        }
      }
      hapticSuccess();
      onDismiss();
    } catch (error) {
      setFailure(
        isApiError(error) &&
          error.code === API_ERROR_CODES.ASSET_FUNDING_NEEDS_BUDGET
          ? "needsBudget"
          : "generic",
      );
      setSaving(false);
    }
  }

  const failureMessage =
    failure === "needsBudget"
      ? t("netWorth.form.fundingNeedsBudget")
      : t("netWorth.saveError");

  const nameError =
    hasTouchedName && draft.name.trim() === ""
      ? t("netWorth.form.nameError")
      : null;

  const leaving = !draft.countsInBudget;
  // Only while the account stays in the budget: leaving it, the figure typed is its own.
  const showsBankBreakdown = held.length > 0 && draft.countsInBudget;
  const budgetPart = showsBankBreakdown ? budgetShare(draft, held) : null;
  const asksHolding =
    draft.direction === "own" &&
    !draft.countsInBudget &&
    holdingChoices(assets, draft, asset).own.length > 0;
  const funding = fundingChoices(assets, draft);
  const asksFunding =
    !isEditing &&
    isFlagOn &&
    [...funding.own, ...funding.owe, ...funding.separated].length > 0;
  const fundedFrom = draft.fundedFromAssetId;
  const asksBudgetAnswer =
    asksFunding && asksBudgetFunding(assets, draft, baseCurrency);
  const fundedSentence = (() => {
    const value = signedValue(draft);
    if (
      !asksFunding ||
      fundedFrom === null ||
      value === null ||
      !isAccountOffered(
        assets,
        {
          list: "creationSource",
          currency: draft.currency,
          direction: draft.direction,
          separatedFromBudget: !draft.countsInBudget,
          value,
        },
        fundedFrom,
      )
    ) {
      return null;
    }
    const line = transferEffectOf(
      {
        ...NO_EFFECT_CONTEXT,
        accounts: assets,
        rates: netWorth?.rates ?? {},
        baseCurrency,
      },
      null,
      {
        amount: value,
        fromAssetId: fundedFrom,
        toAssetId: null,
        transferredAt: new Date().toISOString(),
        isCreation: true,
      },
    )?.accounts.find((account) => account.accountId === fundedFrom);
    return line === undefined
      ? null
      : t("netWorth.form.fundedSentence", {
          name: line.name,
          before: accountFigure(line.before, line.currency, baseCurrency),
          after: accountFigure(line.after, line.currency, baseCurrency),
        });
  })();

  return (
    <>
      <FormModal
        // Hidden under the announcement or the guide, like a template line under its propagation dialog.
        isVisible={announcement === null && guideSource === null}
        onDismiss={onDismiss}
        isBusy={isSaving}
        title={
          asset === undefined
            ? t("netWorth.form.addTitle")
            : t("netWorth.form.editTitle", { name: asset.name })
        }
        footer={
          <>
            {failure !== null && (
              <FieldError visible>{failureMessage}</FieldError>
            )}
            <ActionButton
              onPress={() => void submit()}
              disabled={!isSubmittable}
              loading={isSaving}
            >
              {t(isEditing ? "netWorth.form.save" : "netWorth.form.create")}
            </ActionButton>
            {asset !== undefined && (
              <View style={styles.footerActions}>
                <ActionButton
                  variant="text"
                  icon={
                    asset.archivedAt === null
                      ? "archive-outline"
                      : "archive-arrow-up-outline"
                  }
                  disabled={isSaving}
                  onPress={() => onToggleArchive(asset)}
                >
                  {t(
                    asset.archivedAt === null
                      ? "netWorth.archive"
                      : "netWorth.unarchive",
                  )}
                </ActionButton>
                <ActionButton
                  variant="destructive"
                  size="small"
                  icon="delete-outline"
                  disabled={isSaving}
                  onPress={() => onDelete(asset)}
                >
                  {t("common.delete")}
                </ActionButton>
              </View>
            )}
          </>
        }
      >
        <AmountField
          // The field keeps its own text: it starts again when the setting swaps the prefill in « Modifier ». A creation
          // never swaps it, and a new field there would take the focus back from the switch.
          key={isEditing ? String(draft.countsInBudget) : undefined}
          autoFocus={!isEditing}
          label={t(
            showsBankBreakdown
              ? "home.reconcile.compare.atBank"
              : "netWorth.form.value",
          )}
          amount={draft.amount}
          currency={draft.currency}
          onChange={(amount) => change({ amount })}
        />
        {showsBankBreakdown && (
          <View testID="bank-breakdown">
            {held.map((account) => (
              <BreakdownLine
                key={account.id}
                label={t("home.reconcile.compare.deduction", {
                  name: account.name,
                })}
                amount={signedAmount(
                  0 - account.latestValue,
                  draft.currency,
                  false,
                )}
              />
            ))}
            {budgetPart !== null && (
              <BreakdownLine
                label={t("home.reconcile.compare.forBudget")}
                amount={signedAmount(budgetPart, draft.currency, false)}
              />
            )}
          </View>
        )}
        {asset !== undefined && (
          <Text
            variant="labelMedium"
            style={{ color: theme.colors.onSurfaceVariant }}
          >
            {t("netWorth.form.lastValue", {
              // The entry keeps its own sign: the overdraft switch follows the
              // value today, which checked lines may have moved past zero.
              amount: signedAmount(asset.recordedValue, asset.currency, false),
              date: formatEntryDate(asset.latestRecordedAt, locale),
            })}
          </Text>
        )}

        {draft.direction === "own" && (
          <View style={styles.toggleRow}>
            <Text variant="bodyLarge" style={styles.toggleLabel}>
              {t("netWorth.form.overdraft")}
            </Text>
            <Switch
              value={draft.isOverdraft}
              onValueChange={(isOverdraft) => change({ isOverdraft })}
              accessibilityLabel={t("netWorth.form.overdraft")}
            />
          </View>
        )}

        {isFlagOn && (
          <View style={styles.countsField}>
            <View style={styles.toggleRow}>
              <Text variant="bodyLarge" style={styles.toggleLabel}>
                {t("netWorth.form.countsInBudget")}
              </Text>
              <Switch
                testID="counts-in-budget"
                value={draft.countsInBudget}
                onValueChange={changeCountsInBudget}
                disabled={isSaving}
                accessibilityLabel={t("netWorth.form.countsInBudget")}
              />
            </View>
            {!draft.countsInBudget && (
              <Text
                variant="labelMedium"
                style={{ color: theme.colors.onSurfaceVariant }}
              >
                {t("netWorth.form.separatedHint")}
              </Text>
            )}
            <ActionButton
              variant="text"
              style={styles.guideLink}
              onPress={() => openGuide("help")}
              testID="separated-guide-link"
            >
              {t("netWorth.separatedGuide.help")}
            </ActionButton>
            {asksFunding && (
              <AccountField
                testID="funded-from"
                label={t("netWorth.form.fundedFrom")}
                choices={funding}
                value={draft.fundedFromAssetId}
                noneLabel={t("netWorth.form.fundedNone")}
                onChange={(fundedFromAssetId) =>
                  setDraft((current) =>
                    withFundingSource(current, fundedFromAssetId),
                  )
                }
              />
            )}
            {fundedSentence !== null && (
              <Text
                variant="labelMedium"
                style={{ color: theme.colors.onSurfaceVariant }}
              >
                {fundedSentence}
              </Text>
            )}
            {asksBudgetAnswer && (
              <View
                testID="funded-from-budget"
                style={styles.countsField}
                accessibilityRole="radiogroup"
                accessibilityLabel={t("netWorth.form.fundedFromBudget")}
              >
                <Text variant="bodyLarge">
                  {t("netWorth.form.fundedFromBudget")}
                </Text>
                <RadioButton.Group
                  value={
                    draft.fundedFromBudget === null
                      ? ""
                      : draft.fundedFromBudget
                        ? "yes"
                        : "no"
                  }
                  onValueChange={(answer) =>
                    change({ fundedFromBudget: answer === "yes" })
                  }
                >
                  {(["yes", "no"] as const).map((answer) => {
                    const label = t(
                      answer === "yes"
                        ? "netWorth.form.fundedFromBudgetYes"
                        : "netWorth.form.fundedFromBudgetNo",
                    );
                    const effect =
                      answer === "yes"
                        ? t("netWorth.form.fundedFromBudgetYesEffect", {
                            amount: formatCurrency(
                              signedValue(draft) ?? 0,
                              draft.currency,
                            ),
                          })
                        : t("budgets.impact.neutral");
                    return (
                      <View key={answer}>
                        <RadioButton.Item
                          value={answer}
                          label={label}
                          accessibilityLabel={`${label}. ${effect}`}
                          position="leading"
                          labelStyle={styles.answerLabel}
                          testID={`funded-from-budget-${answer}`}
                        />
                        <Text
                          variant="labelMedium"
                          importantForAccessibility="no-hide-descendants"
                          accessibilityElementsHidden
                          style={[
                            styles.answerEffect,
                            { color: theme.colors.onSurfaceVariant },
                          ]}
                        >
                          {effect}
                        </Text>
                      </View>
                    );
                  })}
                </RadioButton.Group>
              </View>
            )}
            {asksHolding && (
              <>
                <AccountField
                  testID="holding-account"
                  label={t("netWorth.form.holdingAccount")}
                  choices={holdingChoices(assets, draft, asset)}
                  value={draft.holdingAccountId}
                  onChange={(holdingAccountId) => change({ holdingAccountId })}
                />
                <Text
                  variant="labelMedium"
                  style={{ color: theme.colors.onSurfaceVariant }}
                >
                  {t("netWorth.form.holdingAccountHint")}
                </Text>
              </>
            )}
            {!draft.countsInBudget &&
              asset !== undefined &&
              asset.id === defaultAccountId && (
                <Text
                  variant="labelMedium"
                  style={{ color: theme.colors.onSurfaceVariant }}
                >
                  {t("netWorth.form.separatedDefaultWarning", {
                    name: asset.name,
                  })}
                </Text>
              )}
          </View>
        )}

        <TextInput
          mode="outlined"
          label={t("netWorth.form.name")}
          placeholder={t("netWorth.form.namePlaceholder")}
          value={draft.name}
          onChangeText={(name) => {
            setTouchedName(true);
            change({ name });
          }}
          maxLength={NAME_MAX_LENGTH}
          error={nameError !== null}
        />
        {nameError !== null && <FieldError visible>{nameError}</FieldError>}

        <SegmentedPicker
          accessibilityLabel={t("netWorth.form.side")}
          value={draft.direction}
          onValueChange={changeDirection}
          buttons={(["own", "owe"] as const).map((direction) => ({
            value: direction,
            label: t(direction === "own" ? "netWorth.have" : "netWorth.owe"),
            disabled: isEditing && direction !== draft.direction,
          }))}
        />
        {isEditing ? (
          <Text
            variant="labelMedium"
            style={{ color: theme.colors.onSurfaceVariant }}
          >
            {t("netWorth.form.frozen")}
          </Text>
        ) : (
          <SegmentedPicker
            accessibilityLabel={t("netWorth.form.currency")}
            value={draft.currency}
            onValueChange={(currency) => change({ currency })}
            buttons={CURRENCIES.map((currency) => ({
              value: currency,
              label: currency,
            }))}
          />
        )}

        {/* Chips rather than a menu: a Paper menu mounts in the app's portal
          host, behind the native modal this sheet lives in. */}
        <View style={styles.typeField}>
          <Text variant="labelLarge">{t("netWorth.form.type")}</Text>
          <View style={styles.typeChips}>
            {options.used.map((category) => (
              <FilterChip
                key={category.id}
                selected={!isTypingType && typeLabel() === category.name}
                onPress={() => pick({ kind: "existing", id: category.id })}
              >
                {category.name}
              </FilterChip>
            ))}
            {options.suggestions.map((name) => (
              <FilterChip
                key={name}
                selected={!isTypingType && typeLabel() === name}
                onPress={() => pick({ kind: "starter", name })}
              >
                {name}
              </FilterChip>
            ))}
            <FilterChip
              selected={isTypingType}
              onPress={() => {
                setTypingType(true);
                change({ category: choiceForName(typedType, categories) });
              }}
            >
              {t("netWorth.form.otherType")}
            </FilterChip>
          </View>
        </View>
        {isTypingType && (
          <TextInput
            mode="outlined"
            autoFocus
            label={t("netWorth.typeName")}
            value={typedType}
            maxLength={TYPE_MAX_LENGTH}
            onChangeText={(name) => {
              setTypedType(name);
              change({ category: choiceForName(name, categories) });
            }}
          />
        )}
      </FormModal>
      {guideSource !== null && (
        <SeparatedGuideSheet
          source={guideSource}
          currency={baseCurrency}
          onFinish={() => setGuideSource(null)}
        />
      )}
      {asset !== undefined && announcement !== null && (
        <ImpactConfirmSheet
          isVisible
          onDismiss={() => setAnnouncement(null)}
          title={t(
            leaving
              ? "netWorth.budgetImpact.separateTitle"
              : "netWorth.budgetImpact.returnTitle",
            { name: asset.name },
          )}
          message={
            announcement.impact === null
              ? undefined
              : budgetImpactMessage(announcement.impact, {
                  leaving,
                  defaultAccountName:
                    leaving && asset.id === defaultAccountId
                      ? asset.name
                      : undefined,
                  currency: baseCurrency,
                  locale,
                  t,
                })
          }
          currency={baseCurrency}
          confirmLabel={t("netWorth.budgetImpact.confirm")}
          onConfirm={() => void save()}
          confirmDisabled={announcement.impact === null}
          isBusy={isSaving}
          error={
            announcement.impact === null
              ? t("netWorth.form.impactError")
              : failure !== null
                ? failureMessage
                : null
          }
        />
      )}
    </>
  );
}

function BreakdownLine({ label, amount }: { label: string; amount: string }) {
  const theme = useTheme();
  return (
    <View style={styles.breakdownLine}>
      <Text
        variant="bodyMedium"
        style={[styles.toggleLabel, { color: theme.colors.onSurfaceVariant }]}
      >
        {label}
      </Text>
      <Text variant="bodyMedium">{amount}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  breakdownLine: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: SPACING.md,
  },
  toggleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: SPACING.md,
  },
  toggleLabel: { flex: 1 },
  countsField: { gap: SPACING.xs },
  guideLink: { alignSelf: "flex-start" },
  answerLabel: { textAlign: "left" },
  answerEffect: { paddingLeft: SPACING.xl + SPACING.xs },
  typeField: { gap: SPACING.sm },
  typeChips: { flexDirection: "row", flexWrap: "wrap", gap: SPACING.sm },
  footerActions: { flexDirection: "row", justifyContent: "space-between" },
});
