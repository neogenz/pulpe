import { Component, provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatDialogModule } from '@angular/material/dialog';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DialogScrollEdges } from './dialog-scroll-edges';

@Component({
  imports: [MatDialogModule, DialogScrollEdges],
  template: `<mat-dialog-content pulpeScrollEdges
    ><p>Body</p></mat-dialog-content
  >`,
})
class HostComponent {}

describe('DialogScrollEdges', () => {
  let callback: IntersectionObserverCallback;
  let observed: Element[];
  const disconnect = vi.fn();

  beforeEach(() => {
    observed = [];
    disconnect.mockClear();
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(cb: IntersectionObserverCallback) {
          callback = cb;
        }
        observe = (target: Element) => observed.push(target);
        disconnect = disconnect;
      },
    );
    TestBed.configureTestingModule({
      providers: [provideZonelessChangeDetection()],
    });
  });

  afterEach(() => vi.unstubAllGlobals());

  const setup = () => {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    const host: HTMLElement =
      fixture.nativeElement.querySelector('mat-dialog-content');
    const [top, bottom] = observed;
    const report = async (target: Element, isIntersecting: boolean) => {
      callback(
        [{ target, isIntersecting } as IntersectionObserverEntry],
        {} as IntersectionObserver,
      );
      await fixture.whenStable();
    };
    return { fixture, host, top, bottom, report };
  };

  it('should wrap the content between a first and a last hidden sentinel', () => {
    const { host, top, bottom } = setup();

    expect(host.firstElementChild).toBe(top);
    expect(host.lastElementChild).toBe(bottom);
    expect(top.getAttribute('aria-hidden')).toBe('true');
    expect(top.hasAttribute('data-scroll-sentinel')).toBe(true);
  });

  it('should flag the side whose sentinel leaves the view', async () => {
    const { host, top, bottom, report } = setup();
    expect(host.hasAttribute('data-hidden-above')).toBe(false);
    expect(host.hasAttribute('data-hidden-below')).toBe(false);

    await report(top, false);
    expect(host.hasAttribute('data-hidden-above')).toBe(true);
    expect(host.hasAttribute('data-hidden-below')).toBe(false);

    await report(bottom, false);
    expect(host.hasAttribute('data-hidden-below')).toBe(true);

    await report(top, true);
    expect(host.hasAttribute('data-hidden-above')).toBe(false);
    expect(host.hasAttribute('data-hidden-below')).toBe(true);
  });

  it('should disconnect the observer on destroy', () => {
    const { fixture } = setup();

    fixture.destroy();

    expect(disconnect).toHaveBeenCalledOnce();
  });
});
