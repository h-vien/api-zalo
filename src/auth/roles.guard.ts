import { CanActivate, ExecutionContext, Injectable, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ROLES_KEY, PERMISSIONS_KEY } from '../common/decorators/roles.decorator';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<string[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    const requiredPermissions = this.reflector.getAllAndOverride<string[]>(PERMISSIONS_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    // If no roles or permissions metadata is set, allow
    if (!requiredRoles && !requiredPermissions) return true;

    const req = context.switchToHttp().getRequest();
    const user = req.user;

    // Prefer Clerk claims if present
    const clerkRoles = normalizeToArray((user as any)?.publicMetadata?.roles) 
      || normalizeToArray((user as any)?.org_role)
      || [];
    const supaRoles = normalizeToArray(user?.user_metadata?.roles) 
      || normalizeToArray(user?.app_metadata?.roles)
      || [];
    const roles: string[] = [...new Set([...(clerkRoles || []), ...(supaRoles || [])])];
    const permissions: string[] = normalizeToArray((user as any)?.publicMetadata?.permissions)
      || normalizeToArray(user?.user_metadata?.permissions)
      || normalizeToArray(user?.app_metadata?.permissions)
      || [];

    // Roles: require ANY match if specified
    if (requiredRoles && requiredRoles.length > 0) {
      const hasAnyRole = requiredRoles.some((r) => roles.includes(String(r)));
      if (!hasAnyRole) throw new ForbiddenException('Insufficient role');
    }

    // Permissions: require ALL if specified
    if (requiredPermissions && requiredPermissions.length > 0) {
      const hasAllPerms = requiredPermissions.every((p) => permissions.includes(String(p)));
      if (!hasAllPerms) throw new ForbiddenException('Missing required permissions');
    }

    return true;
  }
}

function normalizeToArray(value: unknown): string[] | undefined {
  if (!value) return undefined;
  if (Array.isArray(value)) return value.map(String);
  if (typeof value === 'string') return [value];
  return undefined;
}


