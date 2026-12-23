import { render } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import {
  type HeroShape,
  rememberHeroHeight,
  rememberHeroShape,
} from "../home-hero-shape";
import { HomeHeroSkeleton } from "./home-hero-skeleton";

async function top() {
  const view = await render(<HomeHeroSkeleton />);
  return view.getByTestId("home-hero-skeleton-top");
}

/** The tiles under the figure and its caption. */
async function said() {
  const tiles = (await top()).children.slice(2);
  return tiles.map((tile) => {
    if (typeof tile === "string") return null;
    const { flex, height } = StyleSheet.flatten(tile.props.style);
    return flex === 1 ? "stretched" : height;
  });
}

it("draws the sentence and its pace until the hero has shown", async () => {
  expect(await said()).toEqual(["stretched", 32]);
  expect(await top()).toHaveStyle({ height: 282 });
});

it.each<[HeroShape, unknown[]]>([
  ["pace", ["stretched", 32]],
  ["sentence", ["stretched"]],
  ["cover", [48]],
  ["none", []],
])("draws what the hero showed last (%s)", async (shape, tiles) => {
  rememberHeroShape(shape);

  expect(await said()).toEqual(tiles);
});

it("is as tall as the hero was, so the curve stays put", async () => {
  rememberHeroHeight(311.5);

  expect(await top()).toHaveStyle({ height: 311.5 });
});
