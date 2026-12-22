import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { type BudgetTemplate } from 'pulpe-shared';

const LEADING_EMOJI_REGEX =
  /^\s*(\p{Extended_Pictographic}(‍\p{Extended_Pictographic})*️?)\s*/u;

@Component({
  selector: 'pulpe-template-card',
  imports: [RouterLink, MatCardModule, MatIconModule, TranslocoPipe],
  template: `
    <a
      class="pulpe-link-card-link block h-full"
      [routerLink]="['details', template().id]"
      [attr.data-testid]="'template-' + template().name"
      [attr.aria-label]="
        'template.openAriaLabel' | transloco: { name: displayName() }
      "
    >
      <mat-card
        appearance="outlined"
        class="pulpe-link-card h-full cursor-pointer"
        [class.pulpe-link-card--tinted]="template().isDefault"
      >
        <mat-card-content class="flex min-h-48 flex-col p-5!">
          <div class="flex items-start justify-between gap-3">
            <div
              class="template-card__mark flex size-11 shrink-0 items-center justify-center rounded-corner-medium bg-secondary-container text-on-secondary-container"
            >
              @if (emoji(); as leadingEmoji) {
                <span
                  class="ph-no-capture amounts-visible text-2xl"
                  aria-hidden="true"
                  >{{ leadingEmoji }}</span
                >
              } @else {
                <mat-icon aria-hidden="true">view_quilt</mat-icon>
              }
            </div>

            @if (template().isDefault) {
              <span
                class="shrink-0 rounded-full bg-primary px-2.5 py-1 text-label-small font-medium text-on-primary"
              >
                {{ 'template.defaultTag' | transloco }}
              </span>
            }
          </div>

          <div class="mt-4 min-w-0">
            <h2
              class="ph-no-capture text-title-medium font-semibold text-on-surface"
            >
              {{ displayName() }}
            </h2>
            @if (template().description) {
              <p
                class="ph-no-capture mt-1 line-clamp-2 text-body-medium text-on-surface-variant"
              >
                {{ template().description }}
              </p>
            }
          </div>

          <div
            class="mt-auto flex items-center justify-between gap-3 pt-4 text-label-large text-primary"
          >
            <span>{{ 'template.open' | transloco }}</span>
            <mat-icon aria-hidden="true" class="pulpe-link-card__arrow"
              >arrow_forward</mat-icon
            >
          </div>
        </mat-card-content>
      </mat-card>
    </a>
  `,
  styles: `
    :host {
      display: block;
      height: 100%;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TemplateCard {
  readonly template = input.required<BudgetTemplate>();

  protected readonly emoji = computed(() => {
    const match = LEADING_EMOJI_REGEX.exec(this.template().name);
    return match ? match[1] : null;
  });

  protected readonly displayName = computed(() => {
    const name = this.template().name;
    return name.replace(LEADING_EMOJI_REGEX, '').trim() || name;
  });
}
