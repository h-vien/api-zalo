import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { AppService } from './app.service';
import { AuthGuard } from './auth/auth.guard';

@ApiTags('api')
@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  @Get()
  @ApiOperation({ summary: 'Query-based API endpoint' })
  @ApiQuery({ name: 'get-accounts', required: false, description: 'Get accounts list' })
  @ApiQuery({ name: 'limit', required: false, schema: { type: 'integer', minimum: 1, maximum: 500 } })
  @ApiBearerAuth()
  @UseGuards(AuthGuard)
  async query(@Query() query: Record<string, any>) {
    return this.appService.handleQuery(query);
  }
}
