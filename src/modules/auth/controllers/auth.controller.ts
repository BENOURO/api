import {
  Controller,
  Post,
  Get,
  Patch,
  Body,
  Req,
  Res,
  UseGuards,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request } from 'express';
import { Response } from 'express';
import { ConfigService } from '@nestjs/config';
import { AuthService } from '../services/auth.service';
import { RegisterDto } from '../dto/register.dto';
import { LoginDto } from '../dto/login.dto';
import { UpdateProfileDto } from '../dto/update-profile.dto';
import { ChangePasswordDto } from '../dto/change-password.dto';
import { JwtAuthGuard } from '../guards/jwt-auth.guard';
import { JwtService } from '@nestjs/jwt';
import { SessionsService } from '../services/sessions.service';

const COOKIE_NAME = 'access_token';

@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly configService: ConfigService,
    private readonly jwtService: JwtService,
    private readonly sessionsService: SessionsService,
  ) {}

  private setCookie(res: Response, token: string): void {
    const isProd = this.configService.get('NODE_ENV') === 'production';
    res.cookie(COOKIE_NAME, token, {
      httpOnly: true,
      // Must be available to all API routes (not only /api/auth/*)
      path: '/',
      sameSite: isProd ? 'strict' : 'lax',
      secure: isProd,
      maxAge: 24 * 60 * 60 * 1000,
    });
  }

  private clearCookie(res: Response): void {
    const isProd = this.configService.get('NODE_ENV') === 'production';
    res.clearCookie(COOKIE_NAME, {
      httpOnly: true,
      path: '/',
      sameSite: isProd ? 'strict' : 'lax',
      secure: isProd,
    });
  }

  @Post('register')
  async register(
    @Body() dto: RegisterDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { accessToken, user } = await this.authService.register(dto, {
      userAgent: req.headers['user-agent'],
      ip: req.ip,
    });
    this.setCookie(res, accessToken);
    return { user };
  }

  @Post('login')
  async login(
    @Body() dto: LoginDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { accessToken, user } = await this.authService.login(dto, {
      userAgent: req.headers['user-agent'],
      ip: req.ip,
    });
    this.setCookie(res, accessToken);
    return { user };
  }

  @UseGuards(JwtAuthGuard)
  @Get('me')
  me(@Req() req: Request) {
    return req.user;
  }

  @UseGuards(JwtAuthGuard)
  @Patch('me')
  async updateMe(@Req() req: Request, @Body() dto: UpdateProfileDto) {
    const userId = (req.user as { id?: string } | undefined)?.id;
    if (!userId) {
      throw new UnauthorizedException();
    }
    const user = await this.authService.updateProfile(userId, dto);
    return { user };
  }

  @UseGuards(JwtAuthGuard)
  @Post('change-password')
  async changePassword(
    @Body() dto: ChangePasswordDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const userId = (req.user as { id?: string } | undefined)?.id;
    if (!userId) {
      throw new UnauthorizedException();
    }
    const { accessToken, user } = await this.authService.changePassword(userId, dto, {
      userAgent: req.headers['user-agent'],
      ip: req.ip,
    });
    this.setCookie(res, accessToken);
    return { user };
  }

  @Post('logout')
  async logout(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const token = req?.cookies?.[COOKIE_NAME] as string | undefined;
    if (token) {
      try {
        const payload = this.jwtService.verify(token) as { sid?: unknown };
        const sid = typeof payload?.sid === 'string' ? payload.sid : null;
        if (sid) {
          await this.sessionsService.revokeSession(sid);
        }
      } catch {
        // Ignore invalid/expired tokens; logout still clears cookie.
      }
    }
    this.clearCookie(res);
    return { ok: true };
  }

}
