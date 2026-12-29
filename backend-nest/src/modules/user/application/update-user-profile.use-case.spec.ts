import { describe, it, expect, mock } from 'bun:test';
import {
  createMockAuthenticatedUser,
  createMockPinoLogger,
} from '@/test/test-mocks';
import type { SupabaseUserRepository } from '../infrastructure/persistence/supabase-user.repository';
import { UpdateUserProfileUseCase } from './update-user-profile.use-case';

function build() {
  const mockRepo = { updateProfile: mock(async () => ({})) };
  const mockLogger = createMockPinoLogger();
  const useCase = new UpdateUserProfileUseCase(
    mockRepo as unknown as SupabaseUserRepository,
    mockLogger,
  );
  return { mockRepo, mockLogger, useCase };
}

describe('UpdateUserProfileUseCase', () => {
  it('validates input then delegates to the repository', async () => {
    const { mockRepo, mockLogger, useCase } = build();

    const expected = {
      id: 'user-1',
      email: 'jane@example.com',
      firstName: 'Jane',
      lastName: 'Doe',
    };
    mockRepo.updateProfile = mock(async () => expected);

    const result = await useCase.execute(
      { firstName: 'Jane', lastName: 'Doe' },
      createMockAuthenticatedUser({ id: 'authenticated-user' }),
    );

    expect(result).toEqual(expected);
    expect(mockRepo.updateProfile).toHaveBeenCalledWith('authenticated-user', {
      firstName: 'Jane',
      lastName: 'Doe',
    });
    expect(mockLogger.info).toHaveBeenCalled();
  });

  it('targets the authenticated user even when the input carries another id', async () => {
    const { mockRepo, useCase } = build();

    await useCase.execute(
      { firstName: 'Jane', lastName: 'Doe', id: 'other-user' } as never,
      createMockAuthenticatedUser({ id: 'authenticated-user' }),
    );

    expect(mockRepo.updateProfile).toHaveBeenCalledWith(
      'authenticated-user',
      expect.anything(),
    );
  });

  it('refuses an empty first name without calling the repository', async () => {
    const { mockRepo, useCase } = build();

    await expect(
      useCase.execute(
        { firstName: '', lastName: 'Doe' },
        createMockAuthenticatedUser(),
      ),
    ).rejects.toMatchObject({ code: 'ERR_REQUIRED_DATA_MISSING' });
    expect(mockRepo.updateProfile).not.toHaveBeenCalled();
  });
});
