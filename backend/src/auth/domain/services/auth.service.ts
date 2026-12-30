// Dependencies
import * as bcrypt from 'bcryptjs';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
  UnauthorizedException,
} from '@nestjs/common';

// Services
import { JwtService } from './jwt.service';
import { ZonasService } from 'src/zonas/domain/services/zonas.service';

// Repositories
import { UserRepository } from 'src/auth/infrastructure/repositories/user.repository';

// DTOs
import { LoginDto } from 'src/auth/application/dto/login.dto';
import { CreateUserDto } from 'src/auth/application/dto/create-user.dto';
import { UpdateUserAdminDto } from 'src/auth/application/dto/update-user-admin.dto';

// Guards (cache invalidation)
import { JwtAuthGuard } from 'src/auth/application/guards/jwt-auth.guard';

// Interfaces & Enums
import { IUser } from '../ientities/i-user.interface';
import { IAccessToken, IAuthUserView } from '../ientities/i-access-token.interface';
import { ITokenPayload } from '../ientities/i-token-interface';
import { LEGACY_DEFAULT_TENANT_KEY, UserRole } from '../enums/user-role.enum';

@Injectable()
export class AuthService implements OnModuleInit {
  protected logger = new Logger(this.constructor.name);

  constructor(
    private readonly userRepository: UserRepository,
    private readonly jwtService: JwtService,
    private readonly zonasService: ZonasService,
  ) {}

  async onModuleInit(): Promise<void> {
    // En producción AWS Lambda los usuarios y zonas ya existen en DynamoDB; evitar bloquear cada cold start
    if (process.env.NODE_ENV === 'prod' && process.env.ENABLE_AUTH_BOOTSTRAP !== 'true') {
      return;
    }
    await this.bootstrapDefaults();
  }

  /**
   * Garantiza que exista la Zona Pátzcuaro (vinculada al tenant histórico)
   * y al menos un usuario SUPER_ADMIN para operar en local/producción.
   */
  public async bootstrapDefaults(): Promise<void> {
    try {
      const defaultZona = await this.zonasService.ensureDefaultZona();
      const users = await this.userRepository.listAllUsers();
      const hasSuperAdmin = users.some((u) => u.role === UserRole.SUPER_ADMIN && u.activo !== false);

      if (!hasSuperAdmin) {
        const adminEmail = (process.env.ADMIN_EMAIL || 'admin@cfe.gob.mx').trim().toLowerCase();
        const adminPassword = process.env.ADMIN_PASSWORD || 'Admin123!';
        const adminName = process.env.ADMIN_NAME || 'Administrador General';

        const existing = await this.userRepository.getUserByEmail(adminEmail);
        if (!existing) {
          await this.userRepository.createUser({
            pk: 'auth#users',
            sk: `user#${adminEmail}`,
            email: adminEmail,
            password: this.hashPassword(adminPassword),
            nombre: adminName,
            role: UserRole.SUPER_ADMIN,
            zonaId: defaultZona.id,
            zonaNombre: defaultZona.zona,
            tenantKey: defaultZona.tenantKey || LEGACY_DEFAULT_TENANT_KEY,
            activo: true,
          });
          this.logger.log(`Usuario SUPER_ADMIN inicial creado: ${adminEmail} (Zona default: ${defaultZona.zona})`);
        }
      }
    } catch (error: any) {
      this.logger.warn(`No se pudo ejecutar el bootstrap automático de Auth/Zonas: ${error?.message || error}`);
    }
  }

  private toUserView(user: IUser): IAuthUserView {
    return {
      email: user.email,
      nombre: user.nombre,
      role: user.role,
      zonaId: user.zonaId,
      zonaNombre: user.zonaNombre,
      tenantKey: user.tenantKey || LEGACY_DEFAULT_TENANT_KEY,
      activo: user.activo !== false,
      permiteRegla19d:
        user.role === UserRole.SUPER_ADMIN ? true : Boolean(user.permiteRegla19d),
    };
  }

