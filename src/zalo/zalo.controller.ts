import { Body, Controller, Get, Post, Query, Sse, MessageEvent, UseInterceptors } from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { ZaloService } from './zalo.service';
import { map } from 'rxjs/operators';
import { Observable } from 'rxjs';
import { IsInt, IsNotEmpty, IsOptional, IsString, Min } from 'class-validator';
import { Type } from 'class-transformer';
import { AnyFilesInterceptor } from '@nestjs/platform-express';
import { Public } from '../common/decorators/public.decorator';

class LoginManyDto {
  count?: number;
}

class ListenerIndexDto {
  index?: number;
}

class SessionIndexQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  index?: number;
}

class AcceptFriendDto {
  @IsString()
  @IsNotEmpty()
  userId!: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  index?: number;
}

class SendMessageDto {
  @IsString()
  @IsNotEmpty()
  targetId!: string; // user or thread id per zca-js

  @IsString()
  @IsNotEmpty()
  content!: string;

  @IsString()
  @IsNotEmpty()
  threadType!: 'user' | 'group';

  @IsString()
  @IsNotEmpty()
  userId!: string;
}

class GetUserInfoDto {
  @IsString()
  @IsNotEmpty()
  userId!: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  index?: number;
}

class SendLinkDto {
  @IsString()
  @IsNotEmpty()
  targetId!: string;

  @IsString()
  @IsNotEmpty()
  url!: string;

  @IsOptional()
  @IsString()
  text?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  index?: number;
}

class SendSeenEventDto {
  @IsString()
  @IsNotEmpty()
  threadId!: string;

  @IsOptional()
  @IsString()
  messageId?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  index?: number;
}

class SendStickerDto {
  @IsString()
  @IsNotEmpty()
  targetId!: string;

  @IsString()
  @IsNotEmpty()
  stickerId!: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  index?: number;
}

class SendVideoDto {
  @IsString()
  @IsNotEmpty()
  targetId!: string;

  @IsString()
  @IsNotEmpty()
  url!: string;

  @IsOptional()
  @IsString()
  caption?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  index?: number;
}

class SendVoiceDto {
  @IsString()
  @IsNotEmpty()
  targetId!: string;

  @IsString()
  @IsNotEmpty()
  url!: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  index?: number;
}

class SendChatMessageDto {
  @IsString()
  @IsNotEmpty()
  conversationId!: string;

  @IsString()
  @IsNotEmpty()
  accountId!: string;

  @IsString()
  @IsNotEmpty()
  type!: string; // e.g., 'webchat'

  @IsString()
  @IsNotEmpty()
  accountType!: string; // e.g., 'zalouser'

  @IsString()
  @IsNotEmpty()
  senderId!: string;

  @IsString()
  @IsNotEmpty()
  content!: string;
}

@ApiTags('zalo')
@ApiBearerAuth()
@Controller('zalo')
export class ZaloController {
  constructor(private readonly zaloService: ZaloService) {}

  @Post('login-qr')
  @ApiOperation({ summary: 'Login multiple Zalo accounts via QR (headless)' })
  @ApiBody({ type: LoginManyDto })
  async loginMany(@Body() body: LoginManyDto) {
    return this.zaloService.loginQRMany();
  }

  @Public()
  @Post('listener/start')
  @ApiOperation({ summary: 'Start message listener (optionally a specific session index)' })
  @ApiBody({ type: ListenerIndexDto })
  async startListener(@Body() body: ListenerIndexDto) {
    return this.zaloService.startListener(body?.index);
  }

  @Public()
  @Post('listener/stop')
  @ApiOperation({ summary: 'Stop message listener (optionally a specific session index)' })
  @ApiBody({ type: ListenerIndexDto })
  async stopListener(@Body() body: ListenerIndexDto) {
    return this.zaloService.stopListener(body?.index);
  }

