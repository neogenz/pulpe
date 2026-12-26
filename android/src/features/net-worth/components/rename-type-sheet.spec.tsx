import { fireEvent, render } from "@testing-library/react-native";
import { PaperProvider } from "react-native-paper";

import type { NetWorthGroup } from "../net-worth-sections";
import { RenameTypeSheet } from "./rename-type-sheet";

const mockRename = { mutate: jest.fn(), isPending: false, isError: false };
jest.mock("../net-worth-queries", () => ({
  useRenameAssetCategory: () => mockRename,
}));
jest.mock("@/core/ui/haptics", () => ({ hapticSuccess: jest.fn() }));
jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({ locale: "fr", t: (key: string) => key }),
}));

const onDismiss = jest.fn();

async function rename(name: string) {
  const view = await render(
    <PaperProvider>
      <RenameTypeSheet
        type={{ id: "c1", name: "Banque" } as NetWorthGroup}
        onDismiss={onDismiss}
      />
    </PaperProvider>,
  );
  await fireEvent.changeText(view.getByDisplayValue("Banque"), name);
  await fireEvent.press(view.getByText("netWorth.form.save"));
  return view;
}

beforeEach(() => {
  mockRename.mutate.mockReset();
  mockRename.isError = false;
  onDismiss.mockClear();
});

it("renames the type it was opened on, then closes", async () => {
  mockRename.mutate.mockImplementation((_change, { onSuccess }) => onSuccess());

  await rename(" Comptes ");

  expect(mockRename.mutate).toHaveBeenCalledWith(
    { categoryId: "c1", changes: { name: "Comptes" } },
    expect.anything(),
  );
  expect(onDismiss).toHaveBeenCalledTimes(1);
});

it.each([
  ["Banque ", 1],
  ["  ", 0],
])("sends nothing for the same name or none (« %s »)", async (name, closed) => {
  await rename(name);

  expect(mockRename.mutate).not.toHaveBeenCalled();
  expect(onDismiss).toHaveBeenCalledTimes(closed);
});

it("keeps the new name on screen when the rename fails", async () => {
  mockRename.isError = true;

  const view = await rename("Comptes");

  expect(view.getByText("netWorth.saveError")).toBeTruthy();
  expect(view.getByDisplayValue("Comptes")).toBeTruthy();
  expect(onDismiss).not.toHaveBeenCalled();
});
