import { createZodDto } from 'nestjs-zod';
import { suggestionCreateSchema } from 'pulpe-shared';

export class SuggestionCreateDto extends createZodDto(suggestionCreateSchema) {}
