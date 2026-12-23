import { createMMKV } from "react-native-mmkv";

const SHAPE_KEY = "pulpe-home-hero-shape";
const SHAPES = ["pace", "sentence", "cover", "none"] as const;

const storage = createMMKV({ id: "pulpe-ui-preferences" });

/** What stands between the hero's caption and the « Le calcul » link. */
export type HeroShape = (typeof SHAPES)[number];

/**
 * What the hero showed last, for the skeleton to keep the same room on the next
 * cold start. The full sentence with its pace, the usual case, until it is known.
 */
export function lastHeroShape(): HeroShape {
  const stored = storage.getString(SHAPE_KEY);
  return SHAPES.find((shape) => shape === stored) ?? "pace";
}

export function rememberHeroShape(shape: HeroShape): void {
  storage.set(SHAPE_KEY, shape);
}
