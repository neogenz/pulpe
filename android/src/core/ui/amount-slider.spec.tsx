import { fireEvent, render } from "@testing-library/react-native";
import { PaperProvider } from "react-native-paper";

import { AmountSlider, sliderValueAt } from "./amount-slider";

describe("sliderValueAt", () => {
  it("maps a touch along the rail to the nearest step, never past the ends", () => {
    expect(sliderValueAt(150, 300, 1000, 10)).toBe(500);
    expect(sliderValueAt(153, 300, 1000, 10)).toBe(510);
    // The thumb's centre reaches the ends half a thumb in from each side.
    expect(sliderValueAt(14, 300, 1000, 10)).toBe(0);
    expect(sliderValueAt(286, 300, 1000, 10)).toBe(1000);
    expect(sliderValueAt(-40, 300, 1000, 10)).toBe(0);
    expect(sliderValueAt(900, 300, 1000, 10)).toBe(1000);
  });

  it("answers nothing before the rail is measured", () => {
    expect(sliderValueAt(50, 0, 1000, 10)).toBe(0);
  });
});

async function setup(value: number) {
  const onChange = jest.fn();
  const view = await render(
    <PaperProvider>
      <AmountSlider
        value={value}
        max={1000}
        step={10}
        onChange={onChange}
        accessibilityLabel="Montant chaque mois"
        valueText="500 CHF"
      />
    </PaperProvider>,
  );
  return { view, onChange };
}

describe("AmountSlider", () => {
  it("is an adjustable control that moves one step at a time", async () => {
    const { view, onChange } = await setup(500);
    const slider = view.getByLabelText("Montant chaque mois");

    expect(slider.props.accessibilityRole).toBe("adjustable");
    await fireEvent(slider, "accessibilityAction", {
      nativeEvent: { actionName: "increment" },
    });
    await fireEvent(slider, "accessibilityAction", {
      nativeEvent: { actionName: "decrement" },
    });

    expect(onChange).toHaveBeenNthCalledWith(1, 510);
    expect(onChange).toHaveBeenNthCalledWith(2, 490);
  });

  it("stays between 0 and its maximum", async () => {
    const { view, onChange } = await setup(1000);

    await fireEvent(
      view.getByLabelText("Montant chaque mois"),
      "accessibilityAction",
      { nativeEvent: { actionName: "increment" } },
    );

    expect(onChange).toHaveBeenCalledWith(1000);
  });
});
