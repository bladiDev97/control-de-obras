import { UserRole } from '../enums/user-role.enum';

export interface IAuthUserView {
  email: string;
  nombre: string;
  role: UserRole;
  zonaId?: string;
  zonaNombre?: string;
  tenantKey: string;
  activo: boolean;
  permiteRegla19d: boolean;
}

export interface IAccessToken {
  accessToken: string;
  user: IAuthUserView;
}
