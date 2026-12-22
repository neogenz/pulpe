import { act, renderHook } from "@testing-library/react-native";
import type { Asset } from "pulpe-shared";

import { ArchivedAccountProvider } from "./archived-account-context";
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

const renderArchiving = (defaultAccountId: string | null) =>
  renderHook(() => useAccountArchiving(defaultAccountId, onError), {
    wrapper: ArchivedAccountProvider,
  });

/** Holds the next asset write until the returned function lands it. */
function holdNextWrite() {
  let land = () => {};
  mockUpdateAsset.mutateAsync.mockReturnValueOnce(
    new Promise<void>((resolve) => {
      land = resolve;
    }),
  );
  return () => land();
}

beforeEach(() => {
  mockUpdateAsset.mutate.mockClear();
  mockUpdateAsset.mutateAsync.mockReset().mockResolvedValue(undefined);
  mockUpdateSettings.mutateAsync.mockReset().mockResolvedValue(undefined);
  onError.mockClear();
});

it("archives, then names the archived account in the notice", async () => {
  const { result } = await renderArchiving(null);

  const land = holdNextWrite();

  await act(async () => result.current.archive(asset));
  expect(result.current.notice).toBeNull();
  await act(async () => land());

  expect(mockUpdateAsset.mutateAsync).toHaveBeenCalledWith(
    { assetId: "a1", changes: { archived: true } },
    expect.anything(),
  );
  expect(result.current.notice).toBe(asset);
});

it("reports a failed archiving once, and shows no notice", async () => {
  const { result } = await renderArchiving(null);
  mockUpdateAsset.mutateAsync.mockRejectedValueOnce(new Error("offline"));

  await act(async () => result.current.archive(asset));

  expect(onError).toHaveBeenCalledTimes(1);
  expect(result.current.notice).toBeNull();
});

it("gives the default role back when the archived default account is restored", async () => {
  const { result } = await renderArchiving("a1");
  await act(async () => result.current.archive(asset));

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

it("keeps the account's name on the notice while it fades out", async () => {
  const { result } = await renderArchiving(null);
  await act(async () => result.current.archive(asset));

  await act(async () => result.current.dismissNotice());

  expect(result.current.notice).toBeNull();
  expect(result.current.noticeName).toBe("Compte courant");
});

it("still gives the role back when another archiving starts before the restore lands", async () => {
  const { result } = await renderArchiving("a1");
  await act(async () => result.current.archive(asset));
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
  const { result } = await renderArchiving("a1");
  await act(async () => result.current.archive(asset));
  mockUpdateAsset.mutateAsync.mockRejectedValue(new Error("offline"));

  await act(async () => result.current.undo());

  expect(onError).toHaveBeenCalledTimes(1);
  expect(mockUpdateSettings.mutateAsync).not.toHaveBeenCalled();
});

it("leaves the default role alone when the account was not the default", async () => {
  const { result } = await renderArchiving("other");
  await act(async () => result.current.archive(asset));

  await act(async () => result.current.undo());

  expect(mockUpdateAsset.mutateAsync).toHaveBeenCalled();
  expect(mockUpdateSettings.mutateAsync).not.toHaveBeenCalled();
});
