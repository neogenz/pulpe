import { Controller, Get, Query } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiQuery } from '@nestjs/swagger';
import { RequiresSignedInUser } from '@common/decorators/requires-signed-in-user.decorator';
import {
  CurrencyRateQueryDto,
  CurrencyRateResponseDto,
} from './dto/currency-swagger.dto';
import { CurrencyService } from './currency.service';

@ApiTags('Currency')
@Controller({ path: 'currency', version: '1' })
@RequiresSignedInUser()
export class CurrencyController {
  constructor(private readonly currencyService: CurrencyService) {}

  @Get('rate')
  @ApiOperation({
    summary: 'Get currency exchange rate',
    description: 'Returns the exchange rate between two supported currencies',
  })
  @ApiQuery({ name: 'base', enum: ['CHF', 'EUR'] })
  @ApiQuery({ name: 'target', enum: ['CHF', 'EUR'] })
  @ApiResponse({
    status: 200,
    description: 'Exchange rate retrieved successfully',
    type: CurrencyRateResponseDto,
  })
  async getRate(
    @Query() query: CurrencyRateQueryDto,
  ): Promise<CurrencyRateResponseDto> {
    const data = await this.currencyService.getRate(query.base, query.target);
    return { success: true, data };
  }
}
