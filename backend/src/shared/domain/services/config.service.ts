import { Injectable, Logger } from '@nestjs/common';
import axios from 'axios';
import * as nodemailer from 'nodemailer';
import { ConfigRepository } from '../../infrastructure/repositories/config.repository';
import { ISmtpConfig, ITelegramRecipient } from '../../domain/ientities/i-config.interface';
import { MailService } from '../../services/mail.service';
import { LEGACY_DEFAULT_TENANT_KEY } from 'src/auth/domain/enums/user-role.enum';

export interface TelegramDetectedChat {
  chatId: string;
  nombre: string;
  tipo: string;
}

export interface TelegramSendSummary {
  sent: number;
  failed: number;
  total: number;
  errors: Array<{ chatId: string; nombre: string; error: string }>;
}

@Injectable()
export class ConfigService {
  private readonly logger = new Logger(ConfigService.name);

  constructor(
    private readonly configRepository: ConfigRepository,
    private readonly mailService: MailService,
  ) {}

  public async getRawSmtp(pk: string): Promise<ISmtpConfig | null> {
    return await this.configRepository.getSmtpConfig(pk);
  }

  public async getEffectiveTelegramBotToken(pk: string): Promise<string | null> {
    const config = await this.configRepository.getSmtpConfig(pk);
    if (config?.telegramBotToken && config.telegramBotToken.trim() !== '') {
      return config.telegramBotToken.trim();
    }

    // Herencia global: si el SUPER_ADMIN configuró el bot en la zona principal, todas las zonas pueden usarlo
    if (pk !== LEGACY_DEFAULT_TENANT_KEY) {
      const defaultConfig = await this.configRepository.getSmtpConfig(LEGACY_DEFAULT_TENANT_KEY);
      if (defaultConfig?.telegramBotToken && defaultConfig.telegramBotToken.trim() !== '') {
        return defaultConfig.telegramBotToken.trim();
      }
    }

    const envToken = process.env.TELEGRAM_BOT_TOKEN?.trim();
    return envToken || null;
  }

  private sanitizeRecipients(recipients?: ITelegramRecipient[]): ITelegramRecipient[] {
    if (!Array.isArray(recipients)) return [];
    const seen = new Set<string>();
    const clean: ITelegramRecipient[] = [];
    for (const item of recipients) {
      const chatId = String(item?.chatId ?? '').trim();
      if (!chatId || seen.has(chatId)) continue;
      seen.add(chatId);
      const nombre = String(item?.nombre ?? '').trim() || `Chat ${chatId}`;
      clean.push({ nombre, chatId });
    }
    return clean;
  }

  public async getSmtp(pk: string, includeSmtp = true): Promise<Record<string, unknown>> {
    const config = await this.configRepository.getSmtpConfig(pk);
    const effectiveToken = await this.getEffectiveTelegramBotToken(pk);

    const baseTelegram = {
      telegramBotConfigured: Boolean(effectiveToken),
      telegramRecipients: this.sanitizeRecipients(config?.telegramRecipients),
      telegramHourMorning: config?.telegramHourMorning || config?.whatsappHourMorning || '09:00',
      telegramHourAfternoon: config?.telegramHourAfternoon || config?.whatsappHourAfternoon || '18:00',
    };

    if (!includeSmtp) {
      return baseTelegram;
    }

    const result: Record<string, unknown> = {
      ...(config || {}),
      ...baseTelegram,
    };

    // Mask secrets for client security
    if (result.pass) {
      result.pass = '********';
    }
    if (config?.telegramBotToken) {
      result.telegramBotToken = '********';
    } else if (effectiveToken) {
      // Bot heredado globalmente o de env: dejar campo vacío para que solo muestre badge "Bot configurado"
      result.telegramBotToken = '';
    }
    if (result.whatsappApiKey) {
      result.whatsappApiKey = '********';
    }

    return result;
  }

  public async saveSmtp(
    pk: string,
    data: Partial<ISmtpConfig>,
    includeSmtp = true,
  ): Promise<Record<string, unknown>> {
    const existing = await this.configRepository.getSmtpConfig(pk);

    // If secret fields are masked, preserve existing DB values
    if (existing) {
      if (data.pass === '********') data.pass = existing.pass;
      if (data.telegramBotToken === '********') data.telegramBotToken = existing.telegramBotToken;
      if (data.whatsappApiKey === '********') data.whatsappApiKey = existing.whatsappApiKey;
      if (data.whatsappPhone === '********') data.whatsappPhone = existing.whatsappPhone;
    }

    if (data.telegramRecipients !== undefined) {
      data.telegramRecipients = this.sanitizeRecipients(data.telegramRecipients);
    }

    if (typeof data.telegramBotToken === 'string') {
      data.telegramBotToken = data.telegramBotToken.trim();
    }

    const saved = await this.configRepository.saveSmtpConfig(pk, data);

    // Apply SMTP configuration immediately at runtime for this zone
    if (includeSmtp && saved.host && saved.port && saved.user && saved.pass) {
      const raw = await this.configRepository.getSmtpConfig(pk);
      if (raw?.host && raw?.port && raw?.user && raw?.pass) {
        this.mailService.setCustomTransporter(
          {
            host: raw.host,
            port: Number(raw.port),
            user: raw.user,
            pass: raw.pass,
            from: raw.from,
          },
          pk,
        );
      }
    }

    return this.getSmtp(pk, includeSmtp);
  }

