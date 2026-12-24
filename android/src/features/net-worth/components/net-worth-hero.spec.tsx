import { render } from "@testing-library/react-native";
import { PaperProvider } from "react-native-paper";

import type { NetWorthSections } from "../net-worth-sections";
import { NetWorthHero } from "./net-worth-hero";

jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({ locale: "fr", t: (key: string) => key }),
}));

it("lets what is owed go under what is owned rather than off the screen", async () => {
  const sections = {
    net: 1_111_110,
    gross: 1_234_567,
    debtsTotal: 123_457,
    baseCurrency: "CHF",
    unconverted: [],
    hasForeignValues: false,
    incomplete: false,
  } as unknown as NetWorthSections;
  const view = await render(
    <PaperProvider>
      <NetWorthHero sections={sections} />
    </PaperProvider>,
  );

  expect(view.getByText("netWorth.owe").parent?.parent).toHaveStyle({
    flexWrap: "wrap",
  });
});
