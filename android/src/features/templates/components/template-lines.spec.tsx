import { fireEvent, render } from "@testing-library/react-native";
import type { TemplateLine } from "pulpe-shared";
import type { ComponentProps } from "react";
import { PaperProvider } from "react-native-paper";

import { useAmountVisibility } from "@/core/ui/amount-visibility";
import { pulpeLightTheme } from "@/core/ui/theme";

import { TemplateLines } from "./template-lines";

jest.mock("@/core/auth/session-store", () => ({
  useSessionStore: (select: (state: { user: unknown }) => unknown) =>
    select({ user: null }),
}));
jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({
    locale: "fr",
    t: (key: string, params?: Record<string, unknown>) =>
      params === undefined ? key : `${key}:${Object.values(params).join("|")}`,
  }),
}));

function line(id: string, overrides: Partial<TemplateLine>): TemplateLine {
  return {
    id,
    name: id,
    kind: "expense",
    recurrence: "fixed",
    amount: 100,
    savingsGoalId: null,
    ...overrides,
  } as TemplateLine;
}

const onEdit = jest.fn();
const onDelete = jest.fn();

function renderLines(
  props: Partial<ComponentProps<typeof TemplateLines>> = {},
) {
  return render(
    <PaperProvider theme={pulpeLightTheme}>
      <TemplateLines
        lines={[]}
        currency="CHF"
        goalIds={new Set(["goal-1"])}
        isDeleting={false}
        onEdit={onEdit}
        onDelete={onDelete}
        {...props}
      />
    </PaperProvider>,
  );
}

const row = (name: string) => `templates.lines.editAccessibility:${name}`;

beforeEach(() => {
  jest.clearAllMocks();
  useAmountVisibility.setState({ areAmountsHidden: false });
});

it("signs income and totals each nature apart", async () => {
  const view = await renderLines({
    lines: [
      line("Loyer", { amount: 1500 }),
      line("Courses", { amount: 600 }),
      line("Salaire", { kind: "income", amount: 5000 }),
    ],
  });

  expect(view.getByText("+5’000")).toBeTruthy();
  expect(view.getByText("2’100")).toBeTruthy();
});

it("links a forecast to a goal only while that goal exists", async () => {
  const view = await renderLines({
    lines: [
      line("Voyage", { kind: "saving", savingsGoalId: "goal-1" }),
      line("Orphan", { kind: "saving", savingsGoalId: "deleted-goal" }),
    ],
  });

  expect(view.getAllByText("templates.detail.linkedToGoal")).toHaveLength(1);
});

it("opens a forecast on tap and asks to remove it on long press", async () => {
  const rent = line("Loyer", {});
  const view = await renderLines({ lines: [rent] });

  await fireEvent.press(view.getByLabelText(row("Loyer")));
  expect(onEdit).toHaveBeenCalledWith(rent);

  await fireEvent(view.getByLabelText(row("Loyer")), "longPress");
  expect(onDelete).toHaveBeenCalledWith(rent);
});

it("ignores a long press while a removal is already under way", async () => {
  const view = await renderLines({
    lines: [line("Loyer", {})],
    isDeleting: true,
  });

  await fireEvent(view.getByLabelText(row("Loyer")), "longPress");

  expect(onDelete).not.toHaveBeenCalled();
});

it("shows a separated account under its own name with its forecasts", async () => {
  const fees = line("Frais", {});
  const view = await renderLines({
    separatedAccounts: [
      { accountId: "acc", accountName: "Chantier Dupont", lines: [fees] },
    ],
  });

  expect(view.getByText("Chantier Dupont", { exact: false })).toBeTruthy();
  await fireEvent.press(view.getByLabelText(row("Frais")));
  expect(onEdit).toHaveBeenCalledWith(fees);
});
