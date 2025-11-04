import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Request } from 'express';
import { IS_PUBLIC_KEY } from '../common/decorators/public.decorator';
import { ClerkService } from './clerk.service';

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private readonly clerk: ClerkService, private readonly reflector: Reflector) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<Request>();
    // Allow explicitly public routes
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;
    // Allow swagger docs
    const path = req.path || '';
    if (path.startsWith('/api/v1/docs')) return true;
    const authHeader = req.headers['authorization'];
    console.log(authHeader, 'authHeader');
    let token: string | undefined;
    if (authHeader && !Array.isArray(authHeader)) {
      const [scheme, raw] = authHeader.split(' ');
      if (scheme?.toLowerCase() === 'bearer') token = raw;
    }
    // Fallback for SSE or environments where headers cannot be set: access_token query param
    if (!token) {
      const queryToken = (req.query?.['access_token'] as string | undefined) ?? undefined;
      if (queryToken) token = queryToken;
    }
    if (!token) {
      throw new UnauthorizedException('Missing access token');
    }
    console.log(token, 'token');
    try {
      const claims = await this.clerk.verifyAccessToken(token);
      (req as any).user = claims;
      return true;
    } catch (e) {
      throw new UnauthorizedException('Invalid or expired token');
    }
  }
}


