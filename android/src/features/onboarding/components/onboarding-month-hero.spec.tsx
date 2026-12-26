import { render } from "@testing-library/react-native";
import { PaperProvider } from "react-native-paper";

import { OnboardingMonthHero } from "./onboarding-month-hero";

jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({ locale: "fr-CH", t: (key: string) => key }),
}));

const renderHero = (props: {
  income: number;
  charges: number;
  savings: number;
  note?: string;
}) =>
  render(
    <PaperProvider>
      <OnboardingMonthHero currency="CHF" {...props} />
    </PaperProvider>,
  );

it("shows what is left to spend and the gauge's charges legend", async () => {
  const view = await renderHero({
    income: 6200,
    charges: 3021.5,
    savings: 588,
  });

  expect(view.getByText("budgets.detail.hero.available")).toBeTruthy();
  expect(
    view.getByText("onboarding.hero.charges", { exact: false }),
  ).toBeTruthy();
  expect(
    view.getByLabelText(/budgets\.detail\.hero\.available.*2.?590\.50/),
  ).toBeTruthy();
});

it("follows the answers: the figure changes with the income", async () => {
  const view = await renderHero({ income: 6200, charges: 3000, savings: 0 });
  expect(view.getByLabelText(/3.?200/)).toBeTruthy();

  await view.rerender(
    <PaperProvider>
      <OnboardingMonthHero
        currency="CHF"
        income={7000}
        charges={3000}
        savings={0}
      />
    </PaperProvider>,
  );
  expect(view.getByLabelText(/4.?000/)).toBeTruthy();
});

it("says the month is short, and draws no note, when charges and savings pass the income", async () => {
  const view = await renderHero({
    income: 6200,
    charges: 3021.5,
    savings: 3200,
    note: "chaque mois",
  });

  expect(view.getByText("budgets.detail.hero.short")).toBeTruthy();
  expect(view.queryByText("budgets.detail.hero.available")).toBeNull();
  expect(view.queryByText("chaque mois")).toBeNull();
});

it("draws the hand note while the month holds", async () => {
  const view = await renderHero({
    income: 6200,
    charges: 1000,
    savings: 0,
    note: "chaque mois",
  });
  expect(view.getByText("chaque mois")).toBeTruthy();
});
