import { Injectable, UnauthorizedException, BadRequestException, NotImplementedException } from '@nestjs/common';

@Injectable()
export class AuthService {
  constructor() {}

  async signUp(email: string, password: string, data?: Record<string, any>) {
    throw new NotImplementedException('Signup is not available');
  }

  async loginWithEmailPassword(email: string, password: string) {
    throw new NotImplementedException('Email/password login is not available');
  }

  async refresh(refreshToken: string) {
    throw new NotImplementedException('Refresh is not available');
  }

  async getUserFromAccessToken(accessToken: string) {
    if (!accessToken) {
      throw new UnauthorizedException('Access token is required');
    }

    // Basic placeholder: accept any non-empty token and return minimal user
    return { id: 'user', token: accessToken } as any;
  }
}


