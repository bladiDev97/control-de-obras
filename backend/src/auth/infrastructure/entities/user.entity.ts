// src/auth/infrastructure/entities/user.entity.ts
import { Entity, Attribute } from '@typedorm/common';
import { GenderEnum } from 'src/shared/application/enum/gender.enum';
import { GenericEntity } from 'src/shared/infrastructure/entities/generic.entity';
import { IUser } from '../../domain/ientities/i-user.interface';
import { UserRole } from '../../domain/enums/user-role.enum';

@Entity({
  name: 'User',
  primaryKey: {
    partitionKey: '{{pk}}',
    sortKey: '{{sk}}',
  },
})
export class UserEntity extends GenericEntity implements IUser {
  @Attribute()
  email!: string;

  @Attribute()
  password!: string;

  @Attribute()
  nombre!: string;

  @Attribute()
  role!: UserRole;

  @Attribute()
  zonaId?: string;

  @Attribute()
  zonaNombre?: string;

  @Attribute()
  tenantKey?: string;

  @Attribute()
  activo!: boolean;

  @Attribute()
  permiteRegla19d?: boolean;

  // Legacy optional fields
  @Attribute()
  userName?: string;

  @Attribute()
  userPaternalName?: string;

  @Attribute()
  userMaternalName?: string;

  @Attribute()
  userGender?: GenderEnum;

  @Attribute()
  userBirth?: string;

  @Attribute()
  userLade?: string;

  @Attribute()
  userPhone?: number;

  @Attribute()
  userImage?: string;
}
