import assert from "node:assert/strict";
import { describe, it, mock } from "node:test";
import { ANDROID_PLAY_STORE_URL, IOS_APP_URL } from "../lib/config";

const tracked: string[][] = [];
const posthogMock = {
  cache: false,
  exports: {
    initPostHog: async () => undefined,
    trackCTAClick: async (...args: string[]) => {
      tracked.push(args);
    },
  },
};
mock.module("../lib/posthog", posthogMock);
const { handleCtaClick } = await import("./PostHogProvider");

class FakeElement {}
Object.assign(globalThis, { Element: FakeElement });

/** Clicks a tracked App Store link and returns where tracking held the page. */
async function click(
  event: Record<string, unknown> = {},
  anchorOverrides: Record<string, string> = {},
) {
  const assigned: string[] = [];
  Object.assign(globalThis, {
    window: { location: { assign: (href: string) => assigned.push(href) } },
  });
  const anchor = {
    href: IOS_APP_URL,
    download: "",
    target: "",
    ...anchorOverrides,
  };
  const cta = {
    dataset: {
      ctaName: "commencer",
      ctaLocation: "hero",
      ctaDestination: IOS_APP_URL,
    },
    closest: () => anchor,
  };
  let prevented = false;
  tracked.length = 0;
  handleCtaClick({
    target: Object.assign(new FakeElement(), { closest: () => cta }),
    button: 0,
    preventDefault: () => {
      prevented = true;
    },
    ...event,
  } as unknown as MouseEvent);
  await new Promise(setImmediate);
  assert.deepEqual(tracked, [["commencer", "hero", IOS_APP_URL]]);
  return { prevented, assigned, href: anchor.href };
}

describe("the delegated CTA listener", () => {
  it("holds a plain left click until tracking is sent", async () => {
    const { prevented, assigned, href } = await click();
    assert.ok(prevented);
    assert.deepEqual(assigned, [href]);
    assert.match(href, /[?&]ct=landing(&|$)/);
  });

  it("holds a Play Store click too, without the App Store campaign", async () => {
    const { prevented, assigned } = await click(
      {},
      { href: ANDROID_PLAY_STORE_URL },
    );
    assert.ok(prevented);
    assert.deepEqual(assigned, [ANDROID_PLAY_STORE_URL]);
  });

  it("leaves new tabs and downloads to the browser", async () => {
    for (const [event, anchor] of [
      [{ button: 1 }, {}],
      [{ metaKey: true }, {}],
      [{ ctrlKey: true }, {}],
      [{ shiftKey: true }, {}],
      [{ altKey: true }, {}],
      [{ defaultPrevented: true }, {}],
      [{}, { target: "_blank" }],
      [{}, { download: "file" }],
    ] as const) {
      const { prevented, assigned } = await click(event, anchor);
      assert.ok(!prevented, JSON.stringify([event, anchor]));
      assert.deepEqual(assigned, []);
    }
  });
});
