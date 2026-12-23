import { TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { provideTranslocoForTest } from '@app/testing/transloco-testing';
import { SettingsDialogService } from './settings-dialog.service';

describe('SettingsDialogService', () => {
  it('should confirm a tag deletion by name, without any count', async () => {
    const open = vi.fn().mockReturnValue({ afterClosed: () => of(true) });
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        ...provideTranslocoForTest(),
        SettingsDialogService,
        { provide: MatDialog, useValue: { open } },
      ],
    });

    const confirmed = await TestBed.inject(
      SettingsDialogService,
    ).confirmTagDeletion('Restos');

    expect(confirmed).toBe(true);
    const { data } = open.mock.calls[0][1];
    expect(data.message).toContain('« Restos »');
    expect(data.message).not.toMatch(/\d/);
    expect(data.confirmColor).toBe('warn');
  });
});
