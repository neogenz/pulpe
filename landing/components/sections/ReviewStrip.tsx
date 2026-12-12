"use client";

import { useRef, type ReactNode } from "react";
import { ArrowRight } from "lucide-react";

export function ReviewStrip({
  hint,
  children,
}: {
  hint: string;
  children: ReactNode;
}) {
  const strip = useRef<HTMLDivElement>(null);

  function showNext() {
    const row = strip.current!;
    const first = row.children[0] as HTMLElement;
    const second = row.children[1] as HTMLElement;
    const end = row.scrollLeft + row.clientWidth >= row.scrollWidth - 1;
    row.scrollTo({
      left: end ? 0 : row.scrollLeft + second.offsetLeft - first.offsetLeft,
    });
  }

  return (
    <>
      <div
        ref={strip}
        tabIndex={0}
        role="group"
        aria-labelledby="reviews-title"
        className="grid snap-x snap-mandatory auto-cols-[84%] grid-flow-col gap-4 overflow-x-auto overscroll-x-contain scroll-px-4 px-4 pb-6 pt-1 motion-safe:scroll-smooth [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:auto-cols-[46%] md:scroll-px-6 md:px-6 lg:grid-flow-row lg:grid-cols-3 lg:gap-6 lg:overflow-visible lg:p-0"
      >
        {children}
      </div>
      <button
        type="button"
        onClick={showNext}
        className="mx-auto -mt-4 flex min-h-11 cursor-pointer items-center gap-2 rounded-full px-3 text-sm text-text-secondary hover:text-primary lg:hidden"
      >
        {hint}
        <ArrowRight className="size-4" aria-hidden="true" />
      </button>
    </>
  );
}
