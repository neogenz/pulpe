import { fireEvent, render } from "@testing-library/react-native";
import { PaperProvider } from "react-native-paper";

import { TagPicker } from "./tag-picker";

const mockCreate = jest.fn();
const TAGS = [
  { id: "tag-1", name: "Courses" },
  { id: "tag-2", name: "Loisirs" },
];
const mockTags = {
  data: TAGS as typeof TAGS | undefined,
  isPending: false,
  isError: false,
  refetch: jest.fn(async () => undefined),
};

jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({
    locale: "fr",
    t: (key: string, params?: { name?: string }) =>
      params?.name === undefined ? key : `${key}:${params.name}`,
  }),
}));
jest.mock("./tag-queries", () => ({
  useTags: () => mockTags,
  useCreateTag: () => ({
    mutate: mockCreate,
    isPending: false,
    isError: false,
  }),
}));

function picker(onChange = jest.fn()) {
  return render(
    <PaperProvider>
      <TagPicker selectedIds={[]} onChange={onChange} />
    </PaperProvider>,
  );
}

const FIELD = "settings.tags.searchOrCreate";

beforeEach(() => {
  mockCreate.mockReset();
  mockTags.data = TAGS;
  mockTags.isError = false;
});

it("asks to try again when the tags cannot be read, and keeps those it has", async () => {
  mockTags.isError = true;
  const kept = await picker();
  expect(kept.getByText("Courses")).toBeTruthy();
  await kept.unmount();

  mockTags.data = undefined;
  const view = await picker();
  expect(view.getByText("settings.tags.loadError")).toBeTruthy();
  expect(view.queryByLabelText(FIELD)).toBeNull();
  await fireEvent.press(view.getByLabelText("common.retry"));
  expect(mockTags.refetch).toHaveBeenCalledTimes(1);
});

it("narrows the row to the matches and picks one, clearing the field", async () => {
  const onChange = jest.fn();
  const view = await picker(onChange);

  await fireEvent.changeText(view.getByLabelText(FIELD), "cour");

  expect(view.queryByText("Loisirs")).toBeNull();
  // A shorter name is still a tag of its own, offered after the match.
  expect(view.getByText("settings.tags.createNamed:cour")).toBeTruthy();
  await fireEvent.press(view.getByText("Courses"));
  expect(onChange).toHaveBeenCalledWith(["tag-1"]);
  expect(view.getByLabelText(FIELD).props.value).toBe("");
});

it("offers to create a name no tag carries, then selects it and clears", async () => {
  mockCreate.mockImplementation((_name, { onSuccess }) =>
    onSuccess({ id: "tag-3", name: "Vacances" }),
  );
  const onChange = jest.fn();
  const view = await picker(onChange);

  await fireEvent.changeText(view.getByLabelText(FIELD), " Vacances ");
  await fireEvent.press(view.getByText("settings.tags.createNamed:Vacances"));

  expect(mockCreate.mock.calls[0][0]).toBe("Vacances");
  expect(onChange).toHaveBeenCalledWith(["tag-3"]);
  expect(view.getByLabelText(FIELD).props.value).toBe("");
});

it("takes the existing tag on return instead of creating a duplicate", async () => {
  const onChange = jest.fn();
  const view = await picker(onChange);

  await fireEvent.changeText(view.getByLabelText(FIELD), "loisirs");
  await fireEvent(view.getByLabelText(FIELD), "submitEditing");

  expect(mockCreate).not.toHaveBeenCalled();
  expect(onChange).toHaveBeenCalledWith(["tag-2"]);
});
