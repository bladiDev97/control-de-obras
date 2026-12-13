import {
  Controller,
  Get,
  Post,
  Body,
  Res,
  Req,
  HttpStatus,
  UseGuards,
  ForbiddenException,
} from '@nestjs/common';
import { Response } from 'express';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Routes } from '../../routes/routes.constants';
import { ConfigService } from '../../domain/services/config.service';
import { ISmtpConfig } from '../../domain/ientities/i-config.interface';
import { JsonResponse } from '../model/json-response.class';
import { JwtAuthGuard } from 'src/auth/application/guards/jwt-auth.guard';
import { RolesGuard } from 'src/auth/application/guards/roles.guard';
import { Roles } from 'src/auth/application/decorators/roles.decorator';
import { UserRole } from 'src/auth/domain/enums/user-role.enum';
import { TenantPk } from '../decorator/tenant-pk.decorator';
import * as fs from 'fs';
import * as path from 'path';

interface RequestWithUser {
  user?: {
    role?: UserRole;
  };
}

const SUPER_ADMIN_ONLY_FIELDS = [
  'host',
  'port',
  'user',
  'pass',
  'from',
  'telegramBotToken',
] as const;

@ApiBearerAuth()
@ApiTags(Routes.Config.ApiTags)
@UseGuards(JwtAuthGuard)
@Controller(Routes.Config.Controller)
export class ConfigController {
  constructor(private readonly configService: ConfigService) {}

  @Get(Routes.Config.GetSmtp)
  public async getSmtp(
    @Res() response: Response,
    @Req() request: RequestWithUser,
    @TenantPk() pk: string,
  ): Promise<any> {
    const isSuperAdmin = request.user?.role === UserRole.SUPER_ADMIN;
    const result = await this.configService.getSmtp(pk, isSuperAdmin);
    const jsonResponse = new JsonResponse({
      data: result,
      message: 'Settings retrieved successfully',
    });
    response.status(HttpStatus.OK).send(jsonResponse);
    return jsonResponse;
  }

  @Post(Routes.Config.SaveSmtp)
  public async saveSmtp(
    @Res() response: Response,
    @Req() request: RequestWithUser,
    @TenantPk() pk: string,
    @Body() body: Partial<ISmtpConfig>,
  ): Promise<any> {
    const isSuperAdmin = request.user?.role === UserRole.SUPER_ADMIN;
    let payload: Partial<ISmtpConfig> = body;

    if (!isSuperAdmin) {
      const touchesRestricted = SUPER_ADMIN_ONLY_FIELDS.some(
        (field) => body && body[field] !== undefined,
      );
      if (touchesRestricted) {
        throw new ForbiddenException(
          'Solo el Administrador General puede modificar la configuración SMTP o el Token del Bot de Telegram.',
        );
      }

      payload = {};
      if (body?.telegramRecipients !== undefined) payload.telegramRecipients = body.telegramRecipients;
      if (body?.telegramHourMorning !== undefined) payload.telegramHourMorning = body.telegramHourMorning;
      if (body?.telegramHourAfternoon !== undefined) payload.telegramHourAfternoon = body.telegramHourAfternoon;
    }

    const result = await this.configService.saveSmtp(pk, payload, isSuperAdmin);
    const jsonResponse = new JsonResponse({
      data: result,
      message: 'Settings saved successfully',
    });
    response.status(HttpStatus.OK).send(jsonResponse);
    return jsonResponse;
  }

  @Post(Routes.Config.TestSmtp)
  @UseGuards(RolesGuard)
  @Roles(UserRole.SUPER_ADMIN)
  public async testSmtp(
    @Res() response: Response,
    @TenantPk() pk: string,
    @Body() body: any,
  ): Promise<any> {
    const { recipient, ...smtpConfig } = body;

    try {
      await this.configService.testSmtp(pk, smtpConfig, recipient);
      const jsonResponse = new JsonResponse({
        data: true,
        message: 'SMTP connection tested and email sent successfully',
      });
      response.status(HttpStatus.OK).send(jsonResponse);
      return jsonResponse;
    } catch (err: any) {
      try {
        const uploadDir = path.resolve('uploads');
        if (!fs.existsSync(uploadDir)) {
          fs.mkdirSync(uploadDir, { recursive: true });
        }
        const logPath = path.join(uploadDir, 'error-smtp.log');
        const logContent = `========================================
TIMESTAMP: ${new Date().toISOString()}
SMTP HOST: ${smtpConfig.host}
SMTP PORT: ${smtpConfig.port}
SMTP USER: ${smtpConfig.user}
ERROR MESSAGE: ${err.message}
----------------------------------------
STACK TRACE:
${err.stack}
========================================
\n`;
        fs.writeFileSync(logPath, logContent, 'utf8');
      } catch (logErr) {
        console.error('Failed to write SMTP error log to file:', logErr);
      }

      response.status(HttpStatus.BAD_REQUEST).send({
        success: false,
        message: `SMTP test connection failed: ${err.message}`,
      });
      return;
    }
  }