  /** login */
  public async login(dto: LoginDto): Promise<IAccessToken> {
    const normalizedEmail = dto.email.trim().toLowerCase();
    const user = await this.userRepository.getUserByEmail(normalizedEmail);

    if (!user) {
      throw new UnauthorizedException('Correo o contraseña incorrectos');
    }

    if (user.activo === false) {
      throw new UnauthorizedException('Tu cuenta se encuentra desactivada. Contacta al administrador.');
    }

    const isPasswordValid = await this.chkPassword({ password: dto.password, user });
    if (!isPasswordValid) {
      throw new UnauthorizedException('Correo o contraseña incorrectos');
    }

    let zonaId = user.zonaId;
    let zonaNombre = user.zonaNombre;
    let tenantKey = user.tenantKey || LEGACY_DEFAULT_TENANT_KEY;

    if (zonaId) {
      const resolved = await this.zonasService.resolveTenantByZonaId(zonaId);
      if (resolved) {
        zonaId = resolved.zonaId;
        zonaNombre = resolved.zonaNombre;
        tenantKey = resolved.tenantKey;
      }
    }

    const payload: ITokenPayload = {
      email: user.email,
      nombre: user.nombre,
      role: user.role,
      zonaId,
      zonaNombre,
      tenantKey,
    };

    const accessToken = this.jwtService.sign(payload);
    return {
      accessToken,
      user: {
        ...this.toUserView(user),
        zonaId,
        zonaNombre,
        tenantKey,
      },
    };
  }

  /** Obtener perfil autenticado */
  public async getProfile(email: string): Promise<IAuthUserView> {
    const user = await this.userRepository.getUserByEmail(email);
    if (!user) {
      throw new NotFoundException('Usuario no encontrado');
    }
    return this.toUserView(user);
  }

  /** Listar usuarios (solo SUPER_ADMIN) */
  public async listUsers(): Promise<IAuthUserView[]> {
    const users = await this.userRepository.listAllUsers();
    return users
      .map((u) => this.toUserView(u))
      .sort((a, b) => a.nombre.localeCompare(b.nombre));
  }

  /** Crear usuario interno (solo SUPER_ADMIN) */
  public async createUser(dto: CreateUserDto): Promise<IAuthUserView> {
    const normalizedEmail = dto.email.trim().toLowerCase();
    const existing = await this.userRepository.getUserByEmail(normalizedEmail);
    if (existing) {
      throw new ConflictException(`Ya existe un usuario con el correo ${normalizedEmail}`);
    }

    let zonaId = dto.zonaId;
    let zonaNombre: string | undefined;
    let tenantKey = LEGACY_DEFAULT_TENANT_KEY;

    if (dto.role === UserRole.USUARIO_ZONA) {
      if (!zonaId) {
        throw new BadRequestException('Debes asignar una zona para usuarios con rol USUARIO_ZONA');
      }
      const resolved = await this.zonasService.resolveTenantByZonaId(zonaId);
      if (!resolved) {
        throw new BadRequestException(`La zona "${zonaId}" no existe`);
      }
      zonaId = resolved.zonaId;
      zonaNombre = resolved.zonaNombre;
      tenantKey = resolved.tenantKey;
    } else if (zonaId) {
      const resolved = await this.zonasService.resolveTenantByZonaId(zonaId);
      if (resolved) {
        zonaId = resolved.zonaId;
        zonaNombre = resolved.zonaNombre;
        tenantKey = resolved.tenantKey;
      }
    } else {
      const defaultZona = await this.zonasService.ensureDefaultZona();
      zonaId = defaultZona.id;
      zonaNombre = defaultZona.zona;
      tenantKey = defaultZona.tenantKey || LEGACY_DEFAULT_TENANT_KEY;
    }

    const created = await this.userRepository.createUser({
      pk: 'auth#users',
      sk: `user#${normalizedEmail}`,
      email: normalizedEmail,
      password: this.hashPassword(dto.password),
      nombre: dto.nombre.trim(),
      role: dto.role,
      zonaId,
      zonaNombre,
      tenantKey,
      activo: dto.activo !== undefined ? dto.activo : true,
      permiteRegla19d:
        dto.role === UserRole.SUPER_ADMIN ? true : Boolean(dto.permiteRegla19d),
    });
    JwtAuthGuard.invalidateUserCache(normalizedEmail);

    return this.toUserView(created);
  }

