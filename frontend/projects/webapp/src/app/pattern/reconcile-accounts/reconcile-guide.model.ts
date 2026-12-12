/**
 * Content of the « Comparer avec mes comptes » guide, kept apart from the view so the figures
 * and the button choice are tested without rendering. iOS and Android tell the same story
 * with the same numbers.
 */
export const GUIDE_SCENES = ['same', 'gap', 'card'] as const;
export type GuideScene = (typeof GUIDE_SCENES)[number];

/** `auto`: first open on this device; `help`: replayed from the « ? » button. */
export type GuideSource = 'auto' | 'help';
export type GuideOutcome = 'completed' | 'skipped';

/** One example for the three scenes: the total goes 1'000, then 900, then 800. */
export const GUIDE_SAMPLE = { start: 1000, essence: 100, restaurant: 100 };

/** What the scenes land on, derived so they cannot contradict the sample. */
export function guideFigures(sample: typeof GUIDE_SAMPLE) {
  const afterEssence = sample.start - sample.essence;
  return {
    afterEssence,
    afterRestaurant: afterEssence - sample.restaurant,
  };
}

/** « Suivant » until the last scene, then « Comparer maintenant ». */
export function guideAction(sceneIndex: number): 'next' | 'start' {
  return sceneIndex < GUIDE_SCENES.length - 1 ? 'next' : 'start';
}
