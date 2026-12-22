import { render } from "@testing-library/react-native";

import { useAmountVisibility } from "@/core/ui/amount-visibility";

import { HomeHeroSkeleton } from "./home-hero-skeleton";

it.each([
  [false, 5],
  [true, 4],
])(
  "keeps no room for the pace sentence hidden amounts leave out (hidden: %s)",
  async (areAmountsHidden, tiles) => {
    useAmountVisibility.setState({ areAmountsHidden });
    const view = await render(<HomeHeroSkeleton />);

    expect(view.getByTestId("home-hero-skeleton").children).toHaveLength(tiles);
  },
);
