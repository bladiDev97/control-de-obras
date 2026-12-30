import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';

export class SupervisionAdjuntoDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  filename: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  contentBase64: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  contentType?: string;
}

export class ObraSupervisionObservacionesDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  solicitudPo: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  observaciones: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  fechaVisita?: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  fechaLimiteAtencion: string;

  @ApiPropertyOptional({ type: [SupervisionAdjuntoDto] })
  @IsArray()
  @IsOptional()
  @ValidateNested({ each: true })
  @Type(() => SupervisionAdjuntoDto)
  adjuntos?: SupervisionAdjuntoDto[];
}
