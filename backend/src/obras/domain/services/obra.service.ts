import { Injectable, Logger, BadRequestException, ForbiddenException } from '@nestjs/common';
import * as path from 'path';
import * as fs from 'fs';
import axios from 'axios';

//Interfaces
import { IObra } from '../ientities/i-obra.interface';
import { IGeneric } from 'src/shared/domain/ientities/i-generic.interface';

//Repositories
import { ObraRepository } from '../../infrastructure/repositories/obra.repository';
import { EstimacionEntity } from '../../../contratos/infrastructure/entities/estimacion.entity';
import { ContratoRepository } from '../../../contratos/infrastructure/repositories/contrato.repository';
import { PersonalRepository } from '../../../personal/infrastructure/repositories/personal.repository';

//Services
import { MailService } from 'src/shared/services/mail.service';
import { PdfService } from 'src/shared/services/pdf.service';
import { S3Service } from 'src/shared/services/s3.service';

//DTOs
import { ObrasCreateDto } from '../../application/dto/obra.create.dto';
import { ObrasUpdateDto } from '../../application/dto/obra.update.dto';
import { ObraSupervisionObservacionesDto } from '../../application/dto/obra.supervision-observaciones.dto';

@Injectable()
export class ObraService {
  private readonly logger = new Logger(ObraService.name);
  private resequenceLocks = new Map<string, Promise<IObra[]>>();

  constructor(
    private readonly obraRepository: ObraRepository,
    private readonly contratoRepository: ContratoRepository,
    private readonly personalRepository: PersonalRepository,
    private readonly mailService: MailService,
    private readonly pdfService: PdfService,
    private readonly s3Service: S3Service,
  ) {}

