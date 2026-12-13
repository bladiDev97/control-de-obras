import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { WhatsappService } from './services/whatsapp.service';
import { TelegramService } from './services/telegram.service';
import { ObrasVencidasCron } from './cron/obras-vencidas.cron';
import { ObrasModule } from '../obras/obras.module';
import { ZonasModule } from '../zonas/zonas.module';

@Module({
  imports: [
    ScheduleModule.forRoot(),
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
