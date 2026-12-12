import {
  ChangeDetectionStrategy,
  Component,
  provideZonelessChangeDetection,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { ListSettleDirective } from './list-settle.directive';

@Component({
  hostDirectives: [ListSettleDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '',
})
class HostComponent {}

describe('ListSettleDirective', () => {
  it('mutes enter animations on first render, then lifts the mute', async () => {
    TestBed.configureTestingModule({
      imports: [HostComponent],
      providers: [provideZonelessChangeDetection()],
    });
    const fixture = TestBed.createComponent(HostComponent);
    const host = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();
    expect(host.classList).toContain('pulpe-list-settling');

    await new Promise((resolve) => setTimeout(resolve, 150));
    await fixture.whenStable();
    expect(host.classList).not.toContain('pulpe-list-settling');
  });
});
