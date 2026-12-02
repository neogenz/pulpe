import { render } from "@testing-library/react-native";
import { accountChoices } from "pulpe-shared";
import { PaperProvider } from "react-native-paper";

import {
  COMPTE_COURANT,
  contractAssets,
  LIVRET,
  transferAccounts,
} from "@/core/testing/net-worth-accounts";

import { AccountField } from "./account-field";

jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({
    locale: "fr",
    t: (key: string, options?: Record<string, unknown>) =>
      jest
        .requireActual("@/core/i18n/i18n")
        .translateForLocale("fr", key, options),
  }),
}));
jest.mock("@/core/ui/ripple", () => ({ useRipple: () => ({}) }));

describe("AccountField (CA25)", () => {
  it("names the element chosen twice and keeps the action", async () => {
    const view = await render(
      <PaperProvider>
        <AccountField
          choices={accountChoices(contractAssets(), { list: "account" })}
          value={LIVRET}
          onChange={jest.fn()}
          link={LIVRET}
        />
      </PaperProvider>,
    );

    expect(
      view.getByText(
        "Choisis un autre compte : « Livret » est déjà l'élément lié.",
      ),
    ).toBeTruthy();
  });
});

describe("AccountField for TalkBack", () => {
  it("is one button: the value and the arrow inside are not stops of their own", async () => {
    const view = await render(
      <PaperProvider>
        <AccountField
          choices={accountChoices(contractAssets(), { list: "account" })}
          value={LIVRET}
          onChange={jest.fn()}
        />
      </PaperProvider>,
    );

    expect(view.getByRole("button", { name: "Compte, Livret" })).toBeTruthy();
    expect(
      view.queryByDisplayValue("Livret", { includeHiddenElements: false }),
    ).toBeNull();
    expect(
      view.queryAllByRole("button", { includeHiddenElements: false }),
    ).toHaveLength(1);
  });
});

describe("AccountField label and testID (CA1, CA2)", () => {
  it("names the field and its sheet after `label`, and tags it with `testID`", async () => {
    const view = await render(
      <PaperProvider>
        <AccountField
          choices={accountChoices(contractAssets(), { list: "account" })}
          value={LIVRET}
          onChange={jest.fn()}
          label="Versée sur"
          testID="counterpart-field"
        />
      </PaperProvider>,
    );

    expect(view.getByTestId("counterpart-field")).toBeTruthy();
    expect(view.queryByTestId("account-field")).toBeNull();
    expect(
      view.getByRole("button", { name: "Versée sur, Livret" }),
    ).toBeTruthy();
  });
});

describe("AccountField without « Aucun » (PUL-393 CA5)", () => {
  const none = accountChoices(transferAccounts(), {
    list: "transferTo",
    fromId: null,
  });

  it("says nothing is possible and cannot be opened when the list is empty", async () => {
    const view = await render(
      <PaperProvider>
        <AccountField
          choices={none}
          value={null}
          onChange={jest.fn()}
          noneLabel={null}
          emptyLabel="Aucun compte possible"
          label="Vers"
        />
      </PaperProvider>,
    );

    const field = view.getByRole("button", {
      name: "Vers, Aucun compte possible",
    });
    expect(field.props.accessibilityState).toMatchObject({ disabled: true });
  });

  it("shows the account chosen", async () => {
    const view = await render(
      <PaperProvider>
        <AccountField
          choices={accountChoices(transferAccounts(), {
            list: "transferFrom",
          })}
          value={COMPTE_COURANT}
          onChange={jest.fn()}
          noneLabel={null}
          label="De"
        />
      </PaperProvider>,
    );

    expect(
      view.getByRole("button", { name: "De, Compte courant" }),
    ).toBeTruthy();
  });

  it("is read-only when told so", async () => {
    const view = await render(
      <PaperProvider>
        <AccountField
          choices={accountChoices(transferAccounts(), {
            list: "transferFrom",
          })}
          value={COMPTE_COURANT}
          onChange={jest.fn()}
          noneLabel={null}
          disabled
          label="De"
        />
      </PaperProvider>,
    );

    expect(
      view.getByRole("button", { name: "De, Compte courant" }).props
        .accessibilityState,
    ).toMatchObject({ disabled: true });
  });
});
