import { createMMKV } from "react-native-mmkv";

const SHAPE_KEY = "pulpe-home-hero-shape";
const HEIGHT_KEY = "pulpe-home-hero-height";
// The sentence on one line over its pace, at the standard text size.
const USUAL_HEIGHT = 282;
const SHAPES = ["pace", "sentence", "cover", "none"] as const;

const storage = createMMKV({ id: "pulpe-ui-preferences" });

/** What stands between the hero's caption and the « Le calcul » link. */
export type HeroShape = (typeof SHAPES)[number];

/**
 * What the hero showed last, for the skeleton to draw the same tiles on the next
 * cold start. The full sentence with its pace, the usual case, until it is known.
 */
export function lastHeroShape(): HeroShape {
  const stored = storage.getString(SHAPE_KEY);
  return SHAPES.find((shape) => shape === stored) ?? "pace";
}

export function rememberHeroShape(shape: HeroShape): void {
  storage.set(SHAPE_KEY, shape);
}

/** How tall the hero was above its curve, whatever the text size and its lines. */
export function lastHeroHeight(): number {
  return storage.getNumber(HEIGHT_KEY) ?? USUAL_HEIGHT;
}

export function rememberHeroHeight(height: number): void {
  storage.set(HEIGHT_KEY, height);
}
