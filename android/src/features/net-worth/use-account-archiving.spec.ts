import { act, renderHook } from "@testing-library/react-native";
import type { Asset } from "pulpe-shared";

import { useAccountArchiving } from "./use-account-archiving";

const mockUpdateAsset = { mutate: jest.fn(), mutateAsync: jest.fn() };
const mockUpdateSettings = { mutateAsync: jest.fn() };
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
  mockUpdateAsset.mutateAsync.mockReset().mockResolvedValue(undefined);
  mockUpdateSettings.mutateAsync.mockReset().mockResolvedValue(undefined);
  onError.mockClear();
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

  expect(mockUpdateAsset.mutateAsync).toHaveBeenCalledWith({
    assetId: "a1",
    changes: { archived: false },
  });
  expect(mockUpdateSettings.mutateAsync).toHaveBeenCalledWith({
    defaultAccountId: "a1",
  });
  expect(result.current.notice).toBeNull();
});

it("still gives the role back when another archiving starts before the restore lands", async () => {
  const { result } = await renderHook(() => useAccountArchiving("a1", onError));
  await act(async () => result.current.archive(asset));
  await succeed();
  let land = () => {};
  mockUpdateAsset.mutateAsync.mockReturnValue(
    new Promise<void>((resolve) => {
      land = resolve;
    }),
  );

  await act(async () => result.current.undo());
  await act(async () => result.current.archive({ ...asset, id: "a2" }));
  expect(mockUpdateSettings.mutateAsync).not.toHaveBeenCalled();
  await act(async () => land());

  expect(mockUpdateSettings.mutateAsync).toHaveBeenCalledWith({
    defaultAccountId: "a1",
  });
});

it("reports a failed restore once, and leaves the default role alone", async () => {
  const { result } = await renderHook(() => useAccountArchiving("a1", onError));
  await act(async () => result.current.archive(asset));
  await succeed();
  mockUpdateAsset.mutateAsync.mockRejectedValue(new Error("offline"));

  await act(async () => result.current.undo());

  expect(onError).toHaveBeenCalledTimes(1);
  expect(mockUpdateSettings.mutateAsync).not.toHaveBeenCalled();
});

it("leaves the default role alone when the account was not the default", async () => {
  const { result } = await renderHook(() =>
    useAccountArchiving("other", onError),
  );
  await act(async () => result.current.archive(asset));
  await succeed();

  await act(async () => result.current.undo());

  expect(mockUpdateAsset.mutateAsync).toHaveBeenCalled();
  expect(mockUpdateSettings.mutateAsync).not.toHaveBeenCalled();
});
