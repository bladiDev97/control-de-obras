import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { WhatsappService } from './services/whatsapp.service';
import { TelegramService } from './services/telegram.service';
import { ObrasVencidasCron } from './cron/obras-vencidas.cron';
import { ObrasModule } from '../obras/obras.module';
import { ZonasModule } from '../zonas/zonas.module';

@Module({
  imports: [
    // En AWS Lambda el cron es disparado por EventBridge (lambda.ts); evitar doble ejecución con ScheduleModule
    ...(process.env.AWS_LAMBDA_FUNCTION_NAME ? [] : [ScheduleModule.forRoot()]),
    ObrasModule,
    ZonasModule,
  ],
  providers: [
    WhatsappService,
    TelegramService,
    ObrasVencidasCron,
  ],
  exports: [
    WhatsappService,
    TelegramService,
    ObrasVencidasCron,
  ],
})
export class NotificationsModule {}
