import { render } from "@testing-library/react-native";
import { accountChoices } from "pulpe-shared";
import { PaperProvider } from "react-native-paper";

import { separatedAccounts } from "@/core/testing/net-worth-accounts";

import { AccountChoiceList } from "./account-choice-list";

jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({
    locale: "fr",
    t: (key: string, options?: Record<string, unknown>) =>
      jest
        .requireActual("@/core/i18n/i18n")
        .translateForLocale("fr", key, options),
  }),
}));

describe("AccountChoiceList (CA7)", () => {
  it("badges each account of the « Séparés du budget » group, and only those", async () => {
    const view = await render(
      <PaperProvider>
        <AccountChoiceList
          choices={accountChoices(separatedAccounts(), { list: "account" })}
          value={null}
          onChange={jest.fn()}
        />
      </PaperProvider>,
    );

    expect(view.getByText("Séparés du budget")).toBeTruthy();
    expect(view.getByText("Chantier Dupont")).toBeTruthy();
    expect(view.getAllByText("Séparé du budget")).toHaveLength(1);
  });
});
