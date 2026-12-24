import { render } from "@testing-library/react-native";
import { PaperProvider } from "react-native-paper";

import type { AllocationShare } from "../net-worth-sections";
import { NetWorthAllocation } from "./net-worth-allocation";

jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({ locale: "fr", t: (key: string) => key }),
}));

it("lets a Type's figures go under its name rather than break either", async () => {
  const shares = [
    { id: "goods", name: "Biens", total: 987_654.32, share: 1 },
  ] as AllocationShare[];
  const view = await render(
    <PaperProvider>
      <NetWorthAllocation shares={shares} baseCurrency="CHF" />
    </PaperProvider>,
  );

  const label = view.getByText("Biens").parent;
  expect(label?.parent).toHaveStyle({ flexWrap: "wrap" });
  // Yoga sizes the only child that both grows and shrinks at 0: the row would never wrap.
  expect(label).toHaveStyle({ flexGrow: 1 });
  expect(label).not.toHaveStyle({ flexShrink: 1 });
  expect(view.getByText("100 %")).toHaveStyle({ minWidth: 56 });
});
