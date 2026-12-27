import { fireEvent, render } from "@testing-library/react-native";
import type { Asset } from "pulpe-shared";
import { PaperProvider } from "react-native-paper";

import { DefaultAccountDialog } from "./default-account-dialog";

jest.mock("react-native-reanimated", () =>
  jest
    .requireActual("@/core/testing/reanimated-mock")
    .reanimatedMock(() => true),
);
jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

const asset = { id: "a1", name: "Compte courant" } as Asset;
const hidden = { includeHiddenElements: true };

async function open(mode: "set" | "unset") {
  const onConfirm = jest.fn();
  const onDismiss = jest.fn();
  const view = await render(
    <PaperProvider>
      <DefaultAccountDialog
        request={{ asset, mode }}
        onConfirm={onConfirm}
        onDismiss={onDismiss}
      />
    </PaperProvider>,
  );
  return { view, onConfirm, onDismiss };
}

it("shows the sample expense paid from the account, then confirms the role", async () => {
  const { view, onConfirm } = await open("set");

  expect(
    view.getByText("netWorth.defaultDialog.sampleDescription", hidden),
  ).toBeTruthy();
  expect(view.getByText("Compte courant", hidden)).toBeTruthy();
  await fireEvent.press(view.getByText("netWorth.defaultDialog.confirm"));

  expect(onConfirm).toHaveBeenCalledWith({ asset, mode: "set" });
});

it("offers to stop using it as the default in unset mode", async () => {
  const { view } = await open("unset");

  expect(view.getByText("netWorth.account.unsetDefault")).toBeTruthy();
});

it("never turns into the other question as it closes", async () => {
  const { view } = await open("unset");

  await view.rerender(
    <PaperProvider>
      <DefaultAccountDialog
        request={null}
        onConfirm={jest.fn()}
        onDismiss={jest.fn()}
      />
    </PaperProvider>,
  );

  expect(view.queryByText("netWorth.defaultDialog.confirm", hidden)).toBeNull();
});

it("closes without changing anything on « Annuler »", async () => {
  const { view, onConfirm, onDismiss } = await open("set");

  await fireEvent.press(view.getByText("common.cancel"));

  expect(onDismiss).toHaveBeenCalled();
  expect(onConfirm).not.toHaveBeenCalled();
});
