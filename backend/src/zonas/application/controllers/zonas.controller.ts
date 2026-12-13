import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  UseGuards,
  ForbiddenException,
} from '@nestjs/common';
import { ZonasService } from '../../domain/services/zonas.service';
import { IZona } from '../../domain/ientities/i-zona.interface';
import { JwtAuthGuard } from 'src/auth/application/guards/jwt-auth.guard';
import { RolesGuard } from 'src/auth/application/guards/roles.guard';
import { Roles } from 'src/auth/application/decorators/roles.decorator';
import { UserRole } from 'src/auth/domain/enums/user-role.enum';
import { GetUser } from 'src/shared/application/decorator/get-user.decorator';

@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('zonas')
export class ZonasController {
  constructor(private readonly zonasService: ZonasService) {}

  @Post()
  @Roles(UserRole.SUPER_ADMIN)
  async create(@Body() zona: Partial<IZona>) {
    return this.zonasService.create(zona);
  }

  @Get()
  async findAll(@GetUser() user: any) {
    const zonas = await this.zonasService.findAll();
    if (user?.role === UserRole.SUPER_ADMIN) {
      return zonas;
    }
    return zonas.filter(
      (z) =>
        (user?.zonaId && z.id === user.zonaId) ||
        (user?.tenantKey && z.tenantKey === user.tenantKey),
    );
  }

  @Get(':id')
  async findOne(@Param('id') id: string, @GetUser() user: any) {
    const cleanId = id.replace(/^zona#/, '');
    if (user?.role !== UserRole.SUPER_ADMIN && user?.zonaId && user.zonaId !== cleanId) {
      throw new ForbiddenException('No tienes acceso a esta zona');
    }
    return this.zonasService.findById(cleanId);
  }

  @Put(':id')
  @Roles(UserRole.SUPER_ADMIN)
  async update(@Param('id') id: string, @Body() zona: Partial<IZona>) {
    return this.zonasService.update(id, zona);
  }

  @Delete(':id')
  @Roles(UserRole.SUPER_ADMIN)
  async remove(@Param('id') id: string) {
    return this.zonasService.delete(id);
  }
}
