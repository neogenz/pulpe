import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { MatSnackBar } from '@angular/material/snack-bar';
import { afterEach, describe, beforeEach, expect, it, vi } from 'vitest';
import { of } from 'rxjs';
import { ApiError } from '@core/api/api-error';
import { SavingsGoalApi } from '@core/savings-goal/savings-goal-api';
import SavingsGoalsListPage from './savings-goals-list-page';
import { SavingsGoalsDialogService } from '../services/savings-goals-dialog.service';
import { SavingsGoalStore } from '../services/savings-goals-store';

describe('SavingsGoalsListPage', () => {
  let fixture: ComponentFixture<SavingsGoalsListPage>;
  let component: SavingsGoalsListPage;
  let store: {
    addGoal: ReturnType<typeof vi.fn>;
  };
  let dialogs: { openCreate: ReturnType<typeof vi.fn> };
  let snackBar: { open: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    store = {
      addGoal: vi.fn().mockResolvedValue(undefined),
    };
    dialogs = {
      openCreate: vi.fn().mockResolvedValue({
        name: 'Maison',
        targetAmount: 100_000,
        targetDate: '2030-05-15',
        status: 'ACTIVE',
        monthlyContribution: 2083.34,
      }),
    };
    snackBar = { open: vi.fn() };

    await TestBed.configureTestingModule({
      imports: [SavingsGoalsListPage],
      providers: [
        { provide: SavingsGoalStore, useValue: store },
        { provide: SavingsGoalsDialogService, useValue: dialogs },
        { provide: MatSnackBar, useValue: snackBar },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(SavingsGoalsListPage);
    component = fixture.componentInstance;
  });

  it('creates a goal without showing an error', async () => {
    await component['onCreate']();

    expect(store.addGoal).toHaveBeenCalledOnce();
    expect(snackBar.open).not.toHaveBeenCalled();
  });

  it('localizes a committed baseline recalculation failure', async () => {
    store.addGoal.mockRejectedValue(
      new ApiError(
        'Goal and baseline committed but recalculation failed',
        'ERR_SAVINGS_GOAL_BASELINE_RECALCULATION_FAILED',
        500,
        null,
      ),
    );

    await component['onCreate']();

    expect(snackBar.open).toHaveBeenCalledWith(
      "L'objectif et sa prévision mensuelle ont bien été créés, mais les soldes n'ont pas pu être actualisés — recharge la page sans recréer l'objectif",
      'Fermer',
      expect.any(Object),
    );
  });
});

describe('SavingsGoalsListPage over its real store', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('should ask for the goals once on the first visit, and again on the next', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: 0 });
    const getAll$ = vi.fn(() => of({ data: [] }));
    TestBed.configureTestingModule({
      providers: [
        SavingsGoalStore,
        { provide: SavingsGoalsDialogService, useValue: {} },
        { provide: SavingsGoalApi, useValue: { getAll$ } },
      ],
    });
    const fixture = TestBed.createComponent(SavingsGoalsListPage);
    await fixture.whenStable();
    expect(getAll$).toHaveBeenCalledTimes(1);

    fixture.destroy();
    vi.setSystemTime(5_000);
    await TestBed.createComponent(SavingsGoalsListPage).whenStable();

    expect(getAll$).toHaveBeenCalledTimes(2);
  });
});
