//Dependencies
import { IGenericEntity } from 'src/shared/domain/ientities/i-generic.interface';

//Enums
import { GenderEnum } from 'src/shared/application/enum/gender.enum';
import { UserRole } from '../enums/user-role.enum';

export interface IUser extends IGenericEntity {
  email: string;
  password: string;
  nombre: string;
  role: UserRole;
  zonaId?: string;
  zonaNombre?: string;
  tenantKey?: string;
  activo: boolean;
  permiteRegla19d?: boolean;

  // Legacy optional fields
  userName?: string;
  userPaternalName?: string;
  userMaternalName?: string;
  userGender?: GenderEnum;
  userBirth?: string;
  userLade?: string;
  userPhone?: number;
  userImage?: string;
}
