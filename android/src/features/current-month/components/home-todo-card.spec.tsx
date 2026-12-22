import { act, render } from "@testing-library/react-native";
import type { ComponentProps } from "react";

import { useTipsStore } from "@/core/tips/tips-store";

import { HomeTodoCard } from "./home-todo-card";

jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({ locale: "fr", t: (key: string) => key }),
}));

const recap = { title: "Novembre est terminé", subtitle: "" };
const card = (props: Partial<ComponentProps<typeof HomeTodoCard>>) => (
  <HomeTodoCard
    items={[]}
    uncheckedCount={2}
    uncheckedMovementCount={0}
    drifts={[]}
    currency="CHF"
    isPending={() => false}
    onPoint={jest.fn()}
    onPointItem={jest.fn()}
    onOpenItem={jest.fn()}
    onCatchUp={jest.fn()}
    recap={recap}
    {...props}
  />
);
const hint = { includeHiddenElements: true };

beforeEach(() => useTipsStore.setState({ dismissedIds: [] }));

it("says « commence par là » only once the pointing tip is closed", async () => {
  const view = await render(card({}));
  expect(view.queryByText("home.todo.hint", hint)).toBeNull();

  await act(async () => useTipsStore.setState({ dismissedIds: ["checking"] }));

  expect(view.getByText("home.todo.hint", hint)).toBeTruthy();
});

it("says it at once when nothing is left to point, so no tip shows", async () => {
  const view = await render(card({ uncheckedCount: 0 }));

  expect(view.getByText("home.todo.hint", hint)).toBeTruthy();
});
