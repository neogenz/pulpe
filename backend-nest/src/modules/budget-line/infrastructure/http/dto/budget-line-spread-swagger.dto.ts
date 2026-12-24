import { createZodDto } from 'nestjs-zod';
import {
  budgetLineSpreadCreateSchema,
  budgetLineSpreadFromLineCreateSchema,
  budgetLineSpreadResponseSchema,
} from 'pulpe-shared';

export class BudgetLineSpreadCreateDto extends createZodDto(
  budgetLineSpreadCreateSchema,
) {}

export class BudgetLineSpreadFromLineCreateDto extends createZodDto(
  budgetLineSpreadFromLineCreateSchema,
) {}

export class BudgetLineSpreadResponseDto extends createZodDto(
  budgetLineSpreadResponseSchema,
) {}
