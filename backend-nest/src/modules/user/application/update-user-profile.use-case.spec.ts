import { getLoggerToken } from 'nestjs-pino';
import { describe, it, expect, beforeEach, mock } from 'bun:test';
import { Test, type TestingModule } from '@nestjs/testing';
import { createMockAuthenticatedUser } from '@/test/test-mocks';
import { BusinessException } from '@common/exceptions/business.exception';
import { SupabaseUserRepository } from '../infrastructure/persistence/supabase-user.repository';
import { UpdateUserProfileUseCase } from './update-user-profile.use-case';

describe('UpdateUserProfileUseCase', () => {
  let useCase: UpdateUserProfileUseCase;
  let mockRepo: { updateProfile: ReturnType<typeof mock> };
  let mockLogger: {
    info: ReturnType<typeof mock>;
    warn: ReturnType<typeof mock>;
  };

  beforeEach(async () => {
    mockRepo = { updateProfile: mock(async () => ({})) };
    mockLogger = { info: mock(() => {}), warn: mock(() => {}) };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UpdateUserProfileUseCase,
        { provide: SupabaseUserRepository, useValue: mockRepo },
        {
          provide: getLoggerToken(UpdateUserProfileUseCase.name),
          useValue: mockLogger,
        },
      ],
    }).compile();

    useCase = module.get(UpdateUserProfileUseCase);
  });

  it('validates input then delegates to the repository', async () => {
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
    await useCase.execute(
      { firstName: 'Jane', lastName: 'Doe', id: 'other-user' } as never,
      createMockAuthenticatedUser({ id: 'authenticated-user' }),
    );

    expect(mockRepo.updateProfile).toHaveBeenCalledWith(
      'authenticated-user',
      expect.anything(),
    );
  });

  it('throws BusinessException without calling the repository when invariants fail', async () => {
    await expect(
      useCase.execute(
        { firstName: '', lastName: 'Doe' },
        createMockAuthenticatedUser(),
      ),
    ).rejects.toBeInstanceOf(BusinessException);
    expect(mockRepo.updateProfile).not.toHaveBeenCalled();
  });
});
