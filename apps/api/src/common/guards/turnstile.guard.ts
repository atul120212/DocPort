import {
  BadRequestException,
  CanActivate,
  ExecutionContext,
  Inject,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { TURNSTILE_VERIFIER } from '../../providers/providers.module';
import { TurnstileVerifier } from '../../providers/turnstile.provider';
import { REQUIRE_TURNSTILE_KEY } from '../decorators';

@Injectable()
export class TurnstileGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    @Inject(TURNSTILE_VERIFIER) private readonly verifier: TurnstileVerifier,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const required = this.reflector.getAllAndOverride<boolean>(REQUIRE_TURNSTILE_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required) return true;

    const req = context.switchToHttp().getRequest();
    // Logged-in staff/patients may omit turnstile if already authenticated, unless token is explicitly provided
    if (req.user && req.user.role !== 'PATIENT') {
      return true;
    }
    const token = req.body?.turnstileToken || req.headers['x-turnstile-token'];
    if (!token && req.user) {
      return true;
    }
    const ok = await this.verifier.verify(String(token || ''), req.ip);
    if (!ok) {
      throw new BadRequestException('TURNSTILE_VERIFICATION_FAILED');
    }
    return true;
  }
}
