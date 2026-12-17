import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, MaxLength, Min, MinLength, ValidateNested } from 'class-validator';

import { FirmaOtpDto } from '../../cierre-actividad/dto/firma-otp.dto';

/** Lo que acompaña a la decisión sobre una actividad. */
export class DecidirAprobacionDto {
  @ApiPropertyOptional({
    description:
      'Qué debe corregirse. Obligatorias al devolver —sin ellas quien la trabajó no sabe qué cambiar— y opcionales al aprobar.',
    example: 'Falta el análisis del sector: el estudio de mercado solo trae dos cotizaciones.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  observaciones?: string;

  /**
   * Solo al aprobar y solo si la actividad quedó configurada con
   * `EXIGE_FIRMA` (EFDS-2070). Es la firma de quien aprueba, distinta de la de
   * quien envió.
   */
  @ApiPropertyOptional({ description: 'Evidencia de la firma OTP, si la actividad la exige' })
  @IsOptional()
  @ValidateNested()
  @Type(() => FirmaOtpDto)
  firma?: FirmaOtpDto;

  /**
   * Al devolver: a qué escalón de la cadena (149). Sin él, vuelve a quien la
   * envió, como siempre. Solo los escalones que el escalón que devuelve tiene
   * configurados.
   */
  @ApiPropertyOptional({
    description: 'Al devolver, el orden del escalón de la cadena al que se devuelve. Sin él, vuelve a quien envió.',
    example: 3,
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  devolverA?: number;
}

/** Lo que va a corregir quien revisa (149). */
export class AbrirCorreccionDto {
  @ApiProperty({
    description: 'Qué se va a corregir. Le llega a quien envió la actividad.',
    example: 'Corrección ortográfica en el numeral 4 del estudio previo.',
  })
  @IsString()
  @MinLength(5)
  @MaxLength(2000)
  nota: string;
}
