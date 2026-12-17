import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsDateString, IsIn, IsNotEmpty, IsObject, IsOptional, IsString, MaxLength } from 'class-validator';

import type { TipoLiquidacion } from '../../../entities/acta-liquidacion.entity';
import type { AccionLiquidacion } from '../../../entities/tramite-liquidacion.entity';

const TIPOS_ACTA: TipoLiquidacion[] = ['BILATERAL', 'UNILATERAL'];

/** Devolver al área: el asignador antes de asignar, o el abogado en el cierre. */
export class DevolverAlAreaDto {
  @ApiProperty({ example: 'Falta el memorando firmado por el jefe del área.' })
  @IsString()
  @IsNotEmpty({ message: 'Di qué hay que corregir para devolverla' })
  @MaxLength(4000)
  observaciones: string;
}

export class ReenviarLiquidacionDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  observaciones?: string;
}

/** El acta firmada que sube el área: es la 10.2 de siempre. */
export class PerfeccionarLiquidacionDto {
  @ApiProperty({ enum: TIPOS_ACTA })
  @IsIn(TIPOS_ACTA, { message: 'La liquidación es bilateral, de común acuerdo, o unilateral, por acto de la entidad' })
  tipo: TipoLiquidacion;

  @ApiProperty({ example: '2026-11-26' })
  @IsDateString({}, { message: 'La fecha del acta debe tener el formato AAAA-MM-DD' })
  fechaActa: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true' || value === '1')
  @IsBoolean()
  pazYSalvo?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  observaciones?: string;
}

/** La evidencia de SECOP II: de la liquidación publicada o del cierre (PSPAG). */
export class EvidenciaSecopDto {
  @ApiProperty({ example: '2026-11-26', description: 'Día de la publicación o del cierre en SECOP II' })
  @IsDateString({}, { message: 'La fecha debe tener el formato AAAA-MM-DD' })
  fecha: string;

  @ApiPropertyOptional({ example: 'CO1.PCCNTR.1234567' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  secopNumero?: string;

  @ApiPropertyOptional({ example: 'https://community.secop.gov.co/...' })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  secopUrl?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  observaciones?: string;
}

export class DesistirLiquidacionDto {
  @ApiProperty({ example: 'El contrato tiene una prórroga en curso.' })
  @IsString()
  @IsNotEmpty({ message: 'Di por qué se desiste' })
  @MaxLength(2000)
  motivo: string;
}

/**
 * La liquidación o el cierre de un contrato pasado (156). Llega como JSON en
 * el campo `datos` del formulario, con un archivo por documento requerido.
 */
export class RadicarLiquidacionPasadoDto {
  @ApiProperty({ enum: ['LIQUIDACION', 'CIERRE'], description: 'CIERRE es el de los PSPAG; los demás se liquidan.' })
  @IsIn(['LIQUIDACION', 'CIERRE'])
  clase: 'LIQUIDACION' | 'CIERRE';

  @ApiProperty({ example: 'CD-2024-0456' })
  @IsString()
  @IsNotEmpty({ message: 'Escribe el número del contrato' })
  @MaxLength(60)
  contratoNumero: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  observaciones?: string;

  @ApiPropertyOptional({ description: 'Los datos de Configuración › Contratos pasados, por código.' })
  @IsOptional()
  @IsObject()
  datosContrato?: Record<string, unknown>;

  @ApiPropertyOptional({
    example: 'Concepto financiero de la adición',
    description: 'Qué son los documentos adicionales (BUG-018): su nombre en el trámite. Sin ella, el nombre del archivo.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  descripcionAdicionales?: string;
}

export class RecibirLiquidacionPasadoDto {
  @ApiPropertyOptional({ example: 'Se tramita por fuera con la abogada asignada.' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  nota?: string;
}
