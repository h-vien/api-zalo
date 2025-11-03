import { Module } from '@nestjs/common';
import { DbModule } from '../db/db.module';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ZaloSessionEntity } from '../entities/zalo-session.entity';
import { AccountEntity } from '../entities/account.entity';
import { ProfileEntity } from '../entities/profile.entity';
import { ConversationEntity } from '../entities/conversation.entity';
import { MessageEntity } from '../entities/message.entity';
import { ZaloService } from './zalo.service';
import { ZaloController } from './zalo.controller';

@Module({
  imports: [
    DbModule,
    TypeOrmModule.forFeature([
      ZaloSessionEntity,
      AccountEntity,
      ProfileEntity,
      ConversationEntity,
      MessageEntity,
    ]),
  ],
  providers: [ZaloService],
  controllers: [ZaloController],
  exports: [ZaloService],
})
export class ZaloModule {}


