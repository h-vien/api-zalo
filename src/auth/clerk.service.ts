import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

// Clerk SDK imports; ensure @clerk/clerk-sdk-node is installed in your project
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { verifyToken } = require('@clerk/clerk-sdk-node');

@Injectable()
export class ClerkService {
  private issuer: string | undefined;
  private secretKey: string | undefined;

  constructor(private readonly configService: ConfigService) {
    this.issuer = this.configService.get<string>('CLERK_JWT_ISSUER');
    this.secretKey = this.configService.get<string>('CLERK_SECRET_KEY');
  }

  async verifyAccessToken(accessToken: string): Promise<any> {
    if (!accessToken) throw new UnauthorizedException('Missing access token');
    try {
      const payload = await verifyToken(accessToken, {
        issuer: this.issuer,
        secretKey: this.secretKey,
      });
      return payload;
    } catch (e) {
      throw new UnauthorizedException('Invalid or expired token');
    }
  }
}


