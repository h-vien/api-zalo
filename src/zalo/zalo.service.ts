import { BadRequestException, ConsoleLogger, Injectable, InternalServerErrorException, Logger, NotFoundException } from '@nestjs/common';
import { Observable, Subject } from 'rxjs';
import Zalo from 'zca-js';
import { SupabaseService } from '../supabase/supabase.service';



type ZaloApi = any;

type ZaloMessage = any;

@Injectable()
export class ZaloService {
  private readonly logger = new Logger(ZaloService.name);
  private sessions: ZaloApi[] = [];
  private profile: any = {};
  private lastQrPaths: string[] = [];
  private recentMessages: ZaloMessage[] = [];
  private loginSuccessSubject = new Subject<{ accountId?: string; imei?: string; restored?: boolean; at: number }>();
  private messageSubject = new Subject<ZaloMessage>();

  constructor(private readonly supabaseService: SupabaseService) { }

  // SSE: streams
  onLoginSuccess(): Observable<{ accountId?: string; imei?: string; restored?: boolean; at: number }> {
    return this.loginSuccessSubject.asObservable();
  }

  onMessage(): Observable<ZaloMessage> {
    return this.messageSubject.asObservable();
  }

  // Save a session to Supabase (on successful login)
  private async saveSessionToSupabase(api: ZaloApi) {
    const imei = api.listener?.ctx?.imei ?? api.ctx?.imei ?? api.imei ?? api.getOwnId();
    const userAgent = api.listener?.userAgent ?? api.ctx?.userAgent ?? undefined;
    // The cookies property might be in different places depending on zca-js
    const cookies = api.listener?.ctx?.cookie ?? api.cookies ?? api.ctx?.cookie ?? {};
    try {
      const client = this.supabaseService.getClient();
      const { error } = await client.from('zalo_sessions').upsert(
        [{ imei, user_agent: userAgent, cookies }],
        { onConflict: 'imei' }
      );
      if (error) throw error;
      this.logger.log(`Saved zalo session ${imei}`);
    } catch (error) {
      this.logger.error('Failed to save zalo session', error);
    }
  }

