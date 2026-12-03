import {
  accountChoices,
  counterpartLabel,
  FEATURE_FLAGS,
  type TransactionKind,
} from "pulpe-shared";
import { useState } from "react";

import { useTranslation } from "@/core/i18n/locale-store";
import { useFeatureFlag } from "@/core/observability/feature-flags";
import { useUserSettings } from "@/core/user-settings/user-settings-queries";

import {
  accountChange,
  isAccountFieldShown,
  startAccount,
} from "./account-link";
import { useNetWorth } from "./net-worth-queries";

/**
 * What « Compte » may be set to, `current` included even archived, and the
 * default as long as it is still active. `defaultChoices` is the list of the
 * « Compte par défaut » setting: never a separated account. A Revenu drawn
 * from `counterpartId` takes no separated « Compte »; `linkedId`, the
 * movement's « Versée sur » / « Tiré de », is never offered as « Compte ».
 */
export function useAccountChoices(
  current: string | null = null,
  counterpartId: string | null = null,
  linkedId: string | null = null,
) {
  const isFlagOn = useFeatureFlag(FEATURE_FLAGS.NET_WORTH);
  const netWorth = useNetWorth(isFlagOn);
  const settings = useUserSettings();
  const assets = netWorth.data?.assets ?? [];
  const active = accountChoices(assets, {
    list: "account",
    counterpartId,
    linkedId,
  });
  return {
    choices: accountChoices(assets, {
      list: "account",
      selectedId: current,
      counterpartId,
      linkedId,
    }),
    defaultChoices: accountChoices(assets, { list: "defaultAccount" }),
    isOffered: isAccountFieldShown(isFlagOn, active),
    // An archived or deleted element reads as « Aucun »: the server clears it too.
    defaultId: startAccount(settings.data?.defaultAccountId ?? null, active),
  };
}

/**
 * The « Compte » of a form. A creation starts on the default account; an edit
 * on the account it already has. `change` is what a PATCH carries (CA26) and
 * `create` what a creation sends: stated once the field is offered, `null` for
 * « Aucun », so the server's default never overrides a choice (CA3). Not
 * offered, it carries no key: the request is the one from before the feature.
 */
export function useAccountSelection(
  initial: string | null,
  isCreating: boolean,
  counterpartId: string | null = null,
  linkedId: string | null = null,
) {
  const { choices, isOffered, defaultId } = useAccountChoices(
    isCreating ? null : initial,
    counterpartId,
    linkedId,
  );
  // `undefined` is untouched: the field then shows its start value.
  const [picked, setPicked] = useState<string | null | undefined>(undefined);

  const start = isCreating ? defaultId : initial;
  const account = !isOffered ? null : picked === undefined ? start : picked;

  return {
    choices,
    isOffered,
    defaultId,
    account,
    setAccount: setPicked,
    reset: () => setPicked(undefined),
    create: isOffered ? { accountId: account } : {},
    change: isOffered ? accountChange(initial, account) : {},
  };
}

const COUNTERPART_LABEL_KEYS = {
  paidInto: "netWorth.link.ownLabel",
  repaid: "netWorth.link.oweLabel",
  drawnFrom: "netWorth.link.drawnLabel",
} as const;

/**
 * The accounts « d'en face » of a movement, from the shared list: `selected`
 * stays offered, and `label` follows the list (« Versée sur », « Dette
 * remboursée », « Tiré de »). `accounts` feeds `keptCounterpart`.
 */
export function useCounterpartChoices(
  kind: TransactionKind,
  accountId: string | null,
  selected: string | null,
) {
  const { t } = useTranslation();
  const isFlagOn = useFeatureFlag(FEATURE_FLAGS.NET_WORTH);
  const netWorth = useNetWorth(isFlagOn);
  const accounts = netWorth.data?.assets ?? [];
  const choices = accountChoices(accounts, {
    list: "counterpart",
    kind,
    accountId,
    selectedId: selected,
  });
  return {
    accounts,
    choices,
    label: t(COUNTERPART_LABEL_KEYS[counterpartLabel(kind, choices)]),
    isOffered: isAccountFieldShown(isFlagOn, choices),
  };
}
