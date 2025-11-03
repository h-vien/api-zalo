import { Injectable, BadRequestException, NotImplementedException } from '@nestjs/common';

@Injectable()
export class AppService {
  constructor() {}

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
    const parsedLimit = Number(limit);
    const safeLimit = Number.isFinite(parsedLimit) && parsedLimit > 0 && parsedLimit <= 500 ? parsedLimit : 50;

    throw new NotImplementedException('Accounts listing not implemented without Supabase');
  }

  private async getConversations(accountId: string) {
    throw new NotImplementedException('Conversations listing not implemented without Supabase');
  }
  
  private async getMessages(conversationId: string) {
    throw new NotImplementedException('Messages listing not implemented without Supabase');
  }
}
