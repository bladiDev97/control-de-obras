import { Injectable, Inject } from '@nestjs/common';
import { EntityManager } from '@typedorm/core';
import { TypeDORMRepository } from 'src/shared/infrastructure/repository/generic.repository';
import { ConfigEntity } from '../entities/config.entity';
import { ISmtpConfig } from '../../domain/ientities/i-config.interface';
import { CryptoService } from '../../utils/crypto';

function isEncrypted(val?: string): boolean {
  if (!val) return false;
  const base64Regex = /^[A-Za-z0-9+/=]+$/;
  if (!base64Regex.test(val)) return false;
  try {
    const decrypted = CryptoService.decrypt(val);
    return /^[\x20-\x7E\s]*$/.test(decrypted);
  } catch {
    return false;
  }
}

function decryptField(val?: string): string | undefined {
  if (!val) return val;
  if (isEncrypted(val)) {
    return CryptoService.decrypt(val);
  }
  return val;
}

function encryptField(val?: string): string | undefined {
  if (!val) return val;
  if (val === '********') return val; // preserve masked UI value
  if (!isEncrypted(val)) {
    return CryptoService.encrypt(val);
  }
  return val;
}

@Injectable()
export class ConfigRepository extends TypeDORMRepository<ConfigEntity> {
  constructor(
    @Inject('ENTITY_MANAGER')
    protected readonly entityManager: EntityManager,
  ) {
    super(ConfigEntity, entityManager);
  }

  public async getSmtpConfig(pk: string): Promise<ConfigEntity | null> {
    try {
      const keys = { pk, sk: 'config#smtp' };
      const config = await super.getItem(keys);
      if (config) {
        if (config.user) config.user = decryptField(config.user);
        if (config.pass) config.pass = decryptField(config.pass);
        if (config.from) config.from = decryptField(config.from);
        if (config.telegramBotToken) config.telegramBotToken = decryptField(config.telegramBotToken);
      }
      return config;
    } catch (err) {
      // Return null if not found
      return null;
    }
  }

  public async saveSmtpConfig(pk: string, data: Partial<ISmtpConfig>): Promise<ConfigEntity> {
    const existing = await this.getSmtpConfig(pk);
    const mergedData: ISmtpConfig = existing
      ? { ...existing, ...data, pk, sk: 'config#smtp', isDelete: false }
      : { ...data, pk, sk: 'config#smtp', isDelete: false };

    // Encrypt sensitive fields after merge so untouched secrets remain encrypted
    if (mergedData.user) mergedData.user = encryptField(mergedData.user);
    if (mergedData.pass) mergedData.pass = encryptField(mergedData.pass);
    if (mergedData.from) mergedData.from = encryptField(mergedData.from);
    if (mergedData.telegramBotToken) {
      mergedData.telegramBotToken = encryptField(mergedData.telegramBotToken);
    }

    if (existing) {
      return await super.updateItem(mergedData as ConfigEntity);
    } else {
      return await super.createItem(mergedData as ConfigEntity);
    }
  }
}
