import { fireEvent, render } from "@testing-library/react-native";
import { PaperProvider } from "react-native-paper";

import type { OnboardingTransaction } from "../onboarding-transaction";
import { TransactionList } from "./transaction-list";

it("reads each line with its amount, and opens it", async () => {
  const salary = {
    id: "1",
    name: "Salaire",
    amount: 5200,
    type: "income",
  } as OnboardingTransaction;
  const onEdit = jest.fn();
  const view = await render(
    <PaperProvider>
      <TransactionList
        title="Revenus"
        transactions={[salary]}
        currency="CHF"
        onEdit={onEdit}
      />
    </PaperProvider>,
  );

  await fireEvent.press(
    view.getByRole("button", { name: /^Salaire, 5’200\sCHF$/ }),
  );

  expect(onEdit).toHaveBeenCalledWith(salary);
});
