import { render } from "@testing-library/react-native";
import { accountChoices } from "pulpe-shared";
import { PaperProvider } from "react-native-paper";

import {
  counterpartAccounts,
  separatedAccounts,
  transferAccounts,
} from "@/core/testing/net-worth-accounts";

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

  it("tags « Dans le budget » under what I have only, never under a debt", async () => {
    const view = await render(
      <PaperProvider>
        <AccountChoiceList
          choices={accountChoices(counterpartAccounts(), { list: "account" })}
          value={null}
          onChange={jest.fn()}
        />
      </PaperProvider>,
    );

    expect(view.getByText("Crédit auto")).toBeTruthy();
    // Compte courant and Livret; Crédit auto, under « Ce que je dois », stays untagged.
    expect(view.getAllByText("Dans le budget")).toHaveLength(2);
  });
});

describe("AccountChoiceList « Aucun » (PUL-393 CA4)", () => {
  const choices = accountChoices(transferAccounts(), { list: "transferFrom" });

  async function renderList(noneLabel?: string | null) {
    return render(
      <PaperProvider>
        <AccountChoiceList
          choices={choices}
          value={null}
          onChange={jest.fn()}
          noneLabel={noneLabel}
        />
      </PaperProvider>,
    );
  }

  it("offers « Aucun » first by default", async () => {
    const view = await renderList();

    expect(view.getByText("Aucun")).toBeTruthy();
  });

  it("names the first choice when asked", async () => {
    const view = await renderList("Non");

    expect(view.getByText("Non")).toBeTruthy();
    expect(view.queryByText("Aucun")).toBeNull();
  });

  it("offers no neutral choice with null", async () => {
    const view = await renderList(null);

    expect(view.queryByTestId("account-none")).toBeNull();
    expect(view.getByText("Compte courant")).toBeTruthy();
  });
});
