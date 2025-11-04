import { Injectable, BadRequestException } from '@nestjs/common';
import { AccountEntity } from './entities/account.entity';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ConversationEntity } from './entities/conversation.entity';
import { MessageEntity } from './entities/message.entity';

@Injectable()
export class AppService {
  constructor(
    @InjectRepository(AccountEntity) private readonly accountRepo: Repository<AccountEntity>,
    @InjectRepository(ConversationEntity) private readonly conversationRepo: Repository<ConversationEntity>,
    @InjectRepository(MessageEntity) private readonly messageRepo: Repository<MessageEntity>,
  ) {}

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

    return this.accountRepo.find({
      order: { created_at: 'DESC' as any },
    });
  }

  private async getConversations(accountId: string) {
    return this.conversationRepo.find({
      where: { account_id: accountId },
      order: { last_message_time: 'DESC' as any },
    });
  }
  
  private async getMessages(conversationId: string) {
    return this.messageRepo.find({
      where: { conversation_id: conversationId },
      order: { created_at: 'DESC' as any },
    });
  }
}
