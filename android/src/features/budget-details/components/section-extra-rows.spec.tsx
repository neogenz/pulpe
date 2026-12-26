import { fireEvent, render } from "@testing-library/react-native";
import { PaperProvider } from "react-native-paper";

import { AddForecastRow, RolloverRow } from "./section-extra-rows";

jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({ locale: "fr", t: (key: string) => key }),
}));

async function renderInTheme(ui: React.ReactElement) {
  return render(<PaperProvider>{ui}</PaperProvider>);
}

describe("RolloverRow", () => {
  const props = {
    title: "Report d’octobre",
    subtitle: "Ce qu’il te restait fin octobre",
    amount: "+340",
    amountLabel: "340 CHF",
  };

  it("prints the signed amount and a chevron, and opens the month it came from", async () => {
    const onPress = jest.fn();
    const view = await renderInTheme(
      <RolloverRow {...props} onPress={onPress} />,
    );

    expect(view.getByText("+340")).toBeOnTheScreen();
    expect(view.getByTestId("budget-rollover-row")).toBeOnTheScreen();
    await fireEvent.press(view.getByText("Report d’octobre"));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it("is plain text, with no chevron to nowhere, when no earlier budget exists", async () => {
    const view = await renderInTheme(<RolloverRow {...props} />);

    expect(view.getByText("Report d’octobre")).toBeOnTheScreen();
    expect(view.queryByRole("button")).toBeNull();
  });

  it("reads the whole line, currency included", async () => {
    const view = await renderInTheme(<RolloverRow {...props} />);

    expect(
      view.getByLabelText(
        "Report d’octobre, Ce qu’il te restait fin octobre, 340 CHF",
      ),
    ).toBeOnTheScreen();
  });
});

describe("AddForecastRow", () => {
  it("says which section it adds to and presses through", async () => {
    const onPress = jest.fn();
    const view = await renderInTheme(
      <AddForecastRow
        accessibilityLabel="Ajouter une prévision à Dépenses"
        onPress={onPress}
      />,
    );

    await fireEvent.press(
      view.getByLabelText("Ajouter une prévision à Dépenses"),
    );

    expect(onPress).toHaveBeenCalledTimes(1);
    expect(view.getByText("budgets.detail.add.label")).toBeOnTheScreen();
  });
});
