import { render } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import { type HeroShape, rememberHeroShape } from "../home-hero-shape";
import { HomeHeroSkeleton } from "./home-hero-skeleton";

/** The tiles between the caption and the curve. */
async function middleHeights() {
  const view = await render(<HomeHeroSkeleton />);
  const tiles = view.getByTestId("home-hero-skeleton").children.slice(2, -1);
  return tiles.map((tile) =>
    typeof tile === "string"
      ? null
      : StyleSheet.flatten(tile.props.style).height,
  );
}

it("keeps room for the sentence and its pace until the hero has shown", async () => {
  expect(await middleHeights()).toEqual([20, 32]);
});

it.each<[HeroShape, number[]]>([
  ["pace", [20, 32]],
  ["sentence", [20]],
  ["cover", [48]],
  ["none", []],
])("keeps the room of what the hero showed last (%s)", async (shape, tiles) => {
  rememberHeroShape(shape);

  expect(await middleHeights()).toEqual(tiles);
});
