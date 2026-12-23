import { fireEvent, render } from "@testing-library/react-native";
import type { UserProfile } from "pulpe-shared";
import { PaperProvider } from "react-native-paper";

import { ProfileSheet } from "./profile-sheet";

const mockUpdate = { mutate: jest.fn(), isPending: false, isError: false };
jest.mock("../account-queries", () => ({
  useUpdateUserProfile: () => mockUpdate,
}));
jest.mock("@/core/ui/haptics", () => ({ hapticSuccess: jest.fn() }));
jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({ locale: "fr", t: (key: string) => key }),
}));

const FIRST = "settings.account.profile.firstName";
const LAST = "settings.account.profile.lastName";
const SAVE = "settings.account.profile.save";

const onDismiss = jest.fn();
const sheet = () =>
  render(
    <PaperProvider>
      <ProfileSheet
        isVisible
        onDismiss={onDismiss}
        profile={
          { email: "nadine@example.com", firstName: "Nadine" } as UserProfile
        }
      />
    </PaperProvider>,
  );

beforeEach(() => {
  mockUpdate.mutate.mockReset();
  mockUpdate.isError = false;
  onDismiss.mockClear();
});

it("saves both names without their stray spaces, then closes", async () => {
  mockUpdate.mutate.mockImplementation((_names, { onSuccess }) => onSuccess());
  const view = await sheet();

  await fireEvent.changeText(view.getByLabelText(LAST), " Rochat ");
  await fireEvent.press(view.getByText(SAVE));

  expect(mockUpdate.mutate).toHaveBeenCalledWith(
    { firstName: "Nadine", lastName: "Rochat" },
    expect.anything(),
  );
  expect(onDismiss).toHaveBeenCalledTimes(1);
});

it("sends nothing while a name is missing", async () => {
  const view = await sheet();
  await fireEvent.changeText(view.getByLabelText(LAST), "  ");

  await fireEvent.press(view.getByText(SAVE));

  expect(mockUpdate.mutate).not.toHaveBeenCalled();
});

it("keeps what was typed when the save fails", async () => {
  mockUpdate.isError = true;
  const view = await sheet();
  await fireEvent.changeText(view.getByLabelText(FIRST), "Nadège");
  await fireEvent.changeText(view.getByLabelText(LAST), "Rochat");

  await fireEvent.press(view.getByText(SAVE));

  expect(view.getByText("settings.account.profile.saveError")).toBeTruthy();
  expect(view.getByDisplayValue("Nadège")).toBeTruthy();
  expect(onDismiss).not.toHaveBeenCalled();
});
