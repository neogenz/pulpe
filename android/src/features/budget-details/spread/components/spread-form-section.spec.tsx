import { fireEvent, render } from "@testing-library/react-native";
import { PaperProvider } from "react-native-paper";

import { spreadWindow } from "../spread-window";
import { SpreadFormSection } from "./spread-form-section";

jest.mock("@/core/i18n/locale-store", () => {
  const { translateForLocale } = jest.requireActual("@/core/i18n/i18n");
  return {
    useTranslation: () => ({
      t: (key: string, options?: object) =>
        translateForLocale("fr", key, options),
      locale: "fr",
    }),
  };
});

async function renderSection(
  props: Partial<React.ComponentProps<typeof SpreadFormSection>> = {},
  deselected: string[] = [],
  length = 3,
) {
  const onChangeLength = jest.fn();
  const onToggleMonth = jest.fn();
  const view = await render(
    <PaperProvider>
      <SpreadFormSection
        cells={spreadWindow({ year: 2026, month: 11 }, length, deselected)}
        mode="total"
        amount={100}
        currency="CHF"
        minimumMonths={2}
        onChangeLength={onChangeLength}
        onToggleMonth={onToggleMonth}
        {...props}
      />
    </PaperProvider>,
  );
  return { onChangeLength, onToggleMonth, view };
}

it("shows each month with the exact share the server will write", async () => {
  const { view } = await renderSection();

  expect(view.getByText("33.34")).toBeTruthy();
  expect(view.getAllByText("33.33")).toHaveLength(2);
  expect(view.getByText("nov. 26")).toBeTruthy();
  expect(view.getByText("janv. 27")).toBeTruthy();
});

it("shrinks a long share rather than break its number in its cell", async () => {
  const { view } = await renderSection({ amount: 123406.8 });

  expect(view.getAllByText("41’135.60")[0]?.props).toMatchObject({
    numberOfLines: 1,
    adjustsFontSizeToFit: true,
  });
});

it("takes a month out of the window and shares the total again over the rest", async () => {
  const { onToggleMonth, view } = await renderSection({}, ["2026-12"]);

  expect(view.getAllByText("50")).toHaveLength(2);
  await fireEvent.press(view.getByText("janv. 27"));
  expect(onToggleMonth).toHaveBeenCalledWith("2027-1");
});

it("keeps the starting month of an existing forecast, and says so", async () => {
  const { onToggleMonth, view } = await renderSection();
  const start = view.getByRole("checkbox", { name: /^novembre 2026/i });

  expect(start).toBeDisabled();
  await fireEvent.press(start);
  expect(onToggleMonth).not.toHaveBeenCalled();
  expect(
    view.getByText(
      "Touche un mois pour l'enlever. Novembre reste : c'est le départ.",
    ),
  ).toBeTruthy();
});

it("lets a new spread leave any month out", async () => {
  const { onToggleMonth, view } = await renderSection({
    onChangeMode: jest.fn(),
  });

  await fireEvent.press(view.getByText("nov. 26"));
  expect(onToggleMonth).toHaveBeenCalledWith("2026-11");
  expect(view.getByText("Touche un mois pour l'enlever.")).toBeTruthy();
});

it("reads each cell with its whole month and its share", async () => {
  const { view } = await renderSection({}, ["2026-12"]);

  expect(
    view.getByRole("checkbox", { name: /^novembre 2026, 50\sCHF$/i }),
  ).toBeTruthy();
  expect(view.getByRole("checkbox", { name: /^décembre 2026$/i })).toBeTruthy();
});

it("lengthens and shortens the window by one month, never under the minimum", async () => {
  const { onChangeLength, view } = await renderSection({}, [], 2);

  await fireEvent.press(view.getByLabelText("Un mois de plus"));
  expect(onChangeLength).toHaveBeenCalledWith(3);
  await fireEvent.press(view.getByLabelText("Un mois de moins"));
  expect(onChangeLength).toHaveBeenCalledTimes(1);
  expect(view.getByLabelText("Un mois de moins")).toBeDisabled();
});

it("offers the total or the monthly figure only when it is asked to", async () => {
  const fixed = await renderSection();
  expect(fixed.view.queryByText("Montant par mois")).toBeNull();

  const onChangeMode = jest.fn();
  const { view } = await renderSection({ onChangeMode });
  await fireEvent.press(view.getByText("Montant par mois"));
  expect(onChangeMode).toHaveBeenCalledWith("perMonth");
});

it("says why a window cannot be sent", async () => {
  const { view } = await renderSection({}, ["2026-12", "2027-1"]);

  expect(view.getByText("Sélectionne au moins 2 mois")).toBeTruthy();
});
