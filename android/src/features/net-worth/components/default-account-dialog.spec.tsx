import { fireEvent, render } from "@testing-library/react-native";
import type { Asset } from "pulpe-shared";
import { PaperProvider } from "react-native-paper";

import { DefaultAccountDialog } from "./default-account-dialog";

// The official mock pulls react-native-worklets' native module, which Jest 29 cannot load.
jest.mock("react-native-reanimated", () => {
  const { View } = jest.requireActual("react-native");
  const passThrough = (value: unknown) => value;
  return {
    __esModule: true,
    default: { View, createAnimatedComponent: passThrough },
    Easing: { out: passThrough, cubic: passThrough },
    useReducedMotion: () => true,
    useSharedValue: (value: number) => ({ value }),
    useEvent: () => undefined,
    useAnimatedStyle: (style: () => object) => style(),
    withDelay: (_delay: number, value: unknown) => value,
    withSequence: (...values: unknown[]) => values.at(-1),
    withSpring: passThrough,
    withTiming: passThrough,
  };
});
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
  await fireEvent.press(view.getByTestId("default-account-confirm"));

  expect(onConfirm).toHaveBeenCalledWith({ asset, mode: "set" });
});

it("offers to stop using it as the default in unset mode", async () => {
  const { view } = await open("unset");

  expect(view.getByText("netWorth.account.unsetDefault")).toBeTruthy();
});

it("keeps its text while it fades out after a confirm", async () => {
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

  expect(
    view.queryByText("netWorth.account.unsetDefault", hidden),
  ).toBeTruthy();
  expect(view.queryByText("netWorth.defaultDialog.confirm", hidden)).toBeNull();
});

it("closes without changing anything on « Annuler »", async () => {
  const { view, onConfirm, onDismiss } = await open("set");

  await fireEvent.press(view.getByText("common.cancel"));

  expect(onDismiss).toHaveBeenCalled();
  expect(onConfirm).not.toHaveBeenCalled();
});
