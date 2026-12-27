import { mock } from "node:test";
import React, { type ReactElement } from "react";
import { prerender } from "react-dom/static";

// Under tsx, next/image yields its module object instead of the component, and
// next/font/google only exists inside a Next.js build. A test must load what it
// renders with `await import()`: a static import resolves before these mocks.
const nextImageMock = {
  cache: false,
  exports: {
    default: ({ src, alt }: Record<string, unknown>) =>
      React.createElement("img", { src, alt }),
  },
};
mock.module("next/image", nextImageMock);
const nextFontMock = {
  cache: false,
  exports: { Poppins: () => ({ variable: "font-poppins" }) },
};
mock.module("next/font/google", nextFontMock);

/** Pages load their dictionary while rendering, which only `prerender` awaits. */
export async function renderPage(element: ReactElement): Promise<string> {
  const { prelude } = await prerender(element);
  return new Response(prelude).text();
}
