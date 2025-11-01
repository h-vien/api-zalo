import { Injectable, UnauthorizedException, BadRequestException } from '@nestjs/common';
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
      throw new BadRequestException(error.message || 'Failed to sign up');
    }
    return result;
  }

  async loginWithEmailPassword(email: string, password: string) {
    const client = this.supabaseService.getClient();
    const { data, error } = await client.auth.signInWithPassword({ email, password });
    if (error) {
      throw new UnauthorizedException(error.message || 'Invalid credentials');
    }
    // data.session contains access_token and refresh_token
    return {
      user: data.user,
      session: {
        access_token: data.session?.access_token,
        refresh_token: data.session?.refresh_token,
        expires_at: data.session?.expires_at,
        expires_in: data.session?.expires_in,
      },
    };
  }

  async refresh(refreshToken: string) {
    if (!refreshToken) {
      throw new BadRequestException('Refresh token is required');
    }

    const client = this.supabaseService.getClient();
    const { data, error } = await client.auth.refreshSession({ refresh_token: refreshToken });
    
    if (error) {
      throw new UnauthorizedException(error.message || 'Invalid or expired refresh token');
    }

    if (!data.session) {
      throw new UnauthorizedException('Failed to refresh session');
    }

    return {
      user: data.user,
      session: {
        access_token: data.session.access_token,
        refresh_token: data.session.refresh_token,
        expires_at: data.session.expires_at,
        expires_in: data.session.expires_in,
      },
    };
  }

  async getUserFromAccessToken(accessToken: string) {
    if (!accessToken) {
      throw new UnauthorizedException('Access token is required');
    }

    const client = this.supabaseService.getClient();
    const { data, error } = await client.auth.getUser(accessToken);
    
    if (error) {
      // If token is expired, return a more specific error
      if (error.message?.includes('expired') || error.message?.includes('invalid')) {
        throw new UnauthorizedException('Access token expired or invalid. Please refresh your token.');
      }
      throw new UnauthorizedException(error.message || 'Invalid access token');
    }
    
    return data.user;
  }
}


