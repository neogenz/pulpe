import { fireEvent, render } from "@testing-library/react-native";
import { Text } from "react-native";
import { PaperProvider } from "react-native-paper";

import { ConfirmAlert } from "./confirm-alert";

jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({
    locale: "fr",
    t: (key: string) => (key === "common.cancel" ? "Annuler" : key),
  }),
}));

// Android's Back reaches a modal as its `onRequestClose`.
async function pressBack(view: Awaited<ReturnType<typeof render>>) {
  await fireEvent(view.getByTestId("confirm-alert-modal"), "requestClose");
}

async function alertOf(
  props: Partial<React.ComponentProps<typeof ConfirmAlert>> = {},
) {
  const onDismiss = jest.fn();
  const onConfirm = jest.fn();
  const view = await render(
    <PaperProvider>
      <ConfirmAlert
        isVisible
        onDismiss={onDismiss}
        onConfirm={onConfirm}
        title="Supprimer Courses ?"
        message={
          "Ses 7 mouvements deviennent des imprévus.\nSeul novembre est concerné."
        }
        note="Tu auras quelques secondes pour annuler."
        confirmLabel="Supprimer la prévision"
        isDestructive
        {...props}
      >
        <Text>{"Bloc d'impact"}</Text>
      </ConfirmAlert>
    </PaperProvider>,
  );
  return { view, onDismiss, onConfirm };
}

it("reads as an alert with its question as the heading", async () => {
  const { view } = await alertOf();

  expect(
    (await view.findByTestId("confirm-alert")).props.accessibilityRole,
  ).toBe("alert");
  expect(view.getByRole("header")).toHaveTextContent("Supprimer Courses ?");
  expect(view.getByText("Seul novembre est concerné.")).toBeTruthy();
  expect(view.getByText("Bloc d'impact")).toBeTruthy();
});

it("stacks the action first and the refusal under it", async () => {
  const { view } = await alertOf({ secondaryLabel: "Archiver plutôt" });

  const labels = (await view.findAllByRole("button")).map(
    (button) => button.props.accessibilityLabel ?? undefined,
  );
  const texts = view
    .getAllByText(/Supprimer la prévision|Archiver plutôt|Annuler/)
    .map((node) => node.props.children);
  expect(texts).toEqual([
    "Supprimer la prévision",
    "Archiver plutôt",
    "Annuler",
  ]);
  expect(labels.length).toBeGreaterThanOrEqual(3);
});

it("confirms and refuses through their own buttons", async () => {
  const { view, onConfirm, onDismiss } = await alertOf();

  await fireEvent.press(await view.findByText("Supprimer la prévision"));
  expect(onConfirm).toHaveBeenCalledTimes(1);
  await fireEvent.press(view.getByText("Annuler"));
  expect(onDismiss).toHaveBeenCalledTimes(1);
});

it("closes on the system back without confirming", async () => {
  const { view, onConfirm, onDismiss } = await alertOf();
  await view.findByTestId("confirm-alert");

  await pressBack(view);

  expect(onDismiss).toHaveBeenCalledTimes(1);
  expect(onConfirm).not.toHaveBeenCalled();
});

it("does not close, by tap outside or by back, while a call is in flight", async () => {
  const { view, onDismiss } = await alertOf({ isBusy: true });
  await view.findByTestId("confirm-alert");

  await fireEvent.press(
    view.getByTestId("confirm-alert-backdrop", { includeHiddenElements: true }),
  );
  await pressBack(view);

  expect(onDismiss).not.toHaveBeenCalled();
  expect(view.getByText("Annuler")).toBeDisabled();
});

it("stays open on back when the caller says it must not close", async () => {
  const { view, onDismiss } = await alertOf({ dismissable: false });
  await view.findByTestId("confirm-alert");

  await pressBack(view);

  expect(onDismiss).not.toHaveBeenCalled();
});

it("keeps the confirmation out of reach while it is disabled", async () => {
  const { view, onConfirm } = await alertOf({ confirmDisabled: true });
  await view.findByTestId("confirm-alert");

  await fireEvent.press(view.getByText("Supprimer la prévision"));

  expect(onConfirm).not.toHaveBeenCalled();
});

it("keeps the text in a scroll view so the buttons stay on a short screen", async () => {
  const { view } = await alertOf();

  const body = await view.findByTestId("confirm-alert-body");
  expect(body.props.style.maxHeight).toBeGreaterThan(0);
  expect(body).toContainElement(view.getByText("Supprimer Courses ?"));
  expect(body).not.toContainElement(view.getByText("Annuler"));
});
