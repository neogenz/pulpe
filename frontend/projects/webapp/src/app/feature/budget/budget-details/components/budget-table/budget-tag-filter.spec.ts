import { TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { MatDialogHarness } from '@angular/material/dialog/testing';
import { MatInputHarness } from '@angular/material/input/testing';
import { MatListOptionHarness } from '@angular/material/list/testing';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import { describe, expect, it } from 'vitest';
import { provideTranslocoForTest } from '@app/testing/transloco-testing';
import { BudgetTagFilter } from './budget-tag-filter';

describe('BudgetTagFilter', () => {
  it('should find an accented tag when the search has no accent', async () => {
    TestBed.configureTestingModule({
      imports: [BudgetTagFilter],
      providers: [
        provideZonelessChangeDetection(),
        provideAnimationsAsync('noop'),
        ...provideTranslocoForTest(),
      ],
    });
    const fixture = TestBed.createComponent(BudgetTagFilter);
    fixture.componentRef.setInput('tags', [
      { id: 'tag-1', name: 'Santé' },
      { id: 'tag-2', name: 'Loisirs' },
    ]);
    fixture.componentRef.setInput('isMobile', true);
    fixture.detectChanges();
    const loader = TestbedHarnessEnvironment.documentRootLoader(fixture);
    fixture.nativeElement.querySelector('button').click();
    const dialog = await loader.getHarness(MatDialogHarness);

    const search = await dialog.getHarness(MatInputHarness);
    await search.setValue('sante');
    const options = await dialog.getAllHarnesses(MatListOptionHarness);

    expect(
      await Promise.all(options.map((option) => option.getFullText())),
    ).toEqual(['Santé']);
  });
});
