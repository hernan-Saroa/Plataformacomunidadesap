import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsISO8601,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

import { EsNit } from '../../../validacion/nit';

export class FijarPlazoOfertasDto {
  /**
   * Con hora, no solo el día.
   *
   * Las ofertas se reciben "hasta las 10:00 a.m. del día X", y de la hora
   * depende si la radicada esa misma mañana llegó a tiempo. Se pide en ISO 8601
   * con zona (`2026-09-01T10:00:00-05:00`) para que no dependa de la zona del
   * servidor: un plazo corrido cinco horas es un término legal incumplido.
   */
  @ApiProperty({
    description: 'Fecha y hora hasta la que se reciben ofertas, en ISO 8601 con zona',
    example: '2026-09-01T10:00:00-05:00',
  })
  @IsISO8601(
    { strict: true },
    { message: 'El vencimiento debe llevar fecha y hora en ISO 8601, por ejemplo 2026-09-01T10:00:00-05:00' },
  )
  vencimiento: string;
}

export class RegistrarOferenteDto {
  @ApiProperty({ description: 'Nombre o razón social del oferente' })
  @IsString()
  @IsNotEmpty({ message: 'Indica el nombre o la razón social del oferente' })
  @MinLength(3, { message: 'El nombre del oferente no puede ser una sigla suelta' })
  @MaxLength(200)
  nombre: string;

  /** Con su dígito de verificación, que se comprueba (BUG-003 de QA, 14/11). */
  @ApiProperty({ description: 'NIT del oferente con guion y dígito de verificación', example: '900123456-8' })
  @IsString()
  @EsNit()
  identificacion: string;

  /**
   * La de radicación ante la entidad, no la del registro en la plataforma.
   *
   * No hay integración con SECOP II ni está prevista: el gestor transcribe
   * cuándo llegó la oferta, y esa hora es la que se compara con el vencimiento.
   */
  @ApiProperty({
    description: 'Fecha y hora en que se radicó la oferta, en ISO 8601 con zona',
    example: '2026-09-01T09:35:00-05:00',
  })
  @IsISO8601(
    { strict: true },
    { message: 'La radicación debe llevar fecha y hora en ISO 8601, por ejemplo 2026-09-01T09:35:00-05:00' },
  )
  fechaRadicacion: string;

  /**
   * Valor de la oferta tal como se presentó.
   *
   * Opcional a propósito: no todas las modalidades califican precio, y una
   * oferta ya recibida no se puede rechazar por un dato que la actividad 6.1 no
   * pedía cuando se registró.
   */
  @ApiPropertyOptional({ description: 'Valor de la oferta presentada', example: 45000000 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 }, { message: 'El valor de la oferta debe ser un número' })
  @Min(0, { message: 'El valor de la oferta no puede ser negativo' })
  valorOfertado?: number;

  /**
   * La carga por partes con el soporte, en vez del archivo en la misma petición (BUG-004).
   *
   * Una oferta de 200 MB se sube antes, por partes y con su avance; al
   * registrar solo viaja este id.
   */
  @ApiPropertyOptional({ description: 'Id de la carga por partes que trae el soporte' })
  @IsOptional()
  @IsUUID('4', { message: 'La carga del soporte no es válida' })
  cargaId?: string;
}

/**
 * Actividad 6.1 · cerrar la recepción (AJU-008).
 *
 * La justificación solo se exige si no hay ninguna oferta registrada: es lo que
 * explica que la lista se publique vacía.
 */
export class CerrarRecepcionDto {
  @ApiPropertyOptional({
    description:
      'Por qué se cierra sin ofertas. Obligatoria (mínimo 10 caracteres) cuando no hay ninguna registrada; con ofertas se ignora.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  justificacion?: string;
}
