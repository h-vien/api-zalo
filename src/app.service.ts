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
    if (action === 'get-conversations') {
      return this.getConversations(rest.accountId);
    }
    if (action === 'get-messages') {
      return this.getMessages(rest.conversationId);
    }
    throw new BadRequestException('Invalid action. Supported: get-accounts, get-conversations');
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

  private async getConversations(accountId: string) {
    const client = this.supabaseService.getClient();
    const { data, error } = await client
      .from('conversations')
      .select('*')
      .eq('account_id', accountId)
      .order('last_message_time', { ascending: false });
    if (error) throw error;
    return data ?? [];
  }
  
  private async getMessages(conversationId: string) {
    const client = this.supabaseService.getClient();
    const { data, error } = await client
      .from('messages')
      .select('*, sender:sender_id(*)')
      .eq('conversation_id', conversationId)
      .order('created_at', { ascending: false });
    if (error) throw error;
    return data ?? [];
  }
}
