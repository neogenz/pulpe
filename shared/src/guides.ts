/**
 * The three guides that show a money example: « Mon patrimoine », « Séparé du
 * budget » and « Comparer avec mes comptes ». Web and Android read the steps
 * and the figures here, iOS copies the same numbers by hand. Icons and
 * animations stay in each app.
 */

/** `auto`: shown by itself on this device; `help`: asked for with « Comment ça marche ? » or « ? ». */
export type GuideSource = 'auto' | 'help';

export const INTRO_STEPS = ['overview', 'netWorth', 'update'] as const;

export const INTRO_SAMPLE = {
  assets: [
    { labelKey: 'netWorth.intro.sample.checking', value: 4000 },
    { labelKey: 'netWorth.intro.sample.savingsAccount', value: 1000 },
    { labelKey: 'netWorth.intro.sample.car', value: 5000 },
  ],
  debt: 3000,
  /** The budget line checked on the last step: the money leaves the checking account for the savings account. */
  savingsLine: 1000,
} as const;

/** Derived from the sample lines, so no scene can contradict another. */
export function introTotals(sample: typeof INTRO_SAMPLE) {
  const gross = sample.assets.reduce((sum, line) => sum + line.value, 0);
  const [{ value: checking }, { value: savings }] = sample.assets;
  return {
    gross,
    net: gross - sample.debt,
    checking,
    checkingAfter: checking - sample.savingsLine,
    savings,
    savingsAfter: savings + sample.savingsLine,
  };
}

export const SEPARATED_GUIDE_STEPS = ['separate', 'spend', 'share'] as const;

export const SEPARATED_GUIDE_SAMPLE = {
  available: 4000,
  account: 3000,
  rent: 2000,
  share: 1000,
} as const;

/** The arrival figures are computed, never typed, so no scene contradicts the sample. */
export function separatedGuideFigures(
  sample: Record<keyof typeof SEPARATED_GUIDE_SAMPLE, number>,
) {
  const accountAfterRent = sample.account - sample.rent;
  return {
    accountAfterRent,
    availableAfterShare: sample.available - sample.share,
    accountAfterShare: accountAfterRent + sample.share,
  };
}

export const RECONCILE_GUIDE_SCENES = ['same', 'gap', 'card'] as const;
export type ReconcileGuideOutcome = 'completed' | 'skipped';

/** One example for the three scenes: the total goes 1'000, then 900, then 800. */
export const RECONCILE_GUIDE_SAMPLE = {
  start: 1000,
  essence: 100,
  restaurant: 100,
} as const;

/** The figures after each step are computed, so no scene contradicts another. */
export function reconcileGuideFigures(
  sample: Record<keyof typeof RECONCILE_GUIDE_SAMPLE, number>,
) {
  const afterEssence = sample.start - sample.essence;
  return { afterEssence, afterRestaurant: afterEssence - sample.restaurant };
}
