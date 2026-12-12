import {
  afterEveryRender,
  Directive,
  ElementRef,
  inject,
  signal,
} from '@angular/core';

/** Keeps the tallest height the element has had, so a step that swaps its content never moves what is around it. */
@Directive({
  selector: '[pulpeStableHeight]',
  host: {
    '[style.min-height.px]': 'tallest()',
    // A rotation or a shorter window changes the room available: measure again.
    '(window:resize)': 'tallest.set(0)',
  },
})
export class StableHeightDirective {
  readonly #element = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly tallest = signal(0);

  constructor() {
    afterEveryRender(() => {
      const height = this.#element.nativeElement.offsetHeight;
      if (height > this.tallest()) this.tallest.set(height);
    });
  }
}