  public async testSmtp(pk: string, data: ISmtpConfig, recipient: string): Promise<boolean> {
    this.logger.log(`Testing SMTP connection to ${data.host}:${data.port} by sending email to ${recipient}`);

    if (data.pass === '********') {
      const existing = await this.configRepository.getSmtpConfig(pk);
      if (existing) {
        data.pass = existing.pass;
      }
    }

    if (!data.host || !data.port || !data.user || !data.pass) {
      throw new Error('Incomplete SMTP configuration details provided.');
    }

    const testTransporter = nodemailer.createTransport({
      host: data.host,
      port: Number(data.port),
      secure: Number(data.port) === 465,
      auth: {
        user: data.user,
        pass: data.pass,
      },
    });

    await testTransporter.verify();

    const fromAddress = data.from || data.user;
    await testTransporter.sendMail({
      from: fromAddress,
      to: recipient,
      subject: 'Prueba de Conexión - Sistema de Control de Obras CFE',
      html: `
        <div style="font-family: Arial, sans-serif; padding: 20px; border: 1px solid #e2e8f0; border-radius: 8px; max-width: 500px; margin: auto;">
          <h2 style="color: #00825a; border-bottom: 2px solid #00825a; padding-bottom: 8px;">Conexión Exitosa</h2>
          <p>Este es un correo de prueba automático enviado para verificar que la configuración de tu servidor SMTP en el <strong>Sistema de Control de Obras</strong> funciona perfectamente.</p>
          <p><strong>Servidor SMTP:</strong> <code>${data.host}:${data.port}</code></p>
          <p><strong>Remitente:</strong> <code>${fromAddress}</code></p>
          <hr style="border: 0; border-top: 1px solid #e2e8f0; margin: 20px 0;"/>
          <p style="font-size: 0.8rem; color: #64748b; text-align: center;">Enviado desde el panel de administración de Control de Obras.</p>
        </div>
      `,
    });

    return true;
  }

  private async dispatchTelegramHtml(
    botToken: string,
    recipients: ITelegramRecipient[],
    htmlMessage: string,
  ): Promise<TelegramSendSummary> {
    const errors: Array<{ chatId: string; nombre: string; error: string }> = [];
    let sent = 0;

    await Promise.allSettled(
      recipients.map(async (recipient) => {
        try {
          const url = `https://api.telegram.org/bot${botToken}/sendMessage`;
          const res = await axios.post(
            url,
            {
              chat_id: recipient.chatId,
              text: htmlMessage,
              parse_mode: 'HTML',
              disable_web_page_preview: true,
            },
            { timeout: 10000 },
          );
          if (res.data?.ok) {
            sent++;
          } else {
            errors.push({
              chatId: recipient.chatId,
              nombre: recipient.nombre,
              error: res.data?.description || 'Respuesta inválida de Telegram',
            });
          }
        } catch (err: unknown) {
          const axiosErr = err as { response?: { data?: { description?: string } }; message?: string };
          const description =
            axiosErr?.response?.data?.description || axiosErr?.message || 'Error de conexión';
          errors.push({
            chatId: recipient.chatId,
            nombre: recipient.nombre,
            error: description,
          });
        }
      }),
    );

    if (sent === 0 && errors.length > 0) {
      const firstErr = errors[0].error;
      const hint = firstErr.toLowerCase().includes('chat not found')
        ? ' Asegúrate de que cada destinatario haya enviado /start al bot en Telegram.'
        : '';
      throw new Error(`No se pudo enviar a ningún destinatario (${firstErr}).${hint}`);
    }

    return {
      sent,
      failed: errors.length,
      total: recipients.length,
      errors,
    };
  }

