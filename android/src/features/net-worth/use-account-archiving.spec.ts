import { act, renderHook } from "@testing-library/react-native";
import type { Asset } from "pulpe-shared";

import { useAccountArchiving } from "./use-account-archiving";

const mockUpdateAsset = { mutate: jest.fn() };
const mockUpdateSettings = { mutate: jest.fn() };
jest.mock("./net-worth-queries", () => ({
  useUpdateAsset: () => mockUpdateAsset,
}));
jest.mock("@/features/account/account-queries", () => ({
  useUpdateUserSettings: () => mockUpdateSettings,
}));
jest.mock("@/core/user-settings/user-settings-queries", () => ({
  invalidateUserSettings: jest.fn(),
}));

const asset = { id: "a1", name: "Compte courant" } as Asset;
const onError = jest.fn();

/** Runs the success callback the screen handed to the last `mutate`. */
const succeed = async () => {
  const [, options] = mockUpdateAsset.mutate.mock.lastCall;
  await act(async () => options.onSuccess());
};

beforeEach(() => {
  mockUpdateAsset.mutate.mockClear();
  mockUpdateSettings.mutate.mockClear();
});

it("archives, then names the archived account in the notice", async () => {
  const { result } = await renderHook(() => useAccountArchiving(null, onError));

  await act(async () => result.current.archive(asset));
  expect(result.current.notice).toBeNull();
  await succeed();

  expect(mockUpdateAsset.mutate.mock.calls[0][0]).toEqual({
    assetId: "a1",
    changes: { archived: true },
  });
  expect(result.current.notice).toBe(asset);
});

it("gives the default role back when the archived default account is restored", async () => {
  const { result } = await renderHook(() => useAccountArchiving("a1", onError));
  await act(async () => result.current.archive(asset));
  await succeed();

  await act(async () => result.current.undo());
  expect(mockUpdateAsset.mutate.mock.lastCall[0]).toEqual({
    assetId: "a1",
    changes: { archived: false },
  });
  expect(mockUpdateSettings.mutate).not.toHaveBeenCalled();
  await succeed();

  expect(mockUpdateSettings.mutate.mock.calls[0][0]).toEqual({
    defaultAccountId: "a1",
  });
  expect(result.current.notice).toBeNull();
});

it("leaves the default role alone when the account was not the default", async () => {
  const { result } = await renderHook(() =>
    useAccountArchiving("other", onError),
  );
  await act(async () => result.current.archive(asset));
  await succeed();

  await act(async () => result.current.undo());
  await succeed();

  expect(mockUpdateSettings.mutate).not.toHaveBeenCalled();
});