  /**
   * Robust date parser converting various date formats to epoch milliseconds for chronological sorting.
   * Handles: ISO formats ("2026-01-15", "2026-01-15T00:00:00Z"), Spanish format ("15/01/2026", "15-01-2026"), etc.
   */
  public parseDateToTimestamp(rawDate?: string | null): number {
    if (!rawDate || typeof rawDate !== 'string') return 0;
    const cleaned = rawDate.trim();
    if (!cleaned || cleaned === 'undefined' || cleaned === 'null') return 0;

    // Check DD/MM/YYYY or DD-MM-YYYY format
    const dmyMatch = cleaned.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})/);
    if (dmyMatch) {
      const day = parseInt(dmyMatch[1], 10);
      const month = parseInt(dmyMatch[2], 10) - 1;
      const year = parseInt(dmyMatch[3], 10);
      const parsed = new Date(year, month, day).getTime();
      if (!isNaN(parsed)) return parsed;
    }

    // Try standard Date parsing (YYYY-MM-DD or ISO)
    const parsed = Date.parse(cleaned);
    return isNaN(parsed) ? 0 : parsed;
  }

  /** Helper to determine if an Obra is assigned */
  public isObraAsignada(obra: IObra): boolean {
    if (obra.clasificacionOym) return false;
    if (obra.estatus === 'CANCELADA') return false;
    if (!obra.at || obra.at.trim() === '') return false;
    const calculatedEstatus = this.determineEstatus(obra);
    if (calculatedEstatus !== 'PENDIENTE') return true;
    if (obra.estatus && obra.estatus !== 'PENDIENTE') return true;
    if (obra.contrato && obra.contrato.trim() !== '') return true;
    if (obra.contratista && obra.contratista.trim() !== '') return true;
    if (obra.fechaAsignacion && obra.fechaAsignacion.trim() !== '') return true;
    if (obra.oficioConsecutivo != null && Number(obra.oficioConsecutivo) > 0) return true;
    if (obra.oficio && obra.oficio.trim() !== '') return true;
    return false;
  }

  private determineEstatus(obra: IObra): 'PENDIENTE' | 'ASIGNADA' | 'TERMINADA' | 'CAPITALIZADA' | 'CANCELADA' {
    if (obra.estatus === 'CANCELADA') {
      return 'CANCELADA';
    }
    if (obra.fechaCapitalizacion && obra.fechaCapitalizacion.trim() !== '') {
      return 'CAPITALIZADA';
    }
    const rawObra = obra as any;
    const hasFechaTermino = !!(
      (obra.fechaFinConstruccion && obra.fechaFinConstruccion.trim() !== '') ||
      (rawObra.fechaTermino && String(rawObra.fechaTermino).trim() !== '')
    );
    if (hasFechaTermino) {
      return 'TERMINADA';
    }
    // Si la obra no tiene número de AT o no tiene datos de asignación completos, debe permanecer PENDIENTE (ASIGNAR)
    if (!obra.at || obra.at.trim() === '') {
      return 'PENDIENTE';
    }
    if (obra.estatus === 'PENDIENTE') {
      if (
        (obra.contrato && obra.contrato.trim() !== '') ||
        (obra.contratista && obra.contratista.trim() !== '') ||
        (obra.fechaAsignacion && obra.fechaAsignacion.trim() !== '') ||
        (obra.fechaTerminoCampo && obra.fechaTerminoCampo.trim() !== '')
      ) {
        return 'ASIGNADA';
      }
      return 'PENDIENTE';
    }
    if (
      (obra.contrato && obra.contrato.trim() !== '') ||
      (obra.contratista && obra.contratista.trim() !== '') ||
      (obra.fechaAsignacion && obra.fechaAsignacion.trim() !== '') ||
      (obra.fechaTerminoCampo && obra.fechaTerminoCampo.trim() !== '')
    ) {
      return 'ASIGNADA';
    }
    return 'PENDIENTE';
  }

  /** List all Obras and calculate estatus/diasSinCapitalizar in parallel with contracts (no DB writes on read) */
  public async getAll(pk: string): Promise<IObra[]> {
    const [rawObras, contracts] = await Promise.all([
      this.obraRepository.obraListAll(pk),
      this.contratoRepository.contratoListAll(pk),
    ]);
    // Excluir obras clasificadas como OyM de todos los módulos (se conservan intactas en DynamoDB)
    const obras: IObra[] = rawObras.filter((o) => !o.clasificacionOym);
    const contractMap = new Map((contracts || []).map((c) => [c.sk?.replace('contrato#', ''), c]));

    return obras.map((obra) => {
      const id = obra.sk ? obra.sk.replace('obra#', '') : '';
      const rawObra = obra as any;
      const fechaTerm =
        (obra.fechaFinConstruccion && obra.fechaFinConstruccion.trim() !== '')
          ? obra.fechaFinConstruccion
          : (rawObra.fechaTermino && String(rawObra.fechaTermino).trim() !== '')
          ? rawObra.fechaTermino
          : undefined;

      const diasSinCapitalizar = fechaTerm
        ? this.calculateDaysSinceTermino(fechaTerm, obra.fechaCapitalizacion)
        : undefined;

      const isAdmonContract = obra.contrato && (obra.contrato.toUpperCase() === 'ADMON' || obra.contrato.toUpperCase().includes('ADMINISTRAC'));
      const contract = obra.contrato && !isAdmonContract ? contractMap.get(obra.contrato) : null;
      const contratista = isAdmonContract
        ? 'POR ADMINISTRACIÓN'
        : (contract ? (contract.contratista || '') : (obra.contratista || ''));

      const isAssigned = this.isObraAsignada(obra);
      const padding = obra.oficioConsecutivo ? String(obra.oficioConsecutivo).padStart(4, '0') : '0000';
      const numeroOficio = isAssigned && obra.oficioConsecutivo
        ? `CONS. ZONA -${padding}/${obra.anio || new Date().getFullYear().toString()}`
        : (obra.oficio && obra.oficio.trim() !== '')
        ? obra.oficio
        : undefined;

      const cleanPoblacion = (obra.poblacion || '').replace(/\s*municipio\s+de\s+.*$/i, '').trim();
      const cleanRd = (obra.rd || '').replace(/\s*municipio\s+de\s+.*$/i, '').trim();
      const poblacion = cleanPoblacion || cleanRd;
      const nombre = (obra.nombreSolicitante || '').trim();
      const rd = [poblacion, nombre].filter(Boolean).join(' ') || cleanRd || obra.rd || '';

      return {
        ...obra,
        id,
        estatus: this.determineEstatus(obra),
        diasSinCapitalizar,
        contratista,
        numeroOficio,
        rd,
      };
    });
  }

  /** Get Obras to Capitalize (completed but not capitalized) */
  public async getCapitalizar(pk: string): Promise<IObra[]> {
    const obras = await this.getAll(pk);
    return obras
      .filter((obra) => {
        const rawObra = obra as any;
        const hasFechaTermino = !!(
          (obra.fechaFinConstruccion && obra.fechaFinConstruccion.trim() !== '') ||
          (rawObra.fechaTermino && String(rawObra.fechaTermino).trim() !== '') ||
          (obra.fechaTerminoCampo && obra.fechaTerminoCampo.trim() !== '')
        );
        const notCapitalized =
          (!obra.fechaCapitalizacion || obra.fechaCapitalizacion.trim() === '') &&
          obra.estatus !== 'CAPITALIZADA' &&
          obra.estatus !== 'CANCELADA';

        return hasFechaTermino && notCapitalized;
      })
      .map((obra) => {
        const rawObra = obra as any;
        // Solo contar días sin capitalizar si tiene fecha de término (fechaFinConstruccion / fechaTermino),
        // no si solo tiene fecha de término en campo (fechaTerminoCampo).
        const fechaTerm =
          (obra.fechaFinConstruccion && obra.fechaFinConstruccion.trim() !== '')
            ? obra.fechaFinConstruccion
            : (rawObra.fechaTermino && String(rawObra.fechaTermino).trim() !== '')
            ? rawObra.fechaTermino
            : undefined;

        const diasSinCapitalizar = fechaTerm
          ? this.calculateDaysSinceTermino(fechaTerm, obra.fechaCapitalizacion)
          : undefined;

        return {
          ...obra,
          diasSinCapitalizar,
        };
      });
  }

  /** Get a single Obra */
  public async getOne(pk: string, id: string): Promise<IObra> {
    const keys: IGeneric = { pk, sk: id };
    const obra = await this.obraRepository.obraDetail(keys);
    const rawObra = obra as any;
    const fechaTerm =
      (obra.fechaFinConstruccion && obra.fechaFinConstruccion.trim() !== '')
        ? obra.fechaFinConstruccion
        : (rawObra.fechaTermino && String(rawObra.fechaTermino).trim() !== '')
        ? rawObra.fechaTermino
        : undefined;

    const diasSinCapitalizar = fechaTerm
      ? this.calculateDaysSinceTermino(fechaTerm, obra.fechaCapitalizacion)
      : undefined;
    return {
      ...obra,
      id,
      diasSinCapitalizar,
    };
  }

  /** Create an Obra */
  public async create(pk: string, dto: ObrasCreateDto): Promise<IObra> {
    const id = dto.solicitudPo || `OB-${Date.now()}`;
    const cleanPoblacion = (dto.poblacion || '').replace(/\s*municipio\s+de\s+.*$/i, '').trim();
    const cleanRd = (dto.rd || '').replace(/\s*municipio\s+de\s+.*$/i, '').trim();
    const poblacionToUse = cleanPoblacion || cleanRd;
    const nombre = (dto.nombreSolicitante || '').trim();
    const calculatedRd = [poblacionToUse, nombre].filter(Boolean).join(' ') || cleanRd || dto.rd || '';

    // If dto.anioSolicitud not set, attempt to derive from id e.g. "ET 00000202/2025"
    let anioSolicitud = dto.anioSolicitud;
    if (!anioSolicitud && id.includes('/')) {
      const parts = id.split('/');
      const y = parts[parts.length - 1].trim();
      if (/^\d{4}$/.test(y)) anioSolicitud = y;
    }

    const obraData: IObra = {
      pk,
      sk: id,
      solicitudPo: dto.solicitudPo,
      anio: dto.anio,
      anioSolicitud: anioSolicitud || dto.anio,
      at: dto.at,
      obra: dto.obra,
      tipoObra: dto.tipoObra,
      poblacion: cleanPoblacion || dto.poblacion,
      rd: calculatedRd,
      nombreSolicitante: dto.nombreSolicitante,
      orden: dto.orden,
      activo: dto.activo,
      contrato: dto.contrato,
      ordenRetiro: dto.ordenRetiro,
      fechaAsignacion: dto.fechaAsignacion,
      fechaFinConstruccion: dto.fechaFinConstruccion,
      fechaTerminoCampo: dto.fechaTerminoCampo,
      fechaCapitalizacion: dto.fechaCapitalizacion,
      diasObraAPORTACIONES: dto.diasObraAPORTACIONES,
      oficioConsecutivo: dto.oficioConsecutivo,
      atRetiro: dto.atRetiro,
      siadRetiro: dto.siadRetiro,
      coordenadaX: dto.coordenadaX,
      coordenadaY: dto.coordenadaY,
      estatus: dto.estatus || 'PENDIENTE',
    };

    obraData.estatus = this.determineEstatus(obraData);
    const created = await this.obraRepository.obraCreate(obraData);
    return {
      ...created,
      id,
    };
  }

  /** Update an Obra */
  public async update(pk: string, id: string, dto: ObrasUpdateDto, planoPdfPath?: string): Promise<IObra> {
    const sk = id.startsWith('obra#') ? id : `obra#${id}`;
    const keys: IGeneric = { pk, sk };
    const existing = await this.obraRepository.obraDetail(keys);

    const updatedData: IObra = {
      ...existing,
      ...dto,
      pk,
      sk,
      solicitudPo: dto.solicitudPo || existing?.solicitudPo,
      anioSolicitud: dto.anioSolicitud || existing?.anioSolicitud,
    };

    const cleanPoblacion = (dto.poblacion || existing?.poblacion || '').replace(/\s*municipio\s+de\s+.*$/i, '').trim();
    const cleanRd = (dto.rd || existing?.rd || '').replace(/\s*municipio\s+de\s+.*$/i, '').trim();
    const poblacionToUse = cleanPoblacion || cleanRd;
    const nombre = (dto.nombreSolicitante ?? existing?.nombreSolicitante ?? '').trim();
    const calculatedRd = [poblacionToUse, nombre].filter(Boolean).join(' ') || cleanRd || dto.rd || existing?.rd || '';

    updatedData.rd = calculatedRd;
    if (cleanPoblacion) updatedData.poblacion = cleanPoblacion;

    const resolvedPlanoPdf = planoPdfPath || (dto.planoPdf && String(dto.planoPdf).trim() !== '' ? dto.planoPdf : existing?.planoPdf);
    if (resolvedPlanoPdf) {
      updatedData.planoPdf = resolvedPlanoPdf;
    }

    if (updatedData.contrato && (updatedData.contrato.toUpperCase() === 'ADMON' || updatedData.contrato.toUpperCase().includes('ADMINISTRAC'))) {
      updatedData.contrato = 'ADMON';
      updatedData.contratista = 'POR ADMINISTRACIÓN';
    }

    updatedData.estatus = this.determineEstatus(updatedData);
    const updated = await this.obraRepository.obraUpdate(updatedData);

    if (this.isObraAsignada(updatedData)) {
      await this.ensureOficioConsecutivo(pk, updatedData);
    }

    return {
      ...updated,
      id: sk,
    };
  }

  /**
   * Envía observaciones de supervisión al contratista por correo electrónico (con adjuntos en memoria)
   * e incrementa únicamente el contador visitasSupervision en DynamoDB (sin almacenar hallazgos ni archivos).
   */
  public async enviarObservacionesSupervision(
    pk: string,
    dto: ObraSupervisionObservacionesDto,
  ): Promise<{
    visitasSupervision: number;
    sentTo: string[];
    cc: string[];
    contratista: string;
  }> {
    const sk = dto.solicitudPo.startsWith('obra#') ? dto.solicitudPo : `obra#${dto.solicitudPo}`;
    const existing = await this.obraRepository.obraDetail({ pk, sk });
    if (!existing) {
      throw new BadRequestException(`No se encontró la obra ${dto.solicitudPo}.`);
    }

    const contratoRaw = String(existing.contrato || '').trim();
    const isAdmon =
      !contratoRaw ||
      contratoRaw.toUpperCase() === 'ADMON' ||
      contratoRaw.toUpperCase().includes('ADMINISTRAC');

    if (isAdmon) {
      throw new BadRequestException(
        'Esta obra no tiene un contrato de contratista asignado (es Por Administración o sin contrato).',
      );
    }

    const cleanContratoKey = contratoRaw.replace(/^contrato#/, '');
    const contrato = await this.contratoRepository.contratoDetail({ pk, sk: cleanContratoKey });
    if (!contrato) {
      throw new BadRequestException(
        `No se encontró el contrato ${cleanContratoKey} para obtener el correo del contratista.`,
      );
    }

    const rawCorreos: unknown = contrato.correos || [];
    const contractorEmails = Array.isArray(rawCorreos)
      ? rawCorreos
          .map((item: unknown) => {
            if (typeof item === 'string') return item.trim();
            if (item && typeof item === 'object') {
              const rec = item as Record<string, unknown>;
              return String(rec.S || rec.s || '').trim();
            }
            return String(item || '').trim();
          })
          .filter((e) => Boolean(e) && e.includes('@') && e !== '[object Object]')
      : String(rawCorreos)
          .split(/[,;\s]+/)
          .map((e) => e.trim())
          .filter((e) => e.includes('@'));

    if (contractorEmails.length === 0) {
      throw new BadRequestException(
        `El contrato ${cleanContratoKey} (${contrato.contratista || 'Contratista'}) no tiene correos registrados.`,
      );
    }

    const contractorName = contrato.contratista || 'Contratista';

    // Datos del Supervisor de Obra y Auxiliar Administrativo para CC y firma
    let supervisorEmail = '';
    let supervisorNombre = 'Supervisor de Obra';
    let supervisorCargo = 'Supervisor de Obra';
    let supervisorZona = existing.zona ? `Zona ${existing.zona}` : 'Zona Pátzcuaro';
    let auxiliarEmail = '';

    try {
      const personnel = await this.personalRepository.personalListAll(pk);
      if (personnel && personnel.length > 0) {
        const supervisor = personnel.find(
          (p) => p.cargo && p.cargo.toLowerCase().includes('supervisor'),
        );
        if (supervisor) {
          supervisorEmail = supervisor.correo || '';
          supervisorNombre =
            `${supervisor.nombres || ''} ${supervisor.apellidoPaterno || ''} ${supervisor.apellidoMaterno || ''}`.trim() ||
            'Supervisor de Obra';
          supervisorCargo = supervisor.cargo || 'Supervisor de Obra';
          if (supervisor.zona) {
            supervisorZona = supervisor.zona.toLowerCase().startsWith('zona')
              ? supervisor.zona
              : `Zona ${supervisor.zona}`;
          }
        }
        const auxiliar = personnel.find(
          (p) =>
            p.cargo &&
            (p.cargo.toLowerCase().includes('auxiliar') ||
              p.cargo.toLowerCase().includes('administrativo')),
        );
        if (auxiliar) {
          auxiliarEmail = auxiliar.correo || '';
        }
      }
    } catch (err) {
      this.logger.warn('Error cargando personal para CC de observaciones de supervisión:', err);
    }

    const ccEmails = Array.from(new Set([supervisorEmail, auxiliarEmail].filter((e) => Boolean(e) && e.includes('@'))));

    const nextVisitas = (Number(existing.visitasSupervision) || 0) + 1;
    const fechaVisitaIso = (dto.fechaVisita || '').trim() || this.getLocalTodayIso();
    const fechaVisitaTexto = this.formatLongDate(fechaVisitaIso);
    const fechaLimiteTexto = this.formatLongDate(dto.fechaLimiteAtencion.trim());

    const escapeHtml = (val: string): string =>
      val
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');

    const safeContratista = escapeHtml(contractorName);
    const safeSolicitud = escapeHtml(existing.solicitudPo || dto.solicitudPo);
    const safeAtObra = escapeHtml([existing.at, existing.obra].filter(Boolean).join(' · ') || '-');
    const safeContrato = escapeHtml(cleanContratoKey);
    const ubicacionParts = [existing.municipio, existing.poblacion].filter(Boolean);
    const safeUbicacion = escapeHtml(
      ubicacionParts.length > 0 ? ubicacionParts.join(' · ') : existing.rd || '-',
    );
    const safeObservaciones = escapeHtml(dto.observaciones.trim()).replace(/\r?\n/g, '<br />');
    const safeZonaUpper = escapeHtml(supervisorZona.toUpperCase());

    // Resolver enlace a Google Maps si existen coordenadas válidas
    let mapsUrl = '';
    const rawY = Number(String(existing.coordenadaY ?? '').trim());
    const rawX = Number(String(existing.coordenadaX ?? '').trim());
    if (Number.isFinite(rawY) && Number.isFinite(rawX) && rawY !== 0 && rawX !== 0) {
      let lat = rawY;
      let lng = rawX;
      if (lat < -50 && lng > 10 && lng < 40) {
        lat = rawX;
        lng = rawY;
      }
      if (lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
        mapsUrl = `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
      }
    }

    // Preparar adjuntos en memoria (nunca se persisten en S3 ni en DynamoDB)
    const rawAdjuntos = Array.isArray(dto.adjuntos) ? dto.adjuntos : [];
    let totalBytes = 0;
    const attachments: Array<{ filename: string; content: Buffer; contentType?: string }> = [];
    for (const adj of rawAdjuntos) {
      const cleanB64 = String(adj.contentBase64 || '').replace(/^data:[^;]+;base64,/, '').trim();
      if (!cleanB64) continue;
      const buf = Buffer.from(cleanB64, 'base64');
      totalBytes += buf.length;
      if (totalBytes > 25 * 1024 * 1024) {
        throw new BadRequestException('El tamaño total de los archivos adjuntos supera el límite de correo (25 MB).');
      }
      attachments.push({
        filename: adj.filename.replace(/[^\w.\-() ]+/g, '_'),
        content: buf,
        ...(adj.contentType ? { contentType: adj.contentType } : {}),
      });
    }

    const attachmentsNamesHtml =
      attachments.length > 0
        ? `<span><strong>Evidencia adjunta:</strong> ${attachments.map((a) => escapeHtml(a.filename)).join(', ')}</span>`
        : '';
    const mapsLinkHtml = mapsUrl
      ? `<a href="${mapsUrl}" target="_blank" rel="noopener noreferrer" style="color:#00825a;font-weight:700;text-decoration:none;">Ver ubicación en Google Maps</a>`
      : '';

    const extraStripHtml =
      attachmentsNamesHtml || mapsLinkHtml
        ? `
          <div style="background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:10px 14px;margin-bottom:18px;font-size:13px;color:#475569;">
            ${attachmentsNamesHtml}${attachmentsNamesHtml && mapsLinkHtml ? '<br />' : ''}${mapsLinkHtml}
          </div>
        `
        : '';

    const emailHtml = `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="utf-8" />
      </head>
      <body style="font-family:'Segoe UI',Roboto,Helvetica,Arial,sans-serif;line-height:1.6;color:#1e293b;background-color:#f8fafc;margin:0;padding:24px 12px;">
        <div style="max-width:620px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;box-shadow:0 4px 12px rgba(15,23,42,0.06);">
          <div style="background-color:#00825a;color:#ffffff;padding:22px 24px;">
            <table width="100%" cellpadding="0" cellspacing="0" border="0">
              <tr>
                <td>
                  <div style="font-size:16px;font-weight:800;letter-spacing:0.4px;">CFE DISTRIBUCIÓN · ${safeZonaUpper}</div>
                  <div style="font-size:13px;opacity:0.92;margin-top:3px;">Notificación de Observaciones en Supervisión de Obra</div>
                </td>
                <td align="right" valign="middle">
                  <span style="display:inline-block;background-color:#fef3c7;color:#92400e;font-size:11px;font-weight:800;padding:5px 11px;border-radius:999px;white-space:nowrap;">
                    VISITA #${nextVisitas} · PENDIENTE
                  </span>
                </td>
              </tr>
            </table>
          </div>

          <div style="padding:26px 24px;">
            <p style="margin:0 0 12px 0;font-size:15px;font-weight:700;color:#0f172a;">
              Estimado(a) ${safeContratista}:
            </p>
            <p style="margin:0 0 18px 0;font-size:14px;color:#334155;">
              Por medio del presente se le informa que durante la <strong>supervisión en campo (Visita #${nextVisitas})</strong> realizada el <strong>${escapeHtml(fechaVisitaTexto)}</strong>, se detectaron las siguientes observaciones que deberán ser solventadas para poder <strong>liberar la supervisión</strong> de la obra:
            </p>

            <div style="background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:14px 16px;margin-bottom:18px;">
              <table width="100%" cellpadding="0" cellspacing="0" border="0" style="font-size:13px;color:#334155;">
                <tr>
                  <td style="padding:4px 8px 4px 0;"><strong>Solicitud / PO:</strong> ${safeSolicitud}</td>
                  <td style="padding:4px 0;"><strong>AT / Obra:</strong> ${safeAtObra}</td>
                </tr>
                <tr>
                  <td style="padding:4px 8px 4px 0;"><strong>Contrato:</strong> ${safeContrato}</td>
                  <td style="padding:4px 0;"><strong>Ubicación:</strong> ${safeUbicacion}</td>
                </tr>
                <tr>
                  <td style="padding:4px 8px 4px 0;"><strong>Fecha de visita:</strong> ${escapeHtml(fechaVisitaTexto)}</td>
                  <td style="padding:4px 0;color:#b91c1c;"><strong>Fecha límite de atención:</strong> ${escapeHtml(fechaLimiteTexto)}</td>
                </tr>
              </table>
            </div>

            <div style="background-color:#fffbeb;border:1px solid #fcd34d;border-left:4px solid #d97706;border-radius:8px;padding:14px 16px;margin-bottom:18px;">
              <div style="font-size:11px;font-weight:800;color:#92400e;text-transform:uppercase;letter-spacing:0.5px;margin-bottom:6px;">
                Hallazgos / Observaciones por solventar
              </div>
              <div style="font-size:14px;color:#451a03;line-height:1.55;">
                ${safeObservaciones}
              </div>
            </div>

            ${extraStripHtml}

            <p style="margin:0 0 20px 0;font-size:14px;color:#334155;">
              Se solicita solventar los puntos anteriores a más tardar el <strong style="color:#b91c1c;">${escapeHtml(fechaLimiteTexto)}</strong> y notificar una vez atendidos para programar la nueva revisión y liberar la supervisión.
            </p>

            <div style="border-top:1px solid #e2e8f0;padding-top:14px;font-size:13px;color:#475569;">
              Atentamente,<br />
              <strong style="color:#0f172a;">${escapeHtml(supervisorNombre)}</strong><br />
              ${escapeHtml(supervisorCargo)} · CFE Distribución ${escapeHtml(supervisorZona)}
            </div>
          </div>

          <div style="background-color:#f8fafc;border-top:1px solid #e2e8f0;padding:12px 24px;text-align:center;font-size:11px;color:#64748b;">
            Mensaje automático del Sistema Control de Obras CFE.
          </div>
        </div>
      </body>
      </html>
    `;

    const subject = `Observaciones de Supervisión (Visita #${nextVisitas}) — AT ${existing.at || existing.solicitudPo} · Obra ${existing.obra || ''}`.trim();

    const sent = await this.mailService.sendMail({
      pk,
      to: contractorEmails,
      cc: ccEmails,
      subject,
      html: emailHtml,
      attachments,
    });

    if (!sent) {
      throw new BadRequestException(
        'El servidor de correos (SMTP) no pudo enviar las observaciones. Verifica la configuración SMTP.',
      );
    }

    // Guardar ÚNICAMENTE el incremento de visitasSupervision (sin observaciones ni adjuntos)
    const updatedData: IObra = {
      ...existing,
      pk,
      sk,
      visitasSupervision: nextVisitas,
    };
    await this.obraRepository.obraUpdate(updatedData);

    return {
      visitasSupervision: nextVisitas,
      sentTo: contractorEmails,
      cc: ccEmails,
      contratista: contractorName,
    };
  }

  /** Set term of field work / term of obra */
  public async terminar(
    pk: string,
    id: string,
    fechaTerminoCampo?: string,
    fechaFinConstruccion?: string,
  ): Promise<IObra> {
    const keys: IGeneric = { pk, sk: id };
    const existing = await this.obraRepository.obraDetail(keys);

    const updatedData: IObra = {
      ...existing,
      pk,
      sk: id,
    };

    if (fechaTerminoCampo !== undefined) {
      updatedData.fechaTerminoCampo = fechaTerminoCampo;
    }
    if (fechaFinConstruccion !== undefined) {
      updatedData.fechaFinConstruccion = fechaFinConstruccion;
      (updatedData as any).fechaTermino = fechaFinConstruccion;
    }

    updatedData.estatus = this.determineEstatus(updatedData);

    const updated = await this.obraRepository.obraUpdate(updatedData);
    return {
      ...updated,
      id,
    };
  }

  /** Cancel an Obra */
  public async cancelar(pk: string, id: string): Promise<IObra> {
    const cleanId = decodeURIComponent(id);
    const sk = cleanId.startsWith('obra#') ? cleanId : `obra#${cleanId}`;
    const keys: IGeneric = { pk, sk };
    const existing = await this.obraRepository.obraDetail(keys);

    const todayStr = new Date().toISOString().split('T')[0];
    const updatedData: IObra = {
      ...existing,
      pk,
      sk,
      estatus: 'CANCELADA',
      fechaCancelacion: existing?.fechaCancelacion || todayStr,
    };
    if (updatedData.oficioConsecutivo != null) {
      delete updatedData.oficioConsecutivo;
    }

    const updated = await this.obraRepository.obraUpdate(updatedData);
    this.logger.log(`[OBRA_CANCELADA] Obra ${sk} has been set to CANCELADA with fechaCancelacion=${updatedData.fechaCancelacion}.`);
    return {
      ...updated,
      id: cleanId,
    };
  }

  /** Clasificar Obra como OyM (no se elimina de DynamoDB, solo se oculta en todos los módulos) */
  public async clasificarOym(pk: string, id: string): Promise<IObra> {
    const cleanId = decodeURIComponent(id);
    const sk = cleanId.startsWith('obra#') ? cleanId : `obra#${cleanId}`;
    const keys: IGeneric = { pk, sk };
    const existing = await this.obraRepository.obraDetail(keys);

    const todayStr = new Date().toISOString().split('T')[0];
    const updatedData: IObra = {
      ...existing,
      pk,
      sk,
      clasificacionOym: true,
      fechaClasificacionOym: existing?.fechaClasificacionOym || todayStr,
    };
    if (updatedData.oficioConsecutivo != null) {
      delete updatedData.oficioConsecutivo;
    }

    const updated = await this.obraRepository.obraUpdate(updatedData);
    this.logger.log(`[OBRA_OYM] Obra ${sk} clasificada como OyM con fechaClasificacionOym=${updatedData.fechaClasificacionOym}.`);
    return {
      ...updated,
      id: cleanId,
    };
  }

  /** Assign work fields */
  public async asignar(
    pk: string,
    id: string,
    data: Partial<IObra>,
    planoPdfPath?: string,
  ): Promise<IObra> {
    const startTime = Date.now();
    const cleanId = decodeURIComponent(id);
    this.logger.log(`[PERF] Starting asignar flow for id: ${cleanId}`);

    const keys: IGeneric = { pk, sk: cleanId };
    let existing: IObra | null = null;
    try {
      existing = await this.obraRepository.obraDetail(keys);
    } catch (err) {
      this.logger.warn(`Obra detail lookup for ${cleanId} did not find existing entity:`, err);
      existing = null;
    }

    const fullSk = cleanId.startsWith('obra#') ? cleanId : `obra#${cleanId}`;
    const updatedData: IObra = {
      solicitudPo: cleanId,
      anio: new Date().getFullYear().toString(),
      ...(existing || {}),
      ...data,
      pk,
      sk: fullSk,
    } as IObra;

    if (!updatedData.anioSolicitud && cleanId.includes('/')) {
      const parts = cleanId.split('/');
      const y = parts[parts.length - 1].trim();
      if (/^\d{4}$/.test(y)) updatedData.anioSolicitud = y;
    }

    const cleanPoblacion = (data.poblacion || existing?.poblacion || '').replace(/\s*municipio\s+de\s+.*$/i, '').trim();
    const cleanRd = (data.rd || existing?.rd || '').replace(/\s*municipio\s+de\s+.*$/i, '').trim();
    const poblacionToUse = cleanPoblacion || cleanRd;
    const nombre = (data.nombreSolicitante ?? existing?.nombreSolicitante ?? '').trim();
    const calculatedRd = [poblacionToUse, nombre].filter(Boolean).join(' ') || cleanRd || data.rd || existing?.rd || '';

    updatedData.rd = calculatedRd;
    if (cleanPoblacion) updatedData.poblacion = cleanPoblacion;

    // Preserve existing planoPdf if a new file or URL is not explicitly provided
    const resolvedPlanoPdf = planoPdfPath || (data.planoPdf && String(data.planoPdf).trim() !== '' ? data.planoPdf : existing?.planoPdf);
    if (resolvedPlanoPdf) {
      updatedData.planoPdf = resolvedPlanoPdf;
    }

    const prevContratoKey = (existing?.contrato || '').replace(/^contrato#/, '').trim();
    const newContratoKey = (data.contrato || updatedData.contrato || '').replace(/^contrato#/, '').trim();
    const isAdmon = newContratoKey.toUpperCase() === 'ADMON' || newContratoKey.toUpperCase().includes('ADMINISTRAC');

    if (isAdmon) {
      updatedData.contrato = 'ADMON';
      updatedData.contratista = 'POR ADMINISTRACIÓN';
    }

    // Calcular fechaProgramada (compromiso de término) si no fue enviada explícitamente y aplica regla SSEEBRA
    if (!updatedData.fechaProgramada || String(updatedData.fechaProgramada).trim() === '') {
      const autoFechaProgramada = this.calculateFechaCompromiso(
        updatedData.tipoObra,
        updatedData.fechaPago,
        updatedData.diasObraAPORTACIONES,
      );
      if (autoFechaProgramada) {
        updatedData.fechaProgramada = autoFechaProgramada;
      }
    }

    updatedData.estatus = this.determineEstatus(updatedData);

    // 1. Fast validation of contract & emails before updating DB (only for external contractors)
    if (!isAdmon && updatedData.contrato) {
      const cleanContratoKey = updatedData.contrato.replace(/^contrato#/, '');
      let contrato: any = null;
      try {
        contrato = await this.contratoRepository.contratoDetail({ pk, sk: cleanContratoKey });
      } catch (err) {
        this.logger.warn(`Contrato detail lookup for ${cleanContratoKey} did not find existing entity:`, err);
        contrato = null;
      }

      if (!contrato) {
        throw new BadRequestException(
          `El contrato "${updatedData.contrato}" no existe en la base de datos. Por favor verifique el número de contrato o regístrelo en la sección 'Contratos (Finanzas)'.`
        );
      }
      if (!contrato.correos || contrato.correos.length === 0) {
        throw new BadRequestException(
          `El contratista asignado al contrato "${updatedData.contrato}" no tiene correos electrónicos registrados para enviar notificaciones.`
        );
      }
    }

    // 2. Save changes to DynamoDB database immediately
    const dbStart = Date.now();
    const updated = await this.obraRepository.obraUpdate(updatedData);
    this.logger.log(`[PERF] obraUpdate completed in ${Date.now() - dbStart}ms`);

    // 3. Ensure unique persistent consecutive number
    const consecutivoNum = await this.ensureOficioConsecutivo(pk, updatedData);

    // 4. Contractor change detection for reassignment
    const wasPreviouslyAssigned = Boolean(prevContratoKey);
    const contractorChanged = wasPreviouslyAssigned && prevContratoKey.toUpperCase() !== newContratoKey.toUpperCase();

    // 5. If contractor changed, notify previous contractor about the reassignment due to urgency
    if (contractorChanged && prevContratoKey.toUpperCase() !== 'ADMON' && existing) {
      try {
        await this.sendReassignmentCancellationEmail(pk, existing, updatedData);
      } catch (err: any) {
        this.logger.error(`[REASSIGNMENT CANCELLATION EMAIL ERROR] Error sending cancellation to previous contractor for obra ${updatedData.sk}:`, err);
      }
    }

    // 6. Dispatch email notification to new contractor (or resend to same contractor)
    if (!isAdmon && updatedData.contrato) {
      try {
        await this.sendAssignmentNotificationEmail(pk, updatedData);
      } catch (err: any) {
        this.logger.error(`[EMAIL DISPATCH ERROR] Error sending email for obra ${updatedData.sk}:`, err);
      }
    }

    const padding = consecutivoNum ? String(consecutivoNum).padStart(4, '0') : '0000';
    const numeroOficio = consecutivoNum
      ? `CONS. ZONA -${padding}/${updatedData.anio || new Date().getFullYear().toString()}`
      : undefined;

    this.logger.log(`[PERF] Total asignar flow HTTP response ready in ${Date.now() - startTime}ms`);
    return {
      ...updated,
      id,
      oficioConsecutivo: consecutivoNum || updated.oficioConsecutivo,
      numeroOficio,
    };
  }

  /**
   * Notifies the previous contractor when an Obra is reassigned to another contractor or ADMON due to urgency.
   */
  private async sendReassignmentCancellationEmail(pk: string, previousObra: IObra, updatedObra: IObra): Promise<void> {
    try {
      const cleanPrevContrato = (previousObra.contrato || '').replace(/^contrato#/, '').trim();
      if (!cleanPrevContrato || cleanPrevContrato.toUpperCase() === 'ADMON') {
        return;
      }

      this.logger.log(`Triggering reassignment notice to previous contractor (${cleanPrevContrato}) for obra: ${previousObra.sk}`);

      // 1. Fetch Previous Contract details to resolve previous Contractor emails
      let contractorEmails: string[] = [];
      let contractorName = previousObra.contratista || 'Estimado Contratista';
      try {
        const contrato = await this.contratoRepository.contratoDetail({ pk, sk: cleanPrevContrato });
        if (contrato) {
          const rawCorreos: any = contrato.correos || [];
          contractorEmails = Array.isArray(rawCorreos)
            ? rawCorreos
                .map((item: any) => (typeof item === 'string' ? item : item?.S || item?.s || String(item)))
                .filter((e) => Boolean(e) && e !== '[object Object]')
            : [String(rawCorreos)];
          if (contrato.contratista) {
            contractorName = contrato.contratista;
          }
        }
      } catch (err: any) {
        this.logger.error(`Error loading previous contract ${cleanPrevContrato} for cancellation email:`, err);
      }

      if (contractorEmails.length === 0) {
        this.logger.warn(`Skipping reassignment notice: previous contract ${cleanPrevContrato} has no emails registered.`);
        return;
      }

      // 2. Fetch Personnel to get CC emails (Supervisor and Auxiliar)
      let supervisorEmail = '';
      let supervisorNombre = 'Supervisor de Obra';
      let supervisorCargo = 'Supervisor de Obra';
      let supervisorZona = 'Zona Pátzcuaro';
      let auxiliarEmail = '';

      try {
        const personnel = await this.personalRepository.personalListAll(pk);
        if (personnel && personnel.length > 0) {
          const supervisor = personnel.find(p => p.cargo && p.cargo.toLowerCase().includes('supervisor'));
          if (supervisor) {
            supervisorEmail = supervisor.correo;
            supervisorNombre = `${supervisor.nombres} ${supervisor.apellidoPaterno || ''} ${supervisor.apellidoMaterno || ''}`.trim();
            supervisorCargo = supervisor.cargo || 'Supervisor de Obra';
            supervisorZona = supervisor.zona || 'Zona Pátzcuaro';
          }
          const auxiliar = personnel.find(p => p.cargo && (p.cargo.toLowerCase().includes('auxiliar') || p.cargo.toLowerCase().includes('administrativo')));
          if (auxiliar) {
            auxiliarEmail = auxiliar.correo;
          }
        }
      } catch (err) {
        this.logger.error('Error loading personnel for CC in cancellation email', err);
      }

      const ccEmails: string[] = [];
      if (supervisorEmail) ccEmails.push(supervisorEmail);
      if (auxiliarEmail) ccEmails.push(auxiliarEmail);

      const emailHtml = `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="utf-8">
        <style>
          body {
            font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
            line-height: 1.6;
            color: #1e293b;
            background-color: #f8fafc;
            margin: 0;
            padding: 0;
          }
          .container {
            max-width: 600px;
            margin: 40px auto;
            background: #ffffff;
            border: 1px solid #e2e8f0;
            border-radius: 12px;
            overflow: hidden;
            box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05), 0 2px 4px -1px rgba(0, 0, 0, 0.03);
          }
          .header {
            background-color: #0369a1;
            color: #ffffff;
            padding: 26px 20px;
            text-align: center;
          }
          .header h1 {
            margin: 0;
            font-size: 1.4rem;
            font-weight: 700;
            letter-spacing: 0.5px;
          }
          .header p {
            margin: 5px 0 0 0;
            font-size: 0.88rem;
            opacity: 0.9;
          }
          .content {
            padding: 28px 24px;
          }
          .greeting {
            font-size: 1.05rem;
            font-weight: 600;
            color: #0f172a;
            margin-bottom: 14px;
          }
          .alert-banner {
            background-color: #fffbeb;
            border-left: 4px solid #f59e0b;
            padding: 14px 16px;
            border-radius: 6px;
            font-size: 0.95rem;
            color: #92400e;
            margin-bottom: 22px;
            font-weight: 600;
          }
          .body-text {
            font-size: 0.95rem;
            color: #334155;
            margin-bottom: 20px;
            line-height: 1.6;
          }
          .details-card {
            background-color: #f8fafc;
            border: 1px solid #e2e8f0;
            border-radius: 8px;
            padding: 16px 20px;
            margin-bottom: 24px;
          }
          .details-table {
            width: 100%;
            border-collapse: collapse;
          }
          .details-table td {
            padding: 6px 0;
            font-size: 0.92rem;
          }
          .label {
            font-weight: 600;
            color: #64748b;
            width: 130px;
          }
          .value {
            color: #0f172a;
            font-weight: 600;
          }
          .salutation {
            margin-top: 25px;
            font-size: 0.92rem;
            color: #334155;
          }
          .footer {
            background-color: #f8fafc;
            text-align: center;
            padding: 16px;
            font-size: 0.78rem;
            color: #94a3b8;
            border-top: 1px solid #e2e8f0;
          }
        </style>
      </head>
      <body>
        <div class="container">
          <div class="header">
            <h1>CFE Distribución</h1>
            <p>Zona Pátzcuaro • Notificación de Reasignación de Obra</p>
          </div>
          <div class="content">
            <div class="greeting">Estimado contratista (${contractorName}):</div>
            
            <div class="alert-banner">
              Estimado contratista, esta obra se ha reasignado por la premura y necesidades operativas de la misma.
            </div>

            <div class="body-text">
              Por medio de la presente, hacemos de su conocimiento que la siguiente obra ha sido reasignada en nuestro sistema de control de obras:
            </div>

            <div class="details-card">
              <table class="details-table">
                <tr>
                  <td class="label">Solicitud / PO:</td>
                  <td class="value">${previousObra.solicitudPo || previousObra.sk?.replace('obra#', '') || '-'}</td>
                </tr>
                <tr>
                  <td class="label">Obra:</td>
                  <td class="value">${previousObra.obra || '-'}</td>
                </tr>
                <tr>
                  <td class="label">AT:</td>
                  <td class="value">${previousObra.at || '-'}</td>
                </tr>
                <tr>
                  <td class="label">Activo:</td>
                  <td class="value">${previousObra.activo || '-'}</td>
                </tr>
                <tr>
                  <td class="label">Orden:</td>
                  <td class="value">${previousObra.orden || '-'}</td>
                </tr>
                <tr>
                  <td class="label">Población / RD:</td>
                  <td class="value">${previousObra.rd || previousObra.poblacion || '-'}</td>
                </tr>
              </table>
            </div>

            <div class="body-text">
              Agradecemos de antemano su comprensión, atención y constante colaboración.
            </div>

            <div class="salutation">
              Atentamente,<br />
              <strong>${supervisorNombre}</strong><br />
              ${supervisorCargo}<br />
              CFE Distribución ${supervisorZona}
            </div>
          </div>
          <div class="footer">
            Mensaje automático del Sistema de Control de Obras CFE. Favor de no responder directamente a esta dirección de envío.
          </div>
        </div>
      </body>
      </html>
      `;

      await this.mailService.sendMail({
        pk,
        to: contractorEmails,
        cc: ccEmails,
        subject: `Notificación de Reasignación de Obra ${previousObra.at || ''} / ${previousObra.obra || ''} - PO: ${previousObra.solicitudPo || ''}`,
        html: emailHtml,
      });

      this.logger.log(`Successfully sent reassignment notice to previous contractor (${contractorName}: ${contractorEmails.join(', ')})`);
    } catch (err: any) {
      this.logger.error('Error in sendReassignmentCancellationEmail:', err);
    }
  }

  private async sendAssignmentNotificationEmail(pk: string, obraInput: IObra): Promise<void> {
    try {
      this.logger.log(`Triggering email assignment notification for obra: ${obraInput.sk}`);

      // Ensure we have full Obra entity from DB, including existing planoPdf
      let obra: IObra = { ...obraInput };
      if (!obra.contrato || !obra.at || !obra.obra || !obra.planoPdf) {
        try {
          const freshObra = await this.obraRepository.obraDetail({ pk, sk: obraInput.sk });
          if (freshObra) {
            obra = {
              ...freshObra,
              ...obraInput,
              planoPdf: obraInput.planoPdf || freshObra.planoPdf,
            };
          }
        } catch (e) {
          this.logger.warn(`Could not refresh obra detail for ${obraInput.sk}:`, e);
        }
      }

      // 1. Fetch Contract details to resolve Contractor emails
      let contractorEmails: string[] = [];
      let contractorName = 'N/A';
      let contractorAddress = 'N/A';
      let superintendenteName = 'N/A';

      if (obra.contrato) {
        const cleanContratoKey = obra.contrato.replace(/^contrato#/, '');
        try {
          const contrato = await this.contratoRepository.contratoDetail({ pk, sk: cleanContratoKey });
          if (contrato) {
            const rawCorreos: any = contrato.correos || [];
            contractorEmails = Array.isArray(rawCorreos)
              ? rawCorreos
                  .map((item: any) => (typeof item === 'string' ? item : item?.S || item?.s || String(item)))
                  .filter((e) => Boolean(e) && e !== '[object Object]')
              : [String(rawCorreos)];
            contractorName = contrato.contratista || 'N/A';
            contractorAddress = contrato.direccion || 'N/A';
            superintendenteName = contrato.residenteObra || 'N/A';
          }
        } catch (err: any) {
          this.logger.error(`Error loading contract ${obra.contrato} for email notification:`, err);
        }
      }

      // If no contractor emails registered, log warning and exit gracefully
      if (contractorEmails.length === 0) {
        this.logger.warn(`Skipping assignment email notification: Obra ${obra.sk} with contract ${obra.contrato || 'N/A'} has no contractor emails registered.`);
        return;
      }

      // 2. Fetch Personnel to find Supervisor de Obra and Auxiliar Administrativo
      let supervisorEmail = '';
      let supervisorNombre = 'N/A';
      let supervisorRpe = 'N/A';
      let supervisorCargo = 'Supervisor de Obra';
      let supervisorZona = 'Zona Pátzcuaro';
      let supervisorFirmaUrl = '';

      let auxiliarEmail = '';

      try {
        const personnel = await this.personalRepository.personalListAll(pk);
        if (personnel && personnel.length > 0) {
          // Find Supervisor
          const supervisor = personnel.find(p =>
            p.cargo && p.cargo.toLowerCase().includes('supervisor')
          );
          if (supervisor) {
            supervisorEmail = supervisor.correo;
            supervisorNombre = `${supervisor.nombres} ${supervisor.apellidoPaterno || ''} ${supervisor.apellidoMaterno || ''}`.trim();
            supervisorRpe = supervisor.rpe || 'N/A';
            supervisorCargo = supervisor.cargo || 'Supervisor de Obra';
            supervisorZona = supervisor.zona || 'Zona Pátzcuaro';
            supervisorFirmaUrl = supervisor.firmaUrl || '';
          }

          // Find Auxiliar Administrativo
          const auxiliar = personnel.find(p =>
            p.cargo && (p.cargo.toLowerCase().includes('auxiliar') || p.cargo.toLowerCase().includes('administrativo'))
          );
          if (auxiliar) {
            auxiliarEmail = auxiliar.correo;
          }
        }
      } catch (err) {
        this.logger.error('Error loading personnel for CC emails', err);
      }

      // Build CC list
      const ccEmails: string[] = [];
      if (supervisorEmail) ccEmails.push(supervisorEmail);
      if (auxiliarEmail) ccEmails.push(auxiliarEmail);

      // 3. Generate the Oficio de Asignación PDF using the official consecutive format from getOficioAsignacion
      const consecutivoNum = await this.ensureOficioConsecutivo(pk, obra);
      const padding = String(consecutivoNum).padStart(4, '0');
      const consecutivo = `CONS. ZONA -${padding}/${obra.anio || new Date().getFullYear().toString()}`;

      const dateText = this.formatLongDate(obra.fechaAsignacion || this.getLocalTodayIso());
      const fechaCompromiso = this.resolveFechaCompromisoOficio(obra);
      const limitDateText = fechaCompromiso ? this.formatLongDate(fechaCompromiso) : 'N/A';

      const pdfData = {
        consecutivo,
        dateText,
        contratista: contractorName,
        domicilio: contractorAddress,
        contrato: obra.contrato || 'N/A',
        obraDesc: obra.obra || 'N/A',
        rd: obra.rd || 'N/A',
        municipio: obra.municipio || 'N/A',
        poblacion: obra.poblacion,
        solicitante: obra.nombreSolicitante || 'N/A',
        at: obra.at || 'N/A',
        siad: obra.obra || 'N/A',
        activo: obra.activo || 'N/A',
        orden: obra.orden || 'N/A',
        atRetiro: obra.atRetiro || 'N/A',
        siadRetiro: obra.siadRetiro || 'N/A',
        or: obra.ordenRetiro || 'N/A',
        limitDateText,
        mostrarSupervisor: true,
        supervisorNombre,
        supervisorRpe,
        supervisorCargo,
        supervisorZona,
        supervisorFirmaUrl,
      };

      const pdfBuffer = await this.pdfService.generateOficioPdf(pdfData);

      // 4. Build formal HTML email template
      const emailHtml = `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="utf-8">
        <style>
          body {
            font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
            line-height: 1.6;
            color: #1e293b;
            background-color: #f8fafc;
            margin: 0;
            padding: 0;
          }
          .container {
            max-width: 600px;
            margin: 40px auto;
            background: #ffffff;
            border: 1px solid #e2e8f0;
            border-radius: 12px;
            overflow: hidden;
            box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05), 0 2px 4px -1px rgba(0, 0, 0, 0.03);
          }
          .header {
            background-color: #00825a; /* CFE Green */
            color: #ffffff;
            padding: 30px 20px;
            text-align: center;
          }
          .header h1 {
            margin: 0;
            font-size: 1.5rem;
            font-weight: 700;
            letter-spacing: 0.5px;
          }
          .header p {
            margin: 5px 0 0 0;
            font-size: 0.9rem;
            opacity: 0.9;
          }
          .content {
            padding: 30px;
          }
          .greeting {
            font-size: 1.1rem;
            font-weight: 600;
            color: #0f172a;
            margin-bottom: 15px;
          }
          .body-text {
            font-size: 0.975rem;
            color: #334155;
            margin-bottom: 25px;
            text-align: justify;
          }
          .details-card {
            background-color: #f1f5f9;
            border-radius: 8px;
            padding: 20px;
            margin-bottom: 25px;
          }
          .details-title {
            font-size: 0.9rem;
            font-weight: 700;
            color: #475569;
            text-transform: uppercase;
            margin-bottom: 12px;
            letter-spacing: 0.5px;
            border-bottom: 1px solid #cbd5e1;
            padding-bottom: 5px;
          }
          .details-table {
            width: 100%;
            border-collapse: collapse;
          }
          .details-table td {
            padding: 6px 0;
            font-size: 0.95rem;
          }
          .label {
            font-weight: 600;
            color: #64748b;
            width: 120px;
          }
          .value {
            color: #0f172a;
            font-weight: 600;
          }
          .attachments-info {
            background-color: #eff6ff;
            border-left: 4px solid #3b82f6;
            padding: 12px 15px;
            border-radius: 4px;
            font-size: 0.9rem;
            color: #1e3a8a;
            margin-bottom: 25px;
          }
          .salutation {
            margin-top: 30px;
            font-size: 0.95rem;
            color: #334155;
          }
          .footer {
            background-color: #f8fafc;
            text-align: center;
            padding: 20px;
            font-size: 0.8rem;
            color: #94a3b8;
            border-top: 1px solid #e2e8f0;
          }
        </style>
      </head>
      <body>
        <div class="container">
          <div class="header">
            <h1>CFE Distribución</h1>
            <p>Zona Pátzcuaro • Control de Obras</p>
          </div>
          <div class="content">
            <div class="greeting">Estimado contratista:</div>
            <div class="body-text">
              Por medio de la presente, se le asigna formalmente la obra "<strong>${obra.at} / ${obra.obra}</strong>" con número de Activo: <strong>${obra.activo}</strong> y Orden: <strong>${obra.orden}</strong>. Los detalles técnicos y de autorización corresponden al plano y al oficio de asignación que se adjuntan a este correo.
            </div>

            <div class="attachments-info">
              <strong>Documentos adjuntos a este correo:</strong>
              <ul style="margin: 5px 0 0 0; padding-left: 20px;">
                <li>Oficio de Asignación oficial en formato PDF.</li>
                ${obra.planoPdf ? '<li>Plano del proyecto técnico anexado.</li>' : ''}
              </ul>
            </div>

            <div class="body-text">
              Solicitamos su colaboración para iniciar los trabajos en campo a la brevedad conforme al plano y especificaciones de CFE.
            </div>

            <div class="salutation">
              Atentamente,<br />
              <strong>${supervisorNombre}</strong><br />
              ${supervisorCargo}<br />
              CFE Distribución ${supervisorZona}
            </div>
          </div>
          <div class="footer">
            Mensaje automático del Sistema de Control de Obras CFE. Favor de no responder directamente a esta dirección de envío.
          </div>
        </div>
      </body>
      </html>
      `;

      // 5. Prepare attachments list
      const attachments: any[] = [
        {
          filename: `Oficio_Asignacion_AT_${obra.at}.pdf`,
          content: pdfBuffer,
        }
      ];

      // If planoPdf exists, resolve and attach it
      if (obra.planoPdf) {
        if (obra.planoPdf.startsWith('http://') || obra.planoPdf.startsWith('https://')) {
          try {
            let buffer: Buffer;
            if (obra.planoPdf.includes('amazonaws.com')) {
              try {
                buffer = await this.s3Service.getFileBuffer(obra.planoPdf);
              } catch (s3Err: any) {
                this.logger.warn(`S3 getFileBuffer failed for ${obra.planoPdf}, trying HTTP download: ${s3Err.message}`);
                const dlRes = await axios.get(obra.planoPdf, { responseType: 'arraybuffer' });
                buffer = Buffer.from(dlRes.data);
              }
            } else {
              const dlRes = await axios.get(obra.planoPdf, { responseType: 'arraybuffer' });
              buffer = Buffer.from(dlRes.data);
            }
            attachments.push({
              filename: `Plano_Proyecto_AT_${obra.at}.pdf`,
              content: buffer,
            });
            this.logger.log(`Successfully attached Plano PDF from URL: ${obra.planoPdf}`);
          } catch (dlErr: any) {
            this.logger.warn(`Failed to download Plano PDF from URL ${obra.planoPdf}: ${dlErr.message}`);
          }
        } else {
          const absolutePlanoPath = path.resolve(obra.planoPdf);
          if (fs.existsSync(absolutePlanoPath)) {
            attachments.push({
              filename: `Plano_Proyecto_AT_${obra.at}.pdf`,
              path: absolutePlanoPath,
            });
          } else {
            this.logger.warn(`Plano PDF path specified but file not found on disk: ${absolutePlanoPath}`);
          }
        }
      }

      // 6. Send the email synchronously
      const sent = await this.mailService.sendMail({
        pk,
        to: contractorEmails,
        cc: ccEmails,
        subject: `Asignación de obra ${obra.at}/${obra.obra} Activo: ${obra.activo} y Orden: ${obra.orden}`,
        html: emailHtml,
        attachments,
      });

      if (!sent) {
        throw new BadRequestException('El servidor de correos (SMTP) no pudo procesar el envío. Verifique su panel de configuración SMTP.');
      }

    } catch (err: any) {
      this.logger.error('Error executing email assignment notification flow:', err);
      if (err instanceof BadRequestException) {
        throw err;
      }
      throw new BadRequestException(`Fallo al enviar correo de asignación: ${err.message}`);
    }
  }

  private getLocalTodayIso(): string {
    const now = new Date();
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }

  private parseLocalDate(dateStr?: string): Date | null {
    if (!dateStr) return null;
    const datePart = String(dateStr).split('T')[0].split(' ')[0].replace(/\.+$/, '').trim();
    if (!datePart) return null;

    let parts: string[] = [];
    if (datePart.includes('-')) {
      parts = datePart.split('-');
    } else if (datePart.includes('/')) {
      parts = datePart.split('/');
    } else if (datePart.includes('.')) {
      parts = datePart.split('.');
    }
    if (parts.length !== 3) return null;

    let y = parseInt(parts[0], 10);
    const m = parseInt(parts[1], 10) - 1;
    let d = parseInt(parts[2], 10);

    if (parts[0].length < 4) {
      if (parts[2].length === 4) {
        y = parseInt(parts[2], 10);
        d = parseInt(parts[0], 10);
      } else {
        return null;
      }
    }

    if (isNaN(y) || isNaN(m) || isNaN(d) || m < 0 || m > 11 || d < 1 || d > 31) {
      return null;
    }
    const dt = new Date(y, m, d);
    return isNaN(dt.getTime()) ? null : dt;
  }

  private addCalendarDaysIso(dateStr?: string, calendarDays?: number): string {
    if (!dateStr || !calendarDays || calendarDays <= 0) return '';
    const baseDate = this.parseLocalDate(dateStr);
    if (!baseDate) return '';

    const result = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate());
    result.setDate(result.getDate() + calendarDays);
    const yyyy = result.getFullYear();
    const mm = String(result.getMonth() + 1).padStart(2, '0');
    const dd = String(result.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }

  /**
   * Calcula la fecha compromiso de término (fechaProgramada) al asignar obra:
   * - SSEEBRA / APORTACIONES de 28 días: fechaPago + 20 días naturales
   * - SSEEBRA / APORTACIONES de 9 días (o default): fechaPago + 9 días naturales
   * - CONVENIO: fechaPago + 20 días naturales
   * - RPT / FSUE: se captura manualmente en fechaProgramada al asignar
   */
  private calculateFechaCompromiso(
    tipoObra?: string,
    fechaPago?: string,
    diasObraAPORTACIONES?: number | string,
  ): string {
    const tipo = String(tipoObra || '').trim().toUpperCase();
    if (!fechaPago || String(fechaPago).trim() === '') {
      return '';
    }
    if (tipo === 'CONVENIO') {
      return this.addCalendarDaysIso(fechaPago, 20);
    }
    if (tipo === 'SSEEBRA' || tipo === 'APORTACIONES') {
      const diasNaturales = Number(diasObraAPORTACIONES) === 28 ? 20 : 9;
      return this.addCalendarDaysIso(fechaPago, diasNaturales);
    }
    return '';
  }

  private resolveFechaCompromisoOficio(obra: Partial<IObra>): string {
    if (obra.fechaProgramada && String(obra.fechaProgramada).trim() !== '') {
      return String(obra.fechaProgramada).trim();
    }
    const calculated = this.calculateFechaCompromiso(
      obra.tipoObra,
      obra.fechaPago,
      obra.diasObraAPORTACIONES,
    );
    if (calculated) return calculated;
    if (obra.fechaFinConstruccion && String(obra.fechaFinConstruccion).trim() !== '') {
      return String(obra.fechaFinConstruccion).trim();
    }
    if (obra.fechaTerminoCampo && String(obra.fechaTerminoCampo).trim() !== '') {
      return String(obra.fechaTerminoCampo).trim();
    }
    return '';
  }

  private formatLongDate(dateStr?: string): string {
    if (!dateStr) return 'N/A';
    try {
      const parsed = this.parseLocalDate(dateStr);
      if (!parsed) return dateStr;
      const year = parsed.getFullYear();
      const monthIndex = parsed.getMonth();
      const day = parsed.getDate();
      const months = [
        'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
        'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'
      ];
      return `${day} de ${months[monthIndex]} de ${year}`;
    } catch {
      return dateStr;
    }
  }

  private parseExcelDate(val: any): string {
    if (!val) return '';
    const dateStr = String(val).trim();
    if (dateStr === '') return '';

    // Check if it's a numeric Excel serial date (e.g. 45234)
    const num = Number(dateStr);
    if (!isNaN(num) && num > 30000 && num < 60000) {
      const date = new Date((num - 25569) * 86400 * 1000);
      const yyyy = date.getUTCFullYear();
      const mm = String(date.getUTCMonth() + 1).padStart(2, '0');
      const dd = String(date.getUTCDate()).padStart(2, '0');
      return `${yyyy}-${mm}-${dd}`;
    }

    // Try parsing formats like DD/MM/YYYY
    if (dateStr.includes('/')) {
      const parts = dateStr.split('/');
      if (parts.length === 3) {
        if (parts[2].length === 4) {
          const dd = parts[0].padStart(2, '0');
          const mm = parts[1].padStart(2, '0');
          const yyyy = parts[2];
          return `${yyyy}-${mm}-${dd}`;
        }
        if (parts[0].length === 4) {
          const yyyy = parts[0];
          const mm = parts[1].padStart(2, '0');
          const dd = parts[2].padStart(2, '0');
          return `${yyyy}-${mm}-${dd}`;
        }
      }
    }

    if (dateStr.includes('-')) {
      const parts = dateStr.split('-');
      if (parts.length === 3) {
        if (parts[0].length === 4) {
          return dateStr;
        }
        if (parts[2].length === 4) {
          const dd = parts[0].padStart(2, '0');
          const mm = parts[1].padStart(2, '0');
          const yyyy = parts[2];
          return `${yyyy}-${mm}-${dd}`;
        }
      }
    }

    try {
      const d = new Date(dateStr);
      if (!isNaN(d.getTime())) {
        const yyyy = d.getUTCFullYear();
        const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
        const dd = String(d.getUTCDate()).padStart(2, '0');
        return `${yyyy}-${mm}-${dd}`;
      }
    } catch {}

    return dateStr;
  }

  private standardizeSolicitud(val: string, yearHint?: string): { solicitudPo: string; anioSolicitud: string } {
    const rawStr = String(val || '').trim();
    if (!rawStr) return { solicitudPo: '', anioSolicitud: '' };

    let basePart = rawStr;
    let extractedYear = '';

    // Check if rawStr contains a slash with year e.g. "ET 00000202/2025" or "202/2025"
    if (rawStr.includes('/')) {
      const parts = rawStr.split('/');
      basePart = parts[0].trim();
      const possibleYear = parts[parts.length - 1].trim();
      if (/^\d{4}$/.test(possibleYear)) {
        extractedYear = possibleYear;
      }
    }

    // If no year found in the slash, check yearHint
    if (!extractedYear && yearHint) {
      const cleanYear = String(yearHint).trim();
      if (/^\d{4}$/.test(cleanYear)) {
        extractedYear = cleanYear;
      }
    }

    const cleanNumber = basePart
      .replace(/^(ET|PO|RPT|ET-|PO-)/i, '')
      .replace(/[^0-9]/g, '')
      .trim();

    if (!cleanNumber) {
      return { solicitudPo: rawStr, anioSolicitud: extractedYear };
    }

    const padded = cleanNumber.padStart(8, '0');
    const prefix = rawStr.toUpperCase().includes('PO') ? 'PO' : 'ET';

    // Format: "ET 00000202/2025" or "PO 00000202/2025" (or "ET 00000202" if no year available)
    const solicitudPo = extractedYear ? `${prefix} ${padded}/${extractedYear}` : `${prefix} ${padded}`;
    return { solicitudPo, anioSolicitud: extractedYear };
  }

  private normalizeZonaName(value?: string): string {
    return String(value || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toUpperCase()
      .replace(/^ZONA\s+/i, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  private extractRowZona(row: Record<string, unknown>): string {
    const keys = Object.keys(row || {});
    // En SENASOL existe `nom_zona` ("ZONA PATZCUARO") y `Zona` ("PTZ").
    // Priorizar `nom_zona` para validar por nombre completo; en SIAD PLUS se usa `Zona` ("PATZCUARO").
    const nomZonaKey = keys.find((k) => {
      const lk = k.toLowerCase().trim();
      return lk === 'nom_zona' || lk === 'nombre zona' || lk === 'nombre_zona';
    });
    if (nomZonaKey && String(row[nomZonaKey] ?? '').trim() !== '') {
      return String(row[nomZonaKey]).trim();
    }

    const zonaKey = keys.find((k) => k.toLowerCase().trim() === 'zona');
    if (zonaKey && String(row[zonaKey] ?? '').trim() !== '') {
      return String(row[zonaKey]).trim();
    }

    return '';
  }

  public async importar(
    pk: string,
    rows: any[],
    type: 'siad-plus' | 'senasol' = 'siad-plus',
    activeZonaNombre?: string,
  ): Promise<{ count: number; skippedOtherZones: number; ignoredZones: string[] }> {
    let count = 0;

    const expectedZonaNorm = this.normalizeZonaName(activeZonaNombre);
    let skippedOtherZones = 0;
    let missingZonaRows = 0;
    const otherZonesSet = new Set<string>();
    const validRows: any[] = [];

    if (expectedZonaNorm) {
      for (const row of rows || []) {
        const rawRowZona = this.extractRowZona(row);
        if (!rawRowZona) {
          missingZonaRows++;
          continue;
        }
        const rowZonaNorm = this.normalizeZonaName(rawRowZona);
        if (rowZonaNorm !== expectedZonaNorm) {
          skippedOtherZones++;
          otherZonesSet.add(rawRowZona);
          continue;
        }
        validRows.push(row);
      }

      if (validRows.length === 0) {
        if (skippedOtherZones > 0) {
          throw new ForbiddenException(
            `No se importó ningún registro: los ${skippedOtherZones} registros pertenecen a otra(s) zona(s) (${Array.from(otherZonesSet).join(', ')}) y tu zona activa es ${activeZonaNombre}.`,
          );
        }
        if (missingZonaRows > 0) {
          throw new BadRequestException(
            `El archivo no contiene la columna de zona requerida (${type === 'senasol' ? 'nom_zona / Zona' : 'Zona'}) para validar que pertenece a ${activeZonaNombre}.`,
          );
        }
      }
    } else {
      validRows.push(...(rows || []));
    }

    const ignoredZones = Array.from(otherZonesSet);

    if (type === 'senasol') {
      for (const row of validRows) {
        try {
          const rawSolicitud =
            row['Solicitud/PO'] ||
            row['Solicitud'] ||
            row['PO/ET'] ||
            row['PO'] ||
            row['Solicitud PO'] ||
            row['Nro. de Solicitud'] ||
            row['SOLICITUD'] ||
            '';
          if (!rawSolicitud) continue;

          const rawSenasolYear = row['Año'] || row['anio'] || row['AÑO'] || row['Ejercicio'] || '';
          const { solicitudPo, anioSolicitud } = this.standardizeSolicitud(rawSolicitud, rawSenasolYear);
          if (!solicitudPo) continue;

          const keys: IGeneric = { pk, sk: solicitudPo };
          let existing: IObra | null = null;
          try {
            existing = await this.obraRepository.obraDetail(keys);
          } catch {
            existing = null;
          }

          const rawFechaPago = row['RECIBIO PAGO'] || row['Recibio Pago'] || row['Fecha Pago'] || row['PAGO'] || '';
          const fechaPago = this.parseExcelDate(rawFechaPago);

          const rawTipoObraSenasol = String(row['Tipo Obra'] || row['Tipo de Obra'] || '').trim().toUpperCase();
          const is28Dias = rawTipoObraSenasol === 'NUEVO' || rawTipoObraSenasol.includes('INCREMENTO');
          const diasObraAPORTACIONES = is28Dias ? 28 : 9;

          const latitudVal = String(row['Latitud'] || row['LATITUD'] || '').trim();
          const longitudVal = String(row['Longitud'] || row['LONGITUD'] || '').trim();

          if (existing) {
            const updatedData: IObra = {
              ...existing,
              fechaPago: fechaPago || existing.fechaPago,
              diasObraAPORTACIONES: diasObraAPORTACIONES || existing.diasObraAPORTACIONES,
              anioSolicitud: anioSolicitud || existing.anioSolicitud,
            };
            if (latitudVal) updatedData.coordenadaY = latitudVal;
            if (longitudVal) updatedData.coordenadaX = longitudVal;

            await this.obraRepository.obraUpdate(updatedData);
          } else {
            const newData: IObra = {
              pk,
              sk: solicitudPo,
              solicitudPo,
              anio: anioSolicitud || new Date().getFullYear().toString(),
              anioSolicitud: anioSolicitud || new Date().getFullYear().toString(),
              tipoObra: 'SSEEBRA',
              fechaPago,
              diasObraAPORTACIONES,
              estatus: 'PENDIENTE',
              obra: 'Importada SENASOL',
              at: '',
              rd: '',
              nombreSolicitante: '',
              orden: '',
              activo: '',
              coordenadaY: latitudVal || undefined,
              coordenadaX: longitudVal || undefined,
            };
            newData.estatus = this.determineEstatus(newData);
            await this.obraRepository.obraCreate(newData);
          }
          count++;
        } catch (error) {
          this.logger.error('Error importing SENASOL row:', error);
        }
      }
      return { count, skippedOtherZones, ignoredZones };
    }

    // SIAD PLUS flow
    for (const row of validRows) {
      try {
        const obraKey = Object.keys(row || {}).find((k) => {
          const lk = k.toLowerCase().trim();
          return lk === 'obra' || lk.startsWith('obra');
        });
        const obraVal = String(obraKey ? row[obraKey] : '').trim().toUpperCase();
        const startWithEorA = obraVal.startsWith('E') || obraVal.startsWith('A');

        if (!startWithEorA) {
          continue;
        }

        const rawPoEt = row['Solicitud/PO'] || row['Solicitud'] || row['PO/ET'] || row['PO'] || row['ET'] || '';
        const rawObraText = String(obraKey ? row[obraKey] : (row['Obra'] || '')).trim();

        if (!rawPoEt && !rawObraText) {
          continue;
        }

        const rawYearCol = row['Año'] || row['anio'] || row['AÑO'] || '';
        let { solicitudPo, anioSolicitud } = this.standardizeSolicitud(rawPoEt, rawYearCol);

        // Extract Obra year from rawObraText e.g. "E0004/2026"
        let anio = rawYearCol;
        if (rawObraText.includes('/')) {
          const parts = rawObraText.split('/');
          const possibleYear = parts[parts.length - 1].trim();
          if (possibleYear.length === 4 && !isNaN(Number(possibleYear))) {
            anio = possibleYear;
          }
        }

        if (!solicitudPo) {
          solicitudPo = `IMP-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
        }
        if (!anio) {
          anio = anioSolicitud || new Date().getFullYear().toString();
        }
        if (!anioSolicitud) {
          anioSolicitud = anio;
        }

        const at = row['AT'] || '';
        let obra = row['Obra'] || row['Descripción'] || 'Importada';

        if (anio) {
          obra = obra.replace(/año\s*:?\s*\b20\d{2}\b/gi, '');
          obra = obra.replace(/\b20\d{2}\b/g, '');
          obra = obra.replace(/\s*\/\s*$/g, '');
          obra = obra.replace(/^\s*\/\s*/g, '');
          obra = obra.replace(/\s+/g, ' ').trim();
        }

        const rawPoEtVal = String(row['PO/ET'] || '').toUpperCase().trim();
        const rawObraVal = String(row['Obra'] || '').toUpperCase().trim();

        let tipoObra = '';
        if (rawPoEtVal.includes('PO')) {
          tipoObra = 'RPT';
        } else if (rawPoEtVal.includes('ET')) {
          if (rawObraVal.startsWith('A') || rawObraVal.includes('A')) {
            tipoObra = 'FSUE';
          } else if (rawObraVal.startsWith('E') || rawObraVal.includes('E')) {
            tipoObra = 'SSEEBRA';
          }
        }

        if (!tipoObra) {
          const rawTipoObraCol = String(row['Tipo de Obra'] || row['Tipo Solución'] || '').toUpperCase().trim();
          if (rawTipoObraCol.includes('RPT') || rawTipoObraCol.includes('PERDIDAS')) {
            tipoObra = 'RPT';
          } else if (rawTipoObraCol.includes('FSUE')) {
            tipoObra = 'FSUE';
          } else if (rawTipoObraCol.includes('SSEEBRA') || rawTipoObraCol.includes('APORTACIONES')) {
            tipoObra = 'SSEEBRA';
          }
        }

        const poblacion = row['Poblacion'] || row['Población'] || row['POBLACION'] || '';
        const municipio = row['Municipio'] || row['MUNICIPIO'] || '';
        const nombreSolicitante = row['Nombre'] || row['Solicitante'] || row['Cliente'] || row['NOMBRE'] || '';
        const rawZonaKey = Object.keys(row || {}).find((k) => k.toLowerCase().trim() === 'zona');
        const rawZona = String(
          (rawZonaKey ? row[rawZonaKey] : '') || row['Zona'] || row['ZONA'] || row['zona'] || row['Zona '] || row['ZONA '] || '',
        ).trim();

        const rawAreaKey = Object.keys(row || {}).find((k) => {
          const lk = k.toLowerCase().trim();
          return lk === 'area' || lk === 'área';
        });
        const rawArea = String(
          (rawAreaKey ? row[rawAreaKey] : '') || row['Area'] || row['Área'] || row['AREA'] || row['AREA '] || '',
        ).trim();
        const orden = row['Orden'] || row['ORDEN'] || '';
        const activo = row['Activo'] || row['ACTIVO'] || '';
        const atRetiro = row['AT de Retiro'] || row['AT Retiro'] || row['AT DE RETIRO'] || '';
        const siadRetiro = row['SIAD Retiro'] || row['Siad Retiro'] || row['SIAD RETIRO'] || '';
        const ordenRetiro = row['Orden de Retiro'] || row['Orden Retiro'] || row['ORDEN DE RETIRO'] || '';
        const coordenadaX = row['Coordenada X'] || row['X'] || row['Longitud'] || '';
        const coordenadaY = row['Coordenada Y'] || row['Y'] || row['Latitud'] || '';
        const fechaAsignacion = row['Fecha de Asignacion'] || row['Fecha Inicio'] || '';
        const fechaFinConstruccion =
          row['Fecha de Fin de Construccion'] ||
          row['Fecha Fin Construcción'] ||
          row['Fecha de Termino'] ||
          row['Fecha de Término'] ||
          row['Fecha Termino'] ||
          row['Fecha Término'] ||
          row['FECHA DE TERMINO'] ||
          row['FECHA TERMINO'] ||
          row['FECHA DE FIN DE CONSTRUCCION'] ||
          row['FECHA FIN CONSTRUCCIÓN'] ||
          '';
        const fechaTerminoCampo = row['Fecha Termino en Campo'] || '';
        const fechaCapitalizacion = row['Fecha de Capitalizacion'] || row['Fecha Capitalizada'] || '';
        // Strict literal "Contrato" column extraction for SIAD PLUS
        const rawContrato = row['Contrato'] || row['contrato'] || row['CONTRATO'] || row['Contrato '] || row['CONTRATO '] || '';

        const isGenericOrDate = (val: any) => {
          const s = String(val || '').trim();
          const u = s.toUpperCase();
          if (!s) return true;
          if (u === 'CONTRATO' || u.includes('ADMINISTRAC') || u === 'SI' || u === 'NO') return true;
          if (/^\d{4}[\.\/-]\d{2}[\.\/-]\d{2}$/.test(s)) return true;
          return false;
        };

        const validContrato = !isGenericOrDate(rawContrato) ? String(rawContrato).trim() : '';

        const contratistaKey = Object.keys(row || {}).find((k) => k.toLowerCase().trim().includes('contratista'));
        const contratista =
          (contratistaKey ? row[contratistaKey] : '') ||
          row['Contratista'] ||
          row['CONTRATISTA'] ||
          row['Empresa Contratista'] ||
          '';

        const fechaPago = row['Fecha de Pago'] || row['Fecha Pago'] || row['Pago'] || '';

        const keys: IGeneric = { pk, sk: solicitudPo };
        let existing: IObra | null = null;
        try {
          existing = await this.obraRepository.obraDetail(keys);
        } catch {
          existing = null;
        }

        const data: IObra = {
          ...(existing || {}),
          pk,
          sk: solicitudPo,
          solicitudPo,
          anio: anio || existing?.anio || new Date().getFullYear().toString(),
          anioSolicitud: anioSolicitud || existing?.anioSolicitud || anio,
          at: at || existing?.at || '',
          obra: obra || existing?.obra || 'Importada',
          tipoObra:
            String(existing?.tipoObra || '').trim().toUpperCase() === 'CONVENIO'
              ? 'CONVENIO'
              : tipoObra || existing?.tipoObra || 'SSEEBRA',
          rd: (poblacion || nombreSolicitante) ? [poblacion, nombreSolicitante].filter(Boolean).join(' ') : (existing?.rd || ''),
          nombreSolicitante: nombreSolicitante || existing?.nombreSolicitante || '',
          poblacion: poblacion || existing?.poblacion || '',
          municipio: municipio || existing?.municipio || '',
          area: rawArea || (existing as any)?.area || rawZona || '',
          zona: rawZona || (existing as any)?.zona || rawArea || (existing as any)?.area || '',
          orden: orden || existing?.orden || '',
          activo: activo || existing?.activo || '',
          contrato: validContrato || existing?.contrato || '',
          contratista: contratista && !isGenericOrDate(contratista) ? String(contratista).trim() : (existing as any)?.contratista || '',
          atRetiro: atRetiro || (existing as any)?.atRetiro || '',
          siadRetiro: siadRetiro || (existing as any)?.siadRetiro || '',
          ordenRetiro: ordenRetiro || existing?.ordenRetiro || '',
          fechaAsignacion: fechaAsignacion || existing?.fechaAsignacion || '',
          fechaFinConstruccion: fechaFinConstruccion || existing?.fechaFinConstruccion || '',
          fechaTerminoCampo: fechaTerminoCampo || existing?.fechaTerminoCampo || '',
          fechaCapitalizacion: fechaCapitalizacion || existing?.fechaCapitalizacion || '',
          fechaPago: fechaPago || existing?.fechaPago || '',
          coordenadaX: coordenadaX || existing?.coordenadaX || '',
          coordenadaY: coordenadaY || existing?.coordenadaY || '',

          oficio: existing?.oficio || '',
          fechaAut: existing?.fechaAut || '',
          materialesSalida: existing?.materialesSalida || '',
          fechaSupervision: existing?.fechaSupervision || '',
          oficioConsecutivo: existing?.oficioConsecutivo,
          diasObraAPORTACIONES: existing?.diasObraAPORTACIONES,
          clasificacionOym: existing?.clasificacionOym,
          fechaClasificacionOym: existing?.fechaClasificacionOym,

          estatus: existing?.estatus || 'PENDIENTE',
        };

        data.estatus = this.determineEstatus(data);

        if (existing) {
          await this.obraRepository.obraUpdate(data);
        } else {
          await this.obraRepository.obraCreate(data);
        }
        count++;
      } catch (error) {
        this.logger.error('Error importing row:', error);
      }
    }
    await this.resequenceAndFixConsecutivos(pk);
    return { count, skippedOtherZones, ignoredZones };
  }

  /** Retrieve the 6 logbooks formats filled with DB details */
  public async getBitacoras(pk: string, id: string): Promise<any[]> {
    const keys: IGeneric = { pk, sk: id };
    const obra = await this.obraRepository.obraDetail(keys);

    const at = (obra.at || '').trim();
    const obraNo = (obra.obra || '').trim() || 'N/A';
    const obraIdent = (at && at !== 'N/A') ? `${at}/${obraNo}` : obraNo;

    // Auto-generate Oficio number if not set to keep it dynamic and consistent
    let oficio = obra.oficio || '';
    if (!oficio) {
      if (obra.oficioConsecutivo) {
        const padding = String(obra.oficioConsecutivo).padStart(4, '0');
        oficio = `CONS. ZONA -${padding}/${obra.anio || '2026'}`;
      } else {
        oficio = '0185/2026'; // Default fallback value from user example
      }
    }

    const fechaAut = obra.fechaAut || obra.fechaAsignacion || '';
    const fechaSupervision = obra.fechaSupervision || obra.fechaFinConstruccion || obra.fechaTerminoCampo || '';
    const materialesSalida = obra.materialesSalida || '';

    // Date formatting functions (handles -, /, .)
    const formatDate = (dateStr?: string) => {
      if (!dateStr || dateStr === 'N/A' || dateStr.trim() === '') return 'N/A';
      const clean = dateStr.trim();
      const parts = clean.split(/[-./]/);
      if (parts.length === 3) {
        if (parts[0].length === 4) {
          // YYYY-MM-DD or YYYY.MM.DD
          return `${parts[2].padStart(2, '0')}/${parts[1].padStart(2, '0')}/${parts[0]}`;
        } else if (parts[2].length === 4) {
          // DD/MM/YYYY
          return `${parts[0].padStart(2, '0')}/${parts[1].padStart(2, '0')}/${parts[2]}`;
        }
      }
      return clean;
    };

    const getFullSpanishDate = (dateStr?: string) => {
      if (!dateStr || dateStr === 'N/A' || dateStr.trim() === '') return 'N/A';
      const months = [
        'ENERO', 'FEBRERO', 'MARZO', 'ABRIL', 'MAYO', 'JUNIO',
        'JULIO', 'AGOSTO', 'SEPTIEMBRE', 'OCTUBRE', 'NOVIEMBRE', 'DICIEMBRE'
      ];
      const clean = dateStr.trim();
      const parts = clean.split(/[-./]/);
      if (parts.length === 3) {
        let day = 1;
        let month = 10;
        let year = '2026';
        if (parts[0].length === 4) {
          year = parts[0];
          month = parseInt(parts[1], 10) || 10;
          day = parseInt(parts[2], 10) || 1;
        } else if (parts[2].length === 4) {
          year = parts[2];
          month = parseInt(parts[1], 10) || 10;
          day = parseInt(parts[0], 10) || 1;
        }
        const dayStr = day < 10 ? `0${day}` : `${day}`;
        const monthStr = months[month - 1] || 'OCTUBRE';
        return `${dayStr} DE ${monthStr} DEL ${year}`;
      }
      return clean.toUpperCase();
    };

    // Execution period dates with proper fallbacks
    const fechaInicioPeriodo = obra.fechaAsignacion || obra.fechaProgramada || fechaAut || '';
    const rawFin = obra.fechaFinConstruccion || obra.fechaTerminoCampo || obra.fechaPago || fechaSupervision || fechaAut || '';
    const formattedFechaInicio = formatDate(fechaInicioPeriodo);
    const formattedFechaFin = (formatDate(rawFin) !== 'N/A') ? formatDate(rawFin) : (formatDate(fechaAut) !== 'N/A' ? formatDate(fechaAut) : 'N/A');

    // Concatenate RD using Población + NombreSolicitante
    const cleanPoblacion = ((obra as any).poblacion || '').replace(/\s*municipio\s+de\s+.*$/i, '').trim();
    const cleanRd = (obra.rd || '').replace(/\s*municipio\s+de\s+.*$/i, '').trim();
    const poblacion = cleanPoblacion || cleanRd;
    const nombre = ((obra as any).nombreSolicitante || '').trim();
    const rd = ([poblacion, nombre].filter(Boolean).join(' ') || cleanRd || obra.rd || 'N/A').toUpperCase();

    // Read directly from consolidated obra.estimaciones in the database
    const estimacionesList = Array.isArray(obra.estimaciones) ? obra.estimaciones : [];
    let selectedEst: any = null;
    if (estimacionesList.length > 0) {
      const sorted = [...estimacionesList].sort((a, b) => (parseInt(b.numeroEstimacion, 10) || 0) - (parseInt(a.numeroEstimacion, 10) || 0));
      selectedEst = sorted[0];
    }

    let estimacionNo = selectedEst?.numeroEstimacion ? String(selectedEst.numeroEstimacion) : ((obra as any).numeroEstimacion || 'S/N');
    let deducciones = (selectedEst && selectedEst.compSind !== undefined)
      ? Number(selectedEst.compSind).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
      : ((obra as any).deducciones || '0.00');

    // Resolve contract and calculate amount directly from database concept prices
    const contratoNum = obra.contrato || selectedEst?.numeroContrato;
    let contrato: any = null;
    if (contratoNum) {
      try {
        contrato = await this.contratoRepository.contratoDetail({ pk, sk: contratoNum });
      } catch {
        // contract detail fallback
      }
    }

    let avanceFisico = '100%';
    let avanceFinanciero = contrato?.montoAutorizado
      ? Number(contrato.montoAutorizado).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
      : '1,188,054.65';

    let importe = '';
    if (selectedEst && selectedEst.conceptos && contrato && Array.isArray(contrato.conceptos)) {
      const priceMap = new Map<string, number>();
      contrato.conceptos.forEach((cp: any) => {
        priceMap.set((cp.codigo || '').trim().toUpperCase(), cp.costoUnitario || 0);
      });
      let total = 0;
      for (const [k, qty] of Object.entries(selectedEst.conceptos)) {
        const p = priceMap.get(k.trim().toUpperCase()) || 0;
        total += (Number(qty) || 0) * p;
      }
      if (total > 0) {
        importe = total.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      }
    }

    if (!importe) {
      importe = (obra as any).importeEstimacion || '0.00';
    }

    return [
      {
        id: 1,
        titulo: 'BITACORA ENTREGA DEL SITIO DE LOS TRABAJOS (SUPERVISOR)',
        encabezado: `${obraIdent} ACTIVO: ${obra.activo || 'N/A'}, ORDEN: ${obra.orden || 'N/A'}, RD: ${rd}`,
        nota: `Por medio de esta nota se ratifica la entrega del inmueble que se hizo mediante oficio ${oficio} para la Construcción de la Obra: ${obraIdent} quedando bajo su custodia hasta que los trabajos sean concluidos y recibidos de conformidad por CFE Distribución.`,
      },
      {
        id: 2,
        titulo: 'BITACORA DE AUTORIZACION (RESIDENTE DE OBRA)',
        encabezado: `${obraIdent} ACTIVO: ${obra.activo || 'N/A'}, ORDEN: ${obra.orden || 'N/A'}, RD: ${rd}`,
        nota: `Con fecha ${formatDate(fechaAut)}, se asienta que se aprueba por el Residente de Obra y el Ing. Genaro Rafael Gómez Pineda la estimación ${estimacionNo} de conceptos normales, correspondiente al periodo de ejecución de los trabajos ${formattedFechaInicio} a ${formattedFechaFin} por un importe de $ ${importe} y las siguientes deducciones $ ${deducciones} por gastos de auditoría y cuota sindical a la fecha se tiene un avance físico de ${avanceFisico} y avance financiero del contrato de $ ${avanceFinanciero}.`,
      },
      {
        id: 3,
        titulo: `ENTREGA DE MATERIALES POR SALIDA ECONOMICA CORRESPONDIENTE A LA OBRA: ${obraIdent}`,
        encabezado: `${obraIdent} ACTIVO: ${obra.activo || 'N/A'}, ORDEN: ${obra.orden || 'N/A'}, RD: ${rd}`,
        nota: `Por este medio se informa que durante la ejecución de los trabajos para la obra ${obraIdent} fue necesaria la instalación de: ${materialesSalida || '1 PZ DE BASTIDOR B4'}, dicho material fue entregado al contratista mediante salida económica.`,
      },
      {
        id: 4,
        titulo: 'BITACORA DE SUPERVISION (SUPERVISOR)',
        encabezado: `${obraIdent} ACTIVO: ${obra.activo || 'N/A'}, ORDEN: ${obra.orden || 'N/A'}, RD: ${rd}`,
        nota: `Se informa que, de conformidad con la Guía de Supervisión a la fecha ${formatDate(fechaSupervision)}, la recepción de la obra cumple con las normas y especificaciones vigentes.`,
      },
      {
        id: 5,
        titulo: 'SIO',
        encabezado: `${obraIdent} ACTIVO: ${obra.activo || 'N/A'}, ORDEN: ${obra.orden || 'N/A'}, RD: ${rd}`,
        nota: `CON FECHA DEL ${getFullSpanishDate(fechaAut)} SE AUTORIZA LA ESTIMACION NO ${estimacionNo} DE LA OBRA ${obraIdent} AL CONTRATO ${contratoNum || '9400120159'}, CORRESPONDIENTE AL PERIODO DE EJECUCIÓN DE LOS TRABAJOS DEL ${formattedFechaInicio} a ${formattedFechaFin} POR UN IMPORTE DE $${importe.replace(/,/g, '')}`,
      },
    ];
  }

  // --- Helper Methods ---

  private calculateDaysSinceTermino(fechaTermino?: string, fechaCapitalizacion?: string): number {
    if (!fechaTermino || fechaTermino.trim() === '') return 0;
    if (fechaCapitalizacion && fechaCapitalizacion.trim() !== '') return 0;

    try {
      const ts = this.parseDateToTimestamp(fechaTermino);
      if (ts <= 0) return 0;
      const today = new Date().getTime();
      const diffTime = today - ts;
      if (diffTime < 0) return 0;
      return Math.floor(diffTime / (1000 * 60 * 60 * 24));
    } catch {
      return 0;
    }
  }

  /**
   * Thread-safe wrapper to deduplicate, normalize, and resequence oficioConsecutivo per year.
   * Prevents race conditions by locking concurrent execution per tenant (pk).
   */
  public async resequenceAndFixConsecutivos(pk: string): Promise<IObra[]> {
    const existingJob = this.resequenceLocks.get(pk);
    if (existingJob) {
      try {
        await existingJob;
      } catch {
        // ignore errors from prior runs
      }
    }

    const job = this.executeResequence(pk);
    this.resequenceLocks.set(pk, job);
    try {
      const result = await job;
      return result;
    } finally {
      if (this.resequenceLocks.get(pk) === job) {
        this.resequenceLocks.delete(pk);
      }
    }
  }

  private async executeResequence(pk: string): Promise<IObra[]> {
    const rawObras = (await this.obraRepository.obraListAll(pk)).filter((o) => !o.clasificacionOym);
    const resultObras: IObra[] = [];

    // Group obras by normalized effective year
    const obrasByYear = new Map<string, IObra[]>();

    for (const obra of rawObras) {
      let year = String(obra.anio || '').trim();
      if (!year || year === 'undefined' || year === 'null') {
        const ts = this.parseDateToTimestamp(obra.fechaAsignacion || (obra as any).createdAt);
        if (ts > 0) {
          year = new Date(ts).getFullYear().toString();
        } else {
          year = new Date().getFullYear().toString();
        }
      }

      const list = obrasByYear.get(year) || [];
      list.push({ ...obra, anio: year });
      obrasByYear.set(year, list);
    }

    for (const [year, obrasInYear] of obrasByYear.entries()) {
      const assigned: IObra[] = [];
      const unassigned: IObra[] = [];

      for (const o of obrasInYear) {
        if (this.isObraAsignada(o)) {
          assigned.push(o);
        } else {
          unassigned.push(o);
        }
      }

      // 1. Unassigned obras must NOT have an oficioConsecutivo, and must have clean rd in DB
      for (const u of unassigned) {
        const cleanSk = (u.sk || u.solicitudPo || '').startsWith('obra#')
          ? (u.sk || u.solicitudPo || '')
          : `obra#${u.sk || u.solicitudPo}`;

        const cleanPoblacion = (u.poblacion || '').replace(/\s*municipio\s+de\s+.*$/i, '').trim();
        const cleanRd = (u.rd || '').replace(/\s*municipio\s+de\s+.*$/i, '').trim();
        const poblacion = cleanPoblacion || cleanRd;
        const nombre = (u.nombreSolicitante || '').trim();
        const desiredRd = [poblacion, nombre].filter(Boolean).join(' ') || cleanRd || u.rd || '';

        let needsSave = false;
        const toSave = { ...u, pk, sk: cleanSk };

        if (u.oficioConsecutivo != null) {
          delete u.oficioConsecutivo;
          delete toSave.oficioConsecutivo;
          needsSave = true;
        }

        if (desiredRd && u.rd !== desiredRd) {
          u.rd = desiredRd;
          toSave.rd = desiredRd;
          needsSave = true;
        }

        const desiredEstatus = this.determineEstatus(u);
        if (u.estatus !== desiredEstatus) {
          u.estatus = desiredEstatus;
          toSave.estatus = desiredEstatus;
          needsSave = true;
        }

        if (needsSave) {
          try {
            await this.obraRepository.obraUpdate(toSave);
            this.logger.log(`[CONSECUTIVO] Updated unassigned obra=${cleanSk} (rd='${desiredRd}', estatus='${desiredEstatus}')`);
          } catch (err) {
            this.logger.error(`[CONSECUTIVO] Failed to update unassigned obra ${cleanSk}:`, err);
          }
        }
        resultObras.push(u);
      }

      // 2. Assigned obras must be sorted chronologically and updated with valid oficioConsecutivo and clean rd
      assigned.sort((a, b) => {
        const dateStrA = a.fechaAsignacion || (a as any).createdAt || '';
        const dateStrB = b.fechaAsignacion || (b as any).createdAt || '';
        const timeA = this.parseDateToTimestamp(dateStrA);
        const timeB = this.parseDateToTimestamp(dateStrB);

        if (timeA !== timeB) {
          return timeA - timeB;
        }

        // Secondary tie-breaker for identical dates: compare solicitudPo / sk deterministically
        const skA = (a.solicitudPo || a.sk || '').toString();
        const skB = (b.solicitudPo || b.sk || '').toString();
        return skA.localeCompare(skB);
      });

      let nextSeq = 1;
      for (const a of assigned) {
        const currentConsecutivo = Number(a.oficioConsecutivo);
        const desiredConsecutivo = nextSeq++;

        const cleanPoblacion = (a.poblacion || '').replace(/\s*municipio\s+de\s+.*$/i, '').trim();
        const cleanRd = (a.rd || '').replace(/\s*municipio\s+de\s+.*$/i, '').trim();
        const poblacion = cleanPoblacion || cleanRd;
        const nombre = (a.nombreSolicitante || '').trim();
        const desiredRd = [poblacion, nombre].filter(Boolean).join(' ') || cleanRd || a.rd || '';

        const desiredEstatus = this.determineEstatus(a);
        const needsUpdate =
          currentConsecutivo !== desiredConsecutivo ||
          a.anio !== year ||
          (desiredRd && a.rd !== desiredRd) ||
          a.estatus !== desiredEstatus;

        a.oficioConsecutivo = desiredConsecutivo;
        a.anio = year;
        a.estatus = desiredEstatus;
        if (desiredRd) {
          a.rd = desiredRd;
        }

        if (needsUpdate) {
          const cleanSk = (a.sk || a.solicitudPo || '').startsWith('obra#')
            ? (a.sk || a.solicitudPo || '')
            : `obra#${a.sk || a.solicitudPo}`;
          const toSave: IObra = {
            ...a,
            pk,
            sk: cleanSk,
            anio: year,
            rd: desiredRd || a.rd || '',
            oficioConsecutivo: desiredConsecutivo,
            estatus: desiredEstatus,
          };
          try {
            await this.obraRepository.obraUpdate(toSave);
            this.logger.log(
              `[CONSECUTIVO] Resequenced obra=${cleanSk} -> oficioConsecutivo=${desiredConsecutivo} (rd='${desiredRd}', estatus='${desiredEstatus}')`
            );
          } catch (err) {
            this.logger.error(`[CONSECUTIVO] Failed to resequence obra ${cleanSk}:`, err);
          }
        }

        resultObras.push(a);
      }
    }

    return resultObras;
  }

  /**
   * Directly updates all existing Obra entities in DynamoDB database,
   * setting rd = (Población + " " + NombreSolicitante) without deleting any records.
   */
  public async fixDatabaseRd(pk: string): Promise<{ total: number; updated: number }> {
    const rawObras = await this.obraRepository.obraListAll(pk);
    let updatedCount = 0;

    for (const obra of rawObras) {
      const cleanSk = (obra.sk || obra.solicitudPo || '').startsWith('obra#')
        ? (obra.sk || obra.solicitudPo || '')
        : `obra#${obra.sk || obra.solicitudPo}`;

      const cleanPoblacion = (obra.poblacion || '').replace(/\s*municipio\s+de\s+.*$/i, '').trim();
      const cleanRd = (obra.rd || '').replace(/\s*municipio\s+de\s+.*$/i, '').trim();
      const poblacion = cleanPoblacion || cleanRd;
      const nombre = (obra.nombreSolicitante || '').trim();
      const desiredRd = [poblacion, nombre].filter(Boolean).join(' ') || cleanRd || obra.rd || '';

      const needsPoblacionUpdate = obra.poblacion && obra.poblacion !== cleanPoblacion;
      const needsRdUpdate = desiredRd && obra.rd !== desiredRd;

      if (needsRdUpdate || needsPoblacionUpdate) {
        const toSave: IObra = {
          ...obra,
          pk,
          sk: cleanSk,
          rd: desiredRd,
          poblacion: cleanPoblacion || obra.poblacion,
        };
        try {
          await this.obraRepository.obraUpdate(toSave);
          updatedCount++;
          this.logger.log(`[DB FIX RD] Updated DB item ${cleanSk}: '${obra.rd}' -> '${desiredRd}'`);
        } catch (err) {
          this.logger.error(`[DB FIX RD] Failed to update item ${cleanSk}:`, err);
        }
      }
    }

    return { total: rawObras.length, updated: updatedCount };
  }

  /**
   * Audit consecutive numbers for all obras per year.
   * Identifies duplicates, missing numbers (faltantes), and unassigned obras with numbers.
   */
  public async auditConsecutivos(pk: string): Promise<{
    totalObras: number;
    assignedCount: number;
    unassignedCount: number;
    unassignedWithConsecutivo: string[];
    yearReport: Array<{
      year: string;
      totalAssigned: number;
      minConsecutivo: number | null;
      maxConsecutivo: number | null;
      duplicates: number[];
      missing: number[];
      isClean: boolean;
    }>;
  }> {
    const rawObras = (await this.obraRepository.obraListAll(pk)).filter((o) => !o.clasificacionOym);
    const unassignedWithConsecutivo: string[] = [];
    const assignedByYear = new Map<string, IObra[]>();

    let unassignedCount = 0;

    for (const obra of rawObras) {
      if (!this.isObraAsignada(obra)) {
        unassignedCount++;
        if (obra.oficioConsecutivo != null) {
          unassignedWithConsecutivo.push(obra.sk || obra.solicitudPo || '');
        }
      } else {
        let year = String(obra.anio || '').trim();
        if (!year || year === 'undefined' || year === 'null') {
          const ts = this.parseDateToTimestamp(obra.fechaAsignacion || (obra as any).createdAt);
          year = ts > 0 ? new Date(ts).getFullYear().toString() : new Date().getFullYear().toString();
        }
        const list = assignedByYear.get(year) || [];
        list.push(obra);
        assignedByYear.set(year, list);
      }
    }

    const yearReport: Array<{
      year: string;
      totalAssigned: number;
      minConsecutivo: number | null;
      maxConsecutivo: number | null;
      duplicates: number[];
      missing: number[];
      isClean: boolean;
    }> = [];

    for (const [year, obras] of assignedByYear.entries()) {
      const consecs = obras
        .map((o) => Number(o.oficioConsecutivo))
        .filter((n) => !isNaN(n) && n > 0);

      const counts = new Map<number, number>();
      for (const c of consecs) {
        counts.set(c, (counts.get(c) || 0) + 1);
      }

      const duplicates: number[] = [];
      for (const [num, count] of counts.entries()) {
        if (count > 1) {
          duplicates.push(num);
        }
      }
      duplicates.sort((a, b) => a - b);

      const minConsecutivo = consecs.length > 0 ? Math.min(...consecs) : null;
      const maxConsecutivo = consecs.length > 0 ? Math.max(...consecs) : null;

      const missing: number[] = [];
      if (maxConsecutivo !== null && maxConsecutivo > 0) {
        for (let i = 1; i <= maxConsecutivo; i++) {
          if (!counts.has(i)) {
            missing.push(i);
          }
        }
      }

      const isClean =
        duplicates.length === 0 &&
        missing.length === 0 &&
        minConsecutivo === 1 &&
        maxConsecutivo === obras.length;

      yearReport.push({
        year,
        totalAssigned: obras.length,
        minConsecutivo,
        maxConsecutivo,
        duplicates,
        missing,
        isClean,
      });
    }

    yearReport.sort((a, b) => b.year.localeCompare(a.year));

    return {
      totalObras: rawObras.length,
      assignedCount: rawObras.length - unassignedCount,
      unassignedCount,
      unassignedWithConsecutivo,
      yearReport,
    };
  }

  /**
   * Centralized helper to ensure an assigned Obra has a persistent, unique oficioConsecutivo.
   * If the Obra is not assigned, returns null without generating a consecutive number.
   */
  public async ensureOficioConsecutivo(pk: string, obra: IObra): Promise<number | null> {
    if (!this.isObraAsignada(obra)) {
      return null;
    }

    const allFixed = await this.resequenceAndFixConsecutivos(pk);
    const targetSk = (obra.sk || obra.solicitudPo || '').replace(/^obra#/, '');
    const found = allFixed.find(
      (o) => (o.sk || o.solicitudPo || '').replace(/^obra#/, '') === targetSk
    );

    if (found && found.oficioConsecutivo) {
      return Number(found.oficioConsecutivo);
    }

    return null;
  }

  /** Get Oficio de Asignación dynamic metadata with persistent consecutive numbering */
  public async getOficioAsignacion(pk: string, id: string): Promise<any> {
    const cleanId = decodeURIComponent(id);
    const keys: IGeneric = { pk, sk: cleanId.startsWith('obra#') ? cleanId : `obra#${cleanId}` };
    const obra = await this.obraRepository.obraDetail(keys);

    if (!obra) {
      throw new BadRequestException(`No se encontró la obra con ID: ${cleanId}`);
    }

    if (!this.isObraAsignada(obra)) {
      throw new BadRequestException(
        `No se puede generar el oficio de asignación para la obra "${obra.at || cleanId}" porque aún no ha sido asignada. Por favor asigne la obra primero en el módulo de Obras.`
      );
    }

    const consecutivoNum = await this.ensureOficioConsecutivo(pk, obra);
    const padding = String(consecutivoNum || 0).padStart(4, '0');
    const year = obra.anio || new Date().getFullYear().toString();
    const numeroOficio = `CONS. ZONA -${padding}/${year}`;
    const resolvedFechaProgramada =
      obra.fechaProgramada && String(obra.fechaProgramada).trim() !== ''
        ? obra.fechaProgramada
        : this.calculateFechaCompromiso(obra.tipoObra, obra.fechaPago, obra.diasObraAPORTACIONES) || '';

    return {
      ...obra,
      anio: year,
      oficioConsecutivo: consecutivoNum,
      numeroOficio,
      fechaProgramada: resolvedFechaProgramada,
    };
  }
}
