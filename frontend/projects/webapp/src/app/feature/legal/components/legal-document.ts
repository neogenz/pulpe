import { Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { ROUTES } from '@core/routing';

/**
 * A paragraph or a list item, in reading order. Plain text is a bare string;
 * every value but `name` is a translation key.
 */
type LegalLine =
  | string
  | {
      before?: string;
      name?: string;
      strong?: string;
      mail?: boolean;
      github?: string;
      after?: string;
    };

interface LegalBlock {
  h3?: string;
  p?: LegalLine;
  ul?: LegalLine[];
  /** Where the keys of the list are, inside the section. */
  under?: string;
  /** Spacing, when it is not the usual one. */
  class?: string;
}

export interface LegalSection {
  key: string;
  id?: string;
  blocks: LegalBlock[];
}

@Component({
  selector: 'pulpe-legal-line',
  imports: [TranslocoPipe],
  host: { class: 'contents' },
  template: `
    @let text = parts();
    @let after = text.after ? (prefix() + text.after | transloco) : '';
    @if (text.before) {
      {{ prefix() + text.before | transloco }}
    }
    @if (text.name) {
      <strong>{{ text.name }}</strong> {{ after }}
    } @else if (text.strong) {
      <strong>{{ prefix() + text.strong | transloco }}</strong> {{ after }}
    } @else if (text.mail) {
      <a href="mailto:maxime.desogus@gmail.com" class="text-primary"
        >maxime.desogus@gmail.com</a
      >{{ after }}
    } @else if (text.github) {
      <a
        href="https://github.com/neogenz/pulpe"
        class="text-primary"
        target="_blank"
        rel="noopener noreferrer"
        >{{ prefix() + text.github | transloco }}</a
      >
    }
  `,
})
class LegalLineText {
  readonly line = input.required<LegalLine>();
  readonly prefix = input.required<string>();

  protected readonly parts = computed(() => {
    const line = this.line();
    return typeof line === 'string' ? { before: line } : line;
  });
}

@Component({
  selector: 'pulpe-legal-document',
  imports: [LegalLineText, RouterLink, TranslocoPipe],
  template: `
    <div class="max-w-4xl mx-auto p-4 md:p-8">
      <article class="prose prose-lg max-w-none">
        <h1 class="text-display-small font-bold mb-8">
          {{ titleKey() | transloco }}
        </h1>

        <p class="text-body-large text-on-surface-variant mb-6">
          {{ 'legal.lastUpdated' | transloco: { date: updatedOnLabel() } }}
        </p>

        @for (section of sections(); track section.key) {
          @let prefix = textKey()(section.key + '.');
          <section class="mb-8" [attr.id]="section.id">
            <h2 class="text-headline-medium mb-4">
              {{ prefix + 'title' | transloco }}
            </h2>
            @for (block of section.blocks; track $index) {
              @if (block.h3) {
                <h3 class="text-title-large mb-2 mt-4">
                  {{ prefix + block.h3 | transloco }}
                </h3>
              } @else if (block.p) {
                <p
                  [class]="
                    'text-body-large ' + (block.class ?? ($first ? '' : 'mt-4'))
                  "
                >
                  <pulpe-legal-line [line]="block.p" [prefix]="prefix" />
                </p>
              } @else {
                <ul
                  [class]="
                    'list-disc pl-6 text-body-large ' + (block.class ?? '')
                  "
                >
                  @for (line of block.ul; track $index) {
                    <li>
                      <pulpe-legal-line
                        [line]="line"
                        [prefix]="
                          block.under ? prefix + block.under + '.' : prefix
                        "
                      />
                    </li>
                  }
                </ul>
              }
            }
          </section>
        }

        <div class="mt-12 pt-8 border-t border-outline-variant">
          <p class="text-body-medium text-on-surface-variant text-center">
            {{ footerKey() | transloco }}
            <a
              [routerLink]="['/', ROUTES.LEGAL, otherRoute()]"
              class="text-primary"
              >{{ otherLabelKey() | transloco }}</a
            >.
          </p>
        </div>
      </article>
    </div>
  `,
  styles: `
    :host {
      display: block;
      height: 100dvh;
      overflow-y: auto;
    }
  `,
})
export class LegalDocument {
  readonly #transloco = inject(TranslocoService);

  readonly titleKey = input.required<string>();
  /** ISO date of the last change of the text. */
  readonly updatedOn = input.required<string>();
  readonly textKey = input.required<(path: string) => string>();
  readonly sections = input.required<LegalSection[]>();
  readonly footerKey = input.required<string>();
  readonly otherLabelKey = input.required<string>();
  readonly otherRoute = input.required<string>();

  protected readonly ROUTES = ROUTES;
  protected readonly updatedOnLabel = computed(() =>
    new Intl.DateTimeFormat(this.#transloco.getActiveLang(), {
      dateStyle: 'long',
      timeZone: 'UTC',
    }).format(new Date(this.updatedOn())),
  );
}
