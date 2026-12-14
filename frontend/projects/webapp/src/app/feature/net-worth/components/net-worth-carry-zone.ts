import {
  afterNextRender,
  DestroyRef,
  Directive,
  ElementRef,
  inject,
} from '@angular/core';

/**
 * Measures where the chip of the « Pointer déplace l'argent » slide starts and how far it travels: between
 * the centres of the `.carry-from` and `.carry-to` tiles, whose height depends on the badge
 * wrapping and on the loaded font. Writes `--y0` and `--dy` on the zone.
 */
@Directive({ selector: '[pulpeCarryZone]' })
export class CarryZone {
  readonly #zone = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  readonly #destroyRef = inject(DestroyRef);

  constructor() {
    const measure = () => {
      const from = this.#zone.querySelector<HTMLElement>('.carry-from');
      const to = this.#zone.querySelector<HTMLElement>('.carry-to');
      if (!from || !to) return;
      const centre = (el: HTMLElement) => el.offsetTop + el.offsetHeight / 2;
      this.#zone.style.setProperty('--y0', `${centre(from)}px`);
      this.#zone.style.setProperty('--dy', `${centre(to) - centre(from)}px`);
    };
    afterNextRender(() => {
      measure();
      const observer = new ResizeObserver(measure);
      observer.observe(this.#zone);
      this.#destroyRef.onDestroy(() => observer.disconnect());
    });
  }
}
