import {
  act,
  fireEvent,
  render,
  renderHook,
} from "@testing-library/react-native";
import type { LayoutChangeEvent, ScrollView } from "react-native";
import { AppState, TextInput, View } from "react-native";

import {
  FieldBlock,
  RevealContext,
  SheetShownContext,
  useFieldAutoFocus,
  useRevealScroll,
} from "./keyboard-scroll";

/** A block 100 high standing at 400. */
const block = {
  measureLayout: (
    _content: unknown,
    onSuccess: (x: number, y: number, width: number, height: number) => void,
  ) => onSuccess(0, 400, 300, 100),
} as unknown as View;

async function drawScroll() {
  const scrollTo = jest.fn();
  const hook = await renderHook(
    ({ keyboard }: { keyboard: number }) => useRevealScroll(keyboard),
    { initialProps: { keyboard: 300 } },
  );
  const { scrollRef, scrollProps } = hook.result.current;
  scrollRef.current = { scrollTo } as unknown as ScrollView;
  scrollProps.innerViewRef.current = {} as View;
  const resize = (height: number) =>
    act(async () =>
      hook.result.current.scrollProps.onLayout({
        nativeEvent: { layout: { x: 0, y: 0, width: 300, height } },
      } as LayoutChangeEvent),
    );
  return { ...hook, scrollTo, resize };
}

describe("useRevealScroll", () => {
  it("brings the whole block back in sight when the keyboard shortens the scroll", async () => {
    const { result, scrollTo, resize } = await drawScroll();
    await resize(700);
    await act(() => result.current.setRevealed(block));
    expect(scrollTo).not.toHaveBeenCalled();

    await resize(200);

    expect(scrollTo).toHaveBeenLastCalledWith({ y: 300 });
  });

  it("leaves the scroll alone while the keyboard is down, then finds the block again", async () => {
    const { result, rerender, scrollTo, resize } = await drawScroll();
    await resize(700);
    await act(() => result.current.setRevealed(block));

    await rerender({ keyboard: 0 });
    await resize(200);

    expect(scrollTo).not.toHaveBeenCalled();

    await rerender({ keyboard: 300 });
    await resize(200);

    expect(scrollTo).toHaveBeenLastCalledWith({ y: 300 });
  });

  it("lets go of the block when a field outside any block takes the focus", async () => {
    const { result, scrollTo, resize } = await drawScroll();
    await resize(700);
    await act(() => result.current.setRevealed(block));

    await act(() => result.current.scrollProps.onFocus());
    await resize(200);

    expect(scrollTo).not.toHaveBeenCalled();
  });
});

it("holds the innermost block, not the one around it", async () => {
  const reveal = jest.fn();
  const stopPropagation = jest.fn();
  const view = await render(
    <RevealContext.Provider value={reveal}>
      <FieldBlock testID="inner">
        <TextInput />
      </FieldBlock>
    </RevealContext.Provider>,
  );

  await fireEvent(view.getByTestId("inner"), "focus", { stopPropagation });

  expect(reveal).toHaveBeenCalledTimes(1);
  expect(reveal.mock.calls[0][0]).not.toBeNull();
  expect(stopPropagation).toHaveBeenCalledTimes(1);
});

function Field() {
  const focused = useFieldAutoFocus<TextInput>(true);
  return <TextInput testID="field" {...focused} />;
}

describe("useFieldAutoFocus", () => {
  it("leaves the focus to the native field on a page", async () => {
    const view = await render(<Field />);

    expect(view.getByTestId("field").props.autoFocus).toBe(true);
  });

  describe("in a sheet", () => {
    let announceBlur: () => void;
    const focus = jest.fn();
    const sheet = (isShown: boolean) => (
      <SheetShownContext.Provider value={isShown}>
        <Field />
      </SheetShownContext.Provider>
    );

    beforeEach(() => {
      jest.useFakeTimers();
      focus.mockClear();
      jest
        .spyOn(TextInput.prototype as unknown as { focus: () => void }, "focus")
        .mockImplementation(focus);
      jest
        .spyOn(AppState, "addEventListener")
        .mockImplementation((_event, handler) => {
          announceBlur = handler as () => void;
          return { remove: jest.fn() };
        });
    });

    afterEach(() => {
      jest.useRealTimers();
      jest.restoreAllMocks();
    });

    it("waits for the sheet's window to take the focus, or no keyboard opens", async () => {
      const view = await render(sheet(false));
      expect(view.getByTestId("field").props.autoFocus).toBe(false);

      await view.rerender(sheet(true));
      expect(focus).not.toHaveBeenCalled();

      await act(async () => announceBlur());
      expect(focus).toHaveBeenCalledTimes(1);
    });

    it("still takes the focus over another sheet, where nothing is announced", async () => {
      const view = await render(sheet(false));
      await view.rerender(sheet(true));

      await act(async () => jest.advanceTimersByTime(400));

      expect(focus).toHaveBeenCalledTimes(1);
    });
  });
});
