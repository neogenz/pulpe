import {
  ChangeDetectionStrategy,
  Component,
  provideZonelessChangeDetection,
  signal,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { StableHeightDirective } from './stable-height.directive';

@Component({
  imports: [StableHeightDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div pulpeStableHeight data-testid="box">
      <div [style.height.px]="content()"></div>
    </div>
  `,
})
class HostComponent {
  readonly content = signal(300);
}

describe('StableHeightDirective', () => {
  it('holds the tallest height once the content gets shorter', async () => {
    TestBed.configureTestingModule({
      imports: [HostComponent],
      providers: [provideZonelessChangeDetection()],
    });
    const fixture = TestBed.createComponent(HostComponent);
    const box = fixture.nativeElement.querySelector(
      '[data-testid="box"]',
    ) as HTMLElement;
    // The test DOM does no layout: the box's height is read from its content.
    Object.defineProperty(box, 'offsetHeight', {
      get: () =>
        Math.max(
          fixture.componentInstance.content(),
          Number.parseInt(box.style.minHeight || '0', 10),
        ),
    });

    await fixture.whenStable();
    expect(box.style.minHeight).toBe('300px');

    fixture.componentInstance.content.set(200);
    await fixture.whenStable();
    expect(box.style.minHeight).toBe('300px');

    fixture.componentInstance.content.set(400);
    await fixture.whenStable();
    expect(box.style.minHeight).toBe('400px');
  });

  it('measures again when the window is resized', async () => {
    TestBed.configureTestingModule({
      imports: [HostComponent],
      providers: [provideZonelessChangeDetection()],
    });
    const fixture = TestBed.createComponent(HostComponent);
    const box = fixture.nativeElement.querySelector(
      '[data-testid="box"]',
    ) as HTMLElement;
    Object.defineProperty(box, 'offsetHeight', {
      get: () =>
        Math.max(
          fixture.componentInstance.content(),
          Number.parseInt(box.style.minHeight || '0', 10),
        ),
    });

    await fixture.whenStable();
    fixture.componentInstance.content.set(200);
    window.dispatchEvent(new Event('resize'));
    await fixture.whenStable();
    expect(box.style.minHeight).toBe('200px');
  });
});
