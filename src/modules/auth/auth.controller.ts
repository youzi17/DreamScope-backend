import {
  Controller,
  Post,
  Body,
  Get,
  UseGuards,
  NotFoundException,
  UnauthorizedException,
  Res,
  Req,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { AuthService, AuthResult } from './auth.service';
import { RegisterDto, LoginDto } from './dto/auth.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { CurrentUserInfo } from '../../common/decorators/current-user.decorator';
import { UserService } from '../user/user.service';

/** refresh_token Cookie 名称，统一管理避免拼写错误 */
const REFRESH_TOKEN_COOKIE = 'refresh_token';

/**
 * refresh_token Cookie 配置
 *
 * httpOnly：JS 无法读取，防 XSS（这是改用 Cookie 的核心原因）
 * secure：仅 HTTPS 传输，生产环境开启
 * sameSite=strict：不随跨站请求发送，防 CSRF
 * path=/api/auth：只在 /api/auth 路径下发送，减少 Cookie 暴露范围
 */
const REFRESH_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'strict' as const,
  path: '/api/auth',
  maxAge: 7 * 24 * 60 * 60 * 1000, // 7 天，单位 ms
};

/**
 * 认证控制器
 *
 * 职责：HTTP 层处理（Cookie 读写、响应格式），业务逻辑全在 AuthService。
 * refresh_token 通过 HttpOnly Cookie 传输，不出现在响应体或请求体中。
 */
@ApiTags('认证')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly userService: UserService,
  ) {}

  @Post('register')
  @ApiOperation({ summary: '用户注册（手机号+密码）' })
  async register(
    @Body() dto: RegisterDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResult> {
    const { rawRefreshToken, ...result } = await this.authService.register(dto);
    res.cookie(REFRESH_TOKEN_COOKIE, rawRefreshToken, REFRESH_COOKIE_OPTIONS);
    return result;
  }

  @Post('login')
  @ApiOperation({ summary: '用户登录（手机号+密码）' })
  async login(
    @Body() dto: LoginDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResult> {
    const { rawRefreshToken, ...result } = await this.authService.login(dto);
    res.cookie(REFRESH_TOKEN_COOKIE, rawRefreshToken, REFRESH_COOKIE_OPTIONS);
    return result;
  }

  /**
   * 刷新 access_token
   * refresh_token 从 HttpOnly Cookie 读取，JS 无法伪造
   */
  @Post('refresh')
  @ApiOperation({
    summary: '刷新 access_token（refresh_token 从 Cookie 读取）',
  })
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<Pick<AuthResult, 'accessToken'>> {
    const rawRefreshToken = (req.cookies as Record<string, string>)[
      REFRESH_TOKEN_COOKIE
    ];
    if (!rawRefreshToken) {
      throw new UnauthorizedException('未登录，请重新登录');
    }
    const { rawRefreshToken: newRawToken, ...result } =
      await this.authService.refresh(rawRefreshToken);
    res.cookie(REFRESH_TOKEN_COOKIE, newRawToken, REFRESH_COOKIE_OPTIONS);
    return { accessToken: result.accessToken };
  }

  /** 登出：吊销数据库中的 refresh_token + 清除 Cookie */
  @Post('logout')
  @ApiOperation({ summary: '登出（吊销 refresh_token + 清除 Cookie）' })
  async logout(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    const rawRefreshToken = (req.cookies as Record<string, string>)[
      REFRESH_TOKEN_COOKIE
    ];
    // 有 Cookie 时吊销数据库记录，无 Cookie 时仅清除（幂等）
    if (rawRefreshToken) {
      await this.authService.revokeByRawToken(rawRefreshToken);
    }
    res.clearCookie(REFRESH_TOKEN_COOKIE, { path: '/api/auth' });
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: '获取当前用户信息' })
  async getMe(@CurrentUser() currentUser: CurrentUserInfo) {
    const user = await this.userService.findById(currentUser.userId);
    if (!user) throw new NotFoundException('用户不存在');
    return user;
  }
}
