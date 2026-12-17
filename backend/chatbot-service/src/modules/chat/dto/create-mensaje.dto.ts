import { IsString, Matches, MaxLength, IsOptional, IsObject, IsIn } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { TRACE_CONSENT_VERSION } from '../trace-evidence';

export class CreateMensajeDto {
  @ApiProperty({ description: 'Contenido del mensaje', example: '¿Cuáles son los requisitos de grado?' })
  @IsString()
  @Matches(/\S/)
  @MaxLength(2000)
  contenido: string;

  @ApiPropertyOptional({ description: 'Metadatos adicionales del mensaje' })
  @IsOptional()
  @IsObject()
  metadatos?: Record<string, any>;

  @IsOptional()
  @IsIn([TRACE_CONSENT_VERSION])
  consentimientoAuditoria?: string;
}
