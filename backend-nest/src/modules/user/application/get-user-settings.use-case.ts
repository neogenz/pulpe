import { Injectable } from '@nestjs/common';
import { SupabaseUserRepository } from '../infrastructure/persistence/supabase-user.repository';
import type { UserSettings } from '../domain/user.entity';

@Injectable()
export class GetUserSettingsUseCase {
  constructor(private readonly repo: SupabaseUserRepository) {}

  execute(): Promise<UserSettings> {
    return this.repo.findSettings();
  }
}
