import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { AuthUser, LoginPayload } from '../types/auth.types';
import { authService } from '../services/auth.service';
import { zonasService } from '../../zonas/services/zonas.service';
import { Zona } from '../../zonas/types/zona.types';
import { ACTIVE_ZONA_STORAGE_KEY, TOKEN_STORAGE_KEY } from '../../../services/api';

interface AuthContextValue {
  user: AuthUser | null;
  token: string | null;
  loading: boolean;
  isSuperAdmin: boolean;
  zonas: Zona[];
  activeZonaId: string;
  activeZona: Zona | null;
  login: (payload: LoginPayload) => Promise<void>;
  logout: () => void;
  selectZona: (zonaId: string) => void;
  refreshZonas: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [token, setToken] = useState<string | null>(() => localStorage.getItem(TOKEN_STORAGE_KEY));
  const [loading, setLoading] = useState<boolean>(true);
  const [zonas, setZonas] = useState<Zona[]>([]);
  const [activeZonaId, setActiveZonaId] = useState<string>(
    () => localStorage.getItem(ACTIVE_ZONA_STORAGE_KEY) || '',
  );

  const logout = useCallback(() => {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    localStorage.removeItem(ACTIVE_ZONA_STORAGE_KEY);
    setToken(null);
    setUser(null);
    setZonas([]);
    setActiveZonaId('');
  }, []);

  const refreshZonas = useCallback(async () => {
    try {
      const list = await zonasService.getAll();
      setZonas(list || []);
      return;
    } catch (err) {
      console.error('Error cargando catálogo de zonas:', err);
    }
  }, []);

  const syncSession = useCallback(async () => {
    const storedToken = localStorage.getItem(TOKEN_STORAGE_KEY);
    if (!storedToken) {
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const me = await authService.getMe();
      setUser(me);
      setToken(storedToken);

      const zonasList = await zonasService.getAll();
      setZonas(zonasList || []);

      if (me.role === 'SUPER_ADMIN') {
        const storedZonaId = localStorage.getItem(ACTIVE_ZONA_STORAGE_KEY);
        const validStored = zonasList.find((z) => (z.id || z.sk?.replace(/^zona#/, '')) === storedZonaId);
        const fallbackZonaId =
          validStored?.id ||
          me.zonaId ||
          zonasList[0]?.id ||
          zonasList[0]?.sk?.replace(/^zona#/, '') ||
          '';
        if (fallbackZonaId) {
          localStorage.setItem(ACTIVE_ZONA_STORAGE_KEY, fallbackZonaId);
          setActiveZonaId(fallbackZonaId);
        }
      } else {
        const userZonaId = me.zonaId || zonasList[0]?.id || '';
        localStorage.removeItem(ACTIVE_ZONA_STORAGE_KEY);
        setActiveZonaId(userZonaId);
      }
    } catch {
      logout();
    } finally {
      setLoading(false);
    }
  }, [logout]);

  useEffect(() => {
    syncSession();
  }, [syncSession]);

  useEffect(() => {
    const onUnauthorized = () => {
      logout();
    };
    window.addEventListener('auth:unauthorized', onUnauthorized);
    return () => window.removeEventListener('auth:unauthorized', onUnauthorized);
  }, [logout]);

  const login = useCallback(async (payload: LoginPayload) => {
    const result = await authService.login(payload);
    localStorage.setItem(TOKEN_STORAGE_KEY, result.accessToken);
    setToken(result.accessToken);
    setUser(result.user);

    if (result.user.role === 'SUPER_ADMIN' && result.user.zonaId) {
      localStorage.setItem(ACTIVE_ZONA_STORAGE_KEY, result.user.zonaId);
      setActiveZonaId(result.user.zonaId);
    } else {
      localStorage.removeItem(ACTIVE_ZONA_STORAGE_KEY);
      setActiveZonaId(result.user.zonaId || '');
    }

    try {
      const zonasList = await zonasService.getAll();
      setZonas(zonasList || []);
      if (result.user.role === 'SUPER_ADMIN' && !result.user.zonaId && zonasList.length > 0) {
        const firstId = zonasList[0].id || zonasList[0].sk?.replace(/^zona#/, '') || '';
        if (firstId) {
          localStorage.setItem(ACTIVE_ZONA_STORAGE_KEY, firstId);
          setActiveZonaId(firstId);
        }
      }
    } catch (err) {
      console.error('Error cargando zonas tras login:', err);
    }
  }, []);

  const selectZona = useCallback(
    (zonaId: string) => {
      if (user?.role !== 'SUPER_ADMIN') return;
      localStorage.setItem(ACTIVE_ZONA_STORAGE_KEY, zonaId);
      setActiveZonaId(zonaId);
    },
    [user?.role],
  );

  const isSuperAdmin = user?.role === 'SUPER_ADMIN';

  const activeZona = useMemo(() => {
    if (!zonas.length) return null;
    return (
      zonas.find((z) => (z.id || z.sk?.replace(/^zona#/, '')) === activeZonaId) ||
      zonas[0] ||
      null
    );
  }, [zonas, activeZonaId]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      token,
      loading,
      isSuperAdmin,
      zonas,
      activeZonaId,
      activeZona,
      login,
      logout,
      selectZona,
      refreshZonas,
    }),
    [user, token, loading, isSuperAdmin, zonas, activeZonaId, activeZona, login, logout, selectZona, refreshZonas],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = (): AuthContextValue => {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth debe utilizarse dentro de AuthProvider');
  }
  return ctx;
};
