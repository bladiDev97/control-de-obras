import { api } from '../../../services/api';
import { Zona } from '../types/zona.types';

export const zonasService = {
  async getAll(): Promise<Zona[]> {
    const response = await api.get<Zona[]>('/zonas');
    return response.data;
  },

  async create(data: Zona): Promise<Zona> {
    const response = await api.post<Zona>('/zonas', data);
    return response.data;
  },

  async update(id: string, data: Zona): Promise<Zona> {
    const response = await api.put<Zona>(`/zonas/${encodeURIComponent(id)}`, data);
    return response.data;
  },

  async delete(id: string): Promise<boolean> {
    const response = await api.delete<boolean>(`/zonas/${encodeURIComponent(id)}`);
    return response.data;
  },
};
