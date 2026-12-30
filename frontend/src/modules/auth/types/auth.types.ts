export type UserRole = 'SUPER_ADMIN' | 'USUARIO_ZONA';

export interface AuthUser {
  email: string;
  nombre: string;
  role: UserRole;
  zonaId?: string;
  zonaNombre?: string;
  tenantKey: string;
  activo: boolean;
  permiteRegla19d?: boolean;
}

export interface LoginPayload {
  email: string;
  password: string;
}

export interface LoginResponse {
  accessToken: string;
  user: AuthUser;
}

export interface CreateUserPayload {
  email: string;
  password: string;
  nombre: string;
  role: UserRole;
  zonaId?: string;
  activo?: boolean;
  permiteRegla19d?: boolean;
}

export interface UpdateUserPayload {
  nombre?: string;
  password?: string;
  role?: UserRole;
  zonaId?: string;
  activo?: boolean;
  permiteRegla19d?: boolean;
}
