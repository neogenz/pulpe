import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, waitFor } from "@testing-library/react-native";
import { useState } from "react";
import { Pressable, Text } from "react-native";
import type { BudgetDeletionImpact } from "pulpe-shared";

import { api } from "@/core/api/api";
import { ENDPOINTS } from "@/core/api/endpoints";

import { DeleteMonthAction } from "./delete-month-action";

// Where the app lands after a deletion is the router's business, covered on
// the real router in `core/navigation/tab-stacks.spec.tsx`.
const mockLeaveDeletedMonth = jest.fn();
jest.mock("@/features/budgets/month-navigation", () => ({
  useLeaveDeletedMonth: () => mockLeaveDeletedMonth,
}));
// The sheet itself is tested on its own; here it is what the action asks it to say.
jest.mock("./impact-confirm-sheet", () => {
  const { Pressable, Text, View } = jest.requireActual("react-native");
  return {
    ImpactConfirmSheet: ({
      isVisible,
      title,
      message,
      note,
      error,
      isLoading,
      loadingLabel,
      confirmLabel,
      confirmDisabled,
      isBusy,
      onConfirm,
      onDismiss,
    }: {
      isVisible: boolean;
      title: string;
      message?: string;
      note?: string;
      error: string | null;
      isLoading: boolean;
      loadingLabel: string;
      confirmLabel: string;
      confirmDisabled: boolean;
      isBusy: boolean;
      onConfirm: () => void;
      onDismiss: () => void;
    }) =>
      isVisible ? (
        <View>
          <Text>{title}</Text>
          {isLoading && <Text>{loadingLabel}</Text>}
          {message?.split("\n").map((paragraph) => (
            <Text key={paragraph}>{paragraph}</Text>
          ))}
          <Text>{note}</Text>
          {error !== null && <Text>{error}</Text>}
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: confirmDisabled || isBusy }}
            disabled={confirmDisabled || isBusy}
            onPress={onConfirm}
          >
            <Text>{confirmLabel}</Text>
          </Pressable>
          <Pressable onPress={onDismiss}>
            <Text>common.cancel</Text>
          </Pressable>
        </View>
      ) : null,
  };
});
jest.mock("@/core/api/api", () => ({
  api: { get: jest.fn(), deleteVoid: jest.fn() },
}));
// The key factories are the real ones; the vault store only drags in native crypto.
jest.mock("@/core/vault/vault-store", () => ({ useVaultStore: jest.fn() }));
jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({
    locale: "fr",
    t: (key: string, options?: Record<string, unknown>) =>
      options === undefined
        ? key
        : `${key} ${Object.entries(options)
            .map(([name, value]) => `${name}=${String(value)}`)
            .join(" ")}`,
  }),
}));

const mockedGet = jest.mocked(api.get);
const mockedDeleteVoid = jest.mocked(api.deleteVoid);

const PREFIX = "budgets.detail.deleteMonth";
function impact(
  overrides: Partial<BudgetDeletionImpact["links"]> = {},
): BudgetDeletionImpact {
  return {
    forecastCount: 3,
    movementCount: 1,
    links: {
      spreadForecasts: 0,
      savingsGoalForecasts: 0,
      savingsWithdrawalForecasts: 0,
      savingsWithdrawalMovements: 0,
      ...overrides,
    },
  };
}

let client: QueryClient;

// The month's menu owns the entry; this stands in for it, opening the action.
function Harness() {
  const [isOpen, setOpen] = useState(false);
  return (
    <>
      <Pressable accessibilityRole="button" onPress={() => setOpen(true)}>
        <Text>open</Text>
      </Pressable>
      <DeleteMonthAction
        budgetId="budget-1"
        monthTitle="novembre 2026"
        monthName="novembre"
        currency="CHF"
        isOpen={isOpen}
        onClose={() => setOpen(false)}
        liveMonthName="octobre"
      />
    </>
  );
}

async function renderAction() {
  client = new QueryClient({
    // The app's own 30s stale window: the impact read has to opt out of it.
    defaultOptions: {
      mutations: { retry: false, gcTime: Infinity },
      queries: { retry: false, staleTime: 30_000 },
    },
  });
  return render(
    <QueryClientProvider client={client}>
      <Harness />
    </QueryClientProvider>,
  );
}

type View = Awaited<ReturnType<typeof renderAction>>;

async function openDialog(view: View) {
  await fireEvent.press(view.getByText("open"));
}

const confirmButton = (view: View) =>
  view.getByRole("button", { name: `${PREFIX}.confirm month=novembre` });

const COUNTS = `${PREFIX}.forecasts count=3 ${PREFIX}.movements count=1`;

beforeEach(() => {
  jest.clearAllMocks();
  mockedGet.mockResolvedValue({ success: true, data: impact() });
  mockedDeleteVoid.mockResolvedValue(undefined);
});

afterEach(() => client.clear());

