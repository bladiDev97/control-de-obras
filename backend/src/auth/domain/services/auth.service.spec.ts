import * as bcrypt from 'bcryptjs';
import { BadRequestException, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthService } from './auth.service';
import { JwtService } from './jwt.service';
import { JwtAuthGuard } from '../../application/guards/jwt-auth.guard';
import { RolesGuard } from '../../application/guards/roles.guard';
import { LEGACY_DEFAULT_TENANT_KEY, UserRole } from '../enums/user-role.enum';

describe('AuthService + Multi-Zona Guards', () => {
  let authService: AuthService;
  let jwtService: JwtService;
  let mockUserRepo: any;
  let mockZonasService: any;

  const zonasMap: Record<string, { zonaId: string; zonaNombre: string; tenantKey: string }> = {
    patzcuaro: {
      zonaId: 'patzcuaro',
      zonaNombre: 'Zona Pátzcuaro',
      tenantKey: LEGACY_DEFAULT_TENANT_KEY,
    },
    morelia: {
      zonaId: 'morelia',
      zonaNombre: 'Zona Morelia',
      tenantKey: 'zona#morelia',
    },
  };

  beforeEach(() => {
    JwtAuthGuard.invalidateUserCache();
    JwtAuthGuard.invalidateZonaCache();
    process.env.JWT_SECRET = 'test-secret-key';
    jwtService = new JwtService();

    mockUserRepo = {
      getUserByEmail: jest.fn(),
      listAllUsers: jest.fn().mockResolvedValue([]),
      createUser: jest.fn().mockImplementation(async (u) => u),
      updateUser: jest.fn().mockImplementation(async (u) => u),
      delateUser: jest.fn().mockResolvedValue(true),
    };

    mockZonasService = {
      ensureDefaultZona: jest.fn().mockResolvedValue({
        id: 'patzcuaro',
        zona: 'Zona Pátzcuaro',
        tenantKey: LEGACY_DEFAULT_TENANT_KEY,
      }),
      resolveTenantByZonaId: jest.fn().mockImplementation(async (id: string) => zonasMap[id] || null),
    };

    authService = new AuthService(mockUserRepo, jwtService, mockZonasService);
  });

  it('autentica correctamente y genera JWT con role y tenantKey de la zona', async () => {
    const hash = bcrypt.hashSync('Secret123!', 10);
    mockUserRepo.getUserByEmail.mockResolvedValue({
      email: 'morelia@cfe.gob.mx',
      password: hash,
      nombre: 'Operador Morelia',
      role: UserRole.USUARIO_ZONA,
      zonaId: 'morelia',
      zonaNombre: 'Zona Morelia',
      tenantKey: 'zona#morelia',
      activo: true,
    });

    const res = await authService.login({ email: 'morelia@cfe.gob.mx', password: 'Secret123!' });
    expect(res.accessToken).toBeDefined();
    expect(res.user.role).toBe(UserRole.USUARIO_ZONA);
    expect(res.user.tenantKey).toBe('zona#morelia');
  });

  it('rechaza login con contraseña incorrecta o usuario inactivo', async () => {
    const hash = bcrypt.hashSync('Secret123!', 10);
    mockUserRepo.getUserByEmail.mockResolvedValue({
      email: 'inactivo@cfe.gob.mx',
      password: hash,
      nombre: 'Inactivo',
      role: UserRole.USUARIO_ZONA,
      zonaId: 'morelia',
      tenantKey: 'zona#morelia',
      activo: false,
    });

    await expect(
      authService.login({ email: 'inactivo@cfe.gob.mx', password: 'Secret123!' }),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('exige zonaId al crear un usuario con rol USUARIO_ZONA', async () => {
    mockUserRepo.getUserByEmail.mockResolvedValue(null);
    await expect(
      authService.createUser({
        email: 'nuevo@cfe.gob.mx',
        password: 'Password123',
        nombre: 'Nuevo Usuario',
        role: UserRole.USUARIO_ZONA,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('JwtAuthGuard permite a SUPER_ADMIN cambiar de zona con X-Zona-Id', async () => {
    const token = jwtService.sign({
      email: 'admin@cfe.gob.mx',
      nombre: 'Admin',
      role: UserRole.SUPER_ADMIN,
      zonaId: 'patzcuaro',
      zonaNombre: 'Zona Pátzcuaro',
      tenantKey: LEGACY_DEFAULT_TENANT_KEY,
    });

    mockUserRepo.getUserByEmail.mockResolvedValue({
      email: 'admin@cfe.gob.mx',
      nombre: 'Admin',
      role: UserRole.SUPER_ADMIN,
      zonaId: 'patzcuaro',
      zonaNombre: 'Zona Pátzcuaro',
      tenantKey: LEGACY_DEFAULT_TENANT_KEY,
      activo: true,
    });

    const reflector = { getAllAndOverride: jest.fn().mockReturnValue(false) } as unknown as Reflector;
    const guard = new JwtAuthGuard(reflector, jwtService, mockUserRepo, mockZonasService);
    const req: any = {
      headers: { authorization: `Bearer ${token}`, 'x-zona-id': 'morelia' },
      path: '/obras',
      query: {},
    };
    const ctx: any = {
      getHandler: () => ({}),
      getClass: () => ({}),
      switchToHttp: () => ({ getRequest: () => req }),
    };

    const allowed = await guard.canActivate(ctx);
    expect(allowed).toBe(true);
    expect(req.tenantPk).toBe('zona#morelia');
    expect(req.user.activeZonaId).toBe('morelia');
  });

  it('JwtAuthGuard bloquea a USUARIO_ZONA a su zona aunque manipule X-Zona-Id', async () => {
    const token = jwtService.sign({
      email: 'morelia@cfe.gob.mx',
      nombre: 'Morelia',
      role: UserRole.USUARIO_ZONA,
      zonaId: 'morelia',
      zonaNombre: 'Zona Morelia',
      tenantKey: 'zona#morelia',
    });

    mockUserRepo.getUserByEmail.mockResolvedValue({
      email: 'morelia@cfe.gob.mx',
      nombre: 'Morelia',
      role: UserRole.USUARIO_ZONA,
      zonaId: 'morelia',
      zonaNombre: 'Zona Morelia',
      tenantKey: 'zona#morelia',
      activo: true,
    });

    const reflector = { getAllAndOverride: jest.fn().mockReturnValue(false) } as unknown as Reflector;
    const guard = new JwtAuthGuard(reflector, jwtService, mockUserRepo, mockZonasService);
    const req: any = {
      headers: { authorization: `Bearer ${token}`, 'x-zona-id': 'patzcuaro' },
      path: '/obras',
      query: {},
    };
    const ctx: any = {
      getHandler: () => ({}),
      getClass: () => ({}),
      switchToHttp: () => ({ getRequest: () => req }),
    };

    const allowed = await guard.canActivate(ctx);
    expect(allowed).toBe(true);
    // Ignoró x-zona-id='patzcuaro' y mantuvo estrictamente 'zona#morelia'
    expect(req.tenantPk).toBe('zona#morelia');
    expect(req.user.activeZonaId).toBe('morelia');
  });

  it('RolesGuard impide que USUARIO_ZONA acceda a rutas de SUPER_ADMIN', () => {
    const reflector = {
      getAllAndOverride: jest.fn().mockReturnValue([UserRole.SUPER_ADMIN]),
    } as unknown as Reflector;
    const rolesGuard = new RolesGuard(reflector);
    const ctx: any = {
      getHandler: () => ({}),
      getClass: () => ({}),
      switchToHttp: () => ({
        getRequest: () => ({ user: { email: 'morelia@cfe.gob.mx', role: UserRole.USUARIO_ZONA } }),
      }),
    };

    expect(() => rolesGuard.canActivate(ctx)).toThrow(ForbiddenException);
  });
});
