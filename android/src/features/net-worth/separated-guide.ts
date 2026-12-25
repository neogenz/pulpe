import { SEPARATED_GUIDE_STEPS } from "pulpe-shared";

export {
  type GuideSource as SeparatedGuideSource,
  SEPARATED_GUIDE_SAMPLE,
  SEPARATED_GUIDE_STEPS,
  separatedGuideFigures,
} from "pulpe-shared";
export type SeparatedGuideStep = (typeof SEPARATED_GUIDE_STEPS)[number];

/** The beat the last element of each scene enters on, so « Rejouer » waits for the end of its own scene. */
export const SEPARATED_GUIDE_LAST_BEATS = [1, 6, 5] as const;

/** « Suivant » until the last scene, then « Compris ». */
export function guideAction(stepIndex: number): "next" | "done" {
  return stepIndex < SEPARATED_GUIDE_STEPS.length - 1 ? "next" : "done";
}
