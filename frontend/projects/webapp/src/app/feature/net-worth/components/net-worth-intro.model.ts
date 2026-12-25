/**
 * Content of the « Mon patrimoine » explainer, kept apart from the dialog so every figure is
 * tested without rendering. iOS and Android tell the same story with the same numbers.
 */
export const INTRO_STEPS = ['overview', 'netWorth', 'update'] as const;

export type IntroSource = 'auto' | 'help';

export interface IntroSampleLine {
  labelKey: string;
  icon: string;
  value: number;
}

export const INTRO_SAMPLE = {
  assets: [
    {
      labelKey: 'netWorth.intro.sample.checking',
      icon: 'account_balance',
      value: 4000,
    },
    {
      labelKey: 'netWorth.intro.sample.savingsAccount',
      icon: 'savings',
      value: 1000,
    },
    {
      labelKey: 'netWorth.intro.sample.car',
      icon: 'directions_car',
      value: 5000,
    },
  ] satisfies IntroSampleLine[],
  debt: 3000,
  /** The budget line checked on slide 3: the money moves from the checking to the savings account. */
  savingsLine: 1000,
} as const;

export interface IntroTotals {
  gross: number;
  net: number;
  checkingAfter: number;
  savingsAfter: number;
}

/** Totals derived from the sample lines, so the scenes can never contradict themselves. */
export function introTotals(sample: typeof INTRO_SAMPLE): IntroTotals {
  const [checking, savings] = sample.assets;
  const gross = sample.assets.reduce((sum, line) => sum + line.value, 0);
  return {
    gross,
    net: gross - sample.debt,
    checkingAfter: checking.value - sample.savingsLine,
    savingsAfter: savings.value + sample.savingsLine,
  };
}
