import { Inject, Injectable, Logger } from '@nestjs/common';
import { IZonasRepository } from '../irepositories/i-zonas.repository';
import { IZona } from '../ientities/i-zona.interface';
import { DEFAULT_ZONA_ID, LEGACY_DEFAULT_TENANT_KEY } from 'src/auth/domain/enums/user-role.enum';
import { JwtAuthGuard } from 'src/auth/application/guards/jwt-auth.guard';

function normalizeZonaName(value?: string): string {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

@Injectable()
export class ZonasService {
  private readonly logger = new Logger(ZonasService.name);

  constructor(
    @Inject('IZonasRepository')
    private readonly zonasRepository: IZonasRepository,
  ) {}

  async create(zona: Partial<IZona>): Promise<IZona> {
    const created = await this.zonasRepository.create(zona);
    JwtAuthGuard.invalidateZonaCache();
    return created;
  }

  async findAll(): Promise<IZona[]> {
    return this.zonasRepository.findAll();
  }

  async findById(id: string): Promise<IZona | null> {
    return this.zonasRepository.findById(id);
  }

  async update(id: string, zona: Partial<IZona>): Promise<IZona> {
    const updated = await this.zonasRepository.update(id, zona);
    JwtAuthGuard.invalidateZonaCache();
    return updated;
  }

  async delete(id: string): Promise<boolean> {
    const deleted = await this.zonasRepository.delete(id);
    JwtAuthGuard.invalidateZonaCache();
    return deleted;
  }

  async ensureDefaultZona(): Promise<IZona> {
    const zonas = await this.findAll();
    const existingPatzcuaro = zonas.find(
      (z) =>
        z.id === DEFAULT_ZONA_ID ||
        z.tenantKey === LEGACY_DEFAULT_TENANT_KEY ||
        normalizeZonaName(z.zona).includes('patzcuaro'),
    );

    if (existingPatzcuaro) {
      if (existingPatzcuaro.tenantKey !== LEGACY_DEFAULT_TENANT_KEY && existingPatzcuaro.id) {
        return this.update(existingPatzcuaro.id, {
          ...existingPatzcuaro,
          tenantKey: LEGACY_DEFAULT_TENANT_KEY,
        });
      }
      return existingPatzcuaro;
    }

    this.logger.log('Creando Zona Pátzcuaro por defecto vinculada al tenant histórico...');
    return this.create({
      id: DEFAULT_ZONA_ID,
      zona: 'Zona Pátzcuaro',
      division: 'Centro Occidente',
      domicilio: '',
      colonia: '',
      municipio: 'Pátzcuaro',
      estado: 'Michoacán',
      codigoPostal: '',
      telefono: '',
      numeroExtension: '',
      tenantKey: LEGACY_DEFAULT_TENANT_KEY,
    });
  }

  async resolveTenantByZonaId(
    zonaId?: string,
  ): Promise<{ zonaId: string; zonaNombre: string; tenantKey: string } | null> {
    if (!zonaId || !zonaId.trim()) return null;
    const cleanId = zonaId.replace(/^zona#/, '').trim();
    const zona = await this.findById(cleanId);
    if (!zona) return null;

    const id = zona.id || cleanId;
    const isPatzcuaro = normalizeZonaName(zona.zona).includes('patzcuaro') || id === DEFAULT_ZONA_ID;
    const tenantKey = zona.tenantKey || (isPatzcuaro ? LEGACY_DEFAULT_TENANT_KEY : `zona#${id}`);
    return {
      zonaId: id,
      zonaNombre: zona.zona,
      tenantKey,
    };
  }
}
