import { BadRequestException, ConsoleLogger, Injectable, InternalServerErrorException, Logger, NotFoundException, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Observable, Subject } from 'rxjs';
import Zalo from 'zca-js';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ZaloSessionEntity } from '../entities/zalo-session.entity';
import { AccountEntity } from '../entities/account.entity';
import { ProfileEntity } from '../entities/profile.entity';
import { ConversationEntity } from '../entities/conversation.entity';
import { MessageEntity } from '../entities/message.entity';



type ZaloApi = any;

type ZaloMessage = any;

@Injectable()
export class ZaloService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ZaloService.name);
  private sessions: ZaloApi[] = [];
  private profiles: any = [];
  private lastQrPaths: string[] = [];
  private recentMessages: ZaloMessage[] = [];
  private loginSuccessSubject = new Subject<{ accountId?: string; imei?: string; restored?: boolean; at: number }>();
  private messageSubject = new Subject<ZaloMessage>();
  private healthCheckInterval?: NodeJS.Timeout;
  private reconnectTimeout?: NodeJS.Timeout;
  private lastMessageAt = Date.now();
  private backoffMs = 1000; // start at 1s
  private readonly maxBackoffMs = 60_000; // cap at 60s
  private isStarting = false;

  constructor(
    @InjectRepository(ZaloSessionEntity) private readonly sessionRepo: Repository<ZaloSessionEntity>,
    @InjectRepository(AccountEntity) private readonly accountRepo: Repository<AccountEntity>,
    @InjectRepository(ProfileEntity) private readonly profileRepo: Repository<ProfileEntity>,
    @InjectRepository(ConversationEntity) private readonly conversationRepo: Repository<ConversationEntity>,
    @InjectRepository(MessageEntity) private readonly messageRepo: Repository<MessageEntity>,
  ) { }

  // SSE: streams
  onLoginSuccess(): Observable<{ accountId?: string; imei?: string; restored?: boolean; at: number }> {
    return this.loginSuccessSubject.asObservable();
  }

  onMessage(): Observable<ZaloMessage> {
    return this.messageSubject.asObservable();
  }

  async onModuleInit() {
    this.logger.log('ZaloService initializing - starting always-on listener');
    this.startListenersWithBackoff(0);
    this.startHealthMonitor();
  }

  async onModuleDestroy() {
    if (this.healthCheckInterval) clearInterval(this.healthCheckInterval);
    if (this.reconnectTimeout) clearTimeout(this.reconnectTimeout);
    try {
      for (const api of this.sessions) {
        try { api?.listener?.stop?.(); } catch {}
      }
    } catch {}
  }

  private startHealthMonitor() {
    if (this.healthCheckInterval) clearInterval(this.healthCheckInterval);
    this.healthCheckInterval = setInterval(() => {
      const idleMs = Date.now() - this.lastMessageAt;
      // If no messages for 5 minutes, attempt restart
      if (idleMs > 5 * 60_000) {
        this.logger.warn('Listener idle detected (>5m). Attempting restart.');
        this.startListenersWithBackoff(0);
      }
    }, 60_000);
  }

  private startListenersWithBackoff(initialDelayMs: number) {
    if (this.isStarting) return;
    this.isStarting = true;
    const schedule = (delay: number) => {
      if (this.reconnectTimeout) clearTimeout(this.reconnectTimeout);
      this.reconnectTimeout = setTimeout(async () => {
        try {
          await this.restoreSessionsFromSupabase();
          // Success: reset backoff
          this.backoffMs = 1000;
          this.isStarting = false;
          this.logger.log('Listeners started/restored successfully');
        } catch (e) {
          this.logger.error('Failed to (re)start listeners, scheduling retry', e as any);
          this.backoffMs = Math.min(this.backoffMs * 2, this.maxBackoffMs);
          this.isStarting = false;
          schedule(this.backoffMs);
        }
      }, Math.max(0, initialDelayMs));
    };
    schedule(initialDelayMs);
  }

  // Save a session to DB (on successful login)
  private async saveSessionToSupabase(api: ZaloApi) {
    const imei = api.listener?.ctx?.imei ?? api.ctx?.imei ?? api.imei ?? api.getOwnId();
    const userAgent = api.listener?.userAgent ?? api.ctx?.userAgent ?? undefined;
    // The cookies property might be in different places depending on zca-js
    const cookies = api.listener?.ctx?.cookie ?? api.cookies ?? api.ctx?.cookie ?? {};
    try {
      await this.sessionRepo.save({
        user_id: api.getOwnId?.() ?? '',
        imei: imei ?? null,
        user_agent: userAgent ?? null,
        cookies,
      });
      this.logger.log(`Saved zalo session ${imei}`);
    } catch (error) {
      this.logger.error('Failed to save zalo session', error);
    }
  }

  // Load and restore sessions from DB (on boot)
  async restoreSessionsFromSupabase(): Promise<{ restored: number; errors: string[] }> {
    const errors: string[] = [];
    let restored = 0;
    try {
      const data = await this.sessionRepo.find();
      if (!data) return { restored, errors };
      const ZaloClass = (Zalo as any).Zalo;
      for (const row of data) {
        try {
          // Relogin using cookies/imei/userAgent if possible
          const zalo = new ZaloClass({ selfListen: true, checkUpdate: true, logging: false });
          const api: ZaloApi = await new Promise((resolve) => {
            zalo.login({
              cookie: row.cookies,
              imei: row.imei,
              userAgent: row.user_agent,
            }).then((api: ZaloApi) => {
              resolve(api);
            }).catch(async (err: any) => {
              if (err.message.includes('Đăng nhập thất bại')) {
                console.log('Đăng nhập thất bại', row.user_id);
                await this.accountRepo.update({ user_id: row.user_id }, { status: 'offline' });
              }
              resolve(null);
            });
          });

          if (!api) continue;


          const profile = await api.fetchAccountInfo();

          api.listener.on('message', async (message: ZaloMessage) => {
            this.logger.log(`message event: ${JSON.stringify(message)}`);
            this.lastMessageAt = Date.now();

            let profile = null
            const type = message.type === 0 ? 'user' : 'group';
            if (type === 'user') {
              const res = await api.getUserInfo(message.threadId);
              profile = { profile: res.changed_profiles[message.threadId] };
              await this.profileRepo.save({
                id: message.data.uidFrom,
                name: profile.profile.zaloName,
                avatar: profile.profile.avatar,
                is_me: message.isSelf,
              });
              await this.conversationRepo.save({
                id: message.threadId,
                account_id: api.getOwnId?.(),
                name: profile.profile.zaloName,
                avatar: profile.profile.avatar,
                type: 'user',
                last_message: message.data.content,
                last_message_time: new Date(),
                last_message_type: message.data.msgType,
              });
            } else if (type === 'group') {
                const res = await api.getGroupInfo(message.threadId);
                const groupProfile = res.gridInfoMap[message.threadId];
                await this.conversationRepo.save({
                  id: message.threadId,
                  account_id: api.getOwnId?.(),
                  name: groupProfile.name,
                  avatar: groupProfile.fullAvt,
                  type: 'group',
                  last_message: message.data.content,
                  last_message_time: new Date(),
                  last_message_type: message.data.msgType,
                });
            }


            await this.messageRepo.save({
              id: message.data.messageId,
              conversation_id: message.threadId,
              sender_id: message.data.uidFrom,
              content: message.data.content,
              type: message.data.msgType,
              raw_data: message.data,
            } as any);

            this.recentMessages.unshift(message);
            if (this.recentMessages.length > 100) this.recentMessages.pop();
            this.logger.log(`message event: ${JSON.stringify({ threadId: message?.threadId, type: message?.type })}`);
            this.messageSubject.next(message);
          });
          api.listener.start();
          this.logger.log(`Restored Zalo session for ${row.imei}`);
          this.sessions.push(api);
          this.profiles.push(profile);
          restored += 1;
          this.loginSuccessSubject.next({ accountId: api.getOwnId?.(), imei: row.imei ?? '', restored: true, at: Date.now() });
        } catch (err: any) {
          if (err.message.includes('Đăng nhập thất bại')) {
            console.log('Đăng nhập thất bại',);
          }
          this.logger.error('Failed to restore session', err);
          errors.push(err);
        }
      }
    } catch (e: any) {
      this.logger.error('Failed to restore zalo sessions from DB', e);
      errors.push(e);
    }
    return { restored, errors };
  }

  loginCallback(qr: string) {
    return new Promise((resolve, reject) => {
      this.logger.log(`Login callback: ${JSON.stringify(qr)}`);
      resolve(qr);
    });
  }



  async loginQRMany(count = 1): Promise<{ image: string }> {
    const ZaloClass = (Zalo as any).Zalo;
    const zalo = new ZaloClass({ selfListen: true, checkUpdate: true, logging: false });
    const image = await new Promise<string>((resolve) => {
      let resolved = false;
      void zalo
        .loginQR({}, (event: any) => {
          if (!resolved && event?.type === 0 && event?.data?.image) {
            resolved = true;
            const img: string = event.data.image;
            this.logger.log('QR generated');
            this.lastQrPaths.push(img);
            resolve(img);
          }
        })
        .then(async (api: ZaloApi) => {
          try {
            this.sessions.push(api);
            await this.saveSessionToSupabase(api);
            const account = await api.fetchAccountInfo();
            await this.accountRepo.save({
              id: api.getOwnId?.(),
              user_id: account.profile.userId,
              name: account.profile.displayName,
              phone: account.profile.phoneNumber,
              avatar: account.profile.avatar,
              account_type: 'zalouser',
            });
            this.loginSuccessSubject.next({ accountId: api.getOwnId?.(), restored: false, at: Date.now() });
          } catch (e) {
            this.logger.warn('Post-login handling failed');
          }
        })
        .catch((err: unknown) => {
          this.logger.error('loginQR flow error', err as any);
        });
    });
    return { image };
  }

  async startListener(index?: number) {
    try {
      await this.restoreSessionsFromSupabase();

    } catch (e) {
      this.logger.error('Failed to start listener', e);
      throw new BadRequestException(`${e?.message || String(e)}`);
    }
  }

  stopListener(index?: number) {
    const targets = typeof index === 'number' ? [this.sessions[index]] : this.sessions;
    let stopped = 0;
    for (const api of targets) {
      if (!api) continue;
      try {
        api.listener.stop();
        stopped += 1;
      } catch (e) {
        this.logger.warn('stop listener failed');
      }
    }
    return { stopped };
  }

  getRecentMessages(limit = 50) {
    const safe = Math.max(1, Math.min(100, limit));
    return this.recentMessages.slice(0, safe);
  }

  getStatus() {
    const accounts = this.sessions.map((api) => api.getOwnId?.()).filter(Boolean);
    return { sessions: this.sessions.length, accounts };
  }

  getLastQrPaths() {
    return { qrPaths: this.lastQrPaths.slice(-5) };
  }

  // Utilities for API access
  private getApiOrThrow(userId?: string): ZaloApi {
    const profile = this.profiles.find((profile: any) => profile.profile.userKey === userId);
    const api = this.sessions.find((api) => api.getOwnId?.() === profile.profile?.userId);
    if (!api) {
      throw new NotFoundException('No active Zalo session');
    }
    return api;
  }

  // Business APIs
  async acceptFriendRequest(userId: string, index?: number) {
    try {
      if (!userId) throw new BadRequestException('userId is required');
      const api = this.getApiOrThrow();
      return await api.acceptFriendRequest(userId);
    } catch (err: any) {
      this.logger.error('acceptFriendRequest failed', err);
      if (err instanceof BadRequestException || err instanceof NotFoundException) throw err;
      throw new InternalServerErrorException('Failed to accept friend request');
    }
  }

  async fetchAccountInfo(index?: number) {
    try {
      const api = this.getApiOrThrow();
      return await api.fetchAccountInfo();
    } catch (err: any) {
      this.logger.error('fetchAccountInfo failed', err);
      if (err instanceof NotFoundException) throw err;
      throw new InternalServerErrorException('Failed to fetch account info');
    }
  }

  async sendMessage(targetId: string, content: string, threadType: 'user' | 'group', userId: string) {
    try {
      if (!targetId || !content) throw new BadRequestException('targetId and content are required');
      const api = this.getApiOrThrow(userId);

    } catch (err: any) {
      this.logger.error('sendMessage failed', err);
      if (err instanceof BadRequestException || err instanceof NotFoundException) throw err;
      throw new InternalServerErrorException('Failed to send message');
    }
  }

  async sendMessageToConversation(conversationId: string, accountId: string, content: string, meta?: { type?: string; accountType?: string; senderId?: string; }) {
    try {
      if (!conversationId || !accountId || !content) {
        throw new BadRequestException('conversationId, accountId and content are required');
      }
      const api = this.getApiOrThrow(accountId);

      const ZaloType = (Zalo as any).ThreadType

      const result = await api.sendMessage(content, conversationId, ZaloType.User);
      // Best-effort persistence mirroring listener behavior
      try {
        await this.conversationRepo.save({
          id: conversationId,
          account_id: api.getOwnId?.(),
          last_message: content,
          last_message_time: new Date(),
          last_message_type: 'text',
          type: 'user',
        } as any);
        await this.messageRepo.save({
          conversation_id: conversationId,
          sender_id: meta?.senderId ?? api.getOwnId?.(),
          content,
          type: 'text',
          raw_data: { meta },
        } as any);
      } catch (persistErr) {
        this.logger.warn('sendMessageToConversation persistence warning');
      }
      return result;
    } catch (err: any) {
      this.logger.error('sendMessageToConversation failed', err);
      if (err instanceof BadRequestException || err instanceof NotFoundException) throw err;
      throw new InternalServerErrorException('Failed to send message');
    }
  }

  async getUserInfo(userId: string, index?: number) {
    try {
      if (!userId) throw new BadRequestException('userId is required');
      const api = this.getApiOrThrow(userId);
      return await api.getUserInfo(userId);
    } catch (err: any) {
      this.logger.error('getUserInfo failed', err);
      if (err instanceof BadRequestException || err instanceof NotFoundException) throw err;
      throw new InternalServerErrorException('Failed to get user info');
    }
  }

  async sendLink(targetId: string, url: string, text?: string, index?: number) {
    try {
      if (!targetId || !url) throw new BadRequestException('targetId and url are required');
      const api = this.getApiOrThrow();
      return await api.sendLink(targetId, url, text);
    } catch (err: any) {
      this.logger.error('sendLink failed', err);
      if (err instanceof BadRequestException || err instanceof NotFoundException) throw err;
      throw new InternalServerErrorException('Failed to send link');
    }
  }

  async sendSeenEvent(threadId: string, messageId?: string, index?: number) {
    try {
      if (!threadId) throw new BadRequestException('threadId is required');
      const api = this.getApiOrThrow();
      return await api.sendSeenEvent(threadId, messageId);
    } catch (err: any) {
      this.logger.error('sendSeenEvent failed', err);
      if (err instanceof BadRequestException || err instanceof NotFoundException) throw err;
      throw new InternalServerErrorException('Failed to send seen event');
    }
  }

  async sendSticker(targetId: string, stickerId: string | number, index?: number) {
    try {
      if (!targetId || !stickerId) throw new BadRequestException('targetId and stickerId are required');
      const api = this.getApiOrThrow();
      return await api.sendSticker(targetId, stickerId);
    } catch (err: any) {
      this.logger.error('sendSticker failed', err);
      if (err instanceof BadRequestException || err instanceof NotFoundException) throw err;
      throw new InternalServerErrorException('Failed to send sticker');
    }
  }

  async sendVideo(targetId: string, url: string, caption?: string, index?: number) {
    try {
      if (!targetId || !url) throw new BadRequestException('targetId and url are required');
      const api = this.getApiOrThrow();
      return await api.sendVideo(targetId, url, caption);
    } catch (err: any) {
      this.logger.error('sendVideo failed', err);
      if (err instanceof BadRequestException || err instanceof NotFoundException) throw err;
      throw new InternalServerErrorException('Failed to send video');
    }
  }

  async sendVoice(targetId: string, url: string, index?: number) {
    try {
      if (!targetId || !url) throw new BadRequestException('targetId and url are required');
      const api = this.getApiOrThrow();
      return await api.sendVoice(targetId, url);
    } catch (err: any) {
      this.logger.error('sendVoice failed', err);
      if (err instanceof BadRequestException || err instanceof NotFoundException) throw err;
      throw new InternalServerErrorException('Failed to send voice');
    }
  }
}


