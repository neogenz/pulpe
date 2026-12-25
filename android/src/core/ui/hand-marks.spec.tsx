import { act, fireEvent, render } from "@testing-library/react-native";
import { AccessibilityInfo, StyleSheet } from "react-native";

import { HandNote, HandRing, HandTick } from "./hand-marks";

const mockPathProps: {
  end: number;
  strokeWidth: number;
  path?: { svg: string };
}[] = [];

jest.mock("@shopify/react-native-skia", () => {
  const { createElement } = jest.requireActual("react");
  const { View } = jest.requireActual("react-native");
  return {
    __esModule: true,
    Canvas: ({ children }: { children: unknown }) =>
      createElement(View, null, children),
    Group: ({ children }: { children: unknown }) =>
      createElement(View, null, children),
    Path: (props: {
      end: number;
      strokeWidth: number;
      path?: { svg: string };
    }) => {
      mockPathProps.push(props);
      return null;
    },
    Skia: { Path: { MakeFromSVGString: (svg: string) => ({ svg }) } },
  };
});

const lastEnd = () => mockPathProps.at(-1)?.end;

beforeEach(() => {
  mockPathProps.length = 0;
  jest.useFakeTimers();
  jest
    .spyOn(AccessibilityInfo, "isReduceMotionEnabled")
    .mockResolvedValue(false);
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

it("is hidden from TalkBack, which reads the checkbox around it", async () => {
  const view = await render(<HandTick />);

  expect(
    view.getByTestId("hand-tick", { includeHiddenElements: true }),
  ).toHaveProp("importantForAccessibility", "no-hide-descendants");
});

it("follows the size it is given and keeps the pen at 2dp", async () => {
  await render(<HandTick size={48} />);

  expect(mockPathProps.at(-1)?.strokeWidth).toBeCloseTo(2 / (48 / 24));
});

it("shows a tick that was already there drawn in full, with no tracing", async () => {
  await render(<HandTick />);

  expect(lastEnd()).toBe(1);
});

it("traces a tick that appears, from nothing to the whole stroke", async () => {
  await render(<HandTick isTraced />);
  expect(lastEnd()).toBe(0);

  await act(async () => {
    await jest.advanceTimersByTimeAsync(1000);
  });

  expect(lastEnd()).toBe(1);
});

it("draws the stroke a little further at each frame, never backwards", async () => {
  await render(<HandTick isTraced />);
  const seen: number[] = [];

  for (let frame = 0; frame < 30; frame += 1) {
    await act(async () => {
      await jest.advanceTimersByTimeAsync(16);
    });
    seen.push(lastEnd() ?? 0);
  }

  expect(seen.some((end) => end > 0 && end < 1)).toBe(true);
  expect(seen).toEqual([...seen].sort((a, b) => a - b));
  expect(seen.at(-1)).toBe(1);
});

it("draws it at once when the system's animations are off", async () => {
  jest
    .spyOn(AccessibilityInfo, "isReduceMotionEnabled")
    .mockResolvedValue(true);
  await render(<HandTick isTraced />);

  await act(async () => {
    await jest.advanceTimersByTimeAsync(0);
  });

  expect(lastEnd()).toBe(1);
});

describe("HandNote", () => {
  it("leans three degrees and is read by TalkBack", async () => {
    const view = await render(<HandNote>pour 21 jours</HandNote>);

    const note = view.getByText("pour 21 jours");
    expect(StyleSheet.flatten(note.props.style).transform).toEqual([
      { rotate: "-3deg" },
    ]);
    expect(view.queryByTestId("hand-note-arrow")).toBeNull();
  });

  it("draws its arrow only when asked, hidden from TalkBack", async () => {
    const view = await render(<HandNote hasArrow>dans 22 jours</HandNote>);

    expect(
      view.getByTestId("hand-note-arrow", { includeHiddenElements: true }).props
        .accessibilityElementsHidden,
    ).toBe(true);
  });
});

describe("HandRing", () => {
  it("draws nothing until it knows the size of the cell it circles", async () => {
    const view = await render(<HandRing />);

    expect(mockPathProps).toHaveLength(0);
    expect(
      view.getByTestId("hand-ring", { includeHiddenElements: true }),
    ).toHaveProp("importantForAccessibility", "no-hide-descendants");
  });

  it("stretches the board's ring to the box it is laid on", async () => {
    const view = await render(<HandRing />);

    await fireEvent(
      view.getByTestId("hand-ring", { includeHiddenElements: true }),
      "layout",
      { nativeEvent: { layout: { width: 200, height: 140 } } },
    );

    // The board's first point is (14, 12) in a 100 x 70 box.
    expect(mockPathProps.at(-1)?.path?.svg.startsWith("M28.00 24.00 ")).toBe(
      true,
    );
    expect(mockPathProps.at(-1)?.strokeWidth).toBe(2.2);
  });
});
