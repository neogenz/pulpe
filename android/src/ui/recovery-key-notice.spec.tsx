import { act, fireEvent, render } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { PaperProvider } from "react-native-paper";

import { RecoveryKeyNotice } from "./recovery-key-notice";

let mockClipboard = "";

jest.mock("@/core/observability/product-events", () => ({
  captureLogoutCompleted: jest.fn(),
  capturePinChanged: jest.fn(),
  capturePinEntered: jest.fn(),
  captureRecoveryKeyAcknowledged: jest.fn(),
}));
jest.mock("expo-clipboard", () => ({
  getStringAsync: async () => mockClipboard,
  setStringAsync: async (text: string) => {
    mockClipboard = text;
    return true;
  },
}));
jest.mock("@/core/ui/haptics", () => ({ hapticSuccess: jest.fn() }));
jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
jest.mock("@/core/vault/vault-store", () => {
  const { create } = jest.requireActual<typeof import("zustand")>("zustand");
  const useVaultStore = create(() => ({
    pendingRecoveryNotice: {
      kind: "minted",
      recoveryKey: "AAAABBBBCCCCDDDD",
    } as { kind: "minted"; recoveryKey: string } | { kind: string } | null,
  }));
  return {
    useVaultStore,
    acknowledgeRecoveryNotice: () =>
      useVaultStore.setState({ pendingRecoveryNotice: null }),
  };
});

const RECOVERY_KEY = "AAAABBBBCCCCDDDD";

async function renderNotice() {
  const view = await render(
    <PaperProvider>
      <RecoveryKeyNotice />
    </PaperProvider>,
  );
  await fireEvent.press(view.getByText("vault.notice.copy"));
  expect(mockClipboard).toBe(RECOVERY_KEY);
  return view;
}

beforeEach(() => {
  jest.useFakeTimers();
  mockClipboard = "";
  const { useVaultStore } = jest.requireMock<
    typeof import("@/core/vault/vault-store")
  >("@/core/vault/vault-store");
  useVaultStore.setState({
    pendingRecoveryNotice: { kind: "minted", recoveryKey: RECOVERY_KEY },
  });
});

afterEach(() => {
  jest.useRealTimers();
});

it("asks nothing when the new key could not be made: one button, no refusal", async () => {
  const { useVaultStore } = jest.requireMock<
    typeof import("@/core/vault/vault-store")
  >("@/core/vault/vault-store");
  useVaultStore.setState({ pendingRecoveryNotice: { kind: "mintFailed" } });
  const view = await render(
    <PaperProvider>
      <RecoveryKeyNotice />
    </PaperProvider>,
  );

  expect(view.getAllByRole("button")).toHaveLength(1);
  await fireEvent.press(view.getByText("vault.notice.understood"));
  expect(useVaultStore.getState().pendingRecoveryNotice).toBeNull();
});

it("shrinks the title instead of breaking German's long word mid-word", async () => {
  const view = await renderNotice();

  const title = view.getByText("vault.notice.title");
  expect(title.props.adjustsFontSizeToFit).toBe(true);
  // On two lines there: centred like the text under it.
  expect(StyleSheet.flatten(title.props.style).textAlign).toBe("center");
});

it("takes the key back off the clipboard after two minutes", async () => {
  await renderNotice();

  await act(() => jest.advanceTimersByTimeAsync(119_000));
  expect(mockClipboard).toBe(RECOVERY_KEY);
  await act(() => jest.advanceTimersByTimeAsync(1_000));

  expect(mockClipboard).toBe("");
});

it("leaves alone whatever was copied after it", async () => {
  await renderNotice();
  mockClipboard = "something else";

  await act(() => jest.advanceTimersByTimeAsync(120_000));

  expect(mockClipboard).toBe("something else");
});

it("keeps the two-minute promise after the notice is acknowledged", async () => {
  const view = await renderNotice();

  await fireEvent.press(view.getByText("vault.notice.acknowledge"));
  await act(() => jest.advanceTimersByTimeAsync(119_000));

  expect(view.queryByText("vault.notice.copy")).toBeNull();
  expect(mockClipboard).toBe(RECOVERY_KEY);
  await act(() => jest.advanceTimersByTimeAsync(1_000));
  expect(mockClipboard).toBe("");
});

it("cannot be dismissed by a tap outside or by Back", async () => {
  const view = await render(
    <PaperProvider>
      <RecoveryKeyNotice />
    </PaperProvider>,
  );
  const { useVaultStore } = jest.requireMock<
    typeof import("@/core/vault/vault-store")
  >("@/core/vault/vault-store");

  await act(() => fireEvent(view.getByTestId("form-modal"), "requestClose"));
  await fireEvent.press(
    view.getByTestId("form-modal-backdrop", { includeHiddenElements: true }),
  );
  expect(useVaultStore.getState().pendingRecoveryNotice).not.toBeNull();

  expect(view.queryByLabelText("common.close")).toBeNull();

  await fireEvent.press(view.getByText("vault.notice.acknowledge"));
  expect(useVaultStore.getState().pendingRecoveryNotice).toBeNull();
});

it("shows the whole key as one selectable text", async () => {
  const view = await render(
    <PaperProvider>
      <RecoveryKeyNotice />
    </PaperProvider>,
  );

  expect(view.getByText(/AAAA\s+BBBB\s+CCCC\s+DDDD/).props.selectable).toBe(
    true,
  );
});

it("writes the key in bold monospace, as the board draws it", async () => {
  const view = await render(
    <PaperProvider>
      <RecoveryKeyNotice />
    </PaperProvider>,
  );

  const style = StyleSheet.flatten(view.getByText(/AAAA/).props.style);

  expect(style).toMatchObject({ fontFamily: "monospace", fontWeight: "700" });
});
