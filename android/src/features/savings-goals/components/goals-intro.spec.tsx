import { fireEvent, render } from "@testing-library/react-native";
import { PaperProvider } from "react-native-paper";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { pulpeLightTheme } from "@/core/ui/theme";

import { GoalsIntro } from "./goals-intro";

jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({
    locale: "fr",
    t: (key: string) => key,
  }),
}));

function renderIntro(onComplete: (isCreating: boolean) => void) {
  return render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 400, height: 800 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}
    >
      <PaperProvider theme={pulpeLightTheme}>
        <GoalsIntro currency="CHF" onComplete={onComplete} />
      </PaperProvider>
    </SafeAreaProvider>,
  );
}

it("is one page: the example goal, the promise and the one way in", async () => {
  const view = await renderIntro(jest.fn());

  expect(view.getByText("goals.intro.goalTitle")).toBeTruthy();
  expect(
    view.getByText("goals.intro.perMonth", { includeHiddenElements: true }),
  ).toBeTruthy();
  expect(view.queryByText("goals.intro.next")).toBeNull();
});

it("creates a goal from the button and skips from the corner", async () => {
  const onComplete = jest.fn();
  const view = await renderIntro(onComplete);

  await fireEvent.press(view.getByText("goals.intro.create"));
  expect(onComplete).toHaveBeenLastCalledWith(true);
  await fireEvent.press(view.getByTestId("goals-intro-skip"));
  expect(onComplete).toHaveBeenLastCalledWith(false);
});
