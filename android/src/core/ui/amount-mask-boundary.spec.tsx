import { Stack } from "expo-router";
import { act, renderRouter, screen } from "expo-router/testing-library";
import { type ReactNode, useMemo } from "react";
import { Text } from "react-native";

import MainLayout from "@/app/(main)/_layout";
import TabStackLayout from "@/app/(main)/(tabs)/(home,budgets,goals,templates)/_layout";
import NetWorthStackLayout from "@/app/(main)/(tabs)/(net-worth)/_layout";

import { formatCurrency } from "./amount-format";
import {
  toggleAmountVisibility,
  useAmountVisibility,
} from "./amount-visibility";

jest.mock("@/core/ui/route-error-boundary", () => ({
  RouteErrorBoundary: () => null,
}));
jest.mock("@/core/user-settings/required-settings-gate", () => ({
  RequiredSettingsGate: ({ children }: { children: ReactNode }) => children,
}));

/**
 * A screen written the way the React Compiler leaves one: the formatted string
 * is memoized on the value and the currency, so a re-render on the toggle gets
 * the cached string back. The boundary has to be what repaints it — the same
 * screen without it keeps printing the figure.
 */
function MemoizedAmountScreen() {
  useAmountVisibility((state) => state.areAmountsHidden);
  const label = useMemo(() => formatCurrency(1234, "CHF"), []);
  return <Text testID="amount">{label}</Text>;
}

afterEach(() => {
  useAmountVisibility.setState({ areAmountsHidden: false });
});

it.each([
  ["the tabs", TabStackLayout],
  ["Patrimoine", NetWorthStackLayout],
  ["the forms over the tabs", MainLayout],
])(
  "repaints a memoized amount of %s once amounts are hidden",
  async (_screens, Layout) => {
    await renderRouter(
      { _layout: Layout, index: MemoizedAmountScreen },
      { initialUrl: "/" },
    );
    expect(screen.getByTestId("amount")).toHaveTextContent("1’234 CHF");

    await act(() => toggleAmountVisibility());

    expect(screen.getByTestId("amount")).toHaveTextContent("•••");
  },
);

it("keeps the stale string without the boundary, which is the bug it fixes", async () => {
  await renderRouter(
    { _layout: () => <Stack />, index: MemoizedAmountScreen },
    { initialUrl: "/" },
  );

  await act(() => toggleAmountVisibility());

  expect(screen.getByTestId("amount")).toHaveTextContent("1’234 CHF");
});
