import { Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { SupabaseUserRepository } from '../infrastructure/persistence/supabase-user.repository';
import { UserInvariants } from '../domain/user.invariants';
import type {
  UpdateUserProfileInput,
  UserProfile,
} from '../domain/user.entity';

@Injectable()
export class UpdateUserProfileUseCase {
  constructor(
    private readonly repo: SupabaseUserRepository,
    @InjectPinoLogger(UpdateUserProfileUseCase.name)
    private readonly logger: InfoLogger,
  ) {}

  async execute(
    input: UpdateUserProfileInput,
    user: AuthenticatedUser,
  ): Promise<UserProfile> {
    UserInvariants.validateProfileUpdate(input);
    const profile = await this.repo.updateProfile(user.id, input);
    this.logger.info(
      { userId: user.id, operation: 'user.updateProfile' },
      'User profile updated',
    );
    return profile;
  }
}
