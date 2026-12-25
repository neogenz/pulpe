import { render } from "@testing-library/react-native";

import { EntryForest } from "./entry-zone";

let mockGate = "ok";
jest.mock("@/core/system/system-store", () => ({
  useSystemStore: (select: (state: { gate: string }) => unknown) =>
    select({ gate: mockGate }),
}));
const mockBar = jest.fn((_props: { style: string }) => null);
jest.mock("expo-status-bar", () => ({
  StatusBar: (props: { style: string }) => mockBar(props),
}));

beforeEach(() => {
  mockBar.mockClear();
  mockGate = "ok";
});

it("asks for light icons on the forest", async () => {
  await render(<EntryForest />);

  expect(mockBar).toHaveBeenCalledWith({ style: "light" });
});

// Maintenance and the forced update cover it with paper, whoever mounts last.
it("leaves the icons to a system screen that covers it", async () => {
  mockGate = "maintenance";
  await render(<EntryForest />);

  expect(mockBar).not.toHaveBeenCalled();
});
