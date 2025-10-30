import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Observable, Subject } from 'rxjs';
import Zalo from 'zca-js';
import { SupabaseService } from '../supabase/supabase.service';


type ZaloApi = any;

type ZaloMessage = any;

@Injectable()
export class ZaloService implements OnModuleInit {
  private readonly logger = new Logger(ZaloService.name);
  private sessions: ZaloApi[] = [];
  private lastQrPaths: string[] = [];
  private recentMessages: ZaloMessage[] = [];
  private loginSuccessSubject = new Subject<{ accountId?: string; imei?: string; restored?: boolean; at: number }>();
  private messageSubject = new Subject<ZaloMessage>();

  constructor(private readonly supabaseService: SupabaseService) {}

  async onModuleInit() {
    await this.restoreSessionsFromSupabase();
  }

  // SSE: streams
  onLoginSuccess(): Observable<{ accountId?: string; imei?: string; restored?: boolean; at: number }> {
    return this.loginSuccessSubject.asObservable();
  }

  onMessage(): Observable<ZaloMessage> {
    return this.messageSubject.asObservable();
  }

  // Save a session to Supabase (on successful login)
  private async saveSessionToSupabase(api: ZaloApi) {
    const imei = api.listener?.imei ?? api.ctx?.imei ?? api.imei ?? api.getOwnId();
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
  async restoreSessionsFromSupabase() {
    try {
      const client = this.supabaseService.getClient();
      const { data, error } = await client.from('zalo_sessions').select('*');
      if (error) throw error;
      if (!data) return;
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

          api.listener.on('message', (message: ZaloMessage) => {
            this.logger.log(`message event: ${JSON.stringify(message)}`);
            this.recentMessages.unshift(message);
            if (this.recentMessages.length > 100) this.recentMessages.pop();
            this.logger.log(`message event: ${JSON.stringify({ threadId: message?.threadId, type: message?.type })}`);
            this.messageSubject.next(message);
          });
          api.listener.start();
          this.logger.log(`Restored Zalo session for ${row.imei}`);
          this.sessions.push(api);
          this.loginSuccessSubject.next({ accountId: api.getOwnId?.(), imei: row.imei, restored: true, at: Date.now() });
        } catch (err) {
          this.logger.warn(`Failed to restore session ${row.imei}: ${String(err)}`);
        }
      }
    } catch (e) {
      this.logger.error('Failed to restore zalo sessions from Supabase', e);
    }
  }

  loginCallback(qr: string) {
    return new Promise((resolve, reject) => { 
      this.logger.log(`Login callback: ${JSON.stringify(qr)}`);
      resolve(qr);
    });
  }



  async loginQRMany(count = 1): Promise<{ qrImages: string[] }> {
    const qrImages: string[] = [];
    for (let i = 0; i < count; i++) {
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
              this.logger.log(`Logged in account: ${api.getOwnId?.()}`);
              await this.saveSessionToSupabase(api);
              this.startListener();
              this.loginSuccessSubject.next({ accountId: api.getOwnId?.(), restored: false, at: Date.now() });
            } catch (e) {
              this.logger.warn('Post-login handling failed');
            }
          })
          .catch((err: unknown) => {
            this.logger.error('loginQR flow error', err as any);
          });
      });
      qrImages.push(image);
    }
    return { qrImages };
  }

  async startListener(index?: number) {
    await this.restoreSessionsFromSupabase()
    const targets = typeof index === 'number' ? [this.sessions[index]] : this.sessions;
    let started = 0;
    for (const api of targets) {
      this.logger.log(`start listener: ${JSON.stringify(api)}`);

      if (!api) continue;
      api.listener.on('message', (message: ZaloMessage) => {
        this.logger.log(`message event: ${JSON.stringify(message)}`);
        this.recentMessages.unshift(message);
        if (this.recentMessages.length > 100) this.recentMessages.pop();
        this.logger.log(`message event: ${JSON.stringify({ threadId: message?.threadId, type: message?.type })}`);
        this.messageSubject.next(message);
      });
      api.listener.start();
      started += 1;
    }
    return { started };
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
      throw new Error('No active Zalo session');
    }
    return api;
  }

  // Business APIs
  async acceptFriendRequest(userId: string, index?: number) {
    const api = this.getApiOrThrow(index);
    return await api.acceptFriendRequest(userId);
  }

  async fetchAccountInfo(index?: number) {
    const api = this.getApiOrThrow(index);
    return await api.fetchAccountInfo();
  }

  async sendMessage(targetId: string, content: string, index?: number) {
    const api = this.getApiOrThrow(index);
    return await api.sendMessage(targetId, content);
  }
}


