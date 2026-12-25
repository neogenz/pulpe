import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { describe, expect, it } from 'vitest';
import { MaskedText } from './masked-text';

describe('MaskedText', () => {
  it('should mask each value and nothing else, whatever the order of the language', async () => {
    TestBed.configureTestingModule({
      imports: [
        TranslocoTestingModule.forRoot({
          langs: { de: { note: 'Nachher {{after}}, vorher {{before}}.' } },
          translocoConfig: { availableLangs: ['de'], defaultLang: 'de' },
        }),
      ],
      providers: [provideZonelessChangeDetection()],
    });
    const fixture = TestBed.createComponent(MaskedText);
    fixture.componentRef.setInput('key', 'note');
    fixture.componentRef.setInput('values', {
      before: '10 CHF',
      after: '8 CHF',
    });
    await fixture.whenStable();

    const text: HTMLElement = fixture.nativeElement;
    expect(text.textContent).toBe('Nachher 8 CHF, vorher 10 CHF.');
    expect(
      [...text.querySelectorAll('.ph-no-capture')].map(
        ({ textContent }) => textContent,
      ),
    ).toEqual(['8 CHF', '10 CHF']);
  });
});