it("lists the counts, then deletes without confirming links and leaves the screen", async () => {
  const view = await renderAction();

  await openDialog(view);

  expect(view.getByText(`${PREFIX}.title month=novembre 2026`)).toBeTruthy();
  expect(await view.findByText(COUNTS)).toBeTruthy();
  expect(view.getByText(`${PREFIX}.finalityElided month=octobre`)).toBeTruthy();
  expect(view.queryByText(new RegExp(`^${PREFIX}\\.links `))).toBeNull();
  expect(mockedGet).toHaveBeenCalledWith(
    ENDPOINTS.budgetDeletionImpact("budget-1"),
    expect.anything(),
  );

  await fireEvent.press(confirmButton(view));

  await waitFor(() => expect(mockLeaveDeletedMonth).toHaveBeenCalled());
  expect(mockedDeleteVoid).toHaveBeenCalledWith(ENDPOINTS.budget("budget-1"), {
    confirmLinks: false,
  });
});

it("names the links that are present, adds forecasts to movements for a withdrawal, and confirms them", async () => {
  mockedGet.mockResolvedValue({
    success: true,
    data: impact({
      spreadForecasts: 2,
      savingsWithdrawalForecasts: 1,
      savingsWithdrawalMovements: 2,
    }),
  });
  const view = await renderAction();

  await openDialog(view);

  expect(
    await view.findByText(
      `${PREFIX}.links links=${PREFIX}.linkSpread count=2, ${PREFIX}.linkWithdrawal count=3`,
    ),
  ).toBeTruthy();

  await fireEvent.press(confirmButton(view));

  await waitFor(() => expect(mockLeaveDeletedMonth).toHaveBeenCalled());
  expect(mockedDeleteVoid).toHaveBeenCalledWith(ENDPOINTS.budget("budget-1"), {
    confirmLinks: true,
  });
});

it("closes on cancel without deleting, and reads the impact again on the next opening", async () => {
  const view = await renderAction();
  await openDialog(view);
  await view.findByText(COUNTS);

  await fireEvent.press(view.getByText("common.cancel"));

  await waitFor(() =>
    expect(view.queryByText(`${PREFIX}.title month=novembre 2026`)).toBeNull(),
  );
  expect(mockedDeleteVoid).not.toHaveBeenCalled();
  expect(mockLeaveDeletedMonth).not.toHaveBeenCalled();

  await openDialog(view);

  await waitFor(() => expect(mockedGet).toHaveBeenCalledTimes(2));
});

it("keeps confirm disabled and says so when the impact cannot be loaded", async () => {
  mockedGet.mockRejectedValue(new Error("offline"));
  const view = await renderAction();

  await openDialog(view);

  expect(await view.findByText(`${PREFIX}.loadError`)).toBeTruthy();
  expect(confirmButton(view)).toBeDisabled();
  expect(mockedDeleteVoid).not.toHaveBeenCalled();
});

it("keeps the dialog open with an error line when the delete fails", async () => {
  mockedDeleteVoid.mockRejectedValue(new Error("409"));
  const view = await renderAction();
  await openDialog(view);
  await view.findByText(COUNTS);

  await fireEvent.press(confirmButton(view));

  expect(await view.findByText(`${PREFIX}.failure`)).toBeTruthy();
  expect(mockLeaveDeletedMonth).not.toHaveBeenCalled();
  expect(view.getByText(`${PREFIX}.title month=novembre 2026`)).toBeTruthy();
});

it("reads the impact again after a failed delete, so the retry confirms the links now present", async () => {
  mockedDeleteVoid.mockRejectedValueOnce(new Error("409"));
  const view = await renderAction();
  await openDialog(view);
  await view.findByText(COUNTS);
  expect(view.queryByText(new RegExp(`^${PREFIX}\\.links `))).toBeNull();
  mockedGet.mockResolvedValue({
    success: true,
    data: impact({ spreadForecasts: 1 }),
  });

  await fireEvent.press(confirmButton(view));

  await view.findByText(`${PREFIX}.failure`);
  await waitFor(() => expect(mockedGet).toHaveBeenCalledTimes(2));
  expect(
    await view.findByText(`${PREFIX}.links links=${PREFIX}.linkSpread count=1`),
  ).toBeTruthy();

  await fireEvent.press(confirmButton(view));

  await waitFor(() => expect(mockLeaveDeletedMonth).toHaveBeenCalled());
  expect(mockedDeleteVoid).toHaveBeenLastCalledWith(
    ENDPOINTS.budget("budget-1"),
    { confirmLinks: true },
  );
});

it("says there is no movement yet instead of counting zero", async () => {
  mockedGet.mockResolvedValue({
    success: true,
    data: { ...impact(), movementCount: 0 },
  });
  const view = await renderAction();
  await openDialog(view);

  expect(
    await view.findByText(
      `${PREFIX}.forecasts count=3 ${PREFIX}.movementsNone`,
    ),
  ).toBeTruthy();
});
