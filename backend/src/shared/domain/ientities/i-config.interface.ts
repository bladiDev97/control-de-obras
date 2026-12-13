import { IGenericEntity } from 'src/shared/domain/ientities/i-generic.interface';

export interface ITelegramRecipient {
  nombre: string;
  chatId: string;
}

export interface ISmtpConfig extends IGenericEntity {
  host?: string;
  port?: number;
  user?: string;
  pass?: string;
  from?: string;
  // Telegram (gratuito, multi-destinatario)
  telegramBotToken?: string;
  telegramRecipients?: ITelegramRecipient[];
  telegramHourMorning?: string;
  telegramHourAfternoon?: string;
  // Control de envío diario del cron
  lastAlertMorningSentDate?: string;
  lastAlertAfternoonSentDate?: string;
  // Campos legados (CallMeBot / WhatsApp) conservados para compatibilidad de lectura
  whatsappPhone?: string;
  whatsappApiKey?: string;
  whatsappHourMorning?: string;
  whatsappHourAfternoon?: string;
}
