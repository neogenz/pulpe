import { Component, computed, input } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';

/** A character no translation, amount or name can hold. */
const EDGE = '\u0000';

/**
 * A translated sentence that stays readable while its values are masked, in
 * whatever order the language puts them.
 */
@Component({
  selector: 'pulpe-masked-text',
  imports: [TranslocoPipe],
  // Each value comes between two edges, so the odd parts are the values.
  template: `
    @for (
      part of (key() | transloco: edgedValues()).split(EDGE);
      track $index
    ) {
      @if ($odd) {
        <span class="ph-no-capture">{{ part }}</span>
      } @else {
        <ng-container>{{ part }}</ng-container>
      }
    }
  `,
})
export class MaskedText {
  readonly key = input.required<string>();
  readonly values = input.required<Readonly<Record<string, string>>>();

  protected readonly EDGE = EDGE;
  protected readonly edgedValues = computed(() =>
    Object.fromEntries(
      Object.entries(this.values()).map(([name, value]) => [
        name,
        EDGE + value + EDGE,
      ]),
    ),
  );
}
