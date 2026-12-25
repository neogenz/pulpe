import { fireEvent, render } from "@testing-library/react-native";
import { StyleSheet, View } from "react-native";
import { PaperProvider } from "react-native-paper";

import { ChoiceChip } from "./choice-chip";
import {
  FormCard,
  FormRow,
  SheetCaption,
  SheetLabel,
  SheetTextField,
} from "./sheet-parts";
import { V2_COLORS } from "./theme";

const inProvider = (node: React.ReactNode) => (
  <PaperProvider>{node}</PaperProvider>
);

describe("FormRow", () => {
  it("is a button with a chevron only when it opens something", async () => {
    const onPress = jest.fn();
    const open = await render(
      inProvider(
        <FormRow
          label="Date"
          value="Aujourd'hui"
          hasChevron
          onPress={onPress}
        />,
      ),
    );
    await fireEvent.press(open.getByRole("button"));
    expect(onPress).toHaveBeenCalledTimes(1);

    const plain = await render(
      inProvider(<FormRow label="Fréquence" value="Chaque mois" />),
    );
    expect(plain.queryByRole("button")).toBeNull();
  });

  it("keeps the label's 65 % cap only beside a value", async () => {
    const widthOf = (view: Awaited<ReturnType<typeof render>>, text: string) =>
      StyleSheet.flatten(view.getByText(text).parent!.props.style).maxWidth;
    const beside = await render(
      inProvider(<FormRow label="Échéance" value="juil. 2027" />),
    );
    const alone = await render(inProvider(<FormRow label="Rappel" />));

    expect(widthOf(beside, "Échéance")).toBe("65%");
    expect(widthOf(alone, "Rappel")).toBeUndefined();
  });

  it("wraps a long label rather than push a control or an amount out of the card", async () => {
    const shrinkOf = async (row: React.ReactElement, text: string) => {
      const view = await render(inProvider(row));
      return StyleSheet.flatten(view.getByText(text).parent!.props.style)
        .flexShrink;
    };

    expect(
      await shrinkOf(
        <FormRow label="À venir" trailing={<View />} />,
        "À venir",
      ),
    ).toBe(1);
    expect(
      await shrinkOf(<FormRow label="Échéance" value="2027" />, "Échéance"),
    ).toBe(0);
  });

  // The label stops at its cap: without this, « Aucun › » stood 30 dp short of the edge.
  it("gives a short value the room the label leaves", async () => {
    const view = await render(
      inProvider(<FormRow label="Tags" value="Aucun" hasChevron />),
    );
    expect(view.getByText("Aucun")).toHaveStyle({ flexGrow: 1 });
  });

  it("reads a closed control as a disabled button", async () => {
    const view = await render(
      inProvider(
        <FormRow
          label="Compte"
          value="Aucun"
          accessibilityLabel="Compte, Aucun"
          accessibilityState={{ disabled: true }}
        />,
      ),
    );
    expect(view.getByRole("button", { name: "Compte, Aucun" })).toBeDisabled();
  });
});

describe("FormCard", () => {
  // White on the sheet's own near-white: without its ring the card has no edge.
  it("keeps a visible ring on a light sheet", async () => {
    const view = await render(
      inProvider(
        <FormCard testID="card">
          <FormRow label="Un" />
        </FormCard>,
      ),
    );

    expect(
      StyleSheet.flatten(view.getByTestId("card").props.style),
    ).toMatchObject({
      borderColor: V2_COLORS.light.line,
      borderWidth: StyleSheet.hairlineWidth,
    });
  });

  it("skips what a row left out and splits the others by hairlines", async () => {
    const view = await render(
      inProvider(
        <FormCard testID="card">
          <FormRow label="Un" />
          {false}
          <FormRow label="Deux" />
          <FormRow label="Trois" />
        </FormCard>,
      ),
    );
    const card = view.getByTestId("card");
    // three rows, two hairlines between them
    expect(card.children).toHaveLength(5);
  });
});

describe("SheetTextField", () => {
  it("keeps its frame and is named for TalkBack by its label", async () => {
    const onChangeText = jest.fn();
    const view = await render(
      inProvider(
        <SheetTextField
          label="Description"
          value=""
          onChangeText={onChangeText}
        />,
      ),
    );
    const field = view.getByLabelText("Description");
    await fireEvent.changeText(field, "Café");
    expect(onChangeText).toHaveBeenCalledWith("Café");
    const frame = field.parent!;
    expect(StyleSheet.flatten(frame.props.style).borderWidth).toBe(1);
  });
});

describe("ChoiceChip", () => {
  it("draws the chosen answer with a check and says it is selected", async () => {
    const chosen = await render(
      inProvider(
        <ChoiceChip
          label="Loyer"
          detail="reste 50"
          isSelected
          onPress={jest.fn()}
        />,
      ),
    );
    expect(chosen.getByRole("button", { selected: true })).toBeTruthy();
    expect(chosen.getByText(/^Loyer/)).toBeTruthy();

    const idle = await render(
      inProvider(<ChoiceChip label="Autre" onPress={jest.fn()} />),
    );
    expect(idle.getByRole("button", { selected: false })).toBeTruthy();
  });

  it("does nothing once disabled", async () => {
    const onPress = jest.fn();
    const view = await render(
      inProvider(<ChoiceChip label="Autre" disabled onPress={onPress} />),
    );
    await fireEvent.press(view.getByRole("button"));
    expect(onPress).not.toHaveBeenCalled();
  });
});

it("starts a caption where the label above its field starts", async () => {
  const view = await render(
    inProvider(
      <>
        <SheetLabel>Nom</SheetLabel>
        <SheetCaption>Trente lettres au plus</SheetCaption>
      </>,
    ),
  );
  const left = (text: string) => {
    const style = StyleSheet.flatten(view.getByText(text).props.style);
    return style.paddingLeft ?? style.paddingHorizontal;
  };

  expect(left("Trente lettres au plus")).toBe(left("Nom"));
});
