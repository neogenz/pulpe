import {
  provideZonelessChangeDetection,
  Component,
  signal,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { LoadingIndicator, trackLoading } from './loading-indicator';

const isStale = signal(false);

@Component({ template: '' })
class Page {
  constructor() {
    trackLoading(isStale);
  }
}

describe('trackLoading', () => {
  it('shows the bar while the page loads, and clears it when the page goes', () => {
    TestBed.configureTestingModule({
      providers: [provideZonelessChangeDetection()],
    });
    const { isLoading } = TestBed.inject(LoadingIndicator);
    const page = TestBed.createComponent(Page);
    TestBed.tick();
    expect(isLoading()).toBe(false);

    isStale.set(true);
    TestBed.tick();
    expect(isLoading()).toBe(true);

    isStale.set(false);
    TestBed.tick();
    expect(isLoading()).toBe(false);

    isStale.set(true);
    TestBed.tick();
    page.destroy();
    expect(isLoading()).toBe(false);
  });
});
