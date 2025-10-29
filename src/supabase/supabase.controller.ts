import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { SupabaseService } from './supabase.service';

@ApiTags('supabase')
@Controller('supabase')
export class SupabaseController {
  constructor(private readonly supabaseService: SupabaseService) {}

  @Get('ping')
  @ApiOperation({ summary: 'Verify Supabase client is configured' })
  async ping() {
    const client = this.supabaseService.getClient();
    const url = (client as any)?.rest?.url ?? 'configured';
    return { status: 'ok', url };
  }
}


