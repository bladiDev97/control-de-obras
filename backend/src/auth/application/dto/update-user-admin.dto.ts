import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsEnum, IsOptional, IsString, MinLength } from 'class-validator';
import { UserRole } from '../../domain/enums/user-role.enum';

export class UpdateUserAdminDto {
  @ApiPropertyOptional({ example: 'Ing. Carlos Ramírez' })
  @IsString()
  @MinLength(2)
  @IsOptional()
  nombre?: string;

  @ApiPropertyOptional({ example: 'NuevaClave123!' })
  @IsString()
  @MinLength(6)
  @IsOptional()
  password?: string;

  @ApiPropertyOptional({ enum: UserRole })
  @IsEnum(UserRole)
  @IsOptional()
  role?: UserRole;

  @ApiPropertyOptional({ example: 'morelia' })
  @IsString()
  @IsOptional()
  zonaId?: string;

  @ApiPropertyOptional({ example: true })
  @IsBoolean()
  @IsOptional()
  activo?: boolean;

  @ApiPropertyOptional({ example: false, description: 'Permite mostrar y activar el botón Regla +19d en Conciliaciones de Obra' })
  @IsBoolean()
  @IsOptional()
  permiteRegla19d?: boolean;
}
