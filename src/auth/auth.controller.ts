import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiTags } from '@nestjs/swagger';
import { IsEmail, IsNotEmpty, IsOptional, IsString, MinLength, IsObject } from 'class-validator';
import { AuthService } from './auth.service';
import { AuthGuard } from './auth.guard';
import { Public } from '../common/decorators/public.decorator';

class LoginDto {
  @IsEmail()
  @IsNotEmpty()
  email!: string;

  @IsString()
  @IsNotEmpty()
  @MinLength(6)
  password!: string;
}

class RefreshDto {
  @IsString()
  @IsNotEmpty()
  refresh_token!: string;
}

class SignupDto {
  @IsEmail()
  @IsNotEmpty()
  email!: string;

  @IsString()
  @IsNotEmpty()
  @MinLength(6)
  password!: string;

  @IsOptional()
  @IsObject()
  data?: Record<string, any>;
}

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('signup')
  @ApiOperation({ summary: 'Sign up with email and password (Supabase Auth)' })
  @ApiBody({ type: SignupDto })
  @Public()
  async signup(@Body() body: SignupDto) {
    const { email, password, data } = body;
    return this.authService.signUp(email, password, data);
  }

  @Post('login')
  @ApiOperation({ summary: 'Login with email and password (Supabase Auth)' })
  @ApiBody({ type: LoginDto })
  @Public()
  async login(@Body() body: LoginDto) {
    const { email, password } = body;
    return this.authService.loginWithEmailPassword(email, password);
  }

  @Post('refresh')
  @ApiOperation({ summary: 'Refresh access token using Supabase refresh token' })
  @ApiBody({ type: RefreshDto })
  @Public()
  async refresh(@Body() body: RefreshDto) {
    console.log(body, 'body');
    return this.authService.refresh(body.refresh_token);
  }

  @Get('profile')
  @ApiOperation({ summary: 'Get current user profile using Bearer token' })
  @ApiBearerAuth()
  @UseGuards(AuthGuard)
  async profile() {
    // user is attached by guard; could also inject request to return details
    return { ok: true };
  }
}


