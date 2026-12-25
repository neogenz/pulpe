import { INTRO_SAMPLE as SAMPLE, INTRO_STEPS, introTotals } from "pulpe-shared";

export { INTRO_STEPS, introTotals };
export type { GuideSource as IntroSource } from "pulpe-shared";
export type IntroStep = (typeof INTRO_STEPS)[number];
export type IntroAction = "next" | "done" | "add";

const [checking, savings, car] = SAMPLE.assets;

export const INTRO_SAMPLE = {
  ...SAMPLE,
  assets: [
    { ...checking, icon: "bank-outline" },
    { ...savings, icon: "piggy-bank-outline" },
    { ...car, icon: "car-outline" },
  ],
} as const;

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
