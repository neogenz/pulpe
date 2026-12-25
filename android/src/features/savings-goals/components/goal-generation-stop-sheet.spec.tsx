import { render } from "@testing-library/react-native";
import { PaperProvider } from "react-native-paper";

import { setLocale } from "@/core/i18n/locale-store";

import { GoalGenerationStopSheet } from "./goal-generation-stop-sheet";

const mockAvailable = jest.fn((_first: unknown, _lines: unknown) => ({
  before: 1000,
  after: 1500,
  delta: 500,
  tone: "ok",
}));

jest.mock("@/core/ui/sheet", () => {
  const { View } = jest.requireActual("react-native");
  return {
    FormModal: ({ children }: { children: React.ReactNode }) => (
      <View>{children}</View>
    ),
  };
});
jest.mock("../goal-impact", () => ({
  useAvailableAfterRemoving: (first: unknown, all: unknown) =>
    mockAvailable(first, all),
}));
jest.mock("../goals-queries", () => ({
  useStopSavingsGoalGeneration: () => ({ isPending: false, isError: false }),
}));

const lines = [8, 9, 10].map((month) => ({
  budgetLineId: `line-${month}`,
  month,
  year: 2027,
  amount: 500,
}));

it("speaks for the first month alone when taking them out gives nothing back to it", async () => {
  setLocale("fr");
  mockAvailable.mockReturnValueOnce({
    before: 1000,
    after: 1000,
    delta: 0,
    tone: "neutral",
  });
  const view = await render(
    <PaperProvider>
      <GoalGenerationStopSheet
        isVisible
        onDismiss={jest.fn()}
        goalId="goal-1"
        goalName="Voyage"
        savedAmount={3200}
        status="PAUSED"
        lines={lines}
        currency="CHF"
        onApplied={jest.fn()}
      />
    </PaperProvider>,
  );

  expect(view.getByText("Ton disponible d'août ne change pas")).toBeTruthy();
  expect(view.getByText(/^Les 3’200 déjà épargnés/)).toBeTruthy();
  expect(view.queryByText(/^Si tu retires/)).toBeNull();
  expect(view.queryByText(/1’000/)).toBeNull();
});

it("names the goal, groups its months and says what taking them out gives back to the first", async () => {
  setLocale("fr");
  const view = await render(
    <PaperProvider>
      <GoalGenerationStopSheet
        isVisible
        onDismiss={jest.fn()}
        goalId="goal-1"
        goalName="Voyage"
        savedAmount={3200}
        status="PAUSED"
        lines={lines}
        currency="CHF"
        onApplied={jest.fn()}
      />
    </PaperProvider>,
  );

  expect(view.getByText(/^Voyage est en pause\. 3 prévisions/)).toBeTruthy();
  expect(view.getByText("Août à octobre 2027")).toBeTruthy();
  expect(view.getByText("3 mois à 500")).toBeTruthy();
  expect(view.getByText("Si tu retires : ton disponible d'août")).toBeTruthy();
  expect(
    view.getByText(/Les 3’200 déjà épargnés restent de côté/),
  ).toBeTruthy();
  expect(mockAvailable).toHaveBeenCalledWith(lines[0], lines);
});
