import { describe, it, expect } from 'bun:test';
import { createMockAuthenticatedUser } from '@/test/test-mocks';
import { GetUserProfileUseCase } from './get-user-profile.use-case';

function build() {
  const useCase = new GetUserProfileUseCase();
  return { useCase };
}

describe('GetUserProfileUseCase', () => {
  it('returns profile mapped from JWT user without DB call', () => {
    const { useCase } = build();

    const user = createMockAuthenticatedUser({
      firstName: 'Jane',
      lastName: 'Doe',
    });

    const result = useCase.execute(user);

    expect(result).toEqual({
      id: user.id,
      email: user.email,
      firstName: 'Jane',
      lastName: 'Doe',
    });
  });

  it('omits firstName when missing on the JWT user', () => {
    const { useCase } = build();

    const user = createMockAuthenticatedUser({
      firstName: undefined,
      lastName: 'Doe',
    });

    const result = useCase.execute(user);

    expect(result.firstName).toBeUndefined();
    expect(result.lastName).toBe('Doe');
  });
});
