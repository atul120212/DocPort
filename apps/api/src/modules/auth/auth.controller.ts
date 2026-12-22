import { Body, Controller, Get, HttpCode, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  refreshTokenSchema,
  requestOtpSchema,
  staffLoginSchema,
  verifyOtpSchema,
  verifyTotpSetupSchema,
} from '../../shared';
import { Request } from 'express';
import { z } from 'zod';
import { AuthUser, CurrentUser, Public, RateLimit, RequireTurnstile } from '../../common/decorators';
import { AuthService } from './auth.service';
import { publicAuthConfig } from '../../providers/supabase';
import { mobileMethod } from '../../providers/sms';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Get('options')
  options() {
    return { supabase: publicAuthConfig(process.env), mobile: mobileMethod(process.env) };
  }

  @Public()
  @RequireTurnstile()
  @RateLimit({ limit: 10, windowSeconds: 60, keyBy: 'ip' })
  @Post('supabase')
  @HttpCode(200)
  supabase(@Body() body: unknown, @Req() req: Request) {
    const { accessToken } = z.object({ accessToken: z.string().min(20).max(16384) }).parse(body);
    return this.authService.loginSupabase(accessToken, req.ip);
  }

  @Public()
  @RequireTurnstile()
  @RateLimit({ limit: 10, windowSeconds: 60, keyBy: 'ip' })
  @Post('phone-email')
  @HttpCode(200)
  phoneEmail(@Body() body: unknown, @Req() req: Request) {
    const dto = z.object({
      userJsonUrl: z.string().max(512),
      name: verifyOtpSchema.shape.name,
    }).parse(body);
    return this.authService.verifyPhoneEmail(dto.userJsonUrl, dto.name, req.ip);
  }

  @Public()
  @RequireTurnstile()
  @RateLimit({ limit: 10, windowSeconds: 60, keyBy: 'ip_and_phone' })
  @Post('otp/request')
  @HttpCode(200)
  requestOtp(@Body() body: z.infer<typeof requestOtpSchema>, @Req() req: Request) {
    const dto = requestOtpSchema.parse(body);
    return this.authService.requestOtp(dto, req.ip);
  }

  @Public()
  @RateLimit({ limit: 15, windowSeconds: 60, keyBy: 'ip_and_phone' })
  @Post('otp/verify')
  @HttpCode(200)
  verifyOtp(@Body() body: z.infer<typeof verifyOtpSchema>, @Req() req: Request) {
    const dto = verifyOtpSchema.parse(body);
    return this.authService.verifyOtp(dto, req.ip);
  }

  @Public()
  @RateLimit({ limit: 10, windowSeconds: 60, keyBy: 'ip' })
  @Post('login')
  @HttpCode(200)
  staffLogin(@Body() body: z.infer<typeof staffLoginSchema>, @Req() req: Request) {
    const dto = staffLoginSchema.parse(body);
    return this.authService.staffLogin(dto, req.ip);
  }

  @Public()
  @Post('refresh')
  @HttpCode(200)
  refresh(@Body() body: z.infer<typeof refreshTokenSchema>) {
    const dto = refreshTokenSchema.parse(body);
    return this.authService.refresh(dto);
  }

  @Public()
  @Post('logout')
  @HttpCode(200)
  logout(@Body() body: { refreshToken?: string }) {
    return this.authService.logout(body?.refreshToken);
  }

  @ApiBearerAuth()
  @Get('me')
  getMe(@CurrentUser() user: AuthUser) {
    return this.authService.getMe(user);
  }

  @ApiBearerAuth()
  @Post('2fa/setup')
  setup2fa(@CurrentUser() user: AuthUser) {
    return this.authService.setupTotp(user);
  }

  @ApiBearerAuth()
  @Post('2fa/enable')
  enable2fa(@CurrentUser() user: AuthUser, @Body() body: z.infer<typeof verifyTotpSetupSchema>) {
    const dto = verifyTotpSetupSchema.parse(body);
    return this.authService.enableTotp(user, dto.code);
  }
}
