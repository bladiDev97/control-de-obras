import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsEmail, IsEnum, IsOptional, IsString, MinLength } from 'class-validator';
import { UserRole } from '../../domain/enums/user-role.enum';

export class CreateUserDto {
  @ApiProperty({ example: 'usuario.morelia@cfe.gob.mx' })
  @IsEmail()
  email!: string;

  @ApiProperty({ example: 'ClaveSegura123!' })
  @IsString()
  @MinLength(6)
  password!: string;

  @ApiProperty({ example: 'Ing. Carlos Ramírez' })
  @IsString()
  @MinLength(2)
  nombre!: string;

  @ApiProperty({ enum: UserRole, example: UserRole.USUARIO_ZONA })
  @IsEnum(UserRole)
  role!: UserRole;

  @ApiPropertyOptional({ example: 'patzcuaro', description: 'ID de la zona asignada (obligatorio para USUARIO_ZONA)' })
  @IsString()
  @IsOptional()
  zonaId?: string;

  @ApiPropertyOptional({ example: true, default: true })
  @IsBoolean()
  @IsOptional()
  activo?: boolean;

  @ApiPropertyOptional({ example: false, default: false, description: 'Permite mostrar y activar el botón Regla +19d en Conciliaciones de Obra' })
  @IsBoolean()
  @IsOptional()
  permiteRegla19d?: boolean;
}
