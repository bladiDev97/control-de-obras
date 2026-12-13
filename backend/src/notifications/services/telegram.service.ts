import { Injectable, Logger } from '@nestjs/common';
import axios from 'axios';
import { ConfigService } from '../../shared/domain/services/config.service';
import { IObra } from '../../obras/domain/ientities/i-obra.interface';
import { LEGACY_DEFAULT_TENANT_KEY } from 'src/auth/domain/enums/user-role.enum';

export interface ObraPorVencerItem {
  obra: IObra;
  diasParaVencerse: number;
}

function escapeHtml(text: string): string {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

@Injectable()
export class TelegramService {
  private readonly logger = new Logger(TelegramService.name);

  constructor(private readonly configService: ConfigService) {}

  public async sendMessageToChat(botToken: string, chatId: string, htmlMessage: string): Promise<void> {
    const url = `https://api.telegram.org/bot${botToken}/sendMessage`;
    const response = await axios.post(
      url,
      {
        chat_id: chatId,
        text: htmlMessage,
        parse_mode: 'HTML',
        disable_web_page_preview: true,
      },
      { timeout: 10000 },
    );

    if (!response.data?.ok) {
      throw new Error(response.data?.description || 'Error desconocido de Telegram API');
    }
  }

  public async sendObrasVencidasSummary(
    items: ObraPorVencerItem[],
    pk: string = LEGACY_DEFAULT_TENANT_KEY,
    zonaNombre?: string,
  ): Promise<number> {
    if (!items.length) return 0;

    const botToken = await this.configService.getEffectiveTelegramBotToken(pk);
    const config = await this.configService.getRawSmtp(pk);
    const recipients = (config?.telegramRecipients || []).filter(
      (r) => r && typeof r.chatId === 'string' && r.chatId.trim() !== '',
    );

    if (!botToken || recipients.length === 0) {
      this.logger.warn(
        `[${pk}] Telegram no configurado completamente (token=${Boolean(botToken)}, recipients=${recipients.length}).`,
      );
      return 0;
    }

    const header =
      `⚠️ <b>ALERTA DE OBRAS POR VENCER</b> ⚠️` +
      (zonaNombre ? `\n📍 <b>Zona:</b> ${escapeHtml(zonaNombre)}` : '') +
      `\n📋 <b>Total:</b> ${items.length} ${items.length === 1 ? 'obra' : 'obras'}\n`;

    const lines = items.map(({ obra, diasParaVencerse }) => {
      const badge = diasParaVencerse === 0 ? '🔴 HOY' : `🟡 ${diasParaVencerse} ${diasParaVencerse === 1 ? 'día' : 'días'}`;
      const at = escapeHtml(obra.at || 'N/A');
      const numObra = escapeHtml(obra.obra || 'N/A');
      const desc = obra.rd ? ` — ${escapeHtml(obra.rd.slice(0, 65))}` : '';
      return `• ${badge} | <b>${numObra}</b> (AT: <code>${at}</code>)${desc}`;
    });

    const footer = `\n\nVerifica el avance y registra su término en el <b>Sistema de Control de Obras CFE</b>.`;

    // Split into safe chunks under Telegram's 4096-character limit
    const chunks: string[] = [];
    let current = header;
    for (const line of lines) {
      if ((current + '\n' + line + footer).length > 3800) {
        chunks.push(current);
        current = line;
      } else {
        current += '\n' + line;
      }
    }
    chunks.push(current + footer);

    let deliveredRecipients = 0;
    await Promise.allSettled(
      recipients.map(async (recipient) => {
        try {
          for (const chunk of chunks) {
            await this.sendMessageToChat(botToken, recipient.chatId.trim(), chunk);
          }
          deliveredRecipients++;
          this.logger.log(`[${pk}] Telegram alerta enviada a ${recipient.nombre || recipient.chatId}`);
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : String(err);
          this.logger.error(`[${pk}] Error enviando Telegram a ${recipient.chatId}: ${msg}`);
        }
      }),
    );

    return deliveredRecipients;
  }

  public async sendObraVencidaNotification(
    obra: IObra,
    diasParaVencerse: number,
    pk: string = LEGACY_DEFAULT_TENANT_KEY,
  ): Promise<void> {
    await this.sendObrasVencidasSummary([{ obra, diasParaVencerse }], pk);
  }
}
