import { type TranslocoService } from '@jsverse/transloco';
import { type Alignment, type DriveStep, type Side } from 'driver.js';

export type TourPageId =
  | 'dashboard'
  | 'budget-list'
  | 'budget-details'
  | 'templates-list'
  | 'savings-goals';

export function createProductTourSteps(
  transloco: TranslocoService,
): Record<'intro' | TourPageId, DriveStep[]> {
  const step = (
    target: string,
    key: string,
    side: Side,
    align: Alignment,
  ): DriveStep => ({
    element: `[data-tour="${target}"]`,
    popover: {
      title: transloco.translate(`productTour.${key}.title`),
      description: transloco.translate(`productTour.${key}.description`),
      side,
      align,
    },
  });

  const hero = step('dashboard-hero', 'intro.hero', 'bottom', 'center');
  const tracking = step('dashboard-lists', 'intro.tracking', 'top', 'start');

  return {
    intro: [
      hero,
      tracking,
      step('navigation', 'intro.navigation', 'right', 'start'),
    ],
    // The dashboard's own help used to replay `intro` verbatim, so the page's
    // help ended by pointing at the navigation rail — an answer to "where is
    // everything else", asked from the one screen that is not everything else.
    // It never mentioned the FAB, which is the action the page exists for and
    // the only control on it that writes anything. The two steps about this
    // page are kept; the third now names the button.
    dashboard: [
      hero,
      tracking,
      step('add-transaction-fab', 'dashboard.addTransaction', 'left', 'end'),
    ],
    'budget-list': [
      step('calendar-grid', 'budgetList.calendar', 'top', 'center'),
      step('create-budget', 'budgetList.create', 'left', 'start'),
    ],
    'budget-details': [
      step('financial-overview', 'budgetDetails.overview', 'bottom', 'center'),
      step('budget-table', 'budgetDetails.tracking', 'top', 'center'),
      step('add-budget-line-fab', 'budgetDetails.create', 'left', 'start'),
    ],
    'templates-list': [
      step('templates-list', 'templatesList.list', 'top', 'start'),
      step('create-template', 'templatesList.create', 'left', 'start'),
    ],
    'savings-goals': [
      step('savings-goals-list', 'savingsGoals.list', 'bottom', 'center'),
      step('create-goal', 'savingsGoals.create', 'bottom', 'end'),
    ],
  };
}
