import { inject } from '@angular/core';
import { cachedResource } from 'ngx-ziflux';
import { map } from 'rxjs';
import { MoneyCache } from '../cache/money-cache';
import { BudgetTemplatesApi } from './budget-templates-api';

export const TEMPLATE_LIST_KEY = ['templates', 'list'];

export function injectTemplateListResource() {
  const api = inject(BudgetTemplatesApi);
  return cachedResource({
    cache: inject(MoneyCache),
    cacheKey: TEMPLATE_LIST_KEY,
    loader: () => api.getAll$().pipe(map((response) => response.data)),
  });
}
