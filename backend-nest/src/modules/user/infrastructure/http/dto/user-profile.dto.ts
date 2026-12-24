import { createZodDto } from 'nestjs-zod';
import {
  updateProfileSchema,
  userProfileResponseSchema,
  updateUserSettingsSchema,
  userSettingsResponseSchema,
  deleteAccountResponseSchema,
} from 'pulpe-shared';

// DTOs pour la documentation Swagger basés sur les schémas Zod partagés
export class UpdateProfileDto extends createZodDto(updateProfileSchema) {}
export class UserProfileResponseDto extends createZodDto(
  userProfileResponseSchema,
) {}

// DTOs pour les paramètres utilisateur
export class UpdateUserSettingsDto extends createZodDto(
  updateUserSettingsSchema,
) {}
export class UserSettingsResponseDto extends createZodDto(
  userSettingsResponseSchema,
) {}

// DTOs pour la suppression de compte
export class DeleteAccountResponseDto extends createZodDto(
  deleteAccountResponseSchema,
) {}
