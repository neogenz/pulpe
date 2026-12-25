import { fireEvent, render } from "@testing-library/react-native";
import { PaperProvider } from "react-native-paper";

import { DetailsFilterBar } from "./details-filter-bar";

jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({ locale: "fr", t: (key: string) => key }),
}));

type Props = React.ComponentProps<typeof DetailsFilterBar>;
const filters = {
  checked: "unchecked",
  kind: "all",
} as unknown as Props["filters"];
const onChange = jest.fn();

const bar = (over: number) =>
  render(
    <PaperProvider>
      <DetailsFilterBar
        filters={filters}
        checkedCounts={{ unchecked: 0, over } as Props["checkedCounts"]}
        onChange={onChange}
      />
    </PaperProvider>,
  );

it.each([
  ["unchecked", "budgets.detail.filters.unchecked 0"],
  ["all", "budgets.detail.filters.all"],
  ["over", "budgets.detail.filters.over 2"],
])(
  "narrows the month to « %s » and keeps its other filters",
  async (checked, label) => {
    const view = await bar(2);

    await fireEvent.press(view.getByText(label));

    expect(onChange).toHaveBeenLastCalledWith({ ...filters, checked });
  },
);

it("shows no zero on « Dépassées »", async () => {
  const view = await bar(0);

  expect(view.getByText("budgets.detail.filters.over")).toBeTruthy();
});
