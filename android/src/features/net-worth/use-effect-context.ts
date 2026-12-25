import {
  FEATURE_FLAGS,
  separatedAccountIds,
  type SeparatedAccountMovements,
} from "pulpe-shared";
import { useMemo } from "react";

import { useFeatureFlag } from "@/core/observability/feature-flags";
import { FALLBACK_CURRENCY } from "@/core/user-settings/fallback-currency";
import { useUserSettings } from "@/core/user-settings/user-settings-queries";
import type { EffectContext } from "@/features/budget-details/month-impact";

import { useNetWorth } from "./net-worth-queries";

const NO_SECTIONS: SeparatedAccountMovements[] = [];

/**
 * What an announcement needs of the accounts. The flag off keeps no account
 * (so no account line) but still knows the sections the month shows, so a
 * separated movement never counts in the disponible.
 */
export function useEffectContext(
  sections: SeparatedAccountMovements[] = NO_SECTIONS,
): EffectContext {
  const isFlagOn = useFeatureFlag(FEATURE_FLAGS.NET_WORTH);
  const netWorth = useNetWorth(isFlagOn);
  const settings = useUserSettings();
  const assets = isFlagOn ? netWorth.data?.assets : undefined;
  const rates = isFlagOn ? netWorth.data?.rates : undefined;
  const baseCurrency = settings.data?.currency ?? FALLBACK_CURRENCY;

  return useMemo(() => {
    const accounts = assets ?? [];
    return {
      accounts,
      rates: rates ?? {},
      baseCurrency,
      separatedIds: new Set([
        ...sections.map((section) => section.accountId),
        ...separatedAccountIds(accounts),
      ]),
      accountNames: new Map([
        ...sections.map((s) => [s.accountId, s.accountName] as const),
        ...accounts.map((a) => [a.id, a.name] as const),
      ]),
    };
  }, [assets, rates, baseCurrency, sections]);
}
