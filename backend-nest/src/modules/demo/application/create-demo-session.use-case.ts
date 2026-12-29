import { Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import type { DemoSessionResponse } from 'pulpe-shared';
import { SupabaseDemoCredentialsAdapter } from '../infrastructure/auth/supabase-demo-credentials.adapter';
import { GenerateDemoDataUseCase } from './generate-demo-data.use-case';

type DemoSession = Awaited<
  ReturnType<SupabaseDemoCredentialsAdapter['signInDemoUser']>
>;

@Injectable()
export class CreateDemoSessionUseCase {
  constructor(
    private readonly creds: SupabaseDemoCredentialsAdapter,
    private readonly generateDemoData: GenerateDemoDataUseCase,
    @InjectPinoLogger(CreateDemoSessionUseCase.name)
    private readonly logger: InfoLogger,
  ) {}

  async execute(): Promise<DemoSessionResponse> {
    const { email, password } = this.creds.generateCredentials();
    const userId = await this.creds.createDemoUser(email, password);

    let session: DemoSession;
    try {
      session = await this.creds.signInDemoUser(email, password);
    } catch (err) {
      await this.creds.deleteUser(userId);
      throw err;
    }

    this.creds.bindDemoUserToRequest(userId, email, session.access_token);

    try {
      await this.generateDemoData.execute(userId);
    } catch (err) {
      this.logger.warn(
        // The production `err` serializer keeps name, code and stack frames
        // but drops the message, so pass the Error itself, never its message.
        { userId, err },
        'Demo seed failed; session still valid',
      );
    }

    return this.buildResponse(session, userId, email);
  }

  private buildResponse(
    session: DemoSession,
    userId: string,
    email: string,
  ): DemoSessionResponse {
    return {
      success: true,
      data: {
        session: {
          access_token: session.access_token,
          token_type: 'bearer',
          expires_in: session.expires_in ?? 3600,
          expires_at: session.expires_at ?? 0,
          refresh_token: session.refresh_token,
          user: {
            id: userId,
            email,
            created_at: session.user.created_at,
          },
        },
      },
      message: 'Demo session created successfully',
    };
  }
}
