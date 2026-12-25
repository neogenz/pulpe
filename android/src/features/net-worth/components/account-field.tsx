import type { AccountChoices, Asset, TransactionKind } from "pulpe-shared";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { useTranslation } from "@/core/i18n/locale-store";
import { FormModal } from "@/core/ui/sheet";
import { FormCard, FormRow } from "@/core/ui/sheet-parts";
import { SPACING } from "@/core/ui/theme";

import { accountLabelKey } from "../account-link";
import { AccountChoiceList } from "./account-choice-list";

interface AccountFieldProps {
  choices: AccountChoices<Asset>;
  /** The element id, `null` for « Aucun ». */
  value: string | null;
  onChange: (id: string | null) => void;
  /** The field's name; derived from `kind` when provided, else « Compte ». */
  label?: string;
  /** Movement nature: sets directional label (« Payé depuis » / « Pris sur » / « Reçu sur »). */
  kind?: TransactionKind;
  testID?: string;
  /** The first choice and the field's text for no value, « Aucun » by default; `null` offers none. */
  noneLabel?: string | null;
  /** Shown, and the field closed, when the list is empty. */
  emptyLabel?: string;
  /** Read-only: the field shows its value and does not open. */
  disabled?: boolean;
  /** Shown for a value that is no longer in the list (a deleted account). */
  valueLabel?: string;
  /** Left as a bare row, for a card the form builds around it. */
  isInCard?: boolean;
}

/**
 * Which element a movement moves once checked: one row, its value and a
 * chevron, that opens the list in a sheet over the form, as iOS pushes its
 * list. A Paper menu would open behind the native modal the form lives in.
 */
export function AccountField({
  choices,
  value,
  onChange,
  label: customLabel,
  kind,
  testID = "account-field",
  noneLabel,
  emptyLabel,
  disabled = false,
  valueLabel,
  isInCard = false,
}: AccountFieldProps) {
  const { t } = useTranslation();
  const [isPicking, setPicking] = useState(false);
  const label =
    customLabel ??
    t(kind === undefined ? "netWorth.account.label" : accountLabelKey(kind));
  const offered = [...choices.own, ...choices.owe, ...choices.separated];
  const isEmpty = emptyLabel !== undefined && offered.length === 0;
  const none = noneLabel === undefined ? t("netWorth.account.none") : noneLabel;
  const shown = isEmpty
    ? emptyLabel
    : (offered.find((asset) => asset.id === value)?.name ??
      valueLabel ??
      none ??
      t("common.choose"));
  const isClosed = disabled || isEmpty;

  const row = (
    <FormRow
      testID={testID}
      label={label}
      value={shown}
      hasChevron={!isClosed}
      onPress={isClosed ? undefined : () => setPicking(true)}
      accessibilityLabel={`${label}, ${shown}`}
      accessibilityState={{ disabled: isClosed }}
    />
  );

  return (
    <View style={styles.field}>
      {isInCard ? row : <FormCard>{row}</FormCard>}

      <FormModal
        isVisible={isPicking}
        onDismiss={() => setPicking(false)}
        title={label}
      >
        <AccountChoiceList
          choices={choices}
          value={value}
          noneLabel={noneLabel}
          onChange={(id) => {
            onChange(id);
            setPicking(false);
          }}
        />
      </FormModal>
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: SPACING.xs },
});
