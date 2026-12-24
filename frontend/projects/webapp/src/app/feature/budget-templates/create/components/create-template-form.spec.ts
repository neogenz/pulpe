import { provideZonelessChangeDetection } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { provideTranslocoForTest } from '@app/testing/transloco-testing';
import { CreateTemplateForm } from './create-template-form';

describe('CreateTemplateForm', () => {
  let fixture: ComponentFixture<CreateTemplateForm>;
  const addTemplate = vi.fn();

  beforeEach(async () => {
    addTemplate.mockReset();
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        ...provideTranslocoForTest(),
      ],
    });
    fixture = TestBed.createComponent(CreateTemplateForm);
    fixture.componentRef.setInput('maxTemplates', 5);
    fixture.componentRef.setInput('existingTemplateNames', [' Mois Normal ']);
    fixture.componentInstance.addTemplate.subscribe(addTemplate);
    await fixture.whenStable();
  });

  const byTestId = <T extends HTMLElement>(id: string) =>
    fixture.nativeElement.querySelector(`[data-testid="${id}"]`) as T;
  const submitButton = () =>
    byTestId<HTMLButtonElement>('template-submit-button');

  async function type(id: string, value: string): Promise<void> {
    const field = byTestId<HTMLInputElement>(id);
    field.value = value;
    field.dispatchEvent(new Event('input'));
    field.dispatchEvent(new Event('blur'));
    await fixture.whenStable();
  }

  it('sends the trimmed name and leaves an empty description out', async () => {
    await type('template-name-input', '  Été  ');
    await type('template-description-input', '   ');

    submitButton().click();
    await fixture.whenStable();

    expect(addTemplate).toHaveBeenCalledExactlyOnceWith({
      name: 'Été',
      description: undefined,
      isDefault: false,
      lines: [],
    });
  });

  it.each([
    ['   ', 'Le nom est requis'],
    ['  MOIS normal ', 'Un modèle avec ce nom existe déjà'],
  ])('refuses the name %j and says why', async (name, message) => {
    await type('template-name-input', name);

    expect(byTestId('name-error').textContent?.trim()).toBe(message);
    expect(submitButton().disabled).toBe(true);
  });

  it('says a description over 200 characters is too long instead of cutting it', async () => {
    await type('template-name-input', 'Été');
    await type('template-description-input', 'x'.repeat(201));

    expect(fixture.nativeElement.textContent).toContain(
      'La description ne doit pas dépasser 200 caractères.',
    );
    expect(submitButton().disabled).toBe(true);
  });

  it('cannot be sent once the template limit is reached, nor while creating', async () => {
    await type('template-name-input', 'Été');
    expect(submitButton().disabled).toBe(false);

    fixture.componentRef.setInput('templateCount', 5);
    await fixture.whenStable();
    expect(submitButton().disabled).toBe(true);

    fixture.componentRef.setInput('templateCount', 4);
    fixture.componentRef.setInput('isCreating', true);
    await fixture.whenStable();
    expect(submitButton().disabled).toBe(true);
    expect(byTestId<HTMLInputElement>('template-name-input').disabled).toBe(
      true,
    );
  });
});