  public async testTelegram(
    pk: string,
    data: { telegramBotToken?: string; telegramRecipients?: ITelegramRecipient[] },
  ): Promise<TelegramSendSummary> {
    let botToken =
      data.telegramBotToken && data.telegramBotToken !== '********'
        ? data.telegramBotToken.trim()
        : null;

    if (!botToken) {
      botToken = await this.getEffectiveTelegramBotToken(pk);
    }

    if (!botToken) {
      throw new Error(
        'No hay un Token de Bot de Telegram configurado. El Administrador General debe registrarlo primero.',
      );
    }

    let recipients = this.sanitizeRecipients(data.telegramRecipients);
    if (recipients.length === 0) {
      const existing = await this.configRepository.getSmtpConfig(pk);
      recipients = this.sanitizeRecipients(existing?.telegramRecipients);
    }

    if (recipients.length === 0) {
      throw new Error('Agrega al menos un destinatario (Chat ID) de Telegram para probar.');
    }

    const html =
      `✅ <b>Conexión exitosa con Telegram</b>\n\n` +
      `Este es un mensaje de prueba desde el <b>Sistema de Control de Obras CFE</b>.\n` +
      `Las alertas de obras por vencer se enviarán automáticamente a este chat.`;

    return this.dispatchTelegramHtml(botToken, recipients, html);
  }

  public async testTelegramAlert(pk: string): Promise<TelegramSendSummary> {
    const botToken = await this.getEffectiveTelegramBotToken(pk);
    if (!botToken) {
      throw new Error(
        'No hay un Token de Bot de Telegram configurado. El Administrador General debe registrarlo primero.',
      );
    }

    const existing = await this.configRepository.getSmtpConfig(pk);
    const recipients = this.sanitizeRecipients(existing?.telegramRecipients);
    if (recipients.length === 0) {
      throw new Error('Guarda al menos un destinatario de Telegram antes de probar alertas.');
    }

    const html =
      `⚠️ <b>ALERTA DE PRUEBA — OBRAS POR VENCER</b> ⚠️\n\n` +
      `• 🟡 2 días | <b>OBRA-EJEMPLO</b> (AT: <code>AT000</code>)\n\n` +
      `Prueba de alertas enviada exitosamente a ${recipients.length} ${recipients.length === 1 ? 'destinatario' : 'destinatarios'} desde el <b>Sistema de Control de Obras CFE</b>.`;

    return this.dispatchTelegramHtml(botToken, recipients, html);
  }

  public async detectTelegramChats(
    pk: string,
    overrideBotToken?: string,
  ): Promise<TelegramDetectedChat[]> {
    let botToken =
      overrideBotToken && overrideBotToken !== '********' ? overrideBotToken.trim() : null;

    if (!botToken) {
      botToken = await this.getEffectiveTelegramBotToken(pk);
    }

    if (!botToken) {
      throw new Error(
        'No hay un Token de Bot de Telegram configurado para detectar chats.',
      );
    }

    try {
      const url = `https://api.telegram.org/bot${botToken}/getUpdates?limit=50`;
      const res = await axios.get(url, { timeout: 10000 });
      if (!res.data?.ok) {
        throw new Error(res.data?.description || 'No se pudieron consultar los mensajes del bot.');
      }

      const updates: Array<{
        message?: { chat?: { id: number; first_name?: string; last_name?: string; username?: string; title?: string; type?: string } };
        my_chat_member?: { chat?: { id: number; first_name?: string; last_name?: string; username?: string; title?: string; type?: string } };
        channel_post?: { chat?: { id: number; title?: string; type?: string } };
      }> = Array.isArray(res.data.result) ? res.data.result : [];

      const byId = new Map<string, TelegramDetectedChat>();
      for (const upd of updates) {
        const chat = upd.message?.chat || upd.my_chat_member?.chat || upd.channel_post?.chat;
        if (!chat || chat.id === undefined) continue;
        const chatId = String(chat.id);
        const fullName = [
          'first_name' in chat ? chat.first_name : '',
          'last_name' in chat ? chat.last_name : '',
        ]
          .filter(Boolean)
          .join(' ')
          .trim();
        const username = 'username' in chat && chat.username ? `@${chat.username}` : '';
        const nombre = chat.title || fullName || username || `Chat ${chatId}`;
        byId.set(chatId, {
          chatId,
          nombre,
          tipo: chat.type || 'private',
        });
      }

      return Array.from(byId.values());
    } catch (err: unknown) {
      const axiosErr = err as { response?: { data?: { description?: string } }; message?: string };
      const msg = axiosErr?.response?.data?.description || axiosErr?.message || 'Error consultando Telegram';
      throw new Error(`No se pudieron detectar chats: ${msg}`);
    }
  }

  // Legacy WhatsApp helpers kept for backwards compatibility
  public async testWhatsapp(
    pk: string,
    data: { whatsappPhone: string; whatsappApiKey: string },
  ): Promise<boolean> {
    this.logger.warn(`[${pk}] Legacy CallMeBot endpoint invoked (${data.whatsappPhone ? 'phone set' : 'empty'}).`);
    throw new Error('CallMeBot fue reemplazado por notificaciones gratuitas vía Telegram.');
  }

  public async testWhatsappAlert(pk: string): Promise<number> {
    const result = await this.testTelegramAlert(pk);
    return result.sent;
  }
}
