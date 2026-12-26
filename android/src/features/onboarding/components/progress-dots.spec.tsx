import { type StyleProp, StyleSheet, type ViewStyle } from "react-native";
import { render } from "@testing-library/react-native";
import { PaperProvider } from "react-native-paper";

import { V2_COLORS } from "@/core/ui/theme";

import { ProgressDots } from "./progress-dots";

jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({
    t: (key: string, params?: { current: number; total: number }) =>
      `${key} ${params?.current}/${params?.total}`,
  }),
}));

it("inks every step reached and leaves the ones to come pale", async () => {
  const view = await render(
    <PaperProvider>
      <ProgressDots total={5} currentIndex={2} />
    </PaperProvider>,
  );

  const bar = view.getByLabelText("onboarding.progress 3/5");
  expect(bar.props.accessibilityLabel).toBe("onboarding.progress 3/5");

  const segments = bar.children as unknown as {
    props: { style: StyleProp<ViewStyle> };
  }[];
  const colors = segments.map(
    (segment) => StyleSheet.flatten(segment.props.style)?.backgroundColor,
  );
  expect(colors).toHaveLength(5);
  expect(new Set(colors.slice(0, 3)).size).toBe(1);
  expect(colors[3]).toBe(V2_COLORS.light.goalTrack);
  expect(colors[4]).toBe(V2_COLORS.light.goalTrack);
  expect(colors[0]).not.toBe(colors[3]);
});
