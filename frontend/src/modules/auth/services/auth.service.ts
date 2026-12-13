import { api } from '../../../services/api';
import {
  AuthUser,
  CreateUserPayload,
  LoginPayload,
  LoginResponse,
  UpdateUserPayload,
} from '../types/auth.types';

interface ApiResponse<T> {
  data: T;
  message: string;
}

export const authService = {
  login: (payload: LoginPayload): Promise<LoginResponse> =>
    api.post<ApiResponse<LoginResponse>>('/auth/login', payload).then((r) => r.data.data),

  getMe: (): Promise<AuthUser> =>
    api.get<ApiResponse<AuthUser>>('/auth/me').then((r) => r.data.data),

  listUsers: (): Promise<AuthUser[]> =>
    api.get<ApiResponse<AuthUser[]>>('/auth/users').then((r) => r.data.data),

  createUser: (payload: CreateUserPayload): Promise<AuthUser> =>
    api.post<ApiResponse<AuthUser>>('/auth/users', payload).then((r) => r.data.data),

  updateUser: (email: string, payload: UpdateUserPayload): Promise<AuthUser> =>
    api
      .put<ApiResponse<AuthUser>>(`/auth/users/${encodeURIComponent(email)}`, payload)
      .then((r) => r.data.data),

  deleteUser: (email: string): Promise<boolean> =>
    api
      .delete<ApiResponse<boolean>>(`/auth/users/${encodeURIComponent(email)}`)
      .then((r) => r.data.data),
};
