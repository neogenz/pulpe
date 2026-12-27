import { fireEvent, render } from "@testing-library/react-native";
import { PaperProvider } from "react-native-paper";

import { setLocale } from "@/core/i18n/locale-store";

import { GoalGenerationStopSheet } from "./goal-generation-stop-sheet";

const mockAvailable = jest.fn((_first: unknown, _lines: unknown) => ({
  before: 1000,
  after: 1500,
  delta: 500,
  tone: "ok",
}));

const mockStop = {
  mutate: jest.fn(),
  reset: jest.fn(),
  isPending: false,
  isError: false,
};

jest.mock("@/core/ui/sheet", () => {
  const { Pressable, View } = jest.requireActual("react-native");
  return {
    FormModal: (props: {
      children: React.ReactNode;
      footer: React.ReactNode;
      onDismiss: () => void;
      isBusy: boolean;
    }) => (
      <View>
        {props.children}
        {props.footer}
        <Pressable
          accessibilityLabel="dismiss-form"
          disabled={props.isBusy}
          onPress={props.onDismiss}
        />
      </View>
    ),
  };
});
jest.mock("../goal-impact", () => ({
  useAvailableAfterRemoving: (first: unknown, all: unknown) =>
    mockAvailable(first, all),
}));
jest.mock("../goals-queries", () => ({
  useStopSavingsGoalGeneration: () => mockStop,
}));

const lines = [8, 9, 10].map((month) => ({
  budgetLineId: `line-${month}`,
  month,
  year: 2027,
  amount: 500,
}));

function sheet(onDismiss = jest.fn()) {
  return (
    <PaperProvider>
      <GoalGenerationStopSheet
        isVisible
        onDismiss={onDismiss}
        goalId="goal-1"
        goalName="Voyage"
        savedAmount={3200}
        status="PAUSED"
        lines={lines}
        currency="CHF"
        onApplied={jest.fn()}
      />
    </PaperProvider>
  );
}

beforeEach(() => {
  setLocale("fr");
  mockStop.isPending = false;
});

it("speaks for the first month alone when taking them out gives nothing back to it", async () => {
  mockAvailable.mockReturnValueOnce({
    before: 1000,
    after: 1000,
    delta: 0,
    tone: "neutral",
  });
  const view = await render(sheet());

  expect(view.getByText("Ton disponible d'août ne change pas")).toBeTruthy();
  expect(view.getByText(/^Les 3’200 déjà épargnés/)).toBeTruthy();
  expect(view.queryByText(/^Si tu retires/)).toBeNull();
  expect(view.queryByText(/1’000/)).toBeNull();
});

it("names the goal, groups its months and says what taking them out gives back to the first", async () => {
  const view = await render(sheet());

  expect(view.getByText(/^Voyage est en pause\. 3 prévisions/)).toBeTruthy();
  expect(view.getByText("Août à octobre 2027")).toBeTruthy();
  expect(view.getByText("3 mois à 500")).toBeTruthy();
  expect(view.getByText("Si tu retires : ton disponible d'août")).toBeTruthy();
  expect(
    view.getByText(/Les 3’200 déjà épargnés restent de côté/),
  ).toBeTruthy();
  expect(mockAvailable).toHaveBeenCalledWith(lines[0], lines);
});

it("can be neither left nor answered twice while the decision is on its way", async () => {
  mockStop.isPending = true;
  const onDismiss = jest.fn();
  const view = await render(sheet(onDismiss));

  for (const label of ["Garder sans objectif", "Retirer des mois futurs"])
    await fireEvent.press(view.getByText(label));
  await fireEvent.press(view.getByLabelText("dismiss-form"));

  expect(mockStop.mutate).not.toHaveBeenCalled();
  expect(onDismiss).not.toHaveBeenCalled();
});
