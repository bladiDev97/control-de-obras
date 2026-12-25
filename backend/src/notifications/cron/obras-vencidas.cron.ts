import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { ObraService } from '../../obras/domain/services/obra.service';
import { TelegramService, ObraPorVencerItem } from '../services/telegram.service';
import { ConfigService } from '../../shared/domain/services/config.service';
import { ZonasService } from '../../zonas/domain/services/zonas.service';
import { IObra } from '../../obras/domain/ientities/i-obra.interface';
import { LEGACY_DEFAULT_TENANT_KEY } from 'src/auth/domain/enums/user-role.enum';

@Injectable()
export class ObrasVencidasCron {
  private readonly logger = new Logger(ObrasVencidasCron.name);

  constructor(
    private readonly obraService: ObraService,
    private readonly telegramService: TelegramService,
    private readonly configService: ConfigService,
    private readonly zonasService: ZonasService,
  ) {}

  // Helper to parse dates locally and avoid UTC shifting (same as frontend)
  private parseLocalDate(dateStr: string): Date {
    if (!dateStr) return new Date(NaN);
    const cleanStr = dateStr.split(' ')[0].trim();
    if (cleanStr.includes('-')) {
      const parts = cleanStr.split('-');
      if (parts.length === 3) {
        const yyyy = parseInt(parts[0], 10);
        const mm = parseInt(parts[1], 10) - 1;
        const dd = parseInt(parts[2], 10);
        return new Date(yyyy, mm, dd);
      }
    }
    return new Date(dateStr);
  }

  private calculateDiasParaVencerse(obra: IObra): number {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    // 1. Si la obra tiene fechaFinConstruccion (Fecha Definitiva de Término / Límite)
    if (obra.fechaFinConstruccion && obra.fechaFinConstruccion.trim() !== '') {
      try {
        const limitDate = this.parseLocalDate(obra.fechaFinConstruccion);
        if (!isNaN(limitDate.getTime())) {
          limitDate.setHours(0, 0, 0, 0);
          const diffTime = limitDate.getTime() - today.getTime();
          return Math.ceil(diffTime / (1000 * 60 * 60 * 24));
        }
      } catch {
        // fallback
      }
    }

    const tipo = (obra.tipoObra || '').toUpperCase();
    const isSseebra = tipo === 'SSEEBRA' || tipo === 'APORTACIONES';
    const isConvenio = tipo === 'CONVENIO';

    if (isSseebra) {
      if (!obra.fechaPago) return 999;
      try {
        const pagoDate = this.parseLocalDate(obra.fechaPago);
        if (isNaN(pagoDate.getTime())) return 999;
        const diasSseebra = obra.diasObraAPORTACIONES || 9;
        const limitDate = new Date(pagoDate);
        limitDate.setDate(limitDate.getDate() + diasSseebra);
        limitDate.setHours(0, 0, 0, 0);
        const diffTime = limitDate.getTime() - today.getTime();
        return Math.ceil(diffTime / (1000 * 60 * 60 * 24));
      } catch {
        return 999;
      }
    } else if (isConvenio) {
      const rawFechaProg = (obra as any).fechaProgramada;
      if (rawFechaProg && String(rawFechaProg).trim() !== '') {
        try {
          const progDate = this.parseLocalDate(rawFechaProg);
          if (!isNaN(progDate.getTime())) {
            progDate.setHours(0, 0, 0, 0);
            const diffTime = progDate.getTime() - today.getTime();
            return Math.ceil(diffTime / (1000 * 60 * 60 * 24));
          }
        } catch {
          // fallback to fechaPago + 20
        }
      }
      if (!obra.fechaPago) return 999;
      try {
        const pagoDate = this.parseLocalDate(obra.fechaPago);
        if (isNaN(pagoDate.getTime())) return 999;
        const limitDate = new Date(pagoDate);
        limitDate.setDate(limitDate.getDate() + 20);
        limitDate.setHours(0, 0, 0, 0);
        const diffTime = limitDate.getTime() - today.getTime();
        return Math.ceil(diffTime / (1000 * 60 * 60 * 24));
      } catch {
        return 999;
      }
    } else {
      // RPT y FSUE: basarse en fechaProgramada (o fechaAsignacion)
      const rawFechaProg = (obra as any).fechaProgramada || (obra as any).fechaAsignacion;
      if (!rawFechaProg) return 999;
      try {
        const progDate = this.parseLocalDate(rawFechaProg);
        if (isNaN(progDate.getTime())) return 999;
        progDate.setHours(0, 0, 0, 0);
        const diffTime = progDate.getTime() - today.getTime();
        return Math.ceil(diffTime / (1000 * 60 * 60 * 24));
      } catch {
        return 999;
      }
    }
  }

