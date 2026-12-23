import {
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CalificarSolicitudPublicaDto {
  @ApiProperty({
    description: 'Token firmado enviado al correo institucional del radicador externo.',
  })
  @IsString({ message: 'El token de evaluación es obligatorio.' })
  @IsNotEmpty({ message: 'El token de evaluación es obligatorio.' })
  @MaxLength(1000, { message: 'El token proporcionado es inválido.' })
  token: string;

  @ApiProperty({
    example: 5,
    description: 'Calificación del servicio recibido en escala entera de 1 (muy insatisfecho) a 5 (muy satisfecho).',
    minimum: 1,
    maximum: 5,
  })
  @IsInt({ message: 'La calificación debe ser un número entero entre 1 y 5.' })
  @Min(1, { message: 'La calificación mínima permitida es 1.' })
  @Max(5, { message: 'La calificación máxima permitida es 5.' })
  calificacionServicio: 1 | 2 | 3 | 4 | 5;

  @ApiPropertyOptional({
    example: 'Excelente atención, el daño quedó resuelto rápidamente.',
    description: 'Comentario u observación opcional del solicitante.',
    maxLength: 500,
  })
  @IsOptional()
  @IsString()
  @MaxLength(500, {
    message: 'Las observaciones no deben exceder 500 caracteres.',
  })
  observacionesConformidad?: string;
}
