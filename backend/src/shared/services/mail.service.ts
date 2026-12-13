import { Injectable, Inject, Logger } from '@nestjs/common';
import * as nodemailer from 'nodemailer';
import { EntityManager } from '@typedorm/core';
import { ConfigRepository } from '../infrastructure/repositories/config.repository';
import { LEGACY_DEFAULT_TENANT_KEY } from 'src/auth/domain/enums/user-role.enum';
import * as path from 'path';
import * as fs from 'fs';

interface TenantTransporterEntry {
  transporter: nodemailer.Transporter;
  from: string;
}

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private defaultTransporter: nodemailer.Transporter | null = null;
  private tenantTransporters = new Map<string, TenantTransporterEntry>();

  constructor(
    @Inject('ENTITY_MANAGER')
    private readonly entityManager: EntityManager,
    private readonly configRepository: ConfigRepository,
  ) {
    this.initializeTransporter();
  }

  private async initializeTransporter() {
    const host = process.env.SMTP_HOST;
    const port = parseInt(process.env.SMTP_PORT || '587', 10);
    const user = process.env.SMTP_USER;
    const pass = process.env.SMTP_PASS;

    if (host && user && pass) {
      this.logger.log(`Initializing default SMTP transporter from .env config: ${host}:${port}`);
      this.defaultTransporter = nodemailer.createTransport({
        host,
        port,
        secure: port === 465,
        pool: true,
        maxConnections: 3,
        auth: {
          user,
          pass,
        },
      });
    } else {
      this.logger.warn('SMTP credentials not configured in environment. Will load from database dynamically per zone.');
    }
  }

  public setCustomTransporter(
    config: { host: string; port: number; user: string; pass: string; from?: string },
    pk: string = LEGACY_DEFAULT_TENANT_KEY,
  ) {
    this.logger.log(`Configuring custom database SMTP transporter for tenant [${pk}]: ${config.host}:${config.port}`);
    const transporter = nodemailer.createTransport({
      host: config.host,
      port: config.port,
      secure: config.port === 465,
      pool: false,
      auth: {
        user: config.user,
        pass: config.pass,
      },
    } as any);
    this.tenantTransporters.set(pk, {
      transporter,
      from: config.from || config.user,
    });
  }

  private async getTenantTransporter(pk: string): Promise<TenantTransporterEntry | null> {
    if (this.tenantTransporters.has(pk)) {
      return this.tenantTransporters.get(pk) || null;
    }
    try {
      this.logger.log(`Loading SMTP configuration from database for pk: ${pk}...`);
      const config = await this.configRepository.getSmtpConfig(pk);
      if (config && config.host && config.port && config.user && config.pass) {
        this.setCustomTransporter(
          {
            host: config.host,
            port: Number(config.port),
            user: config.user,
            pass: config.pass,
            from: config.from,
          },
          pk,
        );
        return this.tenantTransporters.get(pk) || null;
      }
      this.logger.warn(`No valid SMTP configuration found in database for pk: ${pk}`);
    } catch (err) {
      this.logger.error(`Failed to load database SMTP config for pk=${pk}`, err);
    }
    return null;
  }

  public async sendMail(options: {
    pk?: string;
    to: string | string[];
    cc?: string | string[];
    subject: string;
    text?: string;
    html: string;
    attachments?: Array<{
      filename: string;
      content?: any;
      path?: string;
    }>;
  }): Promise<boolean> {
    const pk = options.pk || LEGACY_DEFAULT_TENANT_KEY;
    const tenantEntry = await this.getTenantTransporter(pk);
    const transporter = tenantEntry?.transporter || this.defaultTransporter;

    const to = Array.isArray(options.to) ? options.to.join(', ') : options.to;
    const cc = options.cc ? (Array.isArray(options.cc) ? options.cc.join(', ') : options.cc) : undefined;
    const from = tenantEntry?.from || process.env.SMTP_FROM || 'no-reply@control-de-obras.com';

    this.logger.log(`[${pk}] Sending email: "${options.subject}" to: [${to}] cc: [${cc || 'none'}]`);

    try {
      const os = require('os');
      const uploadDir = path.join(os.tmpdir(), 'uploads');
      if (!fs.existsSync(uploadDir)) {
        fs.mkdirSync(uploadDir, { recursive: true });
      }
      const lastMailPath = path.join(uploadDir, 'ultimo-correo.html');
      fs.writeFileSync(lastMailPath, options.html, 'utf8');
    } catch (err) {
      this.logger.error('Error saving a copy of the email locally:', err);
    }

    if (!transporter) {
      this.logger.error('No mail transporter available. Logging mail output to console:');
      this.logger.log(`--- EMAIL BACKUP ---`);
      this.logger.log(`FROM: ${from}`);
      this.logger.log(`TO: ${to}`);
      this.logger.log(`CC: ${cc}`);
      this.logger.log(`SUBJECT: ${options.subject}`);
      this.logger.log(`--------------------`);
      return false;
    }

    try {
      const info = await transporter.sendMail({
        from,
        to,
        cc,
        subject: options.subject,
        text: options.text,
        html: options.html,
        attachments: options.attachments,
      });

      this.logger.log(`Email dispatched successfully: ${info.messageId}`);
      return true;
    } catch (err) {
      this.logger.error('Error sending email:', err);
      return false;
    }
  }
}
