import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { MessageEntity } from '../entities/message.entity';

@Injectable()
export class MessagesService {
  constructor(
    @InjectRepository(MessageEntity) private readonly messageRepo: Repository<MessageEntity>,
  ) {}

  async getMessages(limit = 50) {
    const safeLimit = Math.max(1, Math.min(500, limit));
    return this.messageRepo.find({
      order: { created_at: 'DESC' as any },
      take: safeLimit,
    });
  }
}


