import { act, renderHook } from "@testing-library/react-native";

import { createSeenOnce } from "./seen-once";

jest.mock("react-native-mmkv", () => {
  const storage = new Map<string, boolean>();
  return {
    createMMKV: () => ({
      getBoolean: (key: string) => storage.get(key),
      set: (key: string, value: boolean) => storage.set(key, value),
    }),
  };
});

describe("createSeenOnce", () => {
  const { hasSeen, markSeen, useHasSeen } = createSeenOnce("guides", "seen");

  it("is unseen until marked, then tells every mounted reader at once", async () => {
    expect(hasSeen()).toBe(false);
    const first = await renderHook(() => useHasSeen());
    const second = await renderHook(() => useHasSeen());
    expect([first.result.current, second.result.current]).toEqual([
      false,
      false,
    ]);

    await act(() => markSeen());

    expect(hasSeen()).toBe(true);
    expect([first.result.current, second.result.current]).toEqual([true, true]);
  });
});