  @Post(Routes.Config.TestTelegram)
  public async testTelegram(
    @Res() response: Response,
    @Req() request: RequestWithUser,
    @TenantPk() pk: string,
    @Body()
    body: {
      telegramBotToken?: string;
      telegramRecipients?: Array<{ nombre: string; chatId: string }>;
    },
  ): Promise<any> {
    try {
      const isSuperAdmin = request.user?.role === UserRole.SUPER_ADMIN;
      const result = await this.configService.testTelegram(pk, {
        telegramBotToken: isSuperAdmin ? body?.telegramBotToken : undefined,
        telegramRecipients: body?.telegramRecipients,
      });
      const jsonResponse = new JsonResponse({
        data: result,
        message: `Mensaje de prueba enviado a ${result.sent} de ${result.total} destinatario(s).`,
      });
      response.status(HttpStatus.OK).send(jsonResponse);
      return jsonResponse;
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Error desconocido';
      response.status(HttpStatus.BAD_REQUEST).send({
        success: false,
        message,
      });
      return;
    }
  }

  @Post(Routes.Config.TestTelegramAlert)
  public async testTelegramAlert(
    @Res() response: Response,
    @TenantPk() pk: string,
  ): Promise<any> {
    try {
      const result = await this.configService.testTelegramAlert(pk);
      const jsonResponse = new JsonResponse({
        data: result,
        message: `Prueba de alertas enviada a ${result.sent} de ${result.total} destinatario(s) por Telegram.`,
      });
      response.status(HttpStatus.OK).send(jsonResponse);
      return jsonResponse;
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Error desconocido';
      response.status(HttpStatus.BAD_REQUEST).send({
        success: false,
        message,
      });
      return;
    }
  }

  @Post(Routes.Config.DetectTelegramChats)
  public async detectTelegramChats(
    @Res() response: Response,
    @Req() request: RequestWithUser,
    @TenantPk() pk: string,
    @Body() body: { telegramBotToken?: string },
  ): Promise<any> {
    try {
      const isSuperAdmin = request.user?.role === UserRole.SUPER_ADMIN;
      const chats = await this.configService.detectTelegramChats(
        pk,
        isSuperAdmin ? body?.telegramBotToken : undefined,
      );
      const jsonResponse = new JsonResponse({
        data: chats,
        message: `Se detectaron ${chats.length} chat(s) recientes.`,
      });
      response.status(HttpStatus.OK).send(jsonResponse);
      return jsonResponse;
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Error desconocido';
      response.status(HttpStatus.BAD_REQUEST).send({
        success: false,
        message,
      });
      return;
    }
  }

  @Post(Routes.Config.TestWhatsapp)
  public async testWhatsapp(
    @Res() response: Response,
    @TenantPk() pk: string,
    @Body() body: any,
  ): Promise<any> {
    try {
      await this.configService.testWhatsapp(pk, body);
      const jsonResponse = new JsonResponse({
        data: true,
        message: 'WhatsApp message sent successfully',
      });
      response.status(HttpStatus.OK).send(jsonResponse);
      return jsonResponse;
    } catch (err: any) {
      response.status(HttpStatus.BAD_REQUEST).send({
        success: false,
        message: `WhatsApp test connection failed: ${err.message}`,
      });
      return;
    }
  }

  @Post(Routes.Config.TestWhatsappAlert)
  public async testWhatsappAlert(
    @Res() response: Response,
    @TenantPk() pk: string,
  ): Promise<any> {
    try {
      const sentCount = await this.configService.testWhatsappAlert(pk);
      const jsonResponse = new JsonResponse({
        data: sentCount,
        message: `Prueba de alertas completada. Se envió aviso a WhatsApp.`,
      });
      response.status(HttpStatus.OK).send(jsonResponse);
      return jsonResponse;
    } catch (err: any) {
      response.status(HttpStatus.BAD_REQUEST).send({
        success: false,
        message: `Fallo al probar alertas por vencer: ${err.message}`,
      });
      return;
    }
  }
}
