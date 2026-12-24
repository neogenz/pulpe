import { createZodDto } from 'nestjs-zod';
import {
  budgetLineSpreadResponseSchema,
  transactionCreateSchema,
  transactionUpdateSchema,
  transactionResponseSchema,
  transactionDeleteResponseSchema,
  transactionExistsResponseSchema,
  transactionPostponeResponseSchema,
  transactionSearchResponseSchema,
  transactionSpreadFromTxnCreateSchema,
} from 'pulpe-shared';

export class TransactionCreateDto extends createZodDto(
  transactionCreateSchema,
) {}
export class TransactionUpdateDto extends createZodDto(
  transactionUpdateSchema,
) {}
export class TransactionResponseDto extends createZodDto(
  transactionResponseSchema,
) {}
export class TransactionDeleteResponseDto extends createZodDto(
  transactionDeleteResponseSchema,
) {}
export class TransactionExistsResponseDto extends createZodDto(
  transactionExistsResponseSchema,
) {}
export class TransactionPostponeResponseDto extends createZodDto(
  transactionPostponeResponseSchema,
) {}

export class TransactionSearchResponseDto extends createZodDto(
  transactionSearchResponseSchema,
) {}

export class TransactionSpreadCreateDto extends createZodDto(
  transactionSpreadFromTxnCreateSchema,
) {}

export class TransactionSpreadResponseDto extends createZodDto(
  budgetLineSpreadResponseSchema,
) {}
