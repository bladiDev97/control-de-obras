import { api } from '../../../services/api';

interface ApiResponse<T> {
  data: T;
  message: string;
}

export interface TelegramRecipient {
  nombre: string;
  chatId: string;
}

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

export interface SmtpConfig {
  host?: string;
  port?: number;
  user?: string;
  pass?: string;
  from?: string;
  telegramBotToken?: string;
  telegramBotConfigured?: boolean;
  telegramRecipients?: TelegramRecipient[];
  telegramHourMorning?: string;
  telegramHourAfternoon?: string;
}

export const configService = {
  getSmtp: () => api.get<ApiResponse<SmtpConfig>>('/config/smtp').then((r) => r.data.data),
  saveSmtp: (data: SmtpConfig) => api.post<ApiResponse<SmtpConfig>>('/config/smtp', data).then((r) => r.data.data),
  testSmtp: (data: SmtpConfig & { recipient: string }) =>
    api.post<ApiResponse<boolean>>('/config/smtp/test', data).then((r) => r.data.data),
  testTelegram: (data: { telegramBotToken?: string; telegramRecipients: TelegramRecipient[] }) =>
    api.post<ApiResponse<TelegramSendSummary>>('/config/telegram/test', data).then((r) => r.data.data),
  testTelegramAlert: () =>
    api.post<ApiResponse<TelegramSendSummary>>('/config/telegram/test-alert').then((r) => r.data.data),
  detectTelegramChats: (telegramBotToken?: string) =>
    api
      .post<ApiResponse<TelegramDetectedChat[]>>('/config/telegram/detect-chats', { telegramBotToken })
      .then((r) => r.data.data),
};
