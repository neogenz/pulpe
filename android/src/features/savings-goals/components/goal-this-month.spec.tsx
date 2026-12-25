import { render } from "@testing-library/react-native";
import { PaperProvider } from "react-native-paper";

import { setLocale } from "@/core/i18n/locale-store";

import { GoalThisMonth } from "./goal-this-month";

it("keeps both months of a long plan readable in very large text", async () => {
  setLocale("fr");
  const title = "Planifier décembre 2026 à mai 2027";
  const view = await render(
    <PaperProvider>
      <GoalThisMonth
        month={null}
        sentence={null}
        plan={{ title, explainsChoice: true, onPress: jest.fn() }}
        currency="CHF"
      />
    </PaperProvider>,
  );

  expect(view.getByText(title).props.maxFontSizeMultiplier).toBe(1.1);
});
