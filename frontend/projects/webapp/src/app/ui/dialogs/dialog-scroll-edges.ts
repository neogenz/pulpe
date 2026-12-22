import {
  afterNextRender,
  DestroyRef,
  Directive,
  ElementRef,
  inject,
  signal,
} from '@angular/core';

/**
 * Tells which side of a dialog's content is cut off, so the stylesheet draws a
 * line there only. Sentinels rather than a scroll listener: the observer also
 * reacts when the content grows without any scrolling.
 */
@Directive({
  selector: 'mat-dialog-content[pulpeScrollEdges]',
  host: {
    '[attr.data-hidden-above]': 'hiddenAbove() ? "" : null',
    '[attr.data-hidden-below]': 'hiddenBelow() ? "" : null',
  },
})
export class DialogScrollEdges {
  readonly #host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  protected readonly hiddenAbove = signal(false);
  protected readonly hiddenBelow = signal(false);

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const top = this.#createSentinel();
      const bottom = this.#createSentinel();
      this.#host.prepend(top);
      this.#host.append(bottom);

      const observer = new IntersectionObserver(
        (entries) => {
          for (const { target, isIntersecting } of entries) {
            (target === top ? this.hiddenAbove : this.hiddenBelow).set(
              !isIntersecting,
            );
          }
        },
        // A content box ending on a fraction of a pixel never lets a zero-height
        // sentinel intersect, which would keep the bottom line at the very end.
        { root: this.#host, threshold: 0, rootMargin: '1px' },
      );
      observer.observe(top);
      observer.observe(bottom);
      destroyRef.onDestroy(() => observer.disconnect());
    });
  }

  #createSentinel(): HTMLElement {
    const sentinel = document.createElement('div');
    sentinel.setAttribute('aria-hidden', 'true');
    sentinel.setAttribute('data-scroll-sentinel', '');
    sentinel.style.height = '0';
    return sentinel;
  }
}
