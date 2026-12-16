import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { AuthUser, IS_PUBLIC_KEY } from '../decorators';

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwtService: JwtService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    const req = context.switchToHttp().getRequest();
    const authHeader: string | undefined = req.headers.authorization;
    const cookieToken: string | undefined = req.cookies?.adf_access_token;
    const rawToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : cookieToken;

    if (rawToken) {
      try {
        const payload = await this.jwtService.verifyAsync<AuthUser>(rawToken, {
          secret: process.env.JWT_ACCESS_SECRET || 'change-me-access-secret-min-32-chars-dev-only',
        });
        req.user = payload;
        return true;
      } catch {
        if (!isPublic) {
          throw new UnauthorizedException('INVALID_OR_EXPIRED_TOKEN');
        }
      }
    }

    if (isPublic) {
      return true;
    }

    throw new UnauthorizedException('AUTH_REQUIRED');
  }
}
