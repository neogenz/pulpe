import { fireEvent, render } from "@testing-library/react-native";
import { PaperProvider } from "react-native-paper";

import TagsSettingsScreen from "@/app/(main)/(tabs)/(home,budgets,goals,templates)/settings/tags";

const mockRename = jest.fn();
const mockMutation = () => ({
  mutate: jest.fn(),
  reset: jest.fn(),
  isPending: false,
  isError: false,
});

jest.mock("expo-router", () => ({ router: { back: jest.fn() } }));
jest.mock("react-native-safe-area-context", () => ({
  ...jest.requireActual("react-native-safe-area-context"),
  SafeAreaView: jest.requireActual("react-native").View,
}));
jest.mock("@/core/ui/keyboard-inset", () => ({
  ...jest.requireActual("@/core/ui/keyboard-inset"),
  useKeyboardHeight: () => 0,
}));
jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({ locale: "fr", t: (key: string) => key }),
}));
jest.mock("@/core/ui/screen-app-bar", () => ({
  ScreenAppBar: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock("@/features/tags/tag-queries", () => ({
  useTags: () => ({
    data: [{ id: "tag-1", name: "Vacances" }],
    isPending: false,
    isError: false,
    isRefetching: false,
    refetch: jest.fn(),
  }),
  useCreateTag: () => mockMutation(),
  useRenameTag: () => ({ ...mockMutation(), mutate: mockRename }),
  useDeleteTag: () => mockMutation(),
}));

function screen() {
  return (
    <PaperProvider>
      <TagsSettingsScreen />
    </PaperProvider>
  );
}

beforeEach(() => {
  mockRename.mockClear();
});

/**
 * The rename field autofocuses, so its keyboard opens with the sheet: the
 * sheet, not the screen, keeps the action above the keys (`sheet.spec.tsx`).
 */
it("renames a tag from a sheet that starts on its current name", async () => {
  const view = await render(screen());
  await fireEvent.press(view.getByLabelText("settings.tags.renameA11y"));

  const field = view.getByDisplayValue("Vacances");
  await fireEvent.changeText(field, "  Voyages ");
  await fireEvent.press(view.getByText("settings.tags.rename"));

  expect(mockRename).toHaveBeenCalledWith(
    { tagId: "tag-1", name: "Voyages" },
    expect.anything(),
  );
});

it("never cuts the name of a tag", async () => {
  const view = await render(screen());

  expect(view.getByText("Vacances").props.numberOfLines).toBeUndefined();
});
