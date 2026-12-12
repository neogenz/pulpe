import { afterNextRender, Directive, signal } from '@angular/core';

/**
 * Mutes row enter animations (animate.enter) while a list first appears, so
 * opening a page does not replay a cascade of rises. Rows added later animate.
 * Used as a host directive, or on the list element itself when the list is only
 * rendered once its data has loaded.
 */
@Directive({
  selector: '[pulpeListSettle]',
  host: { '[class.pulpe-list-settling]': 'settling()' },
})
export class ListSettleDirective {
  protected readonly settling = signal(true);

  constructor() {
    // Angular adds the enter class after the first render and the browser reads
    // it on the next frame: lift the mute only once that frame has passed.
    afterNextRender(() => setTimeout(() => this.settling.set(false), 100));
  }
}