  /** Actualizar usuario (solo SUPER_ADMIN) */
  public async updateUser(
    email: string,
    dto: UpdateUserAdminDto,
    actorEmail: string,
  ): Promise<IAuthUserView> {
    const normalizedEmail = decodeURIComponent(email).trim().toLowerCase();
    const existing = await this.userRepository.getUserByEmail(normalizedEmail);
    if (!existing) {
      throw new NotFoundException(`Usuario ${normalizedEmail} no encontrado`);
    }

    const isSelf = normalizedEmail === actorEmail.trim().toLowerCase();
    if (isSelf && dto.activo === false) {
      throw new BadRequestException('No puedes desactivar tu propia cuenta');
    }
    if (isSelf && dto.role && dto.role !== UserRole.SUPER_ADMIN) {
      throw new BadRequestException('No puedes quitarte a ti mismo el rol SUPER_ADMIN');
    }

    const nextRole = dto.role || existing.role;
    let zonaId = dto.zonaId !== undefined ? dto.zonaId : existing.zonaId;
    let zonaNombre = existing.zonaNombre;
    let tenantKey = existing.tenantKey || LEGACY_DEFAULT_TENANT_KEY;

    if (nextRole === UserRole.USUARIO_ZONA && !zonaId) {
      throw new BadRequestException('Debes asignar una zona para usuarios con rol USUARIO_ZONA');
    }

    if (dto.zonaId) {
      const resolved = await this.zonasService.resolveTenantByZonaId(dto.zonaId);
      if (!resolved) {
        throw new BadRequestException(`La zona "${dto.zonaId}" no existe`);
      }
      zonaId = resolved.zonaId;
      zonaNombre = resolved.zonaNombre;
      tenantKey = resolved.tenantKey;
    }

    const updatePayload: Partial<IUser> & { email: string } = {
      email: normalizedEmail,
      nombre: dto.nombre !== undefined ? dto.nombre.trim() : existing.nombre,
      role: nextRole,
      zonaId,
      zonaNombre,
      tenantKey,
      activo: dto.activo !== undefined ? dto.activo : existing.activo,
      permiteRegla19d:
        nextRole === UserRole.SUPER_ADMIN
          ? true
          : dto.permiteRegla19d !== undefined
            ? Boolean(dto.permiteRegla19d)
            : Boolean(existing.permiteRegla19d),
    };

    if (dto.password && dto.password.trim().length >= 6) {
      updatePayload.password = this.hashPassword(dto.password);
    }

    const updated = await this.userRepository.updateUser(updatePayload);
    JwtAuthGuard.invalidateUserCache(normalizedEmail);
    return this.toUserView(updated);
  }

  /** Eliminar usuario (solo SUPER_ADMIN) */
  public async deleteUser(email: string, actorEmail: string): Promise<boolean> {
    const normalizedEmail = decodeURIComponent(email).trim().toLowerCase();
    if (normalizedEmail === actorEmail.trim().toLowerCase()) {
      throw new BadRequestException('No puedes eliminar tu propia cuenta');
    }
    const existing = await this.userRepository.getUserByEmail(normalizedEmail);
    if (!existing) {
      throw new NotFoundException(`Usuario ${normalizedEmail} no encontrado`);
    }
    await this.userRepository.delateUser(normalizedEmail);
    JwtAuthGuard.invalidateUserCache(normalizedEmail);
    return true;
  }

  private async chkPassword(param: { user: IUser; password: string }): Promise<boolean> {
    return await bcrypt.compare(param.password, param.user.password);
  }

  private hashPassword(password: string): string {
    const salt = bcrypt.genSaltSync(10);
    return bcrypt.hashSync(password, salt);
  }
}
