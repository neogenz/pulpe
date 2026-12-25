import { fireEvent, render } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import { BRAND_TYPE } from "@/core/ui/theme";

import { FirstNameStep } from "./first-name-step";

let mockName = "";
let mockFontScale = 1;
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: () => ({ fontScale: mockFontScale, width: 411, height: 914 }),
}));
jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({
    t: (key: string) =>
      key === "onboarding.firstName.placeholder" ? "Ton prénom d’usage" : key,
  }),
}));
jest.mock("../components/step-scaffold", () => ({
  StepScaffold: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock("../onboarding-selectors", () => ({ canProceed: () => false }));
jest.mock("../onboarding-store", () => ({
  goToNextStep: jest.fn(),
  updateAnswers: jest.fn(),
  useOnboardingStore: () => ({ firstName: mockName }),
}));

it("sizes the placeholder to the room so it is never cut at the field's edge", async () => {
  const view = await render(<FirstNameStep onExit={jest.fn()} />);
  const field = view.getByLabelText("onboarding.firstName.accessibility");
  expect(StyleSheet.flatten(field.props.style).fontSize).toBe(
    BRAND_TYPE.monthFigure.fontSize,
  );

  await fireEvent(field.parent!, "layout", {
    nativeEvent: { layout: { width: 300, height: 90 } },
  });

  expect(
    StyleSheet.flatten(
      view.getByLabelText("onboarding.firstName.accessibility").props.style,
    ).fontSize,
  ).toBeLessThan(BRAND_TYPE.monthFigure.fontSize);
});

const layout = (width: number) => ({
  nativeEvent: { layout: { width, height: 40 } },
});

/** The step with a typed name, in a row of the given width. */
async function renderNamed(name: string, room: number) {
  mockName = name;
  const view = await render(<FirstNameStep onExit={jest.fn()} />);
  const field = () => view.getByLabelText("onboarding.firstName.accessibility");
  const note = () =>
    view.getByTestId("hand-note-arrow", { includeHiddenElements: true })
      .parent!;
  const setNameWidth = (width: number) =>
    fireEvent(
      view.getByTestId("first-name-probe", { includeHiddenElements: true }),
      "layout",
      layout(width),
    );
  await fireEvent(field().parent!, "layout", layout(room));
  return { field, note, setNameWidth };
}

it("gives a long name the whole row, and shows the note only beside a name that leaves it room", async () => {
  const { note, setNameWidth } = await renderNamed("Jean-Christophe", 343);
  await fireEvent(note(), "layout", layout(101));

  await setNameWidth(232);
  expect(note()).toHaveStyle({ left: 242 });

  await setNameWidth(235);
  expect(note()).toHaveStyle({ left: -10000 });
});

it.each([
  ["enchanté", 101],
  ["nice to meet you", 160],
])(
  "ends the arrow on the name's last letter, not under « %s »",
  async (_words, noteWidth) => {
    const { field, note, setNameWidth } = await renderNamed("Léa", 367);
    await fireEvent(note(), "layout", layout(noteWidth));
    // Not on the first letter while the name is still to be measured.
    expect(note()).toHaveStyle({ left: -10000 });
    await setNameWidth(99);

    // The arrow itself stands at the name's end, held by neither end of the words.
    expect(note()).toHaveStyle({ left: 109 });
    expect(note()).not.toHaveStyle({ alignItems: "flex-end" });
    // Tapping the note still types in the field under it.
    expect(note().props.pointerEvents).toBe("none");
    // A name that steps down keeps the middle the arrow points at.
    expect(field()).toHaveStyle({ textAlignVertical: "center" });
  },
);

it.each([
  { fontScale: 1, size: 51, why: "leaves the note its room" },
  { fontScale: 1.3, size: 58, why: "keeps the row, and grows" },
])("at a text size of $fontScale, a name $why", async ({ fontScale, size }) => {
  mockFontScale = fontScale;
  const { field, note } = await renderNamed("Maxime", 367);
  await fireEvent(note(), "layout", layout(101));
  mockFontScale = 1;

  expect(StyleSheet.flatten(field().props.style).fontSize).toBe(size);
});

it("draws a stepped-down name with the spacing of the full-size one", async () => {
  mockName = "Jean-Christophe";
  const view = await render(<FirstNameStep onExit={jest.fn()} />);
  await fireEvent(
    view.getByLabelText("onboarding.firstName.accessibility").parent!,
    "layout",
    { nativeEvent: { layout: { width: 316, height: 90 } } },
  );

  const { fontSize, letterSpacing } = StyleSheet.flatten(
    view.getByLabelText("onboarding.firstName.accessibility").props.style,
  );
  expect(fontSize).toBeLessThan(BRAND_TYPE.monthFigure.fontSize);
  expect(letterSpacing / fontSize).toBeCloseTo(
    BRAND_TYPE.monthFigure.letterSpacing / BRAND_TYPE.monthFigure.fontSize,
  );
});

it("draws the typed name in a field that no longer takes its size from it", async () => {
  const { field } = await renderNamed("Peggy", 367);
  const style = StyleSheet.flatten(field().props.style);

  // An `undefined` one is sent too, read as 0 by Android: the key has to be missing.
  expect(style).not.toHaveProperty("lineHeight");
  // Room for the largest name's own line, and the whole row for its width.
  expect(style.minHeight).toBeGreaterThanOrEqual(
    BRAND_TYPE.monthFigure.fontSize * 1.4,
  );
  expect(style).not.toHaveProperty("alignSelf");
});
