import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';

export interface BreadcrumbItemViewModel {
  readonly label: string;
  readonly url: string;
  readonly icon?: string;
}

@Component({
  selector: 'pulpe-breadcrumb',

  imports: [RouterLink, MatIconModule, MatButtonModule],
  template: `
    @if (items().length >= 2) {
      <nav aria-label="Breadcrumb">
        <ol
          class="flex items-center list-none p-0 m-0 flex-nowrap text-sm overflow-x-auto overflow-y-hidden"
        >
          @for (item of items(); track item.url; let isLast = $last) {
            <li class="shrink-0">
              @if (!isLast) {
                <a
                  matButton
                  [routerLink]="item.url"
                  [style.--mat-button-text-label-text-color]="
                    'var(--mat-sys-primary)'
                  "
                  class="px-2 text-on-surface-variant hover:text-primary"
                >
                  @if (item.icon) {
                    <mat-icon class="!text-base mr-1 shrink-0">{{
                      item.icon
                    }}</mat-icon>
                  }
                  <span>{{ item.label }}</span>
                </a>
              } @else {
                <span
                  class="flex items-center gap-1 text-on-surface font-medium px-2"
                  aria-current="page"
                >
                  @if (item.icon) {
                    <mat-icon class="!text-base shrink-0">{{
                      item.icon
                    }}</mat-icon>
                  }
                  <span>{{ item.label }}</span>
                </span>
              }
            </li>
            @if (!isLast) {
              <li aria-hidden="true" class="shrink-0">
                <mat-icon class="!text-base text-outline align-middle"
                  >chevron_right</mat-icon
                >
              </li>
            }
          }
        </ol>
      </nav>
    }
  `,
  styles: `
    :host {
      display: block;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PulpeBreadcrumb {
  readonly items = input<BreadcrumbItemViewModel[]>([]);
}
