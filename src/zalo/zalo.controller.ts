import { Body, Controller, Get, Post, Query, Sse, MessageEvent } from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { ZaloService } from './zalo.service';
import { map } from 'rxjs/operators';
import { Observable } from 'rxjs';
import { IsInt, IsNotEmpty, IsOptional, IsString, Min } from 'class-validator';
import { Type } from 'class-transformer';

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

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  index?: number;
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
    const count = typeof body?.count === 'number' && body.count > 0 ? Math.min(body.count, 5) : 1;
    return this.zaloService.loginQRMany(count);
  }

  @Post('listener/start')
  @ApiOperation({ summary: 'Start message listener (optionally a specific session index)' })
  @ApiBody({ type: ListenerIndexDto })
  async startListener(@Body() body: ListenerIndexDto) {
    return this.zaloService.startListener(body?.index);
  }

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
    return this.zaloService.sendMessage(body.targetId, body.content, body.index);
  }
}


