import { Injectable } from '@nestjs/common';
import { SupabaseService } from '../supabase/supabase.service';

@Injectable()
export class AuthService {
  constructor(private readonly supabaseService: SupabaseService) {}

  async signUp(email: string, password: string, data?: Record<string, any>) {
    const client = this.supabaseService.getClient();
    const { data: result, error } = await client.auth.signUp({
      email,
      password,
      options: data ? { data } : undefined,
    });
    if (error) {
      throw error;
    }
    return result;
  }

  async loginWithEmailPassword(email: string, password: string) {
    const client = this.supabaseService.getClient();
    const { data, error } = await client.auth.signInWithPassword({ email, password });
    if (error) {
      throw error;
    }
    // data.session contains access_token and refresh_token
    return data;
  }

  async refresh(refreshToken: string) {
    const client = this.supabaseService.getClient();
    const { data, error } = await client.auth.refreshSession({ refresh_token: refreshToken });
    if (error) {
      throw error;
    }
    return data;
  }

  async getUserFromAccessToken(accessToken: string) {
    const client = this.supabaseService.getClient();
    const { data, error } = await client.auth.getUser(accessToken);
    if (error) {
      throw error;
    }
    return data.user;
  }
}


