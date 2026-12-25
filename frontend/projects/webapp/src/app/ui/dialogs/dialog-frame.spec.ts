import { describe, expect, it } from 'vitest';
import { dialogFrame } from './dialog-frame';

describe('dialogFrame', () => {
  const desktop = { width: '560px', position: { top: '64px' } };

  it('should fill the phone, with nothing left of the desktop frame', () => {
    expect(dialogFrame(true, desktop)).toEqual({
      panelClass: 'full-screen-dialog',
      width: '100dvw',
      minWidth: '100dvw',
      maxWidth: '100dvw',
      height: '100dvh',
      minHeight: '100dvh',
      maxHeight: '100dvh',
    });
  });

  it('should keep the desktop frame as given', () => {
    expect(dialogFrame(false, desktop)).toEqual(desktop);
  });
});
