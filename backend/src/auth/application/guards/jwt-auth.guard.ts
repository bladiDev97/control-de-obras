import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { JwtService } from '../../domain/services/jwt.service';
import { UserRepository } from '../../infrastructure/repositories/user.repository';
import { ZonasService } from 'src/zonas/domain/services/zonas.service';
import { LEGACY_DEFAULT_TENANT_KEY, UserRole } from '../../domain/enums/user-role.enum';
import { IUser } from '../../domain/ientities/i-user.interface';

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const CACHE_TTL_MS = 60_000; // 60 segundos en contenedor Lambda cálido

@Injectable()
export class JwtAuthGuard implements CanActivate {
  private static userCache = new Map<string, CacheEntry<IUser | null>>();
  private static zonaCache = new Map<
    string,
    CacheEntry<{ zonaId: string; zonaNombre: string; tenantKey: string } | null>
  >();

  public static invalidateUserCache(email?: string): void {
    if (email) {
      JwtAuthGuard.userCache.delete(email.trim().toLowerCase());
    } else {
      JwtAuthGuard.userCache.clear();
    }
  }

  public static invalidateZonaCache(): void {
    JwtAuthGuard.zonaCache.clear();
  }

  constructor(
    private readonly reflector: Reflector,
    private readonly jwtService: JwtService,
    private readonly userRepository: UserRepository,
    private readonly zonasService: ZonasService,
  ) {}

  private async getCachedUser(email: string): Promise<IUser | null> {
    const key = email.trim().toLowerCase();
    const now = Date.now();
    const cached = JwtAuthGuard.userCache.get(key);
    if (cached && cached.expiresAt > now) {
      return cached.value;
    }
    const user = await this.userRepository.getUserByEmail(key);
    JwtAuthGuard.userCache.set(key, { value: user, expiresAt: now + CACHE_TTL_MS });
    return user;
  }

  private async getCachedZona(
    zonaId: string,
  ): Promise<{ zonaId: string; zonaNombre: string; tenantKey: string } | null> {
    const key = zonaId.trim();
    const now = Date.now();
    const cached = JwtAuthGuard.zonaCache.get(key);
    if (cached && cached.expiresAt > now) {
      return cached.value;
    }
    const resolved = await this.zonasService.resolveTenantByZonaId(key);
    JwtAuthGuard.zonaCache.set(key, { value: resolved, expiresAt: now + CACHE_TTL_MS });
    return resolved;
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest();
    let token = this.jwtService.extractToken(request.headers || {});

    // Fallback query token solo para visor de planos en nueva pestaña (/obras/plano-view)
    if (!token && request.path?.includes('plano-view') && typeof request.query?.token === 'string') {
      token = request.query.token;
    }

    if (!token) {
      throw new UnauthorizedException('Token de autenticación requerido');
    }

    const decoded = this.jwtService.verifyAndDecode(token);
    if (!decoded || !decoded.email) {
      throw new UnauthorizedException('Token inválido o expirado');
    }

    const user = await this.getCachedUser(decoded.email);
    if (!user || user.activo === false) {
      throw new UnauthorizedException('Usuario inactivo o no autorizado');
    }

    let activeZonaId = user.zonaId;
    let activeZonaNombre = user.zonaNombre;
    let activeTenantPk = user.tenantKey || LEGACY_DEFAULT_TENANT_KEY;

    if (user.role === UserRole.SUPER_ADMIN) {
      const headerZonaId = request.headers?.['x-zona-id'] || request.query?.zonaId;
      if (headerZonaId && typeof headerZonaId === 'string' && headerZonaId.trim() !== '') {
        const resolved = await this.getCachedZona(headerZonaId);
        if (resolved) {
          activeZonaId = resolved.zonaId;
          activeZonaNombre = resolved.zonaNombre;
          activeTenantPk = resolved.tenantKey;
        }
      } else if (user.zonaId) {
        const resolved = await this.getCachedZona(user.zonaId);
        if (resolved) {
          activeZonaId = resolved.zonaId;
          activeZonaNombre = resolved.zonaNombre;
          activeTenantPk = resolved.tenantKey;
        }
      }
    } else {
      // USUARIO_ZONA: siempre bloqueado a su propia zona, ignorando cualquier header X-Zona-Id
      if (user.zonaId) {
        const resolved = await this.getCachedZona(user.zonaId);
        if (resolved) {
          activeZonaId = resolved.zonaId;
          activeZonaNombre = resolved.zonaNombre;
          activeTenantPk = resolved.tenantKey;
        }
      }
    }

    request.tenantPk = activeTenantPk;
    request.user = {
      email: user.email,
      nombre: user.nombre,
      role: user.role,
      zonaId: user.zonaId,
      zonaNombre: user.zonaNombre,
      tenantKey: user.tenantKey || activeTenantPk,
      activo: user.activo,
      activeZonaId,
      activeZonaNombre,
      activeTenantPk,
    };

    return true;
  }
}
