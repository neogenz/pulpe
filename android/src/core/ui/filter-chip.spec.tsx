import { fireEvent, render } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import { FilterChip } from "./filter-chip";
import { FINANCIAL_COLORS, V2_COLORS } from "./theme";

function chipStyle(view: Awaited<ReturnType<typeof render>>) {
  return StyleSheet.flatten(view.getByTestId("chip-container").props.style);
}

it("carries the selection in its wash, its ring and its accessibility state", async () => {
  const selected = await render(<FilterChip selected>Tout</FilterChip>);
  const idle = await render(<FilterChip selected={false}>Avril</FilterChip>);

  expect(selected.getByRole("button").props.accessibilityState).toEqual(
    expect.objectContaining({ selected: true }),
  );
  expect(idle.getByRole("button").props.accessibilityState).toEqual(
    expect.objectContaining({ selected: false }),
  );
  expect(chipStyle(selected)).toEqual(
    expect.objectContaining({
      backgroundColor: V2_COLORS.light.accentWash,
      borderWidth: 1.5,
    }),
  );
  expect(chipStyle(idle)).toEqual(
    expect.objectContaining({ backgroundColor: "rgba(255, 251, 254, 1)" }),
  );
});

it("takes no room for a check mark when selected", async () => {
  const view = await render(<FilterChip selected>Tout</FilterChip>);

  expect(view.queryByTestId("selected-icon")).toBeNull();
});

it("writes a count after the label, in ochre when it counts overruns", async () => {
  const plain = await render(
    <FilterChip selected={false} count={7}>
      À pointer
    </FilterChip>,
  );
  const over = await render(
    <FilterChip selected={false} count={3} isCountOver>
      Dépassées
    </FilterChip>,
  );

  expect(plain.getByText(/À pointer/)).toBeTruthy();
  expect(StyleSheet.flatten(plain.getByText(" 7").props.style).color).not.toBe(
    FINANCIAL_COLORS.light.overBudget,
  );
  expect(StyleSheet.flatten(over.getByText(" 3").props.style).color).toBe(
    FINANCIAL_COLORS.light.overBudget,
  );
});

it("answers a press", async () => {
  const onPress = jest.fn();
  const view = await render(
    <FilterChip selected={false} onPress={onPress}>
      Avril
    </FilterChip>,
  );

  await fireEvent.press(view.getByText("Avril"));

  expect(onPress).toHaveBeenCalledTimes(1);
});

it("grows with the system text size rather than clipping its label", async () => {
  const view = await render(<FilterChip selected={false}>Tout</FilterChip>);

  expect(chipStyle(view)).toEqual(expect.objectContaining({ minHeight: 36 }));
  expect(chipStyle(view)).not.toHaveProperty("height");
});

it("draws a check on the selected chip only where a board asks for it", async () => {
  const plain = await render(<FilterChip selected>Tout</FilterChip>);
  const checked = await render(
    <FilterChip selected hasCheck>
      Tout
    </FilterChip>,
  );

  expect(checked.toJSON()).not.toEqual(plain.toJSON());
});
