import { NgTemplateOutlet } from '@angular/common';
import {
  afterNextRender,
  afterRenderEffect,
  Component,
  computed,
  contentChild,
  type ElementRef,
  input,
  model,
  output,
  signal,
  type TemplateRef,
  viewChild,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { TranslocoPipe } from '@jsverse/transloco';

/**
 * The frame shared by the step-by-step guides: skip, animated scene, title and sentence,
 * Retour, step dots, main button. The guide supplies three `ng-template`s (`#scene`, `#title`,
 * `#body`, each given the step index) and owns the step; the frame owns navigation and replay.
 */
@Component({
  selector: 'pulpe-step-guide',
  imports: [NgTemplateOutlet, MatButtonModule, MatIconModule, TranslocoPipe],
  template: `
    <!-- Rejouer sits above the drawing, not on it: on a short phone the drawing fills its frame, so a corner button would cover it. -->
    <div class="top">
      @if (replayShown()) {
        <button
          matIconButton
          class="replay"
          (click)="replay()"
          [attr.aria-label]="'common.replayAnimation' | transloco"
          [attr.data-testid]="testIdPrefix() + '-replay'"
        >
          <mat-icon>replay</mat-icon>
        </button>
      }
      @if (skipLabel(); as label) {
        <button
          matButton
          (click)="skipped.emit()"
          [attr.data-testid]="testIdPrefix() + '-skip'"
        >
          {{ label }}
        </button>
      }
    </div>

    <div class="scene-wrap">
      <div
        #scene
        class="scene"
        aria-hidden="true"
        [attr.data-testid]="testIdPrefix() + '-scene'"
      >
        <div class="scene-content">
          <!-- One key per step and per replay: the scene's DOM is rebuilt, so its CSS animations play again. -->
          <!-- Tracked by a property: with identity tracking Angular warns (NG0956) on every rebuild. -->
          @for (scene of [{ key: sceneKey() }]; track scene.key) {
            <ng-container
              [ngTemplateOutlet]="sceneTemplate()"
              [ngTemplateOutletContext]="{ $implicit: step() }"
            />
          }
        </div>
      </div>
    </div>

    <div class="texts">
      <div
        class="text"
        aria-live="polite"
        [attr.data-testid]="testIdPrefix() + '-live'"
      >
        @if (description(); as text) {
          <p class="sr-only">{{ text }}</p>
        }
        <h2
          #title
          class="title"
          tabindex="-1"
          [id]="testIdPrefix() + '-title'"
          [attr.aria-describedby]="testIdPrefix() + '-sentence'"
          [attr.data-testid]="testIdPrefix() + '-title'"
        >
          <ng-container
            [ngTemplateOutlet]="titleTemplate()"
            [ngTemplateOutletContext]="{ $implicit: step() }"
          />
        </h2>
        <p class="sentence" [id]="testIdPrefix() + '-sentence'">
          <ng-container
            [ngTemplateOutlet]="bodyTemplate()"
            [ngTemplateOutletContext]="{ $implicit: step() }"
          />
        </p>
      </div>
      <!-- Every step's text, invisible in the same cell: the text keeps the longest one's height in any language and width, so the drawing above keeps one size. -->
      @for (index of indexes(); track index) {
        <div class="text text-sizer" aria-hidden="true">
          <p class="title">
            <ng-container
              [ngTemplateOutlet]="titleTemplate()"
              [ngTemplateOutletContext]="{ $implicit: index }"
            />
          </p>
          <p class="sentence">
            <ng-container
              [ngTemplateOutlet]="bodyTemplate()"
              [ngTemplateOutletContext]="{ $implicit: index }"
            />
          </p>
        </div>
      }
    </div>

    <div class="bottom">
      @if (step() > 0) {
        <button
          matButton
          class="back"
          (click)="back()"
          [attr.data-testid]="testIdPrefix() + '-back'"
        >
          <mat-icon>arrow_back</mat-icon>
          {{ 'common.back' | transloco }}
        </button>
      }
      <div
        class="step-dots"
        role="img"
        [attr.aria-label]="
          'common.stepOf' | transloco: { step: step() + 1, total: count() }
        "
        [attr.data-testid]="testIdPrefix() + '-dots'"
      >
        @for (index of indexes(); track index) {
          <span
            class="step-dot"
            [class.step-dot-current]="index === step()"
          ></span>
        }
      </div>
      <button
        matButton="filled"
        class="primary"
        [attr.cdkFocusInitial]="focusPrimary() ? '' : null"
        (click)="onPrimary()"
        [attr.data-testid]="testIdPrefix() + '-primary'"
      >
        {{ isLast() ? doneLabel() : ('common.next' | transloco) }}
      </button>
    </div>
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      min-height: 0;
      padding: 0.5rem 1.75rem 1.5rem;
      /* One step of the choreography: delays are written as --i multiples of it. */
      --beat: var(--pulpe-motion-slow);
    }
    :host-context(.full-screen-dialog) {
      height: 100%;
      box-sizing: border-box;
      padding: max(0.5rem, env(safe-area-inset-top)) 1.25rem
        max(1.25rem, env(safe-area-inset-bottom));
      .text {
        min-height: 0;
      }
      .scene-wrap {
        flex: 1 1 0;
        max-height: 26rem;
        min-height: 10rem;
      }
      .bottom {
        display: flex;
        flex-wrap: wrap;
        margin-top: auto;
        padding-top: 1.5rem;
        gap: 1rem;
      }
      .step-dots {
        order: -1;
        width: 100%;
        justify-content: center;
      }
      .back {
        margin-left: 0;
      }
      .primary {
        flex: 1;
        /* Beside Retour a long label wraps: the button grows with it instead of letting the text spill out. */
        white-space: normal;
        height: auto;
        --mat-button-filled-container-height: auto;
        min-height: 2.5rem;
        padding-block: 0.5rem;
      }
    }
    .top {
      display: flex;
      justify-content: flex-end;
      min-height: 2.75rem;
      margin-right: -0.5rem;
    }
    .scene-wrap {
      display: flex;
      flex-direction: column;
      flex: 0 1 22rem;
      min-height: 12rem;
    }
    /* On a short screen the drawing gives up its height first, so the button below stays in view. */
    .scene {
      display: flex;
      flex-direction: column;
      justify-content: center;
      flex: 1 1 0;
      min-height: 0;
      /* Lets the drawing inside read the scene's height as 100cqh. */
      container-type: size;
      margin-top: 0.5rem;
      padding: 1.25rem;
      border: 1px solid var(--step-guide-scene-border, transparent);
      border-radius: var(--pulpe-surface-radius-card);
      background: var(
        --step-guide-scene-background,
        var(--mat-sys-surface-container)
      );
    }
    /* 19.5rem is the tallest drawing at full size; tan(atan2(a, b)) gives a / b as a plain number, which calc() cannot do with two lengths. */
    .scene-content {
      zoom: min(1, tan(atan2(100cqh, 19.5rem)));
    }
    .replay {
      color: var(--mat-sys-on-surface-variant);
    }
    .texts {
      display: grid;
    }
    .texts > * {
      grid-area: 1 / 1;
    }
    .text-sizer {
      visibility: hidden;
    }
    /* A floor, so the desktop dialog keeps its height in languages whose texts are all shorter (en, it). */
    .text {
      min-height: 9rem;
    }
    .title:focus {
      outline: none;
    }
    .title {
      margin: 1.5rem 0 0.5rem;
      font: var(--mat-sys-headline-small);
      font-weight: 700;
      text-wrap: balance;
    }
    .sentence {
      margin: 0;
      font: var(--mat-sys-body-large);
      color: var(--mat-sys-on-surface-variant);
      text-wrap: pretty;
    }
    .bottom {
      display: grid;
      /* A long main button (« Ajouter mon premier compte ») widens its column instead of covering the dots. */
      grid-template-columns: minmax(max-content, 1fr) auto minmax(
          max-content,
          1fr
        );
      align-items: center;
      gap: 1rem;
      margin-top: 1.5rem;
    }
    .back {
      grid-column: 1;
      justify-self: start;
      margin-left: -0.75rem;
    }
    .step-dots {
      grid-column: 2;
      display: flex;
      gap: 0.375rem;
    }
    .primary {
      grid-column: 3;
      justify-self: end;
      white-space: nowrap;
    }
    .step-dot {
      width: 0.5rem;
      height: 0.5rem;
      border-radius: var(--mat-sys-corner-full);
      background: var(--mat-sys-outline-variant);
      transition: width var(--pulpe-motion-fast) var(--pulpe-ease-emphasized);
    }
    .step-dot-current {
      width: 1.375rem;
      background: var(--mat-sys-primary);
    }
    @media (prefers-reduced-motion: reduce) {
      .step-dot {
        transition: none;
      }
    }
  `,
})
export class StepGuide {
  readonly step = model.required<number>();
  readonly count = input.required<number>();
  /** Main button of the last step; « Suivant » before it. */
  readonly doneLabel = input.required<string>();
  readonly skipLabel = input<string | null>(null);
  /** Screen-reader sentence for the current drawing, which is hidden from them. */
  readonly description = input<string | null>(null);
  /** Prefix of every `data-testid` and of the title id (`<prefix>-title`). */
  readonly testIdPrefix = input('step-guide');
  readonly focusTitle = input(false);
  readonly focusPrimary = input(false);
  readonly completed = output<void>();
  readonly skipped = output<void>();

  protected readonly sceneTemplate =
    contentChild.required<TemplateRef<unknown>>('scene');
  protected readonly titleTemplate =
    contentChild.required<TemplateRef<unknown>>('title');
  protected readonly bodyTemplate =
    contentChild.required<TemplateRef<unknown>>('body');

  private readonly sceneElement =
    viewChild.required<ElementRef<HTMLElement>>('scene');
  private readonly titleElement =
    viewChild.required<ElementRef<HTMLElement>>('title');
  readonly #run = signal(0);
  #token = 0;

  protected readonly indexes = computed(() =>
    Array.from({ length: this.count() }, (_, index) => index),
  );
  protected readonly isLast = computed(() => this.step() === this.count() - 1);
  protected readonly sceneKey = computed(() => `${this.step()}-${this.#run()}`);
  protected readonly replayShown = signal(false);

  constructor() {
    afterNextRender(() => {
      if (this.focusTitle()) this.titleElement().nativeElement.focus();
    });
    afterRenderEffect(() => {
      this.sceneKey();
      const token = ++this.#token;
      this.replayShown.set(false);
      if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
        return;
      }
      // An endless animation (a blinking caret) never finishes: it must not hold the button back.
      const animations = (
        this.sceneElement().nativeElement.getAnimations?.({ subtree: true }) ??
        []
      ).filter((a) => a.effect?.getComputedTiming().iterations !== Infinity);
      // A replay cancels the animations still running: their promises reject.
      Promise.all(animations.map((a) => a.finished)).then(
        () => {
          if (token === this.#token) this.replayShown.set(true);
        },
        () => undefined,
      );
    });
  }

  // The focused button leaves the page (Rejouer hides while the scene replays, Retour on step 1): the title keeps the focus.
  protected replay(): void {
    this.#run.update((run) => run + 1);
    this.titleElement().nativeElement.focus();
  }

  protected back(): void {
    this.step.update((step) => step - 1);
    if (this.step() === 0) this.titleElement().nativeElement.focus();
  }

  protected onPrimary(): void {
    if (this.isLast()) this.completed.emit();
    else this.step.update((step) => step + 1);
  }
}