  // Load and restore sessions from Supabase (on boot)
  async restoreSessionsFromSupabase(): Promise<{ restored: number; errors: string[] }> {
    const errors: string[] = [];
    let restored = 0;
    try {
      const client = this.supabaseService.getClient();
      const { data, error } = await client.from('zalo_sessions').select('*');
      if (error) {
        const msg = `Failed to fetch zalo sessions from Supabase: ${error.message || error}`;
        this.logger.error('Failed to fetch zalo sessions from Supabase', error);
        errors.push(msg);
        return { restored, errors };
      }
      if (!data) return { restored, errors };
      const ZaloClass = (Zalo as any).Zalo;
      for (const row of data) {
        try {
          // Relogin using cookies/imei/userAgent if possible
          const zalo = new ZaloClass({ selfListen: true, checkUpdate: true, logging: false });
          const api: ZaloApi = await zalo.login({
            cookie: row.cookies,
            imei: row.imei,
            userAgent: row.user_agent,
          });

          api.listener.on('message', async (message: ZaloMessage) => {
            this.logger.log(`message event: ${JSON.stringify(message)}`);

            let profiles = null

            const res = await api.getUserInfo(message.threadId);  
            profiles = { profile: res.changed_profiles[message.threadId] };

            await this.supabaseService.getClient().from('profiles').upsert({
              id: message.threadId,
              name: profiles.profile.zaloName,
              avatar: profiles.profile.avatar,
              is_me: message.isSelf,
            }, { onConflict: 'id' });

            const { data, error } = await this.supabaseService.getClient().from('conversations').upsert({
              id: message.threadId,
              account_id: api.getOwnId?.(),
              name: profiles.profile.zaloName,
              avatar: profiles.profile.avatar,
              type: message.type === 0 ? 'user' : 'group',
              last_message: message.data.content,
              last_message_time: new Date(),
              last_message_type: message.data.msgType,
            }, { onConflict: 'id' });
            const { error: messageError } = await this.supabaseService.getClient().from('messages').upsert({
              id: message.data.messageId,
              conversation_id: message.threadId,
              sender_id: message.data.uidFrom,
              content: message.data.content,
              type: message.data.msgType,
              raw_data: JSON.stringify(message.data),
            });
            if (messageError) throw messageError; 

            this.recentMessages.unshift(message);
            if (this.recentMessages.length > 100) this.recentMessages.pop();
            this.logger.log(`message event: ${JSON.stringify({ threadId: message?.threadId, type: message?.type })}`);
            this.messageSubject.next(message);
          });
          api.listener.start();
          this.logger.log(`Restored Zalo session for ${row.imei}`);
          this.sessions.push(api);
          restored += 1;
          this.loginSuccessSubject.next({ accountId: api.getOwnId?.(), imei: row.imei, restored: true, at: Date.now() });
        } catch (err: any) {
          this.logger.error('Failed to restore session', err);
          errors.push(err);
        }
      }
    } catch (e: any) {
      this.logger.error('Failed to restore zalo sessions from Supabase', e);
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
            const { error } = await this.supabaseService.getClient().from('accounts').upsert({
              id: api.getOwnId?.(),
              user_id: account.profile.userId,
              name: account.profile.displayName,
              phone: account.profile.phoneNumber,
              avatar: account.profile.avatar,
              account_type: 'zalouser',
            });
            if (error) throw error;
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
      this.profile = await this.fetchAccountInfo(0);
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
  private getApiOrThrow(index?: number): ZaloApi {
    const api = typeof index === 'number' ? this.sessions[index] : this.sessions[0];
    if (!api) {
      throw new NotFoundException('No active Zalo session');
    }
    return api;
  }

  // Business APIs
  async acceptFriendRequest(userId: string, index?: number) {
    try {
      if (!userId) throw new BadRequestException('userId is required');
      const api = this.getApiOrThrow(index);
      return await api.acceptFriendRequest(userId);
    } catch (err: any) {
      this.logger.error('acceptFriendRequest failed', err);
      if (err instanceof BadRequestException || err instanceof NotFoundException) throw err;
      throw new InternalServerErrorException('Failed to accept friend request');
    }
  }

  async fetchAccountInfo(index?: number) {
    try {
      const api = this.getApiOrThrow(index);
      return await api.fetchAccountInfo();
    } catch (err: any) {
      this.logger.error('fetchAccountInfo failed', err);
      if (err instanceof NotFoundException) throw err;
      throw new InternalServerErrorException('Failed to fetch account info');
    }
  }

  async sendMessage(targetId: string, content: string, index?: number) {
    try {
      if (!targetId || !content) throw new BadRequestException('targetId and content are required');
      const api = this.getApiOrThrow(index);
      return await api.sendMessage(targetId, content);
    } catch (err: any) {
      this.logger.error('sendMessage failed', err);
      if (err instanceof BadRequestException || err instanceof NotFoundException) throw err;
      throw new InternalServerErrorException('Failed to send message');
    }
  }

  async getUserInfo(userId: string, index?: number) {
    try {
      if (!userId) throw new BadRequestException('userId is required');
      const api = this.getApiOrThrow(index);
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
      const api = this.getApiOrThrow(index);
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
      const api = this.getApiOrThrow(index);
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
      const api = this.getApiOrThrow(index);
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
      const api = this.getApiOrThrow(index);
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
      const api = this.getApiOrThrow(index);
      return await api.sendVoice(targetId, url);
    } catch (err: any) {
      this.logger.error('sendVoice failed', err);
      if (err instanceof BadRequestException || err instanceof NotFoundException) throw err;
      throw new InternalServerErrorException('Failed to send voice');
    }
  }
}


