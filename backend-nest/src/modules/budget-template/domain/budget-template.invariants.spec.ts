import { describe, expect, it } from 'bun:test';
import { BudgetTemplateInvariants } from './budget-template.invariants';

const refusal = (code: string, details: object) =>
  expect.objectContaining({ code, details });

describe('BudgetTemplateInvariants', () => {
  it('validateTemplateLimit allows five templates', () => {
    BudgetTemplateInvariants.validateTemplateLimit(4);

    expect(() => BudgetTemplateInvariants.validateTemplateLimit(5)).toThrow(
      refusal('ERR_TEMPLATE_LIMIT_EXCEEDED', { limit: 5 }),
    );
  });

  it('validateLine refuses an amount of zero, a negative one and an empty name', () => {
    BudgetTemplateInvariants.validateLine({});

    for (const amount of [0, -1])
      expect(() =>
        BudgetTemplateInvariants.validateLine({ name: 'Loyer', amount }),
      ).toThrow(
        refusal('ERR_VALIDATION_FAILED', {
          reason: 'Amount must be greater than 0',
        }),
      );
    expect(() =>
      BudgetTemplateInvariants.validateLine({ name: '', amount: 1 }),
    ).toThrow(refusal('ERR_REQUIRED_DATA_MISSING', { fields: ['name'] }));
  });

  it('validateTemplateNotUsed names every month built from the template', () => {
    BudgetTemplateInvariants.validateTemplateNotUsed('template-1', []);

    const validate = () =>
      BudgetTemplateInvariants.validateTemplateNotUsed('template-1', [
        { month: 10, year: 2026 },
        { month: 11, year: 2026 },
      ]);
    expect(validate).toThrow('Used by: 10/2026, 11/2026');
    expect(validate).toThrow(
      refusal('ERR_TEMPLATE_IN_USE', {
        id: 'template-1',
        months: '10/2026, 11/2026',
      }),
    );
  });
});
