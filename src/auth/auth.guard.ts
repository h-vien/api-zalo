import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Request } from 'express';
import { AuthService } from './auth.service';
import { IS_PUBLIC_KEY } from '../common/decorators/public.decorator';

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private readonly authService: AuthService, private readonly reflector: Reflector) {}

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
    try {
      const user = await this.authService.getUserFromAccessToken(token);
      (req as any).user = user;
      return true;
    } catch (e) {
      throw new UnauthorizedException('Invalid or expired token');
    }
  }
}


