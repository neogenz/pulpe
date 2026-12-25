import {
  Directive,
  Input,
  provideZonelessChangeDetection,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AmountsVisibilityService } from '@core/amounts-visibility/amounts-visibility.service';
import { BaseChartDirective } from 'ng2-charts';
import type { TagHistoryMonth } from 'pulpe-shared';
import { describe, expect, it } from 'vitest';
import { provideTranslocoForTest } from '@app/testing/transloco-testing';
import { setTestInput } from '@app/testing/signal-test-utils';
import { buildTagHistoryChartData, TagHistoryChart } from './tag-history-chart';

// Mirrors ng2-charts' third-party selector so the privacy markup can be
// rendered without requiring a canvas implementation in jsdom.
// eslint-disable-next-line @angular-eslint/directive-selector
@Directive({ selector: 'canvas[baseChart]' })
class StubBaseChartDirective {
  @Input() data: unknown;
  @Input() options: unknown;
  @Input() type: unknown;
}

const periods: TagHistoryMonth[] = [
  { month: 5, year: 2026, plannedAmount: 100, actualAmount: 80 },
  { month: 6, year: 2026, plannedAmount: 0, actualAmount: 0 },
  { month: 7, year: 2026, plannedAmount: 150, actualAmount: 120 },
];

describe('TagHistoryChart', () => {
  it('keeps every period and renders exactly planned and actual series', () => {
    const data = buildTagHistoryChartData(periods, null, 'fr-CH', {
      planned: 'Prévu',
      actual: 'Réel',
    });

    expect(data.labels).toHaveLength(3);
    expect(data.datasets).toHaveLength(2);
    expect(data.datasets[0].data).toEqual([100, 0, 150]);
    expect(data.datasets[1].data).toEqual([80, 0, 120]);
  });

  it('removes monetary values from the accessible sentence when hidden', async () => {
    await TestBed.configureTestingModule({
      imports: [TagHistoryChart],
      providers: [
        provideZonelessChangeDetection(),
        ...provideTranslocoForTest(),
      ],
    })
      .overrideComponent(TagHistoryChart, {
        remove: { imports: [BaseChartDirective] },
        add: { imports: [StubBaseChartDirective] },
      })
      .compileComponents();
    const fixture = TestBed.createComponent(TagHistoryChart);
    const component = fixture.componentInstance;
    setTestInput(component.periods, periods);
    setTestInput(component.selectedTagName, 'Courses');
    setTestInput(component.currency, 'CHF');
    setTestInput(component.totalActual, 200);
    setTestInput(component.monthlyAverageActual, 66.67);
    TestBed.inject(AmountsVisibilityService).toggle();
    fixture.detectChanges();

    expect(component.ariaSentence()).toContain('Courses');
    expect(component.ariaSentence()).toContain('montants sont masqués');
    expect(component.ariaSentence()).not.toContain('200');
    expect(component.ariaSentence()).not.toContain('CHF');
    expect(
      fixture.nativeElement.querySelector('[data-testid="tag-history-aria"]')
        ?.classList,
    ).toContain('ph-no-capture');
  });
});
