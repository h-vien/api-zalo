import { Injectable, BadRequestException } from '@nestjs/common';
import { SupabaseService } from './supabase/supabase.service';

@Injectable()
export class AppService {
  constructor(private readonly supabaseService: SupabaseService) {}

  async handleQuery(query: Record<string, any>) {
    // Handle get-accounts query
    const { action, ...rest } = query;
    if (action === 'get-accounts') {
      return this.getAccounts(rest.limit);
    }
    throw new BadRequestException('Invalid action. Supported: get-accounts');
  }

  private async getAccounts(limit?: string) {
    const client = this.supabaseService.getClient();
    const parsedLimit = Number(limit);
    const safeLimit = Number.isFinite(parsedLimit) && parsedLimit > 0 && parsedLimit <= 500 ? parsedLimit : 50;

    const { data, error } = await client
      .from('accounts')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(safeLimit);

    if (error) {
      throw error;
    }
    return data ?? [];
  }
}
