import { EntityManager } from '@typedorm/core';
import { Inject, Injectable } from '@nestjs/common';

import { ZonaEntity } from '../entities/zona.entity';
import { TypeDORMRepository } from 'src/shared/infrastructure/repository/generic.repository';
import { IZonasRepository } from '../../domain/irepositories/i-zonas.repository';
import { IZona } from '../../domain/ientities/i-zona.interface';
import { IGeneric } from 'src/shared/domain/ientities/i-generic.interface';
import { IQuery } from 'src/shared/domain/ientities/i-query';
import { LEGACY_DEFAULT_TENANT_KEY } from 'src/auth/domain/enums/user-role.enum';
import { nanoid } from 'nanoid';

function normalizeText(value?: string): string {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function slugifyZona(name?: string): string {
  const clean = normalizeText(name)
    .replace(/^zona\s+/, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return clean || nanoid(8).toLowerCase();
}

@Injectable()
export class ZonasRepository
  extends TypeDORMRepository<ZonaEntity>
  implements IZonasRepository
{
  constructor(
    @Inject('ENTITY_MANAGER')
    protected readonly entityManager: EntityManager,
  ) {
    super(ZonaEntity, entityManager);
  }

  private enrichZona(item: IZona): IZona {
    const id = item.id || (item.sk ? item.sk.replace(/^zona#/, '') : '');
    const isPatzcuaro = normalizeText(item.zona).includes('patzcuaro') || id === 'patzcuaro';
    const tenantKey = item.tenantKey || (isPatzcuaro ? LEGACY_DEFAULT_TENANT_KEY : `zona#${id}`);
    return {
      ...item,
      id,
      tenantKey,
    };
  }

  async create(zona: Partial<IZona>): Promise<IZona> {
    const id = zona.id || slugifyZona(zona.zona);
    const isPatzcuaro = normalizeText(zona.zona).includes('patzcuaro') || id === 'patzcuaro';
    const tenantKey = zona.tenantKey || (isPatzcuaro ? LEGACY_DEFAULT_TENANT_KEY : `zona#${id}`);

    const payload: Partial<IZona> = {
      ...zona,
      pk: 'zona',
      sk: `zona#${id}`,
      tenantKey,
      isDelete: false,
    };
    const created = await super.createItem(payload as ZonaEntity);
    return this.enrichZona(created);
  }

  async findAll(): Promise<IZona[]> {
    const keys: IGeneric = { pk: 'zona', sk: 'zona#' };
    const query: IQuery<ZonaEntity> = { limit: 1000 };
    const [items] = await super.itemsBySearchDTO<ZonaEntity>(keys, query);
    return (items || [])
      .filter((item) => !item.isDelete)
      .map((item) => this.enrichZona(item));
  }

  async findById(id: string): Promise<IZona | null> {
    const cleanId = String(id || '').replace(/^zona#/, '').trim();
    if (!cleanId) return null;
    try {
      const item = await super.getItem({ pk: 'zona', sk: `zona#${cleanId}` });
      return item ? this.enrichZona(item) : null;
    } catch {
      return null;
    }
  }

  async update(id: string, zona: Partial<IZona>): Promise<IZona> {
    const cleanId = String(id || '').replace(/^zona#/, '').trim();
    const payload: Partial<IZona> = {
      ...zona,
      pk: 'zona',
      sk: `zona#${cleanId}`,
    };
    const updated = await super.updateItem(payload as ZonaEntity);
    return this.enrichZona(updated);
  }

  async delete(id: string): Promise<boolean> {
    const cleanId = String(id || '').replace(/^zona#/, '').trim();
    await super.delateItem({ pk: 'zona', sk: `zona#${cleanId}` });
    return true;
  }
}
