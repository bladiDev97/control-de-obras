//Dependencies
import { Response } from 'express';
import { ApiBearerAuth, ApiExtraModels, ApiTags } from '@nestjs/swagger';
import { Routes } from 'src/shared/routes/routes.constants';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpStatus,
  Param,
  Post,
  Put,
  Res,
  UseGuards,
} from '@nestjs/common';

// Interfaces & Enums
import { IAccessToken, IAuthUserView } from 'src/auth/domain/ientities/i-access-token.interface';
import { UserRole } from 'src/auth/domain/enums/user-role.enum';

// Services
import { AuthService } from 'src/auth/domain/services/auth.service';

// DTOs
import { LoginDto } from '../dto/login.dto';
import { CreateUserDto } from '../dto/create-user.dto';
import { UpdateUserAdminDto } from '../dto/update-user-admin.dto';

// Guards & Decorators
import { JwtAuthGuard } from '../guards/jwt-auth.guard';
import { RolesGuard } from '../guards/roles.guard';
import { Public } from '../decorators/public.decorator';
import { Roles } from '../decorators/roles.decorator';
import { GetUser } from 'src/shared/application/decorator/get-user.decorator';

//Models
import { AccessTokenApi } from '../model/access-token-api';

//Utils
import { JsonResponse } from 'src/shared/application/model/json-response.class';
import { ApiJsonResponse } from 'src/shared/application/decorator/api-response.decorator';

@ApiExtraModels(AccessTokenApi)
@ApiTags(Routes.Auth.ApiTags)
@Controller(Routes.Auth.Controller)
export class AuthController {
  constructor(private authService: AuthService) {}

  @Public()
  @Post(Routes.Auth.Login)
  @ApiJsonResponse({ status: HttpStatus.OK, type: AccessTokenApi })
  public async login(@Res() response: Response, @Body() dto: LoginDto) {
    const result = await this.authService.login(dto);
    const jsonResponse = new JsonResponse<IAccessToken>({
      data: result,
      message: 'Login successfully',
    });
    response.status(HttpStatus.OK).send(jsonResponse);
    return jsonResponse;
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Get('me')
  public async me(@Res() response: Response, @GetUser() user: any) {
    const profile = await this.authService.getProfile(user.email);
    const jsonResponse = new JsonResponse<IAuthUserView>({
      data: {
        ...profile,
        zonaId: user.activeZonaId || profile.zonaId,
        zonaNombre: user.activeZonaNombre || profile.zonaNombre,
        tenantKey: user.activeTenantPk || profile.tenantKey,
      },
      message: 'Authenticated profile retrieved successfully',
    });
    response.status(HttpStatus.OK).send(jsonResponse);
    return jsonResponse;
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN)
  @Get('users')
  public async listUsers(@Res() response: Response) {
    const result = await this.authService.listUsers();
    const jsonResponse = new JsonResponse<IAuthUserView[]>({
      data: result,
      message: 'Users retrieved successfully',
    });
    response.status(HttpStatus.OK).send(jsonResponse);
    return jsonResponse;
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN)
  @Post('users')
  public async createUser(@Res() response: Response, @Body() dto: CreateUserDto) {
    const result = await this.authService.createUser(dto);
    const jsonResponse = new JsonResponse<IAuthUserView>({
      data: result,
      message: 'User created successfully',
    });
    response.status(HttpStatus.CREATED).send(jsonResponse);
    return jsonResponse;
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN)
  @Put('users/:email')
  public async updateUser(
    @Res() response: Response,
    @Param('email') email: string,
    @Body() dto: UpdateUserAdminDto,
    @GetUser() actor: any,
  ) {
    const result = await this.authService.updateUser(email, dto, actor.email);
    const jsonResponse = new JsonResponse<IAuthUserView>({
      data: result,
      message: 'User updated successfully',
    });
    response.status(HttpStatus.OK).send(jsonResponse);
    return jsonResponse;
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN)
  @Delete('users/:email')
  public async deleteUser(
    @Res() response: Response,
    @Param('email') email: string,
    @GetUser() actor: any,
  ) {
    const result = await this.authService.deleteUser(email, actor.email);
    const jsonResponse = new JsonResponse<boolean>({
      data: result,
      message: 'User deleted successfully',
    });
    response.status(HttpStatus.OK).send(jsonResponse);
    return jsonResponse;
  }
}