  // Se ejecuta dinámicamente según la hora/minuto guardada por zona (revisa cada 15 min)
  @Cron('*/15 * * * *', { timeZone: 'America/Mexico_City' })
  public async handleCron() {
    let zonaTargets: Array<{ pk: string; nombre?: string }> = [
      { pk: LEGACY_DEFAULT_TENANT_KEY, nombre: 'Pátzcuaro' },
    ];
    try {
      const zonas = await this.zonasService.findAll();
      if (zonas && zonas.length > 0) {
        const seen = new Set<string>();
        const mapped: Array<{ pk: string; nombre?: string }> = [];
        for (const z of zonas) {
          if (z.tenantKey && !seen.has(z.tenantKey)) {
            seen.add(z.tenantKey);
            mapped.push({ pk: z.tenantKey, nombre: z.zona });
          }
        }
        if (mapped.length > 0) zonaTargets = mapped;
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      this.logger.warn(`No se pudieron listar zonas para cron, usando default: ${msg}`);
    }

    for (const target of zonaTargets) {
      const { pk, nombre } = target;
      try {
        const config = await this.configService.getRawSmtp(pk);
        if (!config) continue;

        const nowMX = new Date();
        const currentHourNum = nowMX.getHours();
        const currentMinNum = nowMX.getMinutes();
        const currentTotalMin = currentHourNum * 60 + currentMinNum;
        const todayStr = `${nowMX.getFullYear()}-${String(nowMX.getMonth() + 1).padStart(2, '0')}-${String(nowMX.getDate()).padStart(2, '0')}`;

        const hourMorning = config.telegramHourMorning || config.whatsappHourMorning || '09:00';
        const hourAfternoon = config.telegramHourAfternoon || config.whatsappHourAfternoon || '18:00';

        const [mHourStr, mMinStr] = hourMorning.split(':');
        const morningTotalMin = parseInt(mHourStr, 10) * 60 + parseInt(mMinStr || '0', 10);

        const [aHourStr, aMinStr] = hourAfternoon.split(':');
        const afternoonTotalMin = parseInt(aHourStr, 10) * 60 + parseInt(aMinStr || '0', 10);

        const mDiff = currentTotalMin - morningTotalMin;
        const aDiff = currentTotalMin - afternoonTotalMin;

        // Dispara solo en o después de la hora configurada (ventana de 15 min)
        const isMorningSlot = mDiff >= 0 && mDiff < 15;
        const isAfternoonSlot = aDiff >= 0 && aDiff < 15;

        let shouldSend = false;
        const updateData: { lastAlertMorningSentDate?: string; lastAlertAfternoonSentDate?: string } = {};

        if (isMorningSlot && config.lastAlertMorningSentDate !== todayStr) {
          shouldSend = true;
          updateData.lastAlertMorningSentDate = todayStr;
        } else if (isAfternoonSlot && config.lastAlertAfternoonSentDate !== todayStr) {
          shouldSend = true;
          updateData.lastAlertAfternoonSentDate = todayStr;
        }

        if (shouldSend) {
          this.logger.log(`[Dynamic Cron][${pk}] Executing Telegram alert check at ${currentHourNum}:${currentMinNum} for date ${todayStr}...`);
          // Registrar primero la fecha de envío en DynamoDB para evitar duplicados por concurrencia
          await this.configService.saveSmtp(pk, updateData);
          await this.runAlertCheckManual(pk, nombre);
        }
      } catch (error: unknown) {
        const msg = error instanceof Error ? error.message : String(error);
        this.logger.error(`Error in ObrasVencidasCron [${pk}]: ${msg}`);
      }
    }
  }

  // Método público ejecutable tanto por Cron como de forma manual desde el panel
  public async runAlertCheckManual(pk: string, zonaNombre?: string): Promise<number> {
    const obras = await this.obraService.getAll(pk);
    const activas = obras.filter(
      (o) =>
        o.estatus !== 'CAPITALIZADA' &&
        o.estatus !== 'TERMINADA' &&
        (o.estatus as string) !== 'CANCELADA',
    );

    const porVencer: ObraPorVencerItem[] = [];
    for (const obra of activas) {
      const diasParaVencerse = this.calculateDiasParaVencerse(obra);
      if (diasParaVencerse >= 0 && diasParaVencerse <= 2) {
        porVencer.push({ obra, diasParaVencerse });
      }
    }

    if (porVencer.length > 0) {
      this.logger.log(
        `[${pk}] ${porVencer.length} obras por vencer detectadas. Enviando alerta consolidada por Telegram.`,
      );
      await this.telegramService.sendObrasVencidasSummary(porVencer, pk, zonaNombre);
    }

    return porVencer.length;
  }
}
