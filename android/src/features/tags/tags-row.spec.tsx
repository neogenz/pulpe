import { render } from "@testing-library/react-native";
import { PaperProvider } from "react-native-paper";

import { TagsRow } from "./tags-row";

let mockTags: { data: { id: string; name: string }[] | undefined };
jest.mock("./tag-queries", () => ({ useTags: () => mockTags }));
jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({ locale: "fr", t: (key: string) => key }),
}));

const row = (selectedIds: string[]) =>
  render(
    <PaperProvider>
      <TagsRow selectedIds={selectedIds} onPress={jest.fn()} />
    </PaperProvider>,
  );

it("names the tags, and says none only when there is none", async () => {
  mockTags = { data: [{ id: "a", name: "Vacances" }] };

  expect((await row(["a"])).getByText("Vacances")).toBeTruthy();
  expect((await row([])).getByText("settings.tags.none")).toBeTruthy();
});

it("counts the tags whose names it does not have", async () => {
  mockTags = { data: undefined };
  const view = await row(["a", "b"]);

  expect(view.getByText("2")).toBeTruthy();
  expect(view.queryByText("settings.tags.none")).toBeNull();
});
