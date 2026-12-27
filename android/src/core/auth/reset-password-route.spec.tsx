import { act, fireEvent, render, waitFor } from "@testing-library/react-native";
import { BackHandler } from "react-native";

import ResetPasswordScreen from "@/app/reset-password";
import { beginPasswordRecovery } from "@/core/auth/password-recovery";
import { endRecoverySession } from "@/core/auth/session-store";
import { updatePassword } from "@/core/auth/supabase";

const mockBackHandlers: Parameters<typeof BackHandler.addEventListener>[1][] =
  [];
const mockRouterReplace = jest.fn();
let mockStatus = "unauthenticated";

jest.mock("expo-router", () => ({
  Redirect: () => null,
  useRouter: () => ({ replace: mockRouterReplace }),
}));
jest.mock("expo-linking", () => ({
  useLinkingURL: () =>
    "https://app.pulpe.app/reset-password#access_token=a&refresh_token=b",
}));
jest.mock("@/core/auth/password-recovery", () => ({
  beginPasswordRecovery: jest.fn(),
  parseRecoveryTokens: jest.fn(() => ({ accessToken: "a", refreshToken: "b" })),
}));
jest.mock("@/core/auth/supabase", () => ({ updatePassword: jest.fn() }));
jest.mock("@/core/auth/session-store", () => ({
  endRecoverySession: jest.fn(),
  useSessionStore: (selector: (state: { status: string }) => unknown) =>
    selector({ status: mockStatus }),
}));
jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
jest.mock("@/core/ui/keyboard-inset", () => ({ useKeyboardHeight: () => 0 }));
jest.mock("react-native-safe-area-context", () => ({
  SafeAreaView: jest.requireActual("react-native").View,
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

const mockedBeginRecovery = jest.mocked(beginPasswordRecovery);
const mockedUpdatePassword = jest.mocked(updatePassword);
const mockedEndRecovery = jest.mocked(endRecoverySession);

async function renderFlow() {
  const view = await render(<ResetPasswordScreen />);
  await waitFor(() => expect(mockedBeginRecovery).toHaveBeenCalledTimes(1));
  await waitFor(() => expect(view.getByTestId("reset-password")).toBeTruthy());
  return view;
}

async function submitPassword(
  view: Awaited<
    ReturnType<typeof import("@testing-library/react-native").render>
  >,
) {
  await fireEvent.changeText(
    view.getByTestId("reset-password"),
    "a-long-enough-password-1",
  );
  await fireEvent.changeText(
    view.getByTestId("reset-password-confirm"),
    "a-long-enough-password-1",
  );
  await fireEvent.press(view.getByText("auth.reset.submit"));
}

describe("password reset route", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockStatus = "unauthenticated";
    mockBackHandlers.length = 0;
    mockedBeginRecovery.mockResolvedValue(undefined);
    mockedUpdatePassword.mockResolvedValue(undefined);
    mockedEndRecovery.mockResolvedValue({ providerError: null });
    jest
      .spyOn(BackHandler, "addEventListener")
      .mockImplementation((_event, listener) => {
        mockBackHandlers.push(listener);
        return { remove: jest.fn() };
      });
  });

  afterEach(() => jest.restoreAllMocks());

  it("revokes recovery after changing the password, then returns to sign-in", async () => {
    const view = await renderFlow();

    await submitPassword(view);
    await waitFor(() =>
      expect(view.getByText("auth.reset.doneTitle")).toBeTruthy(),
    );

    expect(mockedUpdatePassword.mock.invocationCallOrder[0]).toBeLessThan(
      mockedEndRecovery.mock.invocationCallOrder[0],
    );
    await fireEvent.press(view.getByText("common.backToSignIn"));
    await waitFor(() => expect(mockRouterReplace).toHaveBeenCalledWith("/"));
  });

  // Opening the recovery session signs the person in before the call answers.
  it("shows the form when the session opens before the recovery has answered", async () => {
    let answer: () => void = () => undefined;
    mockedBeginRecovery.mockReturnValue(
      new Promise((resolve) => {
        answer = () => resolve(undefined);
      }),
    );
    const view = await render(<ResetPasswordScreen />);

    mockStatus = "authenticated";
    await view.rerender(<ResetPasswordScreen />);
    await act(async () => answer());

    expect(view.getByTestId("reset-password")).toBeOnTheScreen();
    expect(mockedEndRecovery).not.toHaveBeenCalled();
  });

  it("closes the recovery session of a page left before it answered", async () => {
    let answer: () => void = () => undefined;
    mockedBeginRecovery.mockReturnValue(
      new Promise((resolve) => {
        answer = () => resolve(undefined);
      }),
    );
    const view = await render(<ResetPasswordScreen />);

    await view.unmount();
    await act(async () => answer());

    expect(mockedEndRecovery).toHaveBeenCalledTimes(1);
  });

  it("asks for a new link over sign-in when this one is no good", async () => {
    mockedBeginRecovery.mockRejectedValue(new Error("expired"));
    const view = await render(<ResetPasswordScreen />);

    await fireEvent.press(await view.findByText("auth.reset.requestNewLink"));

    expect(mockRouterReplace.mock.calls).toEqual([
      ["/forgot-password", { withAnchor: true }],
    ]);
  });

  it("does not submit the changed password twice when teardown fails", async () => {
    mockedEndRecovery.mockResolvedValue({ providerError: new Error("failed") });
    const view = await renderFlow();

    await submitPassword(view);
    await waitFor(() =>
      expect(view.getByText("auth.reset.securityTitle")).toBeTruthy(),
    );

    expect(mockedUpdatePassword).toHaveBeenCalledTimes(1);
  });

  it("routes Android Back through recovery teardown", async () => {
    await renderFlow();

    expect(mockBackHandlers.at(-1)?.({} as never)).toBe(true);
    await waitFor(() => expect(mockedEndRecovery).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(mockRouterReplace).toHaveBeenCalledWith("/"));
  });

  it("keeps the button off until the password has its three rules and both fields match", async () => {
    const view = await renderFlow();

    await fireEvent.changeText(view.getByTestId("reset-password"), "short1");
    await fireEvent.changeText(
      view.getByTestId("reset-password-confirm"),
      "short1",
    );
    expect(
      view.getByRole("button", { name: "auth.reset.submit" }),
    ).toBeDisabled();

    await fireEvent.changeText(
      view.getByTestId("reset-password"),
      "a-long-enough-password-1",
    );
    expect(
      view.getByRole("button", { name: "auth.reset.submit" }),
    ).toBeDisabled();

    await fireEvent.changeText(
      view.getByTestId("reset-password-confirm"),
      "a-long-enough-password-1",
    );
    expect(
      view.getByRole("button", { name: "auth.reset.submit" }),
    ).toBeEnabled();
  });

  it("says the two passwords differ once the second is as long as the first, not before", async () => {
    const view = await renderFlow();

    await fireEvent.changeText(
      view.getByTestId("reset-password"),
      "a-long-enough-password-1",
    );
    await fireEvent.changeText(
      view.getByTestId("reset-password-confirm"),
      "a-lon",
    );
    expect(view.queryByText("auth.reset.mismatch")).toBeNull();

    await fireEvent.changeText(
      view.getByTestId("reset-password-confirm"),
      "a-long-enough-password-2",
    );
    expect(view.getByText("auth.reset.mismatch")).toBeOnTheScreen();
  });
});
