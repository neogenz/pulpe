import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConflictResponse,
  ApiConsumes,
  ApiCreatedResponse,
  ApiInternalServerErrorResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { TRANSACTION_IMPORT_MAX_FILE_BYTES } from 'pulpe-shared';
import { AuthGuard } from '@common/guards/auth.guard';
import {
  type AuthenticatedUser,
  User,
} from '@common/decorators/user.decorator';
import { ErrorResponseDto } from '@common/dto/response.dto';
import { BusinessException } from '@common/exceptions/business.exception';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import { PreviewTransactionImportUseCase } from '../../application/preview-transaction-import.use-case';
import { ConfirmTransactionImportUseCase } from '../../application/confirm-transaction-import.use-case';
import {
  TransactionImportConfirmRequestDto,
  TransactionImportPreviewResponseDto,
  TransactionImportRequestDto,
  TransactionImportResponseDto,
} from './dto/transaction-import-swagger.dto';

/** The part of a multer file this controller reads. */
interface UploadedBankFile {
  buffer: Buffer;
}

const FILE_FIELD = 'file';

const uploadInterceptor = FileInterceptor(FILE_FIELD, {
  // Over the limit, multer answers 413 before the body is buffered further.
  limits: { fileSize: TRANSACTION_IMPORT_MAX_FILE_BYTES, files: 1, fields: 4 },
});

const previewBody = {
  schema: {
    type: 'object',
    required: [FILE_FIELD, 'budgetId'],
    properties: {
      [FILE_FIELD]: { type: 'string', format: 'binary' },
      budgetId: { type: 'string', format: 'uuid' },
    },
  },
};

const confirmBody = {
  schema: {
    ...previewBody.schema,
    properties: {
      ...previewBody.schema.properties,
      decisions: {
        type: 'string',
        description:
          'JSON array of { position, budgetLineId }: the attachments the user accepted. Omitted operations become free, unchecked Réels.',
      },
    },
  },
};

@ApiTags('Transaction imports')
@ApiBearerAuth()
@Controller({ path: 'transaction-imports', version: '1' })
@UseGuards(AuthGuard)
@ApiUnauthorizedResponse({
  description: 'Authentication required',
  type: ErrorResponseDto,
})
@ApiInternalServerErrorResponse({
  description: 'Internal server error',
  type: ErrorResponseDto,
})
export class TransactionImportController {
  constructor(
    private readonly previewUseCase: PreviewTransactionImportUseCase,
    private readonly confirmUseCase: ConfirmTransactionImportUseCase,
  ) {}

  @Post('preview')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @UseInterceptors(uploadInterceptor)
  @ApiConsumes('multipart/form-data')
  @ApiBody(previewBody)
  @ApiOperation({
    summary: 'Analyse un export bancaire sans rien enregistrer',
  })
  @ApiOkResponse({ type: TransactionImportPreviewResponseDto })
  async preview(
    @UploadedFile() file: UploadedBankFile | undefined,
    @Body() body: TransactionImportRequestDto,
    @User() user: AuthenticatedUser,
  ): Promise<TransactionImportPreviewResponseDto> {
    // Only the preview leaves the server: the candidates hold the fingerprints.
    const { preview } = await this.previewUseCase.execute(
      decodeFile(file),
      body.budgetId,
      user,
    );
    return { success: true, data: preview };
  }

  @Post()
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @UseInterceptors(uploadInterceptor)
  @ApiConsumes('multipart/form-data')
  @ApiBody(confirmBody)
  @ApiOperation({
    summary:
      'Crée les opérations nouvelles d’un export bancaire (tout ou rien)',
  })
  @ApiCreatedResponse({ type: TransactionImportResponseDto })
  @ApiUnprocessableEntityResponse({
    description: 'The file has blocking errors',
    type: ErrorResponseDto,
  })
  @ApiConflictResponse({
    description: 'An operation of the file was imported in the meantime',
    type: ErrorResponseDto,
  })
  async confirm(
    @UploadedFile() file: UploadedBankFile | undefined,
    @Body() body: TransactionImportConfirmRequestDto,
    @User() user: AuthenticatedUser,
  ): Promise<TransactionImportResponseDto> {
    const data = await this.confirmUseCase.execute(
      decodeFile(file),
      body.budgetId,
      body.decisions,
      user,
    );
    return { success: true, data };
  }
}

/** Bank exports are UTF-8 (ISO 20022 mandates it); the decoder drops a BOM. */
function decodeFile(file: UploadedBankFile | undefined): string {
  if (!file?.buffer?.length) {
    throw new BusinessException(
      ERROR_DEFINITIONS.TRANSACTION_IMPORT_FILE_MISSING,
      undefined,
      { operation: 'transactionImport.decodeFile' },
    );
  }
  return new TextDecoder('utf-8').decode(file.buffer);
}
