import { fireEvent, render } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import { BRAND_TYPE } from "@/core/ui/theme";

import { FirstNameStep } from "./first-name-step";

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
  useOnboardingStore: () => ({ firstName: "" }),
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
