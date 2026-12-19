import { fireEvent, render } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import { BRAND_TYPE, SPACING } from "@/core/ui/theme";

import { FirstNameStep } from "./first-name-step";

let mockName = "";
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

it("leaves the name only the room the written note does not take", async () => {
  mockName = "Massimiliano";
  const view = await render(<FirstNameStep onExit={jest.fn()} />);
  const field = () =>
    StyleSheet.flatten(
      view.getByLabelText("onboarding.firstName.accessibility").props.style,
    );
  await fireEvent(
    view.getByLabelText("onboarding.firstName.accessibility").parent!,
    "layout",
    {
      nativeEvent: { layout: { width: 400, height: 90 } },
    },
  );
  expect(field().maxWidth).toBe(400 - 96);

  await fireEvent(
    view.getByText("onboarding.firstName.note").parent!.parent!,
    "layout",
    {
      nativeEvent: { layout: { width: 180, height: 40 } },
    },
  );

  expect(field().maxWidth).toBe(400 - 180 - SPACING.sm);
});
