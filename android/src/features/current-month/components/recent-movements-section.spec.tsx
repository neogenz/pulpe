import { render } from "@testing-library/react-native";
import { PaperProvider } from "react-native-paper";

import { setLocale } from "@/core/i18n/locale-store";
import { movement } from "@/core/testing/movement";

import { RecentMovementsSection } from "./recent-movements-section";

afterEach(() => setLocale("fr"));

it("names each day in the language of the app", async () => {
  setLocale("de");
  const view = await render(
    <PaperProvider>
      <RecentMovementsSection
        transactions={[movement({ transactionDate: new Date().toISOString() })]}
        lineNames={new Map()}
        currency="CHF"
        isPending={() => false}
        onToggle={jest.fn()}
        onEdit={jest.fn()}
        onViewAll={jest.fn()}
      />
    </PaperProvider>,
  );

  expect(view.getByText("Heute")).toBeTruthy();
});
