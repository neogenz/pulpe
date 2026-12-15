import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiInternalServerErrorResponse,
  ApiOperation,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { AuthGuard } from '@common/guards/auth.guard';
import {
  User,
  type AuthenticatedUser,
} from '@common/decorators/user.decorator';
import { SkipClientKey } from '@common/decorators/skip-client-key.decorator';
import { ErrorResponseDto } from '@common/dto/response.dto';
import { SubmitSuggestionUseCase } from '../../application/submit-suggestion.use-case';
import { SuggestionCreateDto } from './dto/suggestion-swagger.dto';

@ApiTags('Suggestion')
@ApiBearerAuth()
@Controller({ path: 'suggestions', version: '1' })
@UseGuards(AuthGuard)
@ApiUnauthorizedResponse({
  description: 'Authentication required',
  type: ErrorResponseDto,
})
export class SuggestionController {
  constructor(private readonly submitSuggestion: SubmitSuggestionUseCase) {}

  @Post()
  @SkipClientKey()
  @HttpCode(HttpStatus.CREATED)
  // 5 req/hour: requests sent at the same instant all read the same daily
  // count, so only this per-user cap stops a burst from opening many tickets.
  @Throttle({ default: { limit: 5, ttl: 3600000 } })
  @ApiOperation({
    summary: 'Send an idea, a problem or a question to the maker',
  })
  @ApiCreatedResponse({ description: 'Message saved' })
  @ApiBadRequestResponse({
    description: 'Invalid message',
    type: ErrorResponseDto,
  })
  @ApiForbiddenResponse({
    description: 'Demo accounts cannot send messages',
    type: ErrorResponseDto,
  })
  @ApiTooManyRequestsResponse({
    description: 'Five messages already sent today (Europe/Zurich)',
    type: ErrorResponseDto,
  })
  @ApiInternalServerErrorResponse({
    description: 'Message could not be saved',
    type: ErrorResponseDto,
  })
  async submit(
    @Body() suggestion: SuggestionCreateDto,
    @User() user: AuthenticatedUser,
  ): Promise<void> {
    await this.submitSuggestion.execute(suggestion, user);
  }
}
