import { fireEvent, render } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { MD3LightTheme } from "react-native-paper";

import { MonthMenu } from "./month-menu";

// Paper's Menu animates and measures through portals; the behaviour under
// test is which entries it shows and what each one sends.
jest.mock("react-native-paper", () => {
  const { Pressable, Text } = jest.requireActual("react-native");
  return {
    ...jest.requireActual("react-native-paper"),
    Menu: Object.assign(
      ({
        visible,
        anchor,
        children,
      }: {
        visible: boolean;
        anchor: React.ReactNode;
        children: React.ReactNode;
      }) => (
        <>
          {anchor}
          {visible ? children : null}
        </>
      ),
      {
        Item: ({
          title,
          onPress,
          disabled,
          trailingIcon,
        }: {
          title: React.ReactNode;
          onPress: () => void;
          disabled?: boolean;
          trailingIcon?: string;
        }) => (
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: disabled === true }}
            disabled={disabled}
            onPress={onPress}
          >
            {typeof title === "string" ? <Text>{title}</Text> : title}
            {trailingIcon === "check" && <Text>selected</Text>}
          </Pressable>
        ),
      },
    ),
    IconButton: ({
      onPress,
      accessibilityLabel,
    }: {
      onPress: () => void;
      accessibilityLabel: string;
    }) => (
      <Pressable accessibilityLabel={accessibilityLabel} onPress={onPress} />
    ),
  };
});
jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({ locale: "fr", t: (key: string) => key }),
}));

function actions() {
  return {
    onChangeKind: jest.fn(),
    onGoToMonth: jest.fn(),
    onCompare: jest.fn(),
    onSearch: jest.fn(),
    onTracking: jest.fn(),
    onDelete: jest.fn(),
  };
}

async function open(props: Partial<React.ComponentProps<typeof MonthMenu>>) {
  const handlers = actions();
  const view = await render(
    <MonthMenu kind="all" canCompare canDelete {...handlers} {...props} />,
  );
  await fireEvent.press(view.getByLabelText("common.moreOptions"));
  return { view, handlers };
}

it("sends each entry's action and closes the menu first", async () => {
  const { view, handlers } = await open({});

  await fireEvent.press(view.getByText("budgets.detail.menu.goToMonth"));

  expect(handlers.onGoToMonth).toHaveBeenCalledTimes(1);
  expect(view.queryByText("budgets.detail.menu.goToMonth")).toBeNull();
});

it("routes compare, search, tracking and delete", async () => {
  const { view, handlers } = await open({});
  const press = async (label: string) => {
    await fireEvent.press(view.getByText(label));
    await fireEvent.press(view.getByLabelText("common.moreOptions"));
  };

  await press("budgets.detail.menu.compareAccounts");
  await press("budgets.detail.search");
  await press("budgets.detail.tracking");
  await press("budgets.detail.deleteMonth.action");

  expect(handlers.onCompare).toHaveBeenCalledTimes(1);
  expect(handlers.onSearch).toHaveBeenCalledTimes(1);
  expect(handlers.onTracking).toHaveBeenCalledTimes(1);
  expect(handlers.onDelete).toHaveBeenCalledTimes(1);
});

it("shows the chosen nature with a check, and picks another one", async () => {
  const { view, handlers } = await open({ kind: "saving" });

  expect(view.getAllByText("selected")).toHaveLength(1);

  await fireEvent.press(view.getByText("budgets.detail.filters.income"));

  expect(handlers.onChangeKind).toHaveBeenCalledWith("income");
});

it("offers « Tout voir » to clear the nature", async () => {
  const { view, handlers } = await open({ kind: "expense" });

  await fireEvent.press(view.getByText("budgets.detail.menu.showAll"));

  expect(handlers.onChangeKind).toHaveBeenCalledWith("all");
});

it("hides the comparison off the current month", async () => {
  const { view } = await open({ canCompare: false });

  expect(view.queryByText("budgets.detail.menu.compareAccounts")).toBeNull();
});

it("keeps « Supprimer ce mois » disabled, with its reason, when the month cannot go", async () => {
  const { view, handlers } = await open({ canDelete: false });

  expect(
    view.getByText("budgets.detail.deleteMonth.onlyUpcoming"),
  ).toBeTruthy();
  const entry = view.getByRole("menuitem", {
    name: /budgets\.detail\.deleteMonth\.action/,
  });
  expect(entry).toBeDisabled();
  await fireEvent.press(entry);
  expect(handlers.onDelete).not.toHaveBeenCalled();
});

it("greys the title of « Supprimer ce mois » with its reason", async () => {
  const { view } = await open({ canDelete: false });
  const title = view.getByText("budgets.detail.deleteMonth.action");

  expect(StyleSheet.flatten(title.props.style).color).toBe(
    MD3LightTheme.colors.onSurfaceDisabled,
  );
});
