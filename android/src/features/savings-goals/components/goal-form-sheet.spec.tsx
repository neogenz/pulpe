import { act, fireEvent, render } from "@testing-library/react-native";
import type { SavingsGoal } from "pulpe-shared";
import { PaperProvider } from "react-native-paper";

import { GoalFormSheet } from "./goal-form-sheet";

interface PickerProps {
  minimumDate?: Date;
  maximumDate?: Date;
  onChange: (event: { type: string }, date?: Date) => void;
}

let mockPicker: PickerProps | null = null;
const mockMutation = () => ({
  mutate: jest.fn(),
  reset: jest.fn(),
  isPending: false,
  isError: false,
});

jest.mock("@react-native-community/datetimepicker", () => ({
  __esModule: true,
  default: (props: PickerProps) => {
    mockPicker = props;
    return null;
  },
}));
jest.mock("../goals-queries", () => ({
  useCreateSavingsGoal: () => mockMutation(),
  useUpdateSavingsGoal: () => mockMutation(),
}));
jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({
    locale: "fr",
    t: (key: string, params?: object) =>
      params === undefined ? key : `${key}:${JSON.stringify(params)}`,
  }),
}));
jest.mock("@/core/ui/haptics", () => ({ hapticSuccess: jest.fn() }));
jest.mock("@/core/ui/amount-field", () => {
  const { Pressable } = jest.requireActual("react-native");
  return {
    // Pressing a field types 2400 into it.
    AmountField: ({
      label,
      onChange,
    }: {
      label: string;
      onChange: (amount: number) => void;
    }) => (
      <Pressable accessibilityLabel={label} onPress={() => onChange(2400)} />
    ),
  };
});
jest.mock("@/features/budgets/budget-queries", () => ({
  useBudgetList: () => ({ data: [{ month: 10, year: 2026 }] }),
}));
jest.mock("@/features/current-month/current-month-queries", () => ({
  currentBudgetPeriod: () => ({ month: 10, year: 2026 }),
}));
jest.mock("../goal-impact", () => ({
  useAvailableAfterSaving: () => ({
    before: 1248.5,
    after: 948.5,
    delta: -300,
    tone: "over",
  }),
}));
jest.mock("@/core/ui/sheet", () => {
  const { View } = jest.requireActual("react-native");
  return {
    FormModal: ({
      isVisible,
      children,
      footer,
    }: {
      isVisible: boolean;
      children: React.ReactNode;
      footer: React.ReactNode;
    }) =>
      isVisible ? (
        <View>
          {children}
          {footer}
        </View>
      ) : null,
  };
});

const goal = {
  id: "1b2c3d4e-5f60-4a1b-8c2d-3e4f5a6b7c8d",
  userId: "9f8e7d6c-5b4a-4392-8172-6d5e4f3a2b1c",
  name: "Voyage Japon",
  startDate: null,
  targetAmount: 6000,
  targetDate: "2026-03-31",
  status: "ACTIVE",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
} as SavingsGoal;

async function renderSheet(edited?: SavingsGoal) {
  return render(
    <PaperProvider>
      <GoalFormSheet
        isVisible
        onDismiss={jest.fn()}
        currency="CHF"
        payDayOfMonth={null}
        goal={edited}
        onSaved={jest.fn()}
      />
    </PaperProvider>,
  );
}

beforeEach(() => {
  mockPicker = null;
  jest.useFakeTimers();
  jest.setSystemTime(new Date(2026, 9, 1, 10));
});

afterEach(() => jest.useRealTimers());

/**
 * The calendar offered any day, the button stayed enabled, and a deadline
 * the request schema refuses only surfaced as a generic save error.
 */
it("offers deadlines from today to the end of the planning horizon", async () => {
  const view = await renderSheet();

  await fireEvent.press(view.getByText("goals.form.deadlineHint"));

  expect(mockPicker?.minimumDate).toEqual(new Date(2026, 9, 1));
  expect(mockPicker?.maximumDate).toEqual(new Date(2036, 8, 30));
});

it("leaves the start date unbounded", async () => {
  const view = await renderSheet();

  await fireEvent.press(view.getByText("goals.form.startHint"));

  expect(mockPicker).not.toBeNull();
  expect(mockPicker?.minimumDate).toBeUndefined();
  expect(mockPicker?.maximumDate).toBeUndefined();
});

it("keeps the deadline an edited goal already has within reach", async () => {
  const view = await renderSheet(goal);

  await fireEvent.press(view.getByText("goals.form.deadline"));

  expect(mockPicker?.minimumDate).toEqual(new Date(2026, 2, 31));
  expect(view.queryByText("goals.form.validation.pastDeadline")).toBeNull();
});

it("shows the month's disponible and the months without a budget once a monthly saving is set", async () => {
  const view = await renderSheet();

  await fireEvent.press(view.getByLabelText("goals.form.target"));
  await fireEvent.press(view.getByText("goals.form.deadlineHint"));
  await act(() => mockPicker?.onChange({ type: "set" }, new Date(2027, 5, 30)));

  // Octobre 2026 has a budget, the eight months after it do not.
  expect(view.getByText(/^budgets\.impact\.availableOf/)).toBeTruthy();
  expect(view.getByText(/^goals\.form\.impactNote:/)).toBeTruthy();
  expect(view.getByText(/^goals\.form\.suggestionElided:/)).toBeTruthy();
});

it("shows no impact for a goal being corrected", async () => {
  const view = await renderSheet(goal);

  expect(view.queryByText(/^budgets\.impact\.availableOf/)).toBeNull();
});
