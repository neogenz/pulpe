import { fireEvent, render } from "@testing-library/react-native";
import type { Asset } from "pulpe-shared";
import { useState } from "react";

import { separatedAccounts } from "@/core/testing/net-worth-accounts";

import { ReconcileSeparatedSheet } from "./reconcile-separated-sheet";

jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
jest.mock("@/core/ui/amount-visibility", () => ({
  areAmountsHidden: () => false,
}));
jest.mock("@/core/ui/ripple", () => ({ useRipple: () => ({ color: "gray" }) }));
// The sheet writes amounts with the comparison's `money`, whose module reads these sizes on load.
jest.mock("@/core/ui/theme", () => ({
  SPACING: { sm: 8 },
  TOUCH_TARGET: 48,
  ICON_SIZE: {},
  RADIUS: {},
  BRAND_TYPE: { rowAmount: {}, legendFigure: {} },
}));
jest.mock("@/core/ui/action-button", () => {
  const { Pressable, Text } = jest.requireActual("react-native");
  return {
    ActionButton: ({
      children,
      onPress,
      testID,
    }: {
      children: React.ReactNode;
      onPress: () => void;
      testID?: string;
    }) => (
      <Pressable accessibilityRole="button" onPress={onPress} testID={testID}>
        <Text>{children}</Text>
      </Pressable>
    ),
  };
});
jest.mock("@/core/ui/sheet", () => {
  const { Text, View } = jest.requireActual("react-native");
  return {
    FormModal: ({
      title,
      children,
      footer,
      isVisible,
    }: {
      title: string;
      children: React.ReactNode;
      footer: React.ReactNode;
      isVisible: boolean;
    }) =>
      isVisible ? (
        <View>
          <Text>{title}</Text>
          {children}
          {footer}
        </View>
      ) : null,
  };
});
jest.mock("react-native-paper", () => {
  const { Pressable, Text, View } = jest.requireActual("react-native");
  return {
    Text,
    useTheme: () => ({ colors: { onSurfaceVariant: "gray" } }),
    Checkbox: ({ status }: { status: string }) => (
      <View testID={`box:${status}`} />
    ),
    Button: ({
      children,
      onPress,
      testID,
    }: {
      children: React.ReactNode;
      onPress: () => void;
      testID?: string;
    }) => (
      <Pressable onPress={onPress} testID={testID}>
        <Text>{children}</Text>
      </Pressable>
    ),
  };
});

const [, chantier] = separatedAccounts();
const commun: Asset = {
  ...chantier,
  id: "commun",
  name: "Compte commun",
  latestValue: 3000,
};

function Harness({ onDismiss }: { onDismiss: () => void }) {
  const [chosenIds, setChosenIds] = useState<string[]>([]);
  return (
    <ReconcileSeparatedSheet
      isVisible
      onDismiss={onDismiss}
      accounts={[chantier, commun]}
      chosenIds={chosenIds}
      onToggle={(id) =>
        setChosenIds((current) =>
          current.includes(id)
            ? current.filter((other) => other !== id)
            : [...current, id],
        )
      }
      currency="CHF"
    />
  );
}

it("lists each account with its current value, unchecked at first", async () => {
  const view = await render(<Harness onDismiss={jest.fn()} />);

  expect(view.getByText("home.reconcile.separated.title")).toBeTruthy();
  expect(view.getByText("home.reconcile.separated.hint")).toBeTruthy();
  expect(view.getByText("Chantier Dupont")).toBeTruthy();
  expect(view.getByText(/20’000/)).toBeTruthy();
  expect(view.getByText("Compte commun")).toBeTruthy();
  expect(view.getByText(/3’000/)).toBeTruthy();
  expect(view.getAllByTestId("box:unchecked")).toHaveLength(2);
});

it("writes an overdrawn account with the true minus of the comparison", async () => {
  const view = await render(
    <ReconcileSeparatedSheet
      isVisible
      onDismiss={jest.fn()}
      accounts={[{ ...chantier, latestValue: -500 }]}
      chosenIds={[]}
      onToggle={jest.fn()}
      currency="CHF"
    />,
  );

  expect(view.getByText(/^−500/)).toBeTruthy();
});

it("checks and unchecks an account, and closes on « OK »", async () => {
  const onDismiss = jest.fn();
  const view = await render(<Harness onDismiss={onDismiss} />);
  const row = view.getByTestId(`reconcile-separated-${chantier.id}`);

  await fireEvent.press(row);
  expect(view.getByTestId("box:checked")).toBeTruthy();
  expect(row.props.accessibilityState.checked).toBe(true);

  await fireEvent.press(row);
  expect(view.queryByTestId("box:checked")).toBeNull();

  await fireEvent.press(view.getByTestId("reconcile-separated-done"));
  expect(onDismiss).toHaveBeenCalledTimes(1);
});
