/**
 * Content of the « Mon patrimoine » explainer, kept apart from the sheet so
 * every figure and every button choice is tested without rendering. iOS and
 * the web tell the same story with the same numbers.
 */
export const INTRO_STEPS = ["overview", "netWorth", "update"] as const;
export type IntroStep = (typeof INTRO_STEPS)[number];

export type IntroSource = "auto" | "help";
export type IntroAction = "next" | "done" | "add";

export const INTRO_SAMPLE = {
  assets: [
    {
      labelKey: "netWorth.intro.sample.checking",
      icon: "bank-outline",
      value: 4000,
    },
    {
      labelKey: "netWorth.intro.sample.savingsAccount",
      icon: "piggy-bank-outline",
      value: 1000,
    },
    { labelKey: "netWorth.intro.sample.car", icon: "car-outline", value: 5000 },
  ],
  debt: 3000,
  /** The budget's savings line, pointed on the last step: the money leaves the checking account for the savings account. */
  savingsLine: 1000,
} as const;

export interface IntroTotals {
  gross: number;
  net: number;
  checking: number;
  checkingAfter: number;
  savings: number;
  savingsAfter: number;
}

/** Derived from the sample lines, so the scene can never contradict itself. */
export function introTotals(sample: typeof INTRO_SAMPLE): IntroTotals {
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

/** The beat the last element of each step enters on, so « Rejouer » waits for the end of its own scene. */
export const INTRO_LAST_BEATS = [6, 8, 11] as const;

/** « Suivant » until the last step; there, an empty net worth gets « Ajouter mon premier compte ». */
export function primaryAction(
  stepIndex: number,
  isEmpty: boolean,
): IntroAction {
  if (stepIndex < INTRO_STEPS.length - 1) return "next";
  return isEmpty ? "add" : "done";
}

/** Where a rolling counter stands at `progress` (0 → 1), eased out so it lands softly. */
export function countAt(from: number, to: number, progress: number): number {
  const clamped = Math.min(1, Math.max(0, progress));
  const eased = 1 - (1 - clamped) ** 3;
  return Math.round(from + (to - from) * eased);
}
