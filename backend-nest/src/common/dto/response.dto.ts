import { createZodDto } from 'nestjs-zod';
import { errorResponseSchema } from 'pulpe-shared';

// DTOs pour la documentation Swagger basés sur les schémas Zod partagés
export class ErrorResponseDto extends createZodDto(errorResponseSchema) {}