  @Get('messages/recent')
  @ApiOperation({ summary: 'Get recent listener messages (in-memory buffer)' })
  @ApiQuery({ name: 'limit', required: false, schema: { type: 'integer', minimum: 1, maximum: 100 } })
  async recent(@Query('limit') limit?: string) {
    const n = Number(limit);
    const safe = Number.isFinite(n) ? n : 50;
    return this.zaloService.getRecentMessages(safe);
  }

  @Get('status')
  @ApiOperation({ summary: 'Get Zalo sessions status' })
  async status() {
    return this.zaloService.getStatus();
  }

  @Get('qr')
  @ApiOperation({ summary: 'Get last QR image paths' })
  async qr() {
    return this.zaloService.getLastQrPaths();
  }

  @Sse('sse/login')
  @ApiOperation({ summary: 'SSE stream for Zalo login success events' })
  sseLogin(): Observable<MessageEvent> {
    return this.zaloService.onLoginSuccess().pipe(
      map((payload) => ({ data: payload }))
    );
  }
  
  @Sse('sse/messages')
  @ApiOperation({ summary: 'SSE stream for incoming Zalo messages' })
  sseMessages(): Observable<MessageEvent> {
    return this.zaloService.onMessage().pipe(
      map((message) => ({ data: message }))
    );
  }

  @Post('accept-friend-request')
  @ApiOperation({ summary: 'Accept a friend request' })
  @ApiBody({ type: AcceptFriendDto })
  async acceptFriend(@Body() body: AcceptFriendDto) {
    return this.zaloService.acceptFriendRequest(body.userId, body.index);
  }

  @Get('account')
  @ApiOperation({ summary: 'Fetch account info' })
  async account(@Query() query: SessionIndexQueryDto) {
    return this.zaloService.fetchAccountInfo(query.index);
  }

  @Post('send-message')
  @ApiOperation({ summary: 'Send a message to a user or thread' })
  @ApiBody({ type: SendMessageDto })
  async sendMessage(@Body() body: SendMessageDto) {
    return this.zaloService.sendMessage(body.targetId, body.content, body.threadType, body.userId);
  }

  @Post('message')
  @ApiOperation({ summary: 'Send a message using conversation/account payload' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({ type: SendChatMessageDto })
  @UseInterceptors(AnyFilesInterceptor())
  async sendChatMessage(@Body() body: SendChatMessageDto) {
    return this.zaloService.sendMessageToConversation(body.conversationId, body.accountId, body.content, {
      type: body.type,
      accountType: body.accountType,
      senderId: body.senderId,
    });
  }

  @Get('user-info')
  @ApiOperation({ summary: 'Get user info' })
  async getUserInfo(@Query() query: GetUserInfoDto) {
    return this.zaloService.getUserInfo(query.userId, query.index);
  }

  @Post('send-link')
  @ApiOperation({ summary: 'Send a link to a user or thread' })
  @ApiBody({ type: SendLinkDto })
  async sendLink(@Body() body: SendLinkDto) {
    return this.zaloService.sendLink(body.targetId, body.url, body.text, body.index);
  }

  @Post('send-seen')
  @ApiOperation({ summary: 'Send seen/read event' })
  @ApiBody({ type: SendSeenEventDto })
  async sendSeen(@Body() body: SendSeenEventDto) {
    return this.zaloService.sendSeenEvent(body.threadId, body.messageId, body.index);
  }

  @Post('send-sticker')
  @ApiOperation({ summary: 'Send a sticker' })
  @ApiBody({ type: SendStickerDto })
  async sendSticker(@Body() body: SendStickerDto) {
    return this.zaloService.sendSticker(body.targetId, body.stickerId, body.index);
  }

  @Post('send-video')
  @ApiOperation({ summary: 'Send a video' })
  @ApiBody({ type: SendVideoDto })
  async sendVideo(@Body() body: SendVideoDto) {
    return this.zaloService.sendVideo(body.targetId, body.url, body.caption, body.index);
  }

  @Post('send-voice')
  @ApiOperation({ summary: 'Send a voice message' })
  @ApiBody({ type: SendVoiceDto })
  async sendVoice(@Body() body: SendVoiceDto) {
    return this.zaloService.sendVoice(body.targetId, body.url, body.index);
  }
}


