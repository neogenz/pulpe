import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { ANIMATION_MODULE_TYPE } from '@angular/core';
import { TemplateListItem } from './template-list-item';
import { type TemplateViewModel } from './services/template-store';

const templateViewModel: TemplateViewModel = {
  template: {
    id: '00000000-0000-4000-8000-000000000111',
    name: 'Mois standard',
    description: 'Budget mensuel',
    isDefault: true,
    userId: 'user-123',
    createdAt: '2026-07-28T00:00:00Z',
    updatedAt: '2026-07-28T00:00:00Z',
  },
  income: 5_000,
  expenses: 3_000,
  netBalance: 2_000,
  loading: false,
};

describe('TemplateListItem', () => {
  let component: TemplateListItem;
  let fixture: ComponentFixture<TemplateListItem>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [TemplateListItem],
      providers: [
        { provide: ANIMATION_MODULE_TYPE, useValue: 'NoopAnimations' },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(TemplateListItem);
    component = fixture.componentInstance;
  });

  it('renders the translated details action without selecting the template', () => {
    const showDetails = vi.fn();
    const selectTemplate = vi.fn();
    component.showDetails.subscribe(showDetails);
    component.selectTemplate.subscribe(selectTemplate);
    fixture.componentRef.setInput('templateViewModel', templateViewModel);

    fixture.detectChanges();

    const detailsButton = fixture.nativeElement.querySelector(
      'button',
    ) as HTMLButtonElement | null;
    expect(detailsButton?.textContent).toContain('Détails');
    expect(detailsButton?.textContent).not.toContain('template.details');

    detailsButton?.click();

    expect(showDetails).toHaveBeenCalledWith(templateViewModel);
    expect(selectTemplate).not.toHaveBeenCalled();
  });
});
