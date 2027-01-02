import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { Amount } from './amount';

function render(value: number) {
  const fixture = TestBed.createComponent(Amount);
  fixture.componentRef.setInput('value', value);
  fixture.componentRef.setInput('currency', 'CHF');
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

function renderRolling(value: number) {
  const fixture = TestBed.createComponent(Amount);
  const show = (next: number) => {
    fixture.componentRef.setInput('value', next);
    fixture.detectChanges();
  };
  fixture.componentRef.setInput('currency', 'CHF');
  fixture.componentRef.setInput('rollOnChange', true);
  show(value);
  const el = fixture.nativeElement as HTMLElement;
  const glyphs = () => [...el.querySelectorAll<HTMLElement>('[data-drawn]')];
  return { el, show, glyphs };
}

// `3<6` is a 3 that rolls over a 6, `3<` rolls in, a lone `3` stays still.
const drawing = (glyphs: HTMLElement[]) =>
  glyphs
    .map(({ dataset: { drawn, replaced } }) =>
      replaced === undefined ? drawn : `${drawn}<${replaced}`,
    )
    .join(' ');

describe('Amount', () => {
  it('keeps the unit in its own smaller span and the text readable as one amount', () => {
    const el = render(29000);
    expect(el.textContent).toBe('29’000 CHF');
    expect(el.querySelectorAll('span')[1].textContent).toBe(' CHF');
  });

  it('shows cents only when the amount has some', () => {
    expect(render(500.5).textContent).toBe('500.50 CHF');
  });

  it('never shows a single decimal', () => {
    expect(render(1960.5).textContent).toBe('1’960.50 CHF');
  });

  it('rounds a float residue to the cent', () => {
    expect(render(112.22999999999999).textContent).toBe('112.23 CHF');
  });

  describe('when it rolls on change', () => {
    it('should stay still on the first number', () => {
      expect(drawing(renderRolling(4400).glyphs())).toBe('4 ’ 4 0 0');
    });

    it('should roll only the characters that change', () => {
      const { show, glyphs } = renderRolling(4400);

      show(4200);
      expect(drawing(glyphs())).toBe('4 ’ 2<4 0 0');

      show(4210);
      expect(drawing(glyphs())).toBe('4 ’ 2 1<0 0');
    });

    it('should redraw every changed character when the number gets longer', () => {
      const { show, glyphs } = renderRolling(1309);
      const before = glyphs();

      show(1263.5);

      expect(drawing(glyphs())).toBe('1 ’ 2<3 6<0 3<9 .< 5< 0<');
      // A reused element would keep its finished animation and jump.
      const rolling = glyphs().filter(({ dataset }) => 'replaced' in dataset);
      expect(rolling.filter((glyph) => before.includes(glyph))).toEqual([]);
    });

    it('should roll hundreds over hundreds when the number gains or loses a digit', () => {
      const { show, glyphs } = renderRolling(10050);

      show(9950);
      expect(drawing(glyphs())).toBe('9<0 ’ 9<0 5 0');

      show(10050);
      expect(drawing(glyphs())).toBe('1< 0<9 ’ 0<9 5 0');
    });

    it('should give a screen reader the whole number, once', () => {
      const { el, show } = renderRolling(4400);
      show(4200);

      expect(el.textContent).toBe('4’200 CHF');
      expect(el.querySelector('.sr-only')?.textContent).toBe('4’200');
      expect(
        el.querySelector('[data-drawn]')?.closest('[aria-hidden="true"]'),
      ).not.toBeNull();
    });
  });
});
