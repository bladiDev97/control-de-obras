//Dependencies
import { EntityManager } from '@typedorm/core';
import { Inject, Injectable } from '@nestjs/common';
import { TypeDORMRepository } from 'src/shared/infrastructure/repository/generic.repository';

//Entities
import { UserEntity } from '../entities/user.entity';

//Interfaces
import { IGeneric } from 'src/shared/domain/ientities/i-generic.interface';
import { IUser } from 'src/auth/domain/ientities/i-user.interface';
import { IUserRepository } from 'src/auth/domain/irepositories/i-user.repository.interface';
import { IQuery } from 'src/shared/domain/ientities/i-query';

const USERS_PARTITION_KEY = 'auth#users';

@Injectable()
export class UserRepository
  extends TypeDORMRepository<UserEntity>
  implements IUserRepository
{
  constructor(
    @Inject('ENTITY_MANAGER')
    protected readonly entityManager: EntityManager,
  ) {
    super(UserEntity, entityManager);
  }

  private normalizeEmail(email: string): string {
    return String(email || '').trim().toLowerCase();
  }

  public async getUserByEmail(email: string): Promise<UserEntity | null> {
    const normalized = this.normalizeEmail(email);
    const keys: IGeneric = { pk: USERS_PARTITION_KEY, sk: `user#${normalized}` };
    try {
      return await super.getItem(keys);
    } catch {
      return null;
    }
  }

  public async listAllUsers(): Promise<UserEntity[]> {
    const keys: IGeneric = { pk: USERS_PARTITION_KEY, sk: 'user#' };
    const query: IQuery<UserEntity> = { limit: 1000 };
    const [items] = await super.itemsBySearchDTO<UserEntity>(keys, query);
    return (items || []).filter((u) => !u.isDelete);
  }

  public async createUser(body: IUser): Promise<UserEntity> {
    const normalized = this.normalizeEmail(body.email);
    body.pk = USERS_PARTITION_KEY;
    body.sk = `user#${normalized}`;
    body.email = normalized;
    body.isDelete = false;
    return await super.createItem(body as UserEntity);
  }

  public async updateUser(dto: Partial<IUser> & { email: string }): Promise<UserEntity> {
    const normalized = this.normalizeEmail(dto.email);
    const payload = {
      ...dto,
      pk: USERS_PARTITION_KEY,
      sk: `user#${normalized}`,
      email: normalized,
    } as UserEntity;
    return await super.updateItem(payload);
  }

  public async delateUser(email: string): Promise<UserEntity> {
    const normalized = this.normalizeEmail(email);
    const keys: IGeneric = { pk: USERS_PARTITION_KEY, sk: `user#${normalized}` };
    return await super.delateItem(keys);
  }
}
